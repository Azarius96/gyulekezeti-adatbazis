import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { gyulHozzaferes, isoNap, napDatum, napSzoveg, nulSzuro, nullaz } from "../lib/gyulHozzaferes.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { baniba } from "./konyvelesCalc.js";
import { kovetkezoSorszam, utalvanyDto, utalvanyHiba, type UtalvanySor, type UtalvanyTipus } from "./utalvanyCalc.js";

/**
 * KIFIZETÉSI UTALVÁNY / BEVÉTELI ELISMERVÉNY (Dispoziţie de plată / încasare către casierie) - a Dispozitie de plata_2027.xlsx
 * megfelelője: gyülekezetenként, évente és típusonként (kifizetés / bevételezés) külön számozva.
 *
 * TÖRLÉS HELYETT SZTORNÓ: a sorszám már papírra kerülhetett, ezért a tétel nem törölhető (nincs DELETE végpont), csak
 * indoklással sztornózható; a sorszám megmarad. A tétel a dátumától függetlenül, utólag is pótolható (a sorszámot a felvitel
 * sorrendje adja); minden változás az audit naplóba kerül. Párhuzamos felvitelnél tanácsadó zár és egyedi kulcs védi a számozást.
 */

interface Sor {
  id: string; gyulekezetId: string; ev: number; tipus: UtalvanyTipus; sorszam: number; datum: Date; nev: string | null;
  tisztseg: string | null; osszeg: unknown; cel: string | null; okmanyTipus: string | null; okmanySzeria: string | null;
  okmanySzam: string | null; megjegyzes: string | null; sztorno: boolean; sztornoOk: string | null;
}

const dto = (t: Sor) =>
  utalvanyDto({
    id: t.id, ev: t.ev, tipus: t.tipus, sorszam: t.sorszam, datum: napSzoveg(t.datum), nev: t.nev, tisztseg: t.tisztseg,
    osszeg: Number(t.osszeg), cel: t.cel, okmanyTipus: t.okmanyTipus, okmanySzeria: t.okmanySzeria, okmanySzam: t.okmanySzam,
    megjegyzes: t.megjegyzes, sztorno: t.sztorno, sztornoOk: t.sztornoOk,
  });

const lejMezo = z.number().refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "legfeljebb két tizedes");
const mezok = {
  datum: z.string().regex(isoNap),
  nev: z.string().trim().max(200).nullish(),
  tisztseg: z.string().trim().max(200).nullish(),
  osszeg: lejMezo,
  cel: z.string().trim().max(500).nullish(),
  okmanyTipus: z.string().trim().max(30).nullish(),
  okmanySzeria: z.string().trim().max(30).nullish(),
  okmanySzam: z.string().trim().max(60).nullish(),
  megjegyzes: z.string().trim().max(500).nullish(),
};

function parseHiba(err: z.ZodError): string {
  const mezo = String(err.issues[0]?.path[0] ?? "");
  const szoveg: Record<string, string> = {
    datum: "A dátum kötelező (ÉÉÉÉ-HH-NN)",
    osszeg: "Az összeg kötelező, legfeljebb két tizedessel",
    tipus: "A típus Kifizetés vagy Bevételezés lehet",
  };
  return szoveg[mezo] ?? "Hibás adatok";
}

const gyulEv = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100) });

