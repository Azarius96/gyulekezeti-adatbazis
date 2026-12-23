import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { gyulHozzaferes, napSzoveg } from "../lib/gyulHozzaferes.js";
import { csoportositUtolso, egyediSzovegek, javaslatKulcs as k, keresztnevNemek } from "./javaslatCalc.js";

/**
 * A gyors adatfelvitel javaslatai (GET /api/javaslatok): a gyülekezet korábbi bejegyzései és a tagok neve. Csak olvas;
 * mivel csak a felvitelhez kell és személyes adatot ad, a gyülekezet SZERKESZTÉSI jogosultsága szükséges hozzá.
 */

/** Ennyi legutóbbi bejegyzésből készülnek a javaslatok. */
const ELOZMENY = 3000;
const legutobbi = [{ datum: "desc" as const }, { createdAt: "desc" as const }];

async function tagNevek(gyulekezetId: string): Promise<string[]> {
  // (a törölt és a kiköltözött tagokat a prisma-réteg alapból kihagyja)
  const tagok = await prisma.person.findMany({
    where: { gyulekezetId, elhunyt: false },
    select: { vezeteknev: true, keresztnev: true },
    orderBy: [{ vezeteknev: "asc" }, { keresztnev: "asc" }],
  });
  return egyediSzovegek(tagok.map((p) => `${p.vezeteknev} ${p.keresztnev}`), 10_000);
}

