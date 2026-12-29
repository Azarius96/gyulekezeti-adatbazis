/**
 * LELTÁR ÉS ANYAGRAKTÁR nyomtatási rendje: mit mikor kell nyomtatni, és ebből mi vár még nyomtatásra.
 * Csak típusokat és tiszta függvényeket használ (a szerver tesztjei is futtatják).
 *
 * Források: "Egyházi adminisztráció az EREK-ben" (6/1. és 6/7. iratgyűjtő, X. Leltárak), a pénzügyi vizsgálat
 * iratjegyzéke (Leltár) és a könyvelési segédlet súgója (Anyagraktárkönyv).
 */
import { fnv, type Jel } from "../konyveles/nyomtatasiRend";
import type { Targy, Hatarozat } from "./common";
import type { Bizonylat } from "../raktar/common";

export type LeltarFajta =
  | "raktarbizonylat" | "selejtezes" | "eszkozlap"
  | "leltariv" | "leltarjkv" | "leltar" | "reginventar" | "toroltlista" | "leltarcsv" | "anyagraktar" | "raktarleltar";

export type Resz = "leltar" | "raktar";

export interface LeltarRendSor {
  fajta: LeltarFajta;
  resz: Resz;
  /** "azonnal": a művelet után; "evvege": decemberben, az évi leltározáskor. */
  mikor: "azonnal" | "evvege";
  cim: string;
  leiras: string;
}

export const LELTAR_REND: LeltarRendSor[] = [
  { fajta: "raktarbizonylat", resz: "raktar", mikor: "azonnal", cim: "Bevételezési bizonylat / kiadási utalvány", leiras: "Minden bevételezés és kiadás után, két példányban: az egyik az igazoló irat mellé (vagy az átvevőnek), a másik a 6/7. iratgyűjtőbe." },
  { fajta: "anyagraktar", resz: "raktar", mikor: "evvege", cim: "Anyagraktárkönyv lapjai", leiras: "Évente minden anyag lapja (a nyugtatömböké is), a 6/7. iratgyűjtőben lefűzve." },
  { fajta: "raktarleltar", resz: "raktar", mikor: "evvege", cim: "Anyagraktár leltárív", leiras: "Az év végi készlet, a leltározó bizottság aláírásával." },
  { fajta: "selejtezes", resz: "leltar", mikor: "azonnal", cim: "Selejtezési jegyzőkönyv", leiras: "Minden presbiteri határozattal törölt tárgyról; a 6/1. iratgyűjtőbe." },
  { fajta: "eszkozlap", resz: "leltar", mikor: "azonnal", cim: "Alapeszköz nyilvántartási lap", leiras: "Új alapeszköz (2500 lejtől) felvételekor; a 6/3. iratgyűjtőbe." },
  { fajta: "leltariv", resz: "leltar", mikor: "evvege", cim: "Leltárív", leiras: "Az évi leltározáshoz, a bizottság aláírásával." },
  { fajta: "leltarjkv", resz: "leltar", mikor: "evvege", cim: "Leltározási jegyzőkönyv", leiras: "A leltározás eredménye és a selejtezési javaslat; presbiteri határozat tartozik hozzá." },
  { fajta: "leltar", resz: "leltar", mikor: "evvege", cim: "Vagyonleltári jelentés", leiras: "Felterjesztendő az egyházmegyének." },
  { fajta: "reginventar", resz: "leltar", mikor: "evvege", cim: "Registru inventar", leiras: "A leltározott elemek összesítője." },
  { fajta: "toroltlista", resz: "leltar", mikor: "evvege", cim: "Törölt és felvett tárgyak listája", leiras: "Ha az évben került be vagy ki tárgy." },
  { fajta: "leltarcsv", resz: "leltar", mikor: "evvege", cim: "Elektronikus másolat (CSV) mentése", leiras: "A leltár elektronikus példánya, évente elmentve." },
];

export const rendSor = (fajta: LeltarFajta) => LELTAR_REND.find((r) => r.fajta === fajta)!;

/** Az év, amelynek évvégi nyomtatásai most esedékesek: decembertől az idei, addig a tavalyi (2026-tól). */
export function leltarEv(ma: string): number | null {
  const ev = Number(ma.slice(0, 4)) - (ma.slice(5, 7) === "12" ? 0 : 1);
  return ev >= 2026 ? ev : null;
}

export interface LeltarTeendo {
  fajta: LeltarFajta;
  jel: Jel;
  cim: string;
  /** A nyomtatandó elem azonosítója (bizonylat, határozat, tárgy). */
  id: string | null;
  ev: number;
  modosult: boolean;
}

