import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { canAccessGyulekezet, canEditGyulekezet } from "../auth/scope.js";
import { dayString, gyerekSor, localDay, szuroGyerekek, type GyerekForras } from "./gifts.js";

/**
 * ADOMÁNYOK ÉS AJÁNDÉKOK - gyerekeknek szóló ajándékok kijelölése.
 * Egy "alkalomhoz" (pl. Karácsony 2026) jelöljük meg, melyik gyerek kap ajándékot. A szűrő alapértelmezése: az
 * alkalom napján 15 évnél fiatalabb, még nem konfirmált gyerekek; a dátum, a korhatár és a konfirmáltság állítható.
 */

const isoDay = /^\d{4}-\d{2}-\d{2}$/;

const personSelect = {
  id: true,
  vezeteknev: true,
  leanykoriNev: true,
  keresztnev: true,
  nem: true,
  szuletesiDatum: true,
  confirmation: { select: { datuma: true } },
  householdMemberships: {
    where: { vege: null },
    select: { household: { select: { address: { select: { utca: true, hazszam: true } } } } },
  },
} as const;

async function loadOccasion(id: string) {
  return prisma.giftOccasion.findUnique({ where: { id } });
}

export async function giftsRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  // Az alkalmak listája (a legfrissebb elöl), a kijelölt gyerekek számával.
  app.get("/api/gift-occasions", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string() }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    if (!(await canAccessGyulekezet(req.currentUser!, parsed.data.gyulekezetId))) return reply.code(403).send({ error: "Nincs jogosultság" });
    const rows = await prisma.giftOccasion.findMany({
      where: { gyulekezetId: parsed.data.gyulekezetId },
      orderBy: { datum: "desc" },
      include: { _count: { select: { recipients: true } } },
    });
    return rows.map((o) => ({ id: o.id, nev: o.nev, datum: dayString(o.datum), kijelolt: o._count.recipients }));
  });

  const occasionBody = z.object({ nev: z.string().trim().min(1).max(120), datum: z.string().regex(isoDay) });

  app.post("/api/gift-occasions", async (req, reply) => {
    const parsed = occasionBody.extend({ gyulekezetId: z.string() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    if (!canEditGyulekezet(req.currentUser!, parsed.data.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    const o = await prisma.giftOccasion.create({
      data: { gyulekezetId: parsed.data.gyulekezetId, nev: parsed.data.nev, datum: new Date(`${parsed.data.datum}T00:00:00.000Z`) },
    });
    return { id: o.id, nev: o.nev, datum: dayString(o.datum), kijelolt: 0 };
  });

  app.put("/api/gift-occasions/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = occasionBody.partial().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const o = await loadOccasion(id);
    if (!o) return reply.code(404).send({ error: "Nem található" });
    if (!canEditGyulekezet(req.currentUser!, o.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    const u = await prisma.giftOccasion.update({
      where: { id },
      data: {
        ...(parsed.data.nev ? { nev: parsed.data.nev } : {}),
        ...(parsed.data.datum ? { datum: new Date(`${parsed.data.datum}T00:00:00.000Z`) } : {}),
      },
    });
    return { id: u.id, nev: u.nev, datum: dayString(u.datum) };
  });

  app.delete("/api/gift-occasions/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const o = await loadOccasion(id);
    if (!o) return reply.code(404).send({ error: "Nem található" });
    if (!canEditGyulekezet(req.currentUser!, o.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    // A jelölések egyenként törlődnek, hogy az audit naplóban is nyomuk maradjon.
    const rec = await prisma.giftRecipient.findMany({ where: { occasionId: id }, select: { id: true } });
    for (const r of rec) await prisma.giftRecipient.delete({ where: { id: r.id } });
    await prisma.giftOccasion.delete({ where: { id } });
    return { ok: true };
  });

  // A szűrőnek megfelelő gyerekek. Alapértelmezés: 15 évnél fiatalabb, még nem konfirmált, a megadott napon.
  // konfirmalt / nemKonfirmalt: ha pontosan az egyik be van pipálva, arra szűr; ha mindkettő vagy egyik sem, nincs szűrés.
  app.get("/api/gift-children", async (req, reply) => {
    const parsed = z
      .object({
        gyulekezetId: z.string(),
        ev: z.coerce.number().int().min(1900).max(3000).optional(),
        datum: z.string().regex(isoDay).optional(),
        maxEletkor: z.coerce.number().int().min(1).max(120).default(15),
        konfirmalt: z.enum(["true", "false"]).optional(),
        nemKonfirmalt: z.enum(["true", "false"]).optional(),
        occasionId: z.string().optional(),
      })
      .safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const q = parsed.data;
    if (!(await canAccessGyulekezet(req.currentUser!, q.gyulekezetId))) return reply.code(403).send({ error: "Nincs jogosultság" });

    // A kor mindig az `ev` előtti év dec. 31-én számít (alapértelmezés: az idei év); a konfirmáltság a `datum` (alapértelmezés: ma) napján értendő.
    const ev = q.ev ?? new Date().getFullYear();
    const datum = q.datum ? localDay(q.datum) : new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
    const persons = (await prisma.person.findMany({
      where: { gyulekezetId: q.gyulekezetId, elhunyt: false, szuletesiDatum: { not: null } },
      select: personSelect,
    })) as GyerekForras[];

    const kijelolt = new Set<string>();
    if (q.occasionId) {
      const occ = await loadOccasion(q.occasionId);
      if (!occ || occ.gyulekezetId !== q.gyulekezetId) return reply.code(404).send({ error: "Nem található" });
      const rec = await prisma.giftRecipient.findMany({ where: { occasionId: q.occasionId }, select: { personId: true } });
      for (const r of rec) kijelolt.add(r.personId);
    }

    const sorok = szuroGyerekek(
      persons.map((p) => gyerekSor(p, ev, datum, kijelolt.has(p.id))),
      { maxEletkor: q.maxEletkor, nemKonfirmalt: q.nemKonfirmalt === "true", konfirmalt: q.konfirmalt === "true" }
    );

    return { ev, datum: dayString(new Date(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()))), gyerekek: sorok };
  });

  // Az alkalomra kijelölt összes gyerek (a szűrőtől függetlenül) - a nyomtatáshoz / áttekintéshez.
  app.get("/api/gift-occasions/:id/recipients", async (req, reply) => {
    const { id } = req.params as { id: string };
    const o = await loadOccasion(id);
    if (!o) return reply.code(404).send({ error: "Nem található" });
    if (!(await canAccessGyulekezet(req.currentUser!, o.gyulekezetId))) return reply.code(403).send({ error: "Nincs jogosultság" });
    const rec = await prisma.giftRecipient.findMany({ where: { occasionId: id }, select: { person: { select: personSelect } } });
    const datum = new Date(o.datum.getUTCFullYear(), o.datum.getUTCMonth(), o.datum.getUTCDate());
    const sorok = rec
      .map((r) => gyerekSor(r.person as GyerekForras, o.datum.getUTCFullYear(), datum, true))
      .sort((a, b) => a.nev.localeCompare(b.nev, "hu"));
    return { occasion: { id: o.id, nev: o.nev, datum: dayString(o.datum) }, gyerekek: sorok };
  });

  // Kijelölés / visszavonás egy vagy több gyereknél.
  app.put("/api/gift-occasions/:id/recipients", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ personIds: z.array(z.string()).min(1).max(500), kap: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const o = await loadOccasion(id);
    if (!o) return reply.code(404).send({ error: "Nem található" });
    if (!canEditGyulekezet(req.currentUser!, o.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });

    const ids = [...new Set(parsed.data.personIds)];
    const people = await prisma.person.findMany({ where: { id: { in: ids }, gyulekezetId: o.gyulekezetId, elhunyt: false }, select: { id: true } });
    const ervenyes = new Set(people.map((p) => p.id));
    const letezo = await prisma.giftRecipient.findMany({ where: { occasionId: id, personId: { in: ids } }, select: { id: true, personId: true } });
    const letezoMap = new Map(letezo.map((r) => [r.personId, r.id]));

    let valtozott = 0;
    for (const pid of ids) {
      if (!ervenyes.has(pid)) continue;
      const rid = letezoMap.get(pid);
      if (parsed.data.kap && !rid) {
        await prisma.giftRecipient.create({ data: { occasionId: id, personId: pid, gyulekezetId: o.gyulekezetId } });
        valtozott++;
      } else if (!parsed.data.kap && rid) {
        await prisma.giftRecipient.delete({ where: { id: rid } });
        valtozott++;
      }
    }
    const kijelolt = await prisma.giftRecipient.count({ where: { occasionId: id } });
    return { valtozott, kijelolt };
  });
}