export async function utalvanyRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  nulSzuro(app);

  app.get("/api/utalvany", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const sorok = (await prisma.utalvany.findMany({ where: { gyulekezetId, ev }, orderBy: [{ tipus: "asc" }, { sorszam: "asc" }] })) as unknown as Sor[];
    const evek = await prisma.utalvany.groupBy({ by: ["ev"], where: { gyulekezetId }, orderBy: { ev: "desc" } });
    const kovetkezo = (tipus: UtalvanyTipus) => kovetkezoSorszam(sorok.filter((s) => s.tipus === tipus).map((s) => s.sorszam));
    return {
      ev,
      evek: evek.map((e) => e.ev),
      tetelek: sorok.map(dto),
      kovetkezo: { KIFIZETES: kovetkezo("KIFIZETES"), BEVETELEZES: kovetkezo("BEVETELEZES") },
    };
  });

  app.post("/api/utalvany", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), tipus: z.enum(["KIFIZETES", "BEVETELEZES"]), ...mezok }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const d = parsed.data;
    if (!(await gyulHozzaferes(req, reply, d.gyulekezetId, true))) return;
    const ev = Number(d.datum.slice(0, 4));
    const hiba = utalvanyHiba({ tipus: d.tipus, datum: d.datum, ev, osszegBani: baniba(d.osszeg) });
    if (hiba) return reply.code(400).send({ error: hiba });

    for (let kiserlet = 0; kiserlet < 3; kiserlet++) {
      try {
        const t = await sorbanAllit(`utalvany:${d.gyulekezetId}:${ev}:${d.tipus}`, () =>
          prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`utalvany:${d.gyulekezetId}:${ev}:${d.tipus}`}))::text`;
            const sorszamok = (await tx.utalvany.findMany({ where: { gyulekezetId: d.gyulekezetId, ev, tipus: d.tipus }, select: { sorszam: true } })).map((s) => s.sorszam);
            return tx.utalvany.create({
              data: {
                gyulekezetId: d.gyulekezetId, ev, tipus: d.tipus, sorszam: kovetkezoSorszam(sorszamok), datum: napDatum(d.datum),
                nev: nullaz(d.nev), tisztseg: nullaz(d.tisztseg), osszeg: baniba(d.osszeg) / 100, cel: nullaz(d.cel),
                // a személyazonosító adatok csak kifizetésnél értelmesek
                okmanyTipus: d.tipus === "KIFIZETES" ? nullaz(d.okmanyTipus) : null,
                okmanySzeria: d.tipus === "KIFIZETES" ? nullaz(d.okmanySzeria) : null,
                okmanySzam: d.tipus === "KIFIZETES" ? nullaz(d.okmanySzam) : null,
                megjegyzes: nullaz(d.megjegyzes),
              },
            });
          }, SOROS_TRANZAKCIO),
        );
        return { tetel: dto(t as unknown as Sor) };
      } catch (err) {
        if ((err as { code?: string }).code === "P2002" && kiserlet < 2) continue;
        throw err;
      }
    }
    return reply.code(409).send({ error: "A felvitel párhuzamos mentés miatt nem sikerült, próbáld újra" });
  });

  /** Módosítás: a típus és az év (tehát a sorszám) nem változik, a dátum az évben maradjon. */
  app.patch("/api/utalvany/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ...mezok }).partial().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const regi = (await prisma.utalvany.findUnique({ where: { id } })) as unknown as Sor | null;
    if (!regi) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, regi.gyulekezetId, true))) return;
    if (regi.sztorno) return reply.code(409).send({ error: "A sztornózott tétel nem módosítható; előbb állítsd vissza" });
    const d = parsed.data;
    const hiba = utalvanyHiba({
      tipus: regi.tipus,
      datum: d.datum ?? napSzoveg(regi.datum),
      ev: regi.ev,
      osszegBani: d.osszeg !== undefined ? baniba(d.osszeg) : baniba(regi.osszeg),
    });
    if (hiba) return reply.code(400).send({ error: hiba });
    const data: Record<string, unknown> = {};
    if (d.datum !== undefined) data.datum = napDatum(d.datum);
    if (d.nev !== undefined) data.nev = nullaz(d.nev);
    if (d.tisztseg !== undefined) data.tisztseg = nullaz(d.tisztseg);
    if (d.osszeg !== undefined) data.osszeg = baniba(d.osszeg) / 100;
    if (d.cel !== undefined) data.cel = nullaz(d.cel);
    if (regi.tipus === "KIFIZETES") {
      if (d.okmanyTipus !== undefined) data.okmanyTipus = nullaz(d.okmanyTipus);
      if (d.okmanySzeria !== undefined) data.okmanySzeria = nullaz(d.okmanySzeria);
      if (d.okmanySzam !== undefined) data.okmanySzam = nullaz(d.okmanySzam);
    }
    if (d.megjegyzes !== undefined) data.megjegyzes = nullaz(d.megjegyzes);
    const t = await prisma.utalvany.update({ where: { id }, data });
    return { tetel: dto(t as unknown as Sor) };
  });

  app.post("/api/utalvany/:id/sztorno", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ok: z.string().trim().min(3).max(300) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Add meg a sztornó okát (legalább 3 karakter)" });
    const t = (await prisma.utalvany.findUnique({ where: { id } })) as unknown as Sor | null;
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, t.gyulekezetId, true))) return;
    if (t.sztorno) return reply.code(409).send({ error: "A tétel már sztornózva van" });
    await prisma.utalvany.update({ where: { id }, data: { sztorno: true, sztornoOk: parsed.data.ok } });
    return { ok: true };
  });

  app.post("/api/utalvany/:id/sztorno-vissza", async (req, reply) => {
    const { id } = req.params as { id: string };
    const t = (await prisma.utalvany.findUnique({ where: { id } })) as unknown as Sor | null;
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, t.gyulekezetId, true))) return;
    if (!t.sztorno) return reply.code(409).send({ error: "A tétel nincs sztornózva" });
    await prisma.utalvany.update({ where: { id }, data: { sztorno: false, sztornoOk: null } });
    return { ok: true };
  });
}

export type { UtalvanySor };
