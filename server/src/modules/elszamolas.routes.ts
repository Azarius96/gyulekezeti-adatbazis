import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma, TORLOTTEKKEL } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { gyulHozzaferes, isoNap, napDatum, napSzoveg, nulSzuro, nullaz } from "../lib/gyulHozzaferes.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { baniba, ervenyesKonyvelesiNap } from "./konyvelesCalc.js";
import { ELSZAMOLAS_MAX_LEJ, osszesito } from "./elszamolasCalc.js";

/**
 * ELSZÁMOLÁS (Decont de cheltuieli) - az Elszamolas_2027.xlsx megfelelője: gyülekezetenként, évente számozott elszámolások
 * (név, dátum, az elszámolás jellege, kapott előleg) és az elszámolt tételek (irat száma, fajtája, kelte, kiállítója, magyarázat,
 * összeg). A különbözet (kifizetni / visszafizetni) a számítás szerint adódik (ld. elszamolasCalc.ts).
 *
 * TÖRLÉS HELYETT SZTORNÓ az elszámolásnál (a sorszám megmarad); a tételsorok szerkeszthetők és törölhetők, a törölt sor PUHA
 * törléssel (deletedAt) a papírkosárba kerül és onnan visszaállítható (az audit naplóban is megmarad). A listák, az összegek és a
 * nyomtatványok csak az érvényes (nem törölt) sorokat látják; az új sor sorszáma a törölteket is figyelembe veszi, ezért egy
 * visszaállított sor az eredeti helyére kerül vissza és a számozás nem ütközik. A sztornózott elszámolás sorai nem módosíthatók. Az utólagos pótlás a dátumtól
 * független: új tétel bármikor felvihető, a sorszámot a felvitel sorrendje adja.
 */

/** Az elszámolás tételeinek betöltése: a papírkosárba tett (puhán törölt) sorok nem tartoznak bele (a beágyazott include-ot a Prisma-kiterjesztés nem szűri). */
const TETELEK = { where: { deletedAt: null } } as const;

interface TetelSor {
  id: string; elszamolasId: string; sor: number; iratSzam: string | null; irat: string | null; iratDatum: Date | null;
  kiallito: string | null; magyarazat: string | null; osszeg: unknown;
}
interface Fej {
  id: string; gyulekezetId: string; ev: number; sorszam: number; datum: Date; nev: string; jelleg: string | null;
  elolegOsszeg: unknown; megjegyzes: string | null; sztorno: boolean; sztornoOk: string | null; tetelek: TetelSor[];
}

const tetelDto = (t: TetelSor) => ({
  id: t.id, sor: t.sor, iratSzam: t.iratSzam, irat: t.irat, iratDatum: t.iratDatum ? napSzoveg(t.iratDatum) : null,
  kiallito: t.kiallito, magyarazat: t.magyarazat, osszeg: baniba(t.osszeg) / 100,
});

function dto(e: Fej) {
  const tetelek = [...e.tetelek].sort((a, b) => a.sor - b.sor);
  const o = osszesito(baniba(e.elolegOsszeg), tetelek.map((t) => baniba(t.osszeg)));
  return {
    id: e.id, ev: e.ev, sorszam: e.sorszam, datum: napSzoveg(e.datum), nev: e.nev, jelleg: e.jelleg,
    elolegOsszeg: o.elolegBani / 100, megjegyzes: e.megjegyzes, sztorno: e.sztorno, sztornoOk: e.sztornoOk,
    tetelek: tetelek.map(tetelDto),
    osszkoltseg: o.osszkoltsegBani / 100,
    kulonbozet: o.kulonbozetBani / 100,
    irany: o.irany,
  };
}

const lejMezo = z
  .number()
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "legfeljebb két tizedes")
  .refine((n) => Math.abs(n) <= ELSZAMOLAS_MAX_LEJ, "túl nagy összeg");
const tetelMezok = {
  iratSzam: z.string().trim().max(60).nullish(),
  irat: z.string().trim().max(60).nullish(),
  iratDatum: z.union([z.string().regex(isoNap), z.literal("")]).nullish(),
  kiallito: z.string().trim().max(200).nullish(),
  magyarazat: z.string().trim().max(500).nullish(),
  osszeg: lejMezo,
};
const fejMezok = {
  datum: z.string().regex(isoNap),
  nev: z.string().trim().min(1).max(200),
  jelleg: z.string().trim().max(300).nullish(),
  elolegOsszeg: lejMezo.refine((n) => n >= 0, "az előleg nem lehet negatív"),
  megjegyzes: z.string().trim().max(500).nullish(),
};