const TERULETEK = {
  async konyveles(gyulekezetId: string) {
    // az átvezetés és a befizetésekből keletkezett (összevont nevű) sorok nem javaslat-források
    const sorok = await prisma.konyvelesiTetel.findMany({
      where: { gyulekezetId, nyugtaId: null, tetelKod: { not: null } },
      select: { nev: true, irany: true, tetelKod: true, iratTipus: true, magyarazat: true, megjegyzes: true, osszeg: true, datum: true },
      orderBy: legutobbi,
      take: ELOZMENY,
    });
    const elozmeny = sorok.map((s) => ({ ...s, osszeg: Number(s.osszeg), datum: napSzoveg(s.datum) }));
    return {
      tagok: await tagNevek(gyulekezetId),
      partnerek: csoportositUtolso(elozmeny, (s) => (k(s.nev) ? `${s.irany}|${k(s.nev)}` : "")),
      megjegyzesek: csoportositUtolso(elozmeny, (s) => (k(s.megjegyzes) ? `${s.irany}|${k(s.megjegyzes)}` : "")).slice(0, 300),
      kodok: csoportositUtolso(elozmeny.map((s) => ({ irany: s.irany, tetelKod: s.tetelKod })), (s) => `${s.irany}|${s.tetelKod}`),
    };
  },

  async utalvany(gyulekezetId: string) {
    const sorok = await prisma.utalvany.findMany({
      where: { gyulekezetId, sztorno: false },
      select: { tipus: true, nev: true, tisztseg: true, cel: true, okmanyTipus: true, okmanySzeria: true, okmanySzam: true },
      orderBy: legutobbi,
      take: ELOZMENY,
    });
    return {
      tagok: await tagNevek(gyulekezetId),
      partnerek: csoportositUtolso(sorok, (s) => (k(s.nev) ? `${s.tipus}|${k(s.nev)}` : "")),
      celok: csoportositUtolso(sorok.map((s) => ({ tipus: s.tipus, cel: s.cel })), (s) => (k(s.cel) ? `${s.tipus}|${k(s.cel)}` : "")).slice(0, 300),
      tisztsegek: egyediSzovegek(sorok.map((s) => s.tisztseg), 100),
    };
  },

  async elszamolas(gyulekezetId: string) {
    const fejek = await prisma.elszamolas.findMany({
      where: { gyulekezetId, sztorno: false },
      select: { nev: true, jelleg: true },
      orderBy: legutobbi,
      take: ELOZMENY,
    });
    const tetelek = await prisma.elszamolasTetel.findMany({
      where: { gyulekezetId },
      select: { irat: true, kiallito: true, magyarazat: true },
      orderBy: { createdAt: "desc" },
      take: ELOZMENY,
    });
    return {
      tagok: await tagNevek(gyulekezetId),
      nevek: csoportositUtolso(fejek, (s) => k(s.nev)),
      jellegek: egyediSzovegek(fejek.map((s) => s.jelleg), 100),
      kiallitok: csoportositUtolso(tetelek, (s) => k(s.kiallito)),
      magyarazatok: egyediSzovegek(tetelek.map((s) => s.magyarazat), 300),
    };
  },

  async iktato(gyulekezetId: string) {
    const sorok = await prisma.iktatoTetel.findMany({
      where: { gyulekezetId, sztorno: false },
      select: { cim: true, targy: true, iratgyujto: true, hivatkozas: true },
      orderBy: [{ ev: "desc" }, { sor: "desc" }],
      take: ELOZMENY,
    });
    return {
      tagok: await tagNevek(gyulekezetId),
      cimek: csoportositUtolso(sorok.map((s) => ({ cim: s.cim, iratgyujto: s.iratgyujto })), (s) => k(s.cim)),
      targyak: csoportositUtolso(sorok.map((s) => ({ targy: s.targy, iratgyujto: s.iratgyujto })), (s) => k(s.targy)).slice(0, 500),
    };
  },

  async raktar(gyulekezetId: string) {
    const sorok = await prisma.raktarBizonylat.findMany({
      where: { gyulekezetId, sztorno: false },
      select: { irany: true, partner: true, megjegyzes: true },
      orderBy: legutobbi,
      take: ELOZMENY,
    });
    return {
      tagok: await tagNevek(gyulekezetId),
      partnerek: csoportositUtolso(sorok, (s) => (k(s.partner) ? `${s.irany}|${k(s.partner)}` : "")),
      megjegyzesek: egyediSzovegek(sorok.map((s) => s.megjegyzes), 200),
    };
  },

  async leltar(gyulekezetId: string) {
    const sorok = await prisma.leltarTargy.findMany({
      where: { gyulekezetId },
      select: { megnevezes: true, csoport: true, mertekEgyseg: true, hely: true, beszerzesModja: true },
      orderBy: { createdAt: "desc" },
      take: ELOZMENY,
    });
    return {
      megnevezesek: csoportositUtolso(sorok, (s) => k(s.megnevezes)),
      helyek: egyediSzovegek(sorok.map((s) => s.hely), 200),
      egysegek: egyediSzovegek(sorok.map((s) => s.mertekEgyseg), 50),
      modok: egyediSzovegek(sorok.map((s) => s.beszerzesModja), 50),
    };
  },

  async szemely(gyulekezetId: string) {
    const tagok = await prisma.person.findMany({
      where: { gyulekezetId },
      select: { vezeteknev: true, keresztnev: true, nem: true, szuletesiHely: true, vallas: true, foglalkozas: true },
      orderBy: { createdAt: "desc" },
    });
    // a családnevek és az értékek gyakoriság szerint (a leggyakoribb elöl)
    const gyakori = (ertekek: (string | null)[]) =>
      csoportositUtolso(ertekek.map((v) => ({ v: v ?? "" })), (s) => k(s.v))
        .sort((a, b) => b.db - a.db)
        .map((s) => s.v.trim())
        .slice(0, 1000);
    return {
      vezeteknevek: gyakori(tagok.map((p) => p.vezeteknev)),
      keresztnevek: keresztnevNemek(tagok),
      szuletesiHelyek: gyakori(tagok.map((p) => p.szuletesiHely)),
      vallasok: gyakori(tagok.map((p) => p.vallas)),
      foglalkozasok: gyakori(tagok.map((p) => p.foglalkozas)),
    };
  },
};

export async function javaslatRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/api/javaslatok", async (req, reply) => {
    const parsed = z
      .object({ gyulekezetId: z.string().min(1), terulet: z.enum(["konyveles", "utalvany", "elszamolas", "iktato", "raktar", "leltar", "szemely"]) })
      .safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, terulet } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, true))) return;
    return TERULETEK[terulet](gyulekezetId);
  });
}
