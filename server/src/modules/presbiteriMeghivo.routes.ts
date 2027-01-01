import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { canAccessGyulekezet, canEditGyulekezet } from "../auth/scope.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { ervenyesNap } from "./iktatoCalc.js";
import { ujIktatoTetel } from "./iktato.routes.js";
import { alairoGondnok } from "./valasztok.routes.js";
import { meghivoTargy, presbiterLista } from "./presbiteriMeghivoCalc.js";

/**
 * PRESBITERI MEGHÍVÓ. A létrehozás egy lépésben iktatja is az iratot (kimenő, „a” levelezés iratgyűjtő): a meghívó száma az
 * iktatószám. A módosítás nem ad új számot, csak az iktatótétel tárgyát igazítja a gyűlés napjához; törlés helyett az
 * iktatókönyvben sztornózható.
 */

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const napDatum = (s: string) => new Date(`${s}T00:00:00.000Z`);
const nap = (d: Date) => d.toISOString().slice(0, 10);
const szoveg = (max: number) => z.string().trim().max(max);

const tartalomSema = z.object({
  egyuttIds: z.array(z.string().max(40)).max(10).default([]),
  hivatal: szoveg(200).min(1, "A hivatal megnevezése kötelező"),
  bevezeto: szoveg(1000).min(1, "A meghívó szövege kötelező"),
  napirend: z.array(szoveg(300).min(1)).min(1, "Legalább egy napirendi pont kell").max(40),
  felhivas: szoveg(300),
  megjegyzes: szoveg(500),
  keltHely: szoveg(100),
  csoportok: z
    .array(z.object({ nev: szoveg(100), tagok: z.array(z.object({ nev: szoveg(120).min(1), mandatum: szoveg(30), uj: z.boolean() })).max(80) }))
    .max(10),
  lelkeszNev: szoveg(120),
  gondnokNev: szoveg(120),
  gondnokCim: z.enum(["gondnok", "főgondnok"]),
});

const torzsSema = z.object({
  gyulekezetId: z.string().min(1),
  kelt: isoDay,
  gyulesNap: isoDay,
  ido: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Az időpont óó:pp alakú legyen"),
  tartalom: tartalomSema,
});

async function hozzaferes(req: FastifyRequest, reply: FastifyReply, gyulekezetId: string, szerkeszt: boolean, tovabbiak: string[] = []): Promise<boolean> {
  const user = req.currentUser!;
  for (const id of [gyulekezetId, ...tovabbiak]) {
    if (!(await canAccessGyulekezet(user, id))) {
      reply.code(403).send({ error: "Nincs jogosultság" });
      return false;
    }
  }
  if (szerkeszt && !canEditGyulekezet(user, gyulekezetId)) {
    reply.code(403).send({ error: "Ehhez a gyülekezethez nincs szerkesztési jogosultság" });
    return false;
  }
  return true;
}

const elsoHiba = (e: z.ZodError) => {
  const uzenet = e.issues[0]?.message;
  return uzenet && !/^(Required|Invalid|Expected|String must|Array must)/.test(uzenet) ? uzenet : "Hibás adatok";
};

const datumHiba = (kelt: string, gyulesNap: string) =>
  !ervenyesNap(kelt) || !ervenyesNap(gyulesNap) ? "Érvénytelen dátum" : gyulesNap < kelt ? "A gyűlés napja nem lehet korábbi a keltezésnél" : null;

type Meghivo = Prisma.PresbiteriMeghivoGetPayload<{ include: { iktatoTetel: true } }>;

const dto = (m: Meghivo) => ({
  id: m.id,
  gyulekezetId: m.gyulekezetId,
  ev: m.iktatoTetel.ev,
  szam: m.iktatoTetel.szam,
  kelt: nap(m.iktatoTetel.datum),
  sztorno: m.iktatoTetel.sztorno,
  gyulesNap: nap(m.gyulesNap),
  ido: m.ido,
  tartalom: JSON.parse(m.tartalom) as z.infer<typeof tartalomSema>,
});

