import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";

/** A számadás hivatalos táblájának egy sora (a szerver adja: GET /api/konyveles/tabla). */
export interface TablaSor {
  sor: number;
  kod: string;
  ro: string;
  hu: string;
  tipus: "tetel" | "csoport" | "osszeg" | "szamla" | "kezi";
  egyhazmegyei?: boolean;
}
export interface Tabla {
  sorok: TablaSor[];
  csoportok: Record<string, [number, number]>;
  osszegek: Record<string, number[]>;
  /** Az átvezetések tételszámai: [kód, irány (B = bevétel, K = kiadás), honnan, hova] (a szerver adja, ld. lib/atvezetesKod.ts) */
  /** Az egyházmegye részére fenntartott tételek küszöbei (az egyházmegye típusának ennél nagyobbnak kell lennie). */
  fenntartott?: Record<string, number>;
  fenntartottUzenet?: string;
}

/** A hivatalos fejléc adatai (GET /api/konyveles/fejlec). */
export interface Fejlec {
  gyulekezetNev: string;
  gyulekezetRovid: string;
  gyulekezetNevRo: string | null;
  codFiscal: string | null;
  postaiCim: string | null;
  megyeKod: string | null;
  telepulesHu: string | null;
  telepulesRo: string | null;
  cimRo: string | null;
  cimHu: string | null;
  egyhazmegyeNev: string | null;
  egyhazmegyeRovid: string | null;
  kerulet: string;
  tipus: number;
  tipusIsmert: boolean;
  /** Az egyházmegye részére fenntartott, nem könyvelhető tételek (ismeretlen egyházmegyénél üres). */
  tiltott: string[];
  lelkeszNev: string;
  gondnokNev: string;
  fogondnok: boolean;
}

export interface Szamla {
  id: string;
  kod: string;
  tipus: "KASSZA" | "BANK";
  nev: string;
  bankNev: string | null;
  iban: string | null;
  valuta: string;
  kezdoEgyenleg: number;
  kezdoSzarmaztatott: boolean;
}

export interface Tetel {
  id: string;
  szamlaId: string;
  ev: number;
  datum: string;
  sor: number;
  irany: "BEVETEL" | "KIADAS";
  osszeg: number;
  tetelKod: string | null;
  partnerSzamlaId: string | null;
  parosId: string | null;
  iratszam: string | null;
  iratTipus: string | null;
  nev: string | null;
  megjegyzes: string | null;
  magyarazat: string | null;
  /** Befizetésekből keletkezett sor: a nyugta azonosítója (az összeg, a tétel és a dátum a befizetésnél javítható). */
  nyugtaId?: string | null;
  /** Az évi kiadási sorszám (Kiad. sz.) a számlán - a szerver számolja a kiadások időrendjében; bevételnek és átvezetésnek nincs. */
  kiadSzam?: number | null;
  /** A kiadáshoz tartozó leltári tárgyak száma (a kísérőívre ez kerül). */
  leltariSzamok?: number[];
}

export interface EvAdat {
  ev: number;
  szamlak: Szamla[];
  tetelek: Tetel[];
  /** A befizetésekből keletkezett sorok forrásai, nyugtánként. */
  forrasok?: Record<string, { tipus: string; nev: string; ev: number | null; leiras: string | null; osszeg: number; personId: string | null }[]>;
}

export const atvezetes = (t: Tetel) => t.tetelKod === null && t.partnerSzamlaId !== null;

/** Összeg magyar formában, két tizedessel: 12 345,60 */
/** Ha a számla neve maga a bankszámlaszám, képernyőn csak az eleje és a vége látszik (a gombsorba és a listába így fér be). */
export const szamlaNevRovid = (nev: string) => nev.replace(/\b([A-Z]{2}\d{2})[A-Z0-9]{8,}([A-Z0-9]{4})\b/g, "$1…$2");

export function penz(v: number): string {
  return v.toLocaleString("hu-HU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Begépelt pénzösszeg számmá alakítása: "1234,5", "1 234,50", "1.234,50", "1234.5" is érvényes. Érvénytelen vagy üres szövegre,
 * illetve két tizedesjegynél pontosabb értékre NaN (a hibás beírás ne váljon csendben 0-vá vagy más összeggé).
 */
export function parsePenz(szoveg: string): number {
  let t = szoveg.replace(/[\s\u00a0]/g, "");
  if (t === "") return Number.NaN;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if ((t.match(/\./g) ?? []).length > 1) t = t.replace(/\./g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return Number.NaN;
  return Number(t);
}

/** Pénzösszeg bani-ra kerekítve (lebegőpontos összeadási hiba ellen). */
export const kerek = (v: number) => Math.round(v * 100) / 100;

export function datumHu(iso: string): string {
  const [e, h, n] = iso.split("-");
  return `${e}. ${h}. ${n}.`;
}

export const HONAPOK = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];

/** Egy számla tételei időrendben (dátum, majd a felvitel sorrendje). */
export function szamlaTetelei(tetelek: Tetel[], szamlaId: string): Tetel[] {
  return tetelek.filter((t) => t.szamlaId === szamlaId).sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : a.sor - b.sor));
}