export const bizonylatJel = (b: Pick<Bizonylat, "id" | "datum" | "partner" | "sorok">): Jel => ({
  fajta: "raktarbizonylat",
  kulcs: b.id,
  allapot: fnv([b.datum, b.partner ?? "", ...b.sorok.map((s) => `${s.cikkId}:${s.mennyiseg}:${s.egysegar}`)].join("|")),
});

export const hatarozatJel = (h: Pick<Hatarozat, "kulcs" | "sorok">): Jel => ({
  fajta: "selejtezes",
  kulcs: h.kulcs,
  allapot: fnv(h.sorok.map((s) => `${s.targy.id}:${s.selejtezes.mennyiseg}`).sort().join("|")),
});

export const eszkozJel = (t: Pick<Targy, "id" | "megnevezes" | "egysegErtek" | "mennyiseg">): Jel => ({
  fajta: "eszkozlap",
  kulcs: t.id,
  allapot: fnv(`${t.megnevezes}|${t.egysegErtek}|${t.mennyiseg}`),
});

export const evesJel = (fajta: LeltarFajta, ev: number): Jel => ({ fajta, kulcs: String(ev), allapot: null });

export interface LeltarBemenet {
  resz: Resz;
  jelek: Jel[];
  /** Mai nap (ÉÉÉÉ-HH-NN). */
  ma: string;
  /** A bevezetés napja: a régebbi keltű bizonylatok és határozatok nem kérnek nyomtatást. */
  bevezetve: string;
  targyak?: Targy[];
  hatarozatok?: Hatarozat[];
  bizonylatok?: Bizonylat[];
  /** Az anyagraktárban nyilvántartott anyagok száma. */
  cikkDb?: number;
}

/** A még ki nem nyomtatott lapok: előbb az azonnaliak (legrégebbi elöl), utánuk az évvégiek. */
export function leltarTeendok(b: LeltarBemenet): LeltarTeendo[] {
  const jelek = new Map(b.jelek.map((j) => [`${j.fajta}|${j.kulcs}`, j]));
  const ki: LeltarTeendo[] = [];
  const hozzaad = (jel: Jel, cim: string, id: string | null, ev: number) => {
    const regi = jelek.get(`${jel.fajta}|${jel.kulcs}`);
    if (regi && (regi.allapot === null || jel.allapot === null || regi.allapot === jel.allapot)) return;
    ki.push({ fajta: jel.fajta as LeltarFajta, jel, cim, id, ev, modosult: !!regi });
  };

  if (b.resz === "raktar") {
    for (const x of [...(b.bizonylatok ?? [])].sort((a, c) => a.datum.localeCompare(c.datum))) {
      if (x.sztorno || x.datum < b.bevezetve) continue;
      hozzaad(bizonylatJel(x), `${x.irany === "BEVETEL" ? "Bevételezési bizonylat" : "Kiadási utalvány"} ${x.irat}`, x.id, x.ev);
    }
  } else {
    for (const h of [...(b.hatarozatok ?? [])].reverse()) {
      if (h.datum >= b.bevezetve) hozzaad(hatarozatJel(h), `Selejtezési jegyzőkönyv · ${h.szam}. határozat`, h.kulcs, Number(h.datum.slice(0, 4)));
    }
    for (const t of b.targyak ?? []) {
      if (t.csoport === "KIS_ERTEKU" || t.egysegErtek < 2500 || t.maradek <= 0 || !t.beszerzesDatuma || t.beszerzesDatuma < b.bevezetve) continue;
      hozzaad(eszkozJel(t), `Nyilvántartási lap · ${t.leltariSzam}. ${t.megnevezes}`, t.id, Number(t.beszerzesDatuma.slice(0, 4)));
    }
  }

  const ev = leltarEv(b.ma);
  const vanAdat = b.resz === "raktar" ? (b.cikkDb ?? 0) > 0 : (b.targyak?.length ?? 0) > 0;
  if (ev !== null && vanAdat) {
    const evben = (d: string | null) => !!d && d.startsWith(`${ev}-`);
    const volt = (b.targyak ?? []).some((t) => evben(t.beszerzesDatuma) || t.selejtezesek.some((s) => !s.sztorno && evben(s.hatarozatDatuma)));
    for (const r of LELTAR_REND) {
      if (r.resz !== b.resz || r.mikor !== "evvege" || (r.fajta === "toroltlista" && !volt)) continue;
      hozzaad(evesJel(r.fajta, ev), r.cim, null, ev);
    }
  }
  return ki;
}
