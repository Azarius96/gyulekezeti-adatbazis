import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { canAccessGyulekezet, canEditGyulekezet } from "../auth/scope.js";
import { befizetesModosit, befizetesRogzit, befizetesTetel, befizetesTorol, nyugtaInfo, nyugtaSzamok, nyugtaTranzakcio, type Tx } from "./nyugtaKonyveles.js";
import { munkamenetVagyUj, nyugtaMezok } from "./nyugta.routes.js";
import { ajandekAllapotValtozas, dayString, gyerekSor, haztartasSorrend, localDay, szuroGyerekek, type AjandekAllapot, type GyerekForras } from "./gifts.js";

/**
 * ADOMÁNYOK ÉS AJÁNDÉKOK - gyerekeknek szóló ajándékok kijelölése.
 * Egy "alkalomhoz" (pl. Karácsony 2026) jelöljük meg, melyik gyerek kap ajándékot. A szűrő alapértelmezése: az
 * alkalom napján 15 évnél fiatalabb, még nem konfirmált gyerekek; a dátum, a korhatár és a konfirmáltság állítható.
 */

const isoDay = /^\d{4}-\d{2}-\d{2}$/;

const recipientSelect = { igenyelt: true, fizetett: true, fizetettOsszeg: true } as const;

type AllapotRow = { igenyelt: boolean; fizetett: boolean; fizetettOsszeg: unknown };
const allapot = (r: AllapotRow): AjandekAllapot => ({ igenyelt: r.igenyelt, fizetett: r.fizetett, fizetettOsszeg: r.fizetettOsszeg === null ? null : Number(r.fizetettOsszeg) });