function parseHiba(err: z.ZodError): string {
  const mezo = String(err.issues[0]?.path[0] ?? "");
  const szoveg: Record<string, string> = {
    datum: "Az elszámolás dátuma kötelező (ÉÉÉÉ-HH-NN)",
    nev: "A név kitöltése kötelező",
    elolegOsszeg: "A kapott előleg legyen nemnegatív szám, legfeljebb két tizedessel és legfeljebb 99 999 999,99 lej",
    osszeg: "Az összeg kötelező, legfeljebb két tizedessel és legfeljebb 99 999 999,99 lej",
    iratDatum: "Az irat dátuma érvénytelen (ÉÉÉÉ-HH-NN)",
  };
  return szoveg[mezo] ?? "Hibás adatok";
}

const gyulEv = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100) });
const tetelAdat = (d: z.infer<z.ZodObject<typeof tetelMezok>>) => ({
  iratSzam: nullaz(d.iratSzam), irat: nullaz(d.irat), iratDatum: nullaz(d.iratDatum) ? napDatum(d.iratDatum!) : null,
  kiallito: nullaz(d.kiallito), magyarazat: nullaz(d.magyarazat), osszeg: baniba(d.osszeg) / 100,
});

export async function elszamolasRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  nulSzuro(app);

  app.get("/api/elszamolas", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const sorok = (await prisma.elszamolas.findMany({ where: { gyulekezetId, ev }, orderBy: { sorszam: "asc" }, include: { tetelek: TETELEK } })) as unknown as Fej[];
    const evek = await prisma.elszamolas.groupBy({ by: ["ev"], where: { gyulekezetId }, orderBy: { ev: "desc" } });
    return { ev, evek: evek.map((e) => e.ev), elszamolasok: sorok.map(dto), kovetkezo: sorok.reduce((m, s) => Math.max(m, s.sorszam), 0) + 1 };
  });

  app.post("/api/elszamolas", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), ...fejMezok, elolegOsszeg: fejMezok.elolegOsszeg.default(0) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const d = parsed.data;
    if (!(await gyulHozzaferes(req, reply, d.gyulekezetId, true))) return;
    if (!ervenyesKonyvelesiNap(d.datum)) return reply.code(400).send({ error: "Érvénytelen dátum (2000 és 2100 között)" });
    const ev = Number(d.datum.slice(0, 4));
    for (let kiserlet = 0; kiserlet < 3; kiserlet++) {
      try {
        const e = await sorbanAllit(`elszamolas:${d.gyulekezetId}:${ev}`, () =>
          prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`elszamolas:${d.gyulekezetId}:${ev}`}))::text`;
            const max = await tx.elszamolas.aggregate({ where: { gyulekezetId: d.gyulekezetId, ev }, _max: { sorszam: true } });
            return tx.elszamolas.create({
              data: {
                gyulekezetId: d.gyulekezetId, ev, sorszam: (max._max.sorszam ?? 0) + 1, datum: napDatum(d.datum), nev: d.nev,
                jelleg: nullaz(d.jelleg), elolegOsszeg: baniba(d.elolegOsszeg) / 100, megjegyzes: nullaz(d.megjegyzes),
              },
              include: { tetelek: TETELEK },
            });
          }, SOROS_TRANZAKCIO),
        );
        return { elszamolas: dto(e as unknown as Fej) };
      } catch (err) {
        if ((err as { code?: string }).code === "P2002" && kiserlet < 2) continue;
        throw err;
      }
    }
    return reply.code(409).send({ error: "A felvitel párhuzamos mentés miatt nem sikerült, próbáld újra" });
  });

  app.patch("/api/elszamolas/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ...fejMezok }).partial().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const regi = (await prisma.elszamolas.findUnique({ where: { id }, include: { tetelek: TETELEK } })) as unknown as Fej | null;
    if (!regi) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, regi.gyulekezetId, true))) return;
    if (regi.sztorno) return reply.code(409).send({ error: "A sztornózott elszámolás nem módosítható; előbb állítsd vissza" });
    const d = parsed.data;
    if (d.datum !== undefined) {
      if (!ervenyesKonyvelesiNap(d.datum)) return reply.code(400).send({ error: "Érvénytelen dátum" });
      if (Number(d.datum.slice(0, 4)) !== regi.ev) return reply.code(400).send({ error: `A dátum a(z) ${regi.ev}. évre essen (az évszám a sorszám része)` });
    }
    const data: Record<string, unknown> = {};
    if (d.datum !== undefined) data.datum = napDatum(d.datum);
    if (d.nev !== undefined) data.nev = d.nev;
    if (d.jelleg !== undefined) data.jelleg = nullaz(d.jelleg);
    if (d.elolegOsszeg !== undefined) data.elolegOsszeg = baniba(d.elolegOsszeg) / 100;
    if (d.megjegyzes !== undefined) data.megjegyzes = nullaz(d.megjegyzes);
    const e = await prisma.elszamolas.update({ where: { id }, data, include: { tetelek: TETELEK } });
    return { elszamolas: dto(e as unknown as Fej) };
  });

  app.post("/api/elszamolas/:id/tetelek", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ...tetelMezok }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const e = (await prisma.elszamolas.findUnique({ where: { id } })) as unknown as Fej | null;
    if (!e) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, e.gyulekezetId, true))) return;
    if (e.sztorno) return reply.code(409).send({ error: "A sztornózott elszámolásba nem vihető fel tétel" });
    const d = parsed.data;
    if (d.osszeg <= 0) return reply.code(400).send({ error: "Az összeg legyen nullánál nagyobb" });
    if (nullaz(d.iratDatum) && !ervenyesKonyvelesiNap(d.iratDatum!)) return reply.code(400).send({ error: "Az irat dátuma érvénytelen" });
    await sorbanAllit(`elszamolas-tetel:${id}`, () =>
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`elszamolas-tetel:${id}`}))::text`;
        const max = await tx.elszamolasTetel.aggregate({ where: { elszamolasId: id, ...TORLOTTEKKEL }, _max: { sor: true } });
        await tx.elszamolasTetel.create({ data: { elszamolasId: id, gyulekezetId: e.gyulekezetId, sor: (max._max.sor ?? 0) + 1, ...tetelAdat(d) } });
      }, SOROS_TRANZAKCIO),
    );
    const frissitett = await prisma.elszamolas.findUnique({ where: { id }, include: { tetelek: TETELEK } });
    return { elszamolas: dto(frissitett as unknown as Fej) };
  });

  app.patch("/api/elszamolas/tetelek/:tid", async (req, reply) => {
    const { tid } = req.params as { tid: string };
    const parsed = z.object({ ...tetelMezok }).partial().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const t = await prisma.elszamolasTetel.findUnique({ where: { id: tid }, include: { elszamolas: true } });
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, t.gyulekezetId, true))) return;
    if (t.elszamolas.sztorno) return reply.code(409).send({ error: "A sztornózott elszámolás nem módosítható" });
    const d = parsed.data;
    if (d.osszeg !== undefined && d.osszeg <= 0) return reply.code(400).send({ error: "Az összeg legyen nullánál nagyobb" });
    if (d.iratDatum && !ervenyesKonyvelesiNap(d.iratDatum)) return reply.code(400).send({ error: "Az irat dátuma érvénytelen" });
    const data: Record<string, unknown> = {};
    if (d.iratSzam !== undefined) data.iratSzam = nullaz(d.iratSzam);
    if (d.irat !== undefined) data.irat = nullaz(d.irat);
    if (d.iratDatum !== undefined) data.iratDatum = nullaz(d.iratDatum) ? napDatum(d.iratDatum!) : null;
    if (d.kiallito !== undefined) data.kiallito = nullaz(d.kiallito);
    if (d.magyarazat !== undefined) data.magyarazat = nullaz(d.magyarazat);
    if (d.osszeg !== undefined) data.osszeg = baniba(d.osszeg) / 100;
    await prisma.elszamolasTetel.update({ where: { id: tid }, data });
    const frissitett = await prisma.elszamolas.findUnique({ where: { id: t.elszamolasId }, include: { tetelek: TETELEK } });
    return { elszamolas: dto(frissitett as unknown as Fej) };
  });

  app.delete("/api/elszamolas/tetelek/:tid", async (req, reply) => {
    const { tid } = req.params as { tid: string };
    const t = await prisma.elszamolasTetel.findUnique({ where: { id: tid }, include: { elszamolas: true } });
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, t.gyulekezetId, true))) return;
    if (t.elszamolas.sztorno) return reply.code(409).send({ error: "A sztornózott elszámolás nem módosítható" });
    // puha törlés: a sor a papírkosárba kerül (valódi törlés helyett), az összegek és a nyomtatványok nem számolják
    await prisma.elszamolasTetel.update({ where: { id: tid }, data: { deletedAt: new Date() } });
    const frissitett = await prisma.elszamolas.findUnique({ where: { id: t.elszamolasId }, include: { tetelek: TETELEK } });
    return { elszamolas: dto(frissitett as unknown as Fej) };
  });

  app.post("/api/elszamolas/:id/sztorno", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ok: z.string().trim().min(3).max(300) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Add meg a sztornó okát (legalább 3 karakter)" });
    const e = (await prisma.elszamolas.findUnique({ where: { id } })) as unknown as Fej | null;
    if (!e) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, e.gyulekezetId, true))) return;
    if (e.sztorno) return reply.code(409).send({ error: "Az elszámolás már sztornózva van" });
    await prisma.elszamolas.update({ where: { id }, data: { sztorno: true, sztornoOk: parsed.data.ok } });
    return { ok: true };
  });

  app.post("/api/elszamolas/:id/sztorno-vissza", async (req, reply) => {
    const { id } = req.params as { id: string };
    const e = (await prisma.elszamolas.findUnique({ where: { id } })) as unknown as Fej | null;
    if (!e) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, e.gyulekezetId, true))) return;
    if (!e.sztorno) return reply.code(409).send({ error: "Az elszámolás nincs sztornózva" });
    await prisma.elszamolas.update({ where: { id }, data: { sztorno: false, sztornoOk: null } });
    return { ok: true };
  });
}