export const elojeles = (t: Pick<Tetel, "irany" | "osszeg">) => (t.irany === "BEVETEL" ? t.osszeg : -t.osszeg);

/**
 * Az első nap, amikor a számla egyenlege negatívba megy (időrendben: dátum, majd a felvitel sorrendje), vagy null.
 * Ugyanazt a sorrendet követi, mint a szerver „Hibák" ellenőrzése, ezért az utólagos (visszadátumozott) tétel hatása
 * mentés előtt megmondható.
 */
export function elsoNegativNap(tetelek: Pick<Tetel, "datum" | "sor" | "irany" | "osszeg">[], kezdo: number): string | null {
  const rendezett = [...tetelek].sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : a.sor - b.sor));
  let futo = kezdo;
  for (const t of rendezett) {
    futo = kerek(futo + elojeles(t));
    if (futo < 0) return t.datum;
  }
  return null;
}

/** A tábla (134 sor) egyszer töltődik be, és minden fül ugyanazt használja. */
let tablaCache: Promise<Tabla> | null = null;
export function useTabla(): Tabla | null {
  const [tabla, setTabla] = useState<Tabla | null>(null);
  useEffect(() => {
    tablaCache ??= api.get<Tabla>("/api/konyveles/tabla");
    tablaCache.then(setTabla).catch(() => {
      tablaCache = null;
    });
  }, []);
  return tabla;
}