export async function presbiteriMeghivoRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  app.addHook("preHandler", async (req, reply) => {
    if (req.body && typeof req.body === "object" && JSON.stringify(req.body).includes("\\u0000")) {
      return reply.code(400).send({ error: "Érvénytelen karakter a megadott adatok között" });
    }
  });

  app.get("/api/presbiteri-meghivo", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1) }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId } = parsed.data;
    if (!(await hozzaferes(req, reply, gyulekezetId, false))) return;
    const sorok = await prisma.presbiteriMeghivo.findMany({
      where: { gyulekezetId },
      include: { iktatoTetel: true },
      orderBy: [{ gyulesNap: "desc" }, { createdAt: "desc" }],
    });
    return sorok.map(dto);
  });

  /** Az új meghívó előtöltéséhez: a presbiterek (gyülekezetenként), az aláírók és az előző napirend. */
  app.get("/api/presbiteri-meghivo/adatok", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), egyutt: z.string().max(500).default(""), gyulesNap: isoDay }).safeParse(req.query);
    if (!parsed.success || !ervenyesNap(parsed.data.gyulesNap)) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, gyulesNap } = parsed.data;
    const egyutt = parsed.data.egyutt.split(",").filter((id) => id && id !== gyulekezetId).slice(0, 10);
    if (!(await hozzaferes(req, reply, gyulekezetId, false, egyutt))) return;
    const ids = [gyulekezetId, ...egyutt];
    const [gyulekezetek, tisztsegek, lelkesz, gondnok, elozo] = await Promise.all([
      prisma.gyulekezet.findMany({ where: { id: { in: ids } }, select: { id: true, nev: true } }),
      prisma.position.findMany({
        where: { gyulekezetId: { in: ids }, tisztseg: { in: ["PRESBITER", "POTPRESBITER"] }, vege: null, person: { elhunyt: false, deletedAt: null } },
        include: { person: { select: { vezeteknev: true, keresztnev: true } } },
      }),
      prisma.userRole.findFirst({ where: { gyulekezetId, szerepKor: "LELKESZ" }, include: { user: { select: { nev: true } } } }),
      alairoGondnok(gyulekezetId),
      prisma.presbiteriMeghivo.findFirst({ where: { gyulekezetId, iktatoTetel: { sztorno: false } }, orderBy: [{ gyulesNap: "desc" }, { createdAt: "desc" }] }),
    ]);
    const csoportok = ids.flatMap((id) => {
      const gy = gyulekezetek.find((g) => g.id === id);
      return gy ? [{ gyulekezetId: id, nev: gy.nev, tagok: presbiterLista(tisztsegek.filter((t) => t.gyulekezetId === id), napDatum(gyulesNap)) }] : [];
    });
    return {
      csoportok,
      lelkeszNev: lelkesz?.user.nev ?? "",
      ...gondnok,
      elozoNapirend: elozo ? (JSON.parse(elozo.tartalom) as z.infer<typeof tartalomSema>).napirend : null,
    };
  });

  app.get("/api/presbiteri-meghivo/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const m = await prisma.presbiteriMeghivo.findUnique({ where: { id }, include: { iktatoTetel: true } });
    if (!m) return reply.code(404).send({ error: "Nem található" });
    if (!(await hozzaferes(req, reply, m.gyulekezetId, false))) return;
    return dto(m);
  });

  app.post("/api/presbiteri-meghivo", async (req, reply) => {
    const parsed = torzsSema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: elsoHiba(parsed.error) });
    const d = parsed.data;
    if (!(await hozzaferes(req, reply, d.gyulekezetId, true, d.tartalom.egyuttIds))) return;
    const hiba = datumHiba(d.kelt, d.gyulesNap);
    if (hiba) return reply.code(400).send({ error: hiba });

    const ev = Number(d.kelt.slice(0, 4));
    for (let kiserlet = 0; kiserlet < 3; kiserlet++) {
      try {
        // ugyanaz a sor, mint az iktatóé: a szám és az „erre a napra már van meghívó” ellenőrzés egy zár alatt dől el
        const eredmeny = await sorbanAllit(`iktato:${d.gyulekezetId}:${ev}`, () => prisma.$transaction(async (tx) => {
          const meglevo = await tx.presbiteriMeghivo.findFirst({
            where: { gyulekezetId: d.gyulekezetId, gyulesNap: napDatum(d.gyulesNap), iktatoTetel: { sztorno: false } },
            include: { iktatoTetel: true },
          });
          if (meglevo) {
            return { hiba: `Erre a napra már készült meghívó (${meglevo.iktatoTetel.szam}/${meglevo.iktatoTetel.ev}); azt nyisd meg és módosítsd.` };
          }
          const iktatott = await ujIktatoTetel(tx as unknown as Prisma.TransactionClient, {
            gyulekezetId: d.gyulekezetId,
            datum: d.kelt,
            irany: "KULDOTT",
            valaszE: false,
            cim: "Presbitérium",
            targy: meghivoTargy(d.gyulesNap),
            iratgyujto: "a",
            lapok: 1,
          });
          if ("hiba" in iktatott) return { hiba: iktatott.hiba };
          const m = await tx.presbiteriMeghivo.create({
            data: { gyulekezetId: d.gyulekezetId, iktatoTetelId: iktatott.t.id, gyulesNap: napDatum(d.gyulesNap), ido: d.ido, tartalom: JSON.stringify(d.tartalom) },
            include: { iktatoTetel: true },
          });
          return { meghivo: dto(m) };
        }, SOROS_TRANZAKCIO));
        if ("hiba" in eredmeny) return reply.code(409).send({ error: eredmeny.hiba });
        return eredmeny.meghivo;
      } catch (err) {
        if ((err as { code?: string }).code === "P2002" && kiserlet < 2) continue;
        throw err;
      }
    }
    return reply.code(409).send({ error: "Az iktatás párhuzamos felvitel miatt nem sikerült, próbáld újra" });
  });

  app.put("/api/presbiteri-meghivo/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = torzsSema.pick({ gyulesNap: true, ido: true, tartalom: true }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: elsoHiba(parsed.error) });
    const regi = await prisma.presbiteriMeghivo.findUnique({ where: { id }, include: { iktatoTetel: true } });
    if (!regi) return reply.code(404).send({ error: "Nem található" });
    const d = parsed.data;
    if (!(await hozzaferes(req, reply, regi.gyulekezetId, true, d.tartalom.egyuttIds))) return;
    if (regi.iktatoTetel.sztorno) return reply.code(409).send({ error: "A meghívó iktatótétele sztornózva van, ezért nem módosítható" });
    const hiba = datumHiba(nap(regi.iktatoTetel.datum), d.gyulesNap);
    if (hiba) return reply.code(400).send({ error: hiba });
    const m = await prisma.$transaction(async (tx) => {
      if (nap(regi.gyulesNap) !== d.gyulesNap) {
        await tx.iktatoTetel.update({ where: { id: regi.iktatoTetelId }, data: { targy: meghivoTargy(d.gyulesNap) } });
      }
      return tx.presbiteriMeghivo.update({
        where: { id },
        data: { gyulesNap: napDatum(d.gyulesNap), ido: d.ido, tartalom: JSON.stringify(d.tartalom) },
        include: { iktatoTetel: true },
      });
    });
    return dto(m);
  });
}