/** Az alkalom összesítője: hány gyerek van kijelölve, hányan igényeltek, hányan fizettek, mennyi folyt be. */
function osszesito(rec: AllapotRow[]) {
  return {
    kijelolt: rec.length,
    igenyelt: rec.filter((r) => r.igenyelt).length,
    fizetett: rec.filter((r) => r.fizetett).length,
    befolyt: rec.reduce((sum, r) => sum + (r.fizetett ? Number(r.fizetettOsszeg ?? 0) : 0), 0),
  };
}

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
      include: { recipients: { select: { igenyelt: true, fizetett: true, fizetettOsszeg: true } } },
    });
    return rows.map((o) => ({ id: o.id, nev: o.nev, datum: dayString(o.datum), onresz: Number(o.onresz), ...osszesito(o.recipients) }));
  });

  // Egy személy kapott ajándékai (alkalmanként, a legfrissebb elöl): a személy adatlapján az Adomány résznél jelenik meg.
  app.get("/api/persons/:id/gifts", async (req, reply) => {
    const { id } = req.params as { id: string };
    const person = await prisma.person.findUnique({ where: { id }, select: { gyulekezetId: true } });
    if (!person) return reply.code(404).send({ error: "Nem található" });
    if (!(await canAccessGyulekezet(req.currentUser!, person.gyulekezetId))) return reply.code(403).send({ error: "Nincs jogosultság" });
    const rows = await prisma.giftRecipient.findMany({
      where: { personId: id },
      select: { id: true, ...recipientSelect, occasion: { select: { id: true, nev: true, datum: true, onresz: true } } },
    });
    const szamok = await nyugtaSzamok("AJANDEK", rows.map((r) => r.id));
    return rows
      .map((r) => ({
        nyugta: szamok.get(r.id) ?? null,
        occasionId: r.occasion.id,
        nev: r.occasion.nev,
        datum: dayString(r.occasion.datum),
        ev: r.occasion.datum.getUTCFullYear(),
        onresz: Number(r.occasion.onresz),
        ...allapot(r),
      }))
      .sort((x, y) => y.datum.localeCompare(x.datum));
  });

  const occasionBody = z.object({ nev: z.string().trim().min(1).max(120), datum: z.string().regex(isoDay), onresz: z.number().min(0).max(1_000_000) });

  app.post("/api/gift-occasions", async (req, reply) => {
    const parsed = occasionBody.extend({ gyulekezetId: z.string() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    if (!canEditGyulekezet(req.currentUser!, parsed.data.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    const o = await prisma.giftOccasion.create({
      data: { gyulekezetId: parsed.data.gyulekezetId, nev: parsed.data.nev, datum: new Date(`${parsed.data.datum}T00:00:00.000Z`), onresz: parsed.data.onresz },
    });
    return { id: o.id, nev: o.nev, datum: dayString(o.datum), onresz: Number(o.onresz), ...osszesito([]) };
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
        ...(parsed.data.onresz !== undefined ? { onresz: parsed.data.onresz } : {}),
      },
    });
    return { id: u.id, nev: u.nev, datum: dayString(u.datum), onresz: Number(u.onresz) };
  });

  app.delete("/api/gift-occasions/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const o = await loadOccasion(id);
    if (!o) return reply.code(404).send({ error: "Nem található" });
    if (!canEditGyulekezet(req.currentUser!, o.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    // A jelölések egyenként törlődnek, hogy az audit naplóban is nyomuk maradjon.
    await nyugtaTranzakcio(o.gyulekezetId, async (tx) => {
      const rec = await tx.giftRecipient.findMany({ where: { occasionId: id }, select: { id: true } });
      for (const r of rec) {
        await befizetesTorol(tx, "AJANDEK", r.id);
        await tx.giftRecipient.delete({ where: { id: r.id } });
      }
      await tx.giftOccasion.delete({ where: { id } });
    });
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
        konfirmaltIs: z.enum(["true", "false"]).optional(),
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

    const kijelolt = new Map<string, AjandekAllapot>();
    if (q.occasionId) {
      const occ = await loadOccasion(q.occasionId);
      if (!occ || occ.gyulekezetId !== q.gyulekezetId) return reply.code(404).send({ error: "Nem található" });
      const rec = await prisma.giftRecipient.findMany({ where: { occasionId: q.occasionId }, select: { personId: true, ...recipientSelect } });
      for (const r of rec) kijelolt.set(r.personId, allapot(r));
    }

    const sorok = szuroGyerekek(
      persons.map((p) => gyerekSor(p, ev, datum, kijelolt.has(p.id), kijelolt.get(p.id))),
      { maxEletkor: q.maxEletkor, konfirmaltIs: q.konfirmaltIs === "true" }
    );

    return { ev, datum: dayString(new Date(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()))), gyerekek: [...sorok].sort(haztartasSorrend) };
  });

  // Az alkalomra kijelölt összes gyerek (a szűrőtől függetlenül) - a nyomtatáshoz / áttekintéshez.
  app.get("/api/gift-occasions/:id/recipients", async (req, reply) => {
    const { id } = req.params as { id: string };
    const o = await loadOccasion(id);
    if (!o) return reply.code(404).send({ error: "Nem található" });
    if (!(await canAccessGyulekezet(req.currentUser!, o.gyulekezetId))) return reply.code(403).send({ error: "Nincs jogosultság" });
    const rec = await prisma.giftRecipient.findMany({ where: { occasionId: id }, select: { ...recipientSelect, person: { select: personSelect } } });
    const datum = new Date(o.datum.getUTCFullYear(), o.datum.getUTCMonth(), o.datum.getUTCDate());
    const sorok = rec
      .map((r) => gyerekSor(r.person as GyerekForras, o.datum.getUTCFullYear(), datum, true, allapot(r)))
      .sort(haztartasSorrend);
    return { occasion: { id: o.id, nev: o.nev, datum: dayString(o.datum), onresz: Number(o.onresz), ...osszesito(rec) }, gyerekek: sorok };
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
        await nyugtaTranzakcio(o.gyulekezetId, async (tx) => {
          await befizetesTorol(tx, "AJANDEK", rid);
          await tx.giftRecipient.delete({ where: { id: rid } });
        });
        valtozott++;
      }
    }
    const rec = await prisma.giftRecipient.findMany({ where: { occasionId: id }, select: recipientSelect });
    return { valtozott, ...osszesito(rec) };
  });

  // Egy kijelölt gyerek ajándék-állapota: igényelt / fizetett / a fizetett összeg.
  app.patch("/api/gift-occasions/:id/recipients/:personId", async (req, reply) => {
    const { id, personId } = req.params as { id: string; personId: string };
    const parsed = z
      .object({ igenyelt: z.boolean().optional(), fizetett: z.boolean().optional(), fizetettOsszeg: z.number().min(0).max(1_000_000).nullable().optional(), ...nyugtaMezok })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const o = await loadOccasion(id);
    if (!o) return reply.code(404).send({ error: "Nem található" });
    if (!canEditGyulekezet(req.currentUser!, o.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    const talalt = await prisma.giftRecipient.findUnique({ where: { occasionId_personId: { occasionId: id, personId } }, select: { id: true } });
    if (!talalt) return reply.code(404).send({ error: "A gyerek nincs kijelölve erre az alkalomra" });
    const konyvelt = await befizetesTetel("AJANDEK", talalt.id);
    if (konyvelt && !canEditGyulekezet(req.currentUser!, konyvelt.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    // az állapot és a könyvelés egy tranzakcióban; a régi állapot is a zár alatt olvasva (két párhuzamos mentés ne könyveljen kétszer)
    const { uj, rogzites } = await nyugtaTranzakcio(o.gyulekezetId, async (tx) => {
      const r = (await tx.giftRecipient.findUnique({
        where: { id: talalt.id },
        select: { id: true, ...recipientSelect, person: { select: { vezeteknev: true, keresztnev: true } } },
      }))!;
      const uj = ajandekAllapotValtozas(allapot(r), parsed.data, Number(o.onresz));
      await tx.giftRecipient.update({ where: { id: r.id }, data: { igenyelt: uj.igenyelt, fizetett: uj.fizetett, fizetettOsszeg: uj.fizetettOsszeg } });
      const fizetve = (a: AjandekAllapot) => (a.fizetett ? a.fizetettOsszeg ?? 0 : 0);
      let rogzites = null;
      if (await befizetesTetel("AJANDEK", r.id, tx)) {
        if (fizetve(uj) > 0) await befizetesModosit(tx, "AJANDEK", r.id, { osszeg: fizetve(uj) });
        else await befizetesTorol(tx, "AJANDEK", r.id);
      } else if (fizetve(allapot(r)) <= 0 && fizetve(uj) > 0) {
        // csak a most befizetett önrész könyvelődik; a régebben fizetettre jelölt összeg javítása nem
        rogzites = await befizetesRogzit(tx, {
          gyulekezetId: o.gyulekezetId, tipus: "AJANDEK", hivatkozasId: r.id, osszeg: fizetve(uj), datum: new Date(),
          nev: `${r.person.vezeteknev} ${r.person.keresztnev}`, leiras: o.nev, munkamenet: munkamenetVagyUj(parsed.data.munkamenet),
          nyugtaszam: parsed.data.nyugtaszam, szamlaId: parsed.data.szamlaId, konyvelendo: parsed.data.konyvelendo,
        });
      }
      return { uj, rogzites };
    });
    const rec = await prisma.giftRecipient.findMany({ where: { occasionId: id }, select: recipientSelect });
    return {
      allapot: uj,
      osszesito: osszesito(rec),
      hivatkozas: { tipus: "AJANDEK", id: talalt.id },
      gyulekezetId: o.gyulekezetId,
      szamozas: rogzites?.szamozas ?? !!(await prisma.nyugtaSzamozas.findUnique({ where: { gyulekezetId: o.gyulekezetId } })),
      ellenorzes: rogzites?.ellenorzes ?? null,
      nyugta: rogzites?.nyugta ?? (konyvelt?.nyugtaId ? await nyugtaInfo(prisma as unknown as Tx, konyvelt.nyugtaId) : null),
    };
  });
}
