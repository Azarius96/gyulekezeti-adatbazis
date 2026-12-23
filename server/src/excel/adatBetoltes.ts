/** A munkafüzetekhez szükséges adatok betöltése egy gyülekezetre. (A puha törölt sorokat a prisma-kiterjesztés szűri.) */
import { prisma, TORLOTTEKKEL } from "../lib/prisma.js";
import { nyitoEgyenlegek } from "../modules/konyveles.routes.js";
import { suggestSigners } from "../modules/valasztok.routes.js";
import type { ElszamolasAdat, GyulekezetAdat, IktatoAdat, KonyvelesAdat, LeltarTargyAdat, RaktarAdat, UtalvanyAdat } from "./adatTipusok.js";

const nap = (d: Date) => d.toISOString().slice(0, 10);
const napVagyNull = (d: Date | null) => (d ? nap(d) : null);
const szam = (d: { toString(): string } | null | undefined) => (d === null || d === undefined ? 0 : Number(d.toString()));

/** "Cricăui Református Egyházközség" -> "Cricăui" (a hivatalos nyomtatvány így kéri). */
export const rovidNev = (nev: string) => nev.replace(/\s+(Református\s+)?(Egyházközség|Egyházmegye)\s*$/i, "").replace(/\s+Református\s*$/i, "").trim();
export const roRovidNev = (nevRo: string) => nevRo.replace(/^\s*Parohia\s+(Reformat[ăa]\s+)?/i, "").trim();

export async function gyulekezetAdat(gyulekezetId: string): Promise<GyulekezetAdat> {
  const gy = await prisma.gyulekezet.findUnique({ where: { id: gyulekezetId }, include: { egyhazmegye: true } });
  if (!gy) throw new Error("A gyülekezet nem található");
  const alairok = await suggestSigners(gyulekezetId);
  return {
    nev: gy.nev,
    rovid: rovidNev(gy.nev),
    roRovid: roRovidNev(gy.nevRo ?? gy.telepulesRo ?? rovidNev(gy.nev)),
    egyhazmegyeRovid: gy.egyhazmegye ? rovidNev(gy.egyhazmegye.nev) : "",
    lelkeszNev: alairok.lelkeszNev,
    gondnokNev: alairok.gondnokNev,
    fogondnok: alairok.fogondnok,
  };
}

export async function konyvelesAdat(gyulekezetId: string, ev: number): Promise<KonyvelesAdat> {
  const szamlak = await prisma.penzSzamla.findMany({ where: { gyulekezetId }, orderBy: { kod: "asc" } });
  const { kezdo } = await nyitoEgyenlegek(gyulekezetId, ev, szamlak.map((s) => s.id));
  const tetelek = await prisma.konyvelesiTetel.findMany({ where: { gyulekezetId, ev }, orderBy: [{ datum: "asc" }, { sor: "asc" }, { createdAt: "asc" }] });
  const koltsegvetes = await prisma.koltsegvetesSor.findMany({ where: { gyulekezetId, ev } });
  const jovahagyasok = await prisma.koltsegvetesJovahagyas.findMany({ where: { gyulekezetId, ev } });
  const kezi = await prisma.szamadasKezi.findMany({ where: { gyulekezetId, ev } });
  // a kassza az első sor: a gyülekezetben még nem volt kassza -> üres kasszalap
  return {
    szamlak: szamlak.map((s) => ({ id: s.id, kod: s.kod, nev: s.nev, bankNev: s.bankNev, iban: s.iban, valuta: s.valuta, kezdo: (kezdo[s.id] ?? 0) / 100 })),
    tetelek: tetelek.map((t) => ({
      szamlaId: t.szamlaId, datum: nap(t.datum), irany: t.irany, osszeg: szam(t.osszeg), tetelKod: t.tetelKod, partnerSzamlaId: t.partnerSzamlaId,
      iratszam: t.iratszam, iratTipus: t.iratTipus, nev: t.nev, megjegyzes: t.megjegyzes, magyarazat: t.magyarazat,
    })),
    koltsegvetes: koltsegvetes.map((s) => ({ verzio: s.verzio, tetelKod: s.tetelKod, osszeg: szam(s.osszeg) })),
    jovahagyasok: jovahagyasok.map((a) => ({ tipus: a.tipus, gyulesDatuma: napVagyNull(a.gyulesDatuma), hatarozatSzam: a.hatarozatSzam, iktatoszam: a.iktatoszam })),
    kezi: kezi.map((s) => ({ sor: s.sor, osszeg: szam(s.osszeg) })),
  };
}

export async function iktatoAdat(gyulekezetId: string, ev: number): Promise<IktatoAdat[]> {
  const sorok = await prisma.iktatoTetel.findMany({ where: { gyulekezetId, ev: { lte: ev } }, orderBy: [{ ev: "asc" }, { sor: "asc" }] });
  return sorok.map((t) => ({ ...t, datum: nap(t.datum), kuldoKelte: napVagyNull(t.kuldoKelte), elintezesDatuma: napVagyNull(t.elintezesDatuma) }));
}