/** Egy gyülekezet egy évének számlái és tételei. */
export function useEvAdat(gyulekezetId: string, ev: number) {
  // Az adat mellé a (gyülekezet, év) kulcsot is eltároljuk: évváltáskor / gyülekezetváltáskor a régi év adata nem látszik tovább
  // (különben egy pillanatra a másik év tételei jelennének meg az új év alatt, és a felület azokra építene).
  const [tarolt, setAdat] = useState<{ kulcs: string; adat: EvAdat } | null>(null);
  const [hiba, setHiba] = useState<string | null>(null);
  const [frissites, setFrissites] = useState(0);
  const betolt = useCallback(() => setFrissites((n) => n + 1), []);
  const kulcs = `${gyulekezetId}|${ev}`;
  const adat = tarolt && tarolt.kulcs === kulcs ? tarolt.adat : null;
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    setHiba(null);
    // Az első megnyitáskor a szerver létrehozza a kasszát (a /szamlak végpont), ezért azt is lekérjük.
    api
      .get<unknown>(`/api/konyveles/szamlak?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then(() => api.get<EvAdat>(`/api/konyveles/tetelek?gyulekezetId=${gyulekezetId}&ev=${ev}`))
      .then((a) => aktiv && setAdat({ kulcs, adat: a }))
      .catch((e) => aktiv && setHiba(e instanceof Error ? e.message : "Nem sikerült betölteni a könyvelést"));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, frissites, kulcs]);
  return { adat, hiba, betolt };
}

/** A tételkód szerinti magyar és román név. */
export function tetelNev(tabla: Tabla | null, kod: string | null): { hu: string; ro: string } {
  if (!kod || !tabla) return { hu: "", ro: "" };
  const s = tabla.sorok.find((x) => x.kod === kod);
  return s ? { hu: s.hu, ro: s.ro } : { hu: kod, ro: "" };
}

/** A könyvelhető tételek csoportonként (bevételi 1xx / kiadási 2xx) a választómezőhöz. */
export function tetelCsoportok(tabla: Tabla, irany: "BEVETEL" | "KIADAS", tiltott?: ReadonlySet<string>): { cim: string; tetelek: TablaSor[] }[] {
  const ki: { cim: string; tetelek: TablaSor[] }[] = [];
  for (const g of tabla.sorok.filter((s) => s.tipus === "csoport" && s.kod !== "x")) {
    if ((irany === "BEVETEL") !== g.kod.startsWith("1")) continue;
    const [a, b] = tabla.csoportok[String(g.sor)];
    const tetelek = tabla.sorok.filter((s) => s.sor >= a && s.sor <= b && s.tipus === "tetel" && !tiltott?.has(s.kod));
    if (tetelek.length === 0) continue;
    ki.push({ cim: `${g.kod} – ${g.hu}`, tetelek });
  }
  return ki;
}

/** Egy gyülekezet kiválasztása: a kiválasztott, különben az első elérhető. */
/** Irattípusok a Kartotéka listája szerint. A rövidítés kerül a könyvekbe (ahogy az Excelben is), a teljes név a képernyőre. */
export const IRAT_TIPUSOK = [
  { ertek: "FACT", nev: "Factură" },
  { ertek: "BF", nev: "Bon fiscal" },
  { ertek: "CH", nev: "Chitanță" },
  { ertek: "Stat", nev: "Stat de plată" },
  { ertek: "OP", nev: "Ordin de plată" },
  { ertek: "Altele", nev: "Altele" },
];
/** Bankszámlán a kivonat is irat. */
export const BANKI_IRAT = { ertek: "extras", nev: "Extras de cont" };
export const iratValasztek = (bank: boolean) => (bank ? [BANKI_IRAT, ...IRAT_TIPUSOK] : IRAT_TIPUSOK);
// a korábban (Excelből) rögzített, a listán nem szereplő rövidítések neve
const REGI_IRAT: Record<string, string> = { nyugta: "Chitanță", dp: "Dispoziție de plată", od: "Ordin de deplasare", decont: "Decont" };
export function iratNev(t: string | null | undefined): string {
  const k = (t ?? "").trim().toLowerCase();
  return [BANKI_IRAT, ...IRAT_TIPUSOK].find((x) => x.ertek.toLowerCase() === k)?.nev ?? REGI_IRAT[k] ?? t ?? "";
}
export const NYUGTA_TIPUS = "CH";
export const nyugtaIratTipus = (t: string) => t.trim() === NYUGTA_TIPUS || t.trim() === "Nyugta";
/** A nyugtaszám utáni szám (a záró számjegyek nőnek, a vezető nullák maradnak); számjegy nélkül üres. */
export function szamUtana(s: string): string {
  const m = /^(.*?)(\d+)$/.exec(s.trim());
  return m ? m[1] + (BigInt(m[2]) + 1n).toString().padStart(m[2].length, "0") : "";
}

/**
 * A költségvetés (vagy egy módosítás) összes sora a tételek összegéből: a csoport- és összegsorok a hivatalos képletek szerint
 * (a szerveren ugyanez a számítás fut a számadásnál). `s2`, `s3`: a múlt évi készpénz- és banki pénzmaradvány (2., 3. sor).
 */
export function sorokSzamitasa(tabla: Tabla, tetelErtek: Record<string, number>, s2 = 0, s3 = 0): Record<number, number> {
  const e: Record<number, number> = {};
  for (const s of tabla.sorok) if (s.tipus === "tetel") e[s.sor] = tetelErtek[s.kod] ?? 0;
  e[2] = s2;
  e[3] = s3;
  const csoportSorok = Object.keys(tabla.csoportok).map(Number).sort((a, b) => a - b);
  const osszegSorok = Object.keys(tabla.osszegek).map(Number).sort((a, b) => a - b);
  const osszegez = (lista: number[]) => kerek(lista.reduce((o, x) => o + (e[x] ?? 0), 0));
  // a hivatalos sorrendben: minden összegző sor csak nála kisebb sorszámú sorokra támaszkodik (az 1. sor kivételével)
  for (let sor = 4; sor <= 112; sor++) {
    if (csoportSorok.includes(sor)) {
      const [a, b] = tabla.csoportok[String(sor)];
      const lista: number[] = [];
      for (let i = a; i <= b; i++) lista.push(i);
      e[sor] = osszegez(lista);
    } else if (osszegSorok.includes(sor)) e[sor] = osszegez(tabla.osszegek[String(sor)]);
    if (sor === 99) {
      e[100] = Math.max(kerek(e[41] - e[99]), 0);
      e[101] = Math.max(kerek(e[99] - e[41]), 0);
    }
  }
  e[1] = osszegez(tabla.osszegek["1"]);
  e[113] = kerek(e[1] + (e[52] ?? 0) - (e[112] ?? 0)); // év végi pénztári és banki egyenleg (1 + 52 − 112)
  return e;
}

// ---------------------------------------------------------------------------------------------------------------------
// Átvezetési tételszámok, magyarázat, fejléc
// ---------------------------------------------------------------------------------------------------------------------

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
/** A számlák betűjele sorrendben (ugyanaz, mint a szerveren: lib/atvezetesKod.ts); a "K" a kasszáé. */
const BETUK = [...ABC, ...["A", "B", "C"].flatMap((a) => ABC.map((b) => a + b))].slice(0, 99);
const ketjegyu = (n: number) => String(n).padStart(2, "0");

/** 30x.xx a bevételi, 40x.xx a kiadási oldalon; a pénzt kapó, illetve adó számla a "saját". */
function atvezetesSzam(irany: "BEVETEL" | "KIADAS", sajat: string, masik: string): string | null {
  if (sajat === masik || !BETUK.includes(sajat) || !BETUK.includes(masik)) return null;
  const sorszam = (k: string) => BETUK.indexOf(k) + 1;
  const alap = irany === "BEVETEL" ? 300 : 400;
  if (sajat === "K") return `${alap}.${ketjegyu(sorszam(masik))}`;
  if (masik === "K") return `${alap + sorszam(sajat)}.01`;
  return `${alap + sorszam(sajat)}.${ketjegyu(2 + BETUK.filter((b) => b !== sajat).indexOf(masik))}`;
}

/**
 * Az átvezetés egyik oldalának tételszáma (30x.xx a bevételi, 40x.xx a kiadási oldalon); a két számla betűjeléből levezetve
 * (a Hibak lap 300.xx / 400.xx szimbólumai). Nem átvezetésnél a tétel költségvetési kódja.
 */
export function tetelKodSzimbolum(_tabla: Tabla, t: Tetel, szamlak: Pick<Szamla, "id" | "kod">[]): string {
  if (!atvezetes(t)) return t.tetelKod ?? "";
  const sajat = szamlak.find((s) => s.id === t.szamlaId)?.kod;
  const partner = szamlak.find((s) => s.id === t.partnerSzamlaId)?.kod;
  if (!sajat || !partner) return "átv.";
  return atvezetesSzam(t.irany, sajat, partner) ?? "átv.";
}

/** Az átvezetés román megnevezése (a hivatalos Hibak lap szövege szerint). */
export function atvezetesRo(t: Tetel, szamlak: Pick<Szamla, "id" | "kod">[]): string {
  const sajat = szamlak.find((s) => s.id === t.szamlaId)?.kod ?? "";
  const partner = szamlak.find((s) => s.id === t.partnerSzamlaId)?.kod ?? "";
  const honnan = t.irany === "BEVETEL" ? partner : sajat;
  const hova = t.irany === "BEVETEL" ? sajat : partner;
  if (honnan === "K") return "Depunere numerar din casă";
  if (hova === "K") return "Ridicare numerar";
  return "Transfer între conturi";
}

/** A tétel román magyarázata: a kézzel felülírt, ennek hiányában (üresen) a költségvetési tétel román neve; átvezetésnél a hivatalos román szöveg. */
export function roMagyarazat(tabla: Tabla | null, t: Tetel, szamlak: Pick<Szamla, "id" | "kod">[]): string {
  if (atvezetes(t)) return atvezetesRo(t, szamlak);
  return (t.magyarazat ?? "").trim() || tetelNev(tabla, t.tetelKod).ro;
}

/** Egy gyülekezet hivatalos fejléc-adatai (kerület, egyházmegye, aláírók); gyülekezetenként egyszer töltjük le, mentés után frissíthető. */
export function useFejlec(gyulekezetId: string): Fejlec | null {
  const [fejlec, setFejlec] = useState<{ id: string; adat: Fejlec } | null>(null);
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    api
      .get<Fejlec>(`/api/konyveles/fejlec?gyulekezetId=${gyulekezetId}`)
      .then((f) => aktiv && setFejlec({ id: gyulekezetId, adat: f }))
      .catch(() => aktiv && setFejlec(null));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId]);
  return fejlec && fejlec.id === gyulekezetId ? fejlec.adat : null;
}

/** A hónapok rövid neve a hivatalos nyomtatványon (Résszámadás: "Jan. 1."). */
export const HONAP_ROVID = ["Jan.", "Febr.", "Márc.", "Ápr.", "Máj.", "Jún.", "Júl.", "Aug.", "Szept.", "Okt.", "Nov.", "Dec."];

/** Devizaösszeg × árfolyam = lej (bani pontossággal, félre felfelé kerekítve; az árfolyam legfeljebb 4 tizedes). */
export function devizaLej(deviza: number, arfolyam: string): number {
  const m = arfolyam.trim().replace(",", ".").match(/^(\d+)(?:\.(\d{1,4}))?$/);
  if (!m || !Number.isFinite(deviza) || deviza <= 0) return Number.NaN;
  const mikro = BigInt(m[1]) * 10000n + BigInt((m[2] ?? "").padEnd(4, "0"));
  if (mikro <= 0n) return Number.NaN;
  const centek = BigInt(Math.round(deviza * 100));
  return Number((centek * mikro + 5000n) / 10000n) / 100;
}