export async function utalvanyAdat(gyulekezetId: string, ev: number): Promise<UtalvanyAdat[]> {
  const sorok = await prisma.utalvany.findMany({ where: { gyulekezetId, ev }, orderBy: [{ datum: "asc" }, { sorszam: "asc" }] });
  return sorok.map((u) => ({ ...u, datum: nap(u.datum), osszeg: szam(u.osszeg) }));
}

export async function elszamolasAdat(gyulekezetId: string, ev: number): Promise<ElszamolasAdat[]> {
  const sorok = await prisma.elszamolas.findMany({
    where: { gyulekezetId, ev },
    orderBy: { sorszam: "asc" },
    include: { tetelek: { where: { deletedAt: null }, orderBy: { sor: "asc" } } },
  });
  return sorok.map((e) => ({
    sorszam: e.sorszam, datum: nap(e.datum), nev: e.nev, jelleg: e.jelleg, elolegOsszeg: szam(e.elolegOsszeg), sztorno: e.sztorno,
    tetelek: e.tetelek.map((t) => ({ iratSzam: t.iratSzam, irat: t.irat, iratDatum: napVagyNull(t.iratDatum), kiallito: t.kiallito, magyarazat: t.magyarazat, osszeg: szam(t.osszeg) })),
  }));
}

export async function raktarAdat(gyulekezetId: string, ev: number): Promise<RaktarAdat> {
  const bizonylatok = await prisma.raktarBizonylat.findMany({
    where: { gyulekezetId, ev: { lte: ev } },
    orderBy: [{ ev: "asc" }, { sorszam: "asc" }],
    include: { sorok: { where: { deletedAt: null }, orderBy: { sor: "asc" } } },
  });
  const hasznalt = new Set(bizonylatok.flatMap((b) => b.sorok.map((s) => s.cikkId)));
  // a törölt, de mozgásban szereplő cikk is kell a készletlapra
  const cikkek = (await prisma.raktarCikk.findMany({ where: { gyulekezetId, ...TORLOTTEKKEL }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }))
    .filter((c) => !c.deletedAt || hasznalt.has(c.id));
  return {
    cikkek: cikkek.map((c) => ({ id: c.id, nev: c.nev, megjegyzes: c.megjegyzes, mertekEgyseg: c.mertekEgyseg, egysegar: szam(c.egysegar) })),
    bizonylatok: bizonylatok.map((b) => ({
      ev: b.ev, irany: b.irany, sorszam: b.sorszam, datum: nap(b.datum), partner: b.partner, megjegyzes: b.megjegyzes, sztorno: b.sztorno,
      sorok: b.sorok.map((s) => ({ cikkId: s.cikkId, mennyiseg: szam(s.mennyiseg), megjegyzes: s.megjegyzes })),
    })),
  };
}

export async function leltarAdat(gyulekezetId: string): Promise<LeltarTargyAdat[]> {
  const sorok = await prisma.leltarTargy.findMany({
    where: { gyulekezetId },
    orderBy: { leltariSzam: "asc" },
    include: { selejtezesek: { orderBy: [{ hatarozatDatuma: "asc" }, { createdAt: "asc" }] } },
  });
  return sorok.map((t) => ({
    leltariSzam: t.leltariSzam, csoport: t.csoport, megnevezes: t.megnevezes, leiras: t.leiras, mertekEgyseg: t.mertekEgyseg,
    mennyiseg: szam(t.mennyiseg), egysegErtek: szam(t.egysegErtek), beszerzesDatuma: napVagyNull(t.beszerzesDatuma),
    beszerzesModja: t.beszerzesModja, hely: t.hely, megjegyzes: t.megjegyzes, vedett: t.vedett,
    selejtezesek: t.selejtezesek.map((s) => ({ mennyiseg: szam(s.mennyiseg), hatarozatSzam: s.hatarozatSzam, hatarozatDatuma: nap(s.hatarozatDatuma), ok: s.ok, sztorno: s.sztorno })),
  }));
}

/** Azok az évek, amelyekre a gyülekezetnek pénzügyi / nyilvántartási adata van. */
export async function adatEvek(gyulekezetId: string): Promise<number[]> {
  const evek = new Set<number>();
  const gyujt = (l: { ev: number }[]) => l.forEach((x) => evek.add(x.ev));
  const where = { gyulekezetId };
  gyujt(await prisma.konyvelesiTetel.findMany({ where, select: { ev: true }, distinct: ["ev"] }));
  gyujt(await prisma.koltsegvetesSor.findMany({ where, select: { ev: true }, distinct: ["ev"] }));
  gyujt(await prisma.iktatoTetel.findMany({ where, select: { ev: true }, distinct: ["ev"] }));
  gyujt(await prisma.utalvany.findMany({ where, select: { ev: true }, distinct: ["ev"] }));
  gyujt(await prisma.elszamolas.findMany({ where, select: { ev: true }, distinct: ["ev"] }));
  gyujt(await prisma.raktarBizonylat.findMany({ where, select: { ev: true }, distinct: ["ev"] }));
  return [...evek].sort((a, b) => a - b);
}
