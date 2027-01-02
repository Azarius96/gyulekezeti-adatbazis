import { ertekBani, mennyisegSzoveg } from "./raktarCalc.js";

/**
 * VAGYONLELTÁR számításai (az egyházkerületi adminisztrációs szabályzat X. pontja: leltárkönyv; Pénzügyi vizsgálat: leltárív /
 * Lista de inventariere, selejtezési jegyzőkönyv, évenkénti vagyonleltár-jelentés). Adatbázis nélküli, tiszta függvények.
 * A mennyiség ezredben (milli), a pénz bani-ban; az érték = mennyiség x egységérték.
 *
 * A selejtezés napja a presbiteri határozat dátuma: az adott napon (és utána) a selejtezett mennyiség már nincs a leltárban.
 */

export type LeltarCsoport = "INGATLAN" | "INGOSAG" | "KIS_ERTEKU";

export const LELTAR_CSOPORTOK: { id: LeltarCsoport; nev: string; nevRo: string }[] = [
  { id: "INGATLAN", nev: "Ingatlanok", nevRo: "Bunuri imobile" },
  { id: "INGOSAG", nev: "Ingóságok", nevRo: "Bunuri mobile" },
  { id: "KIS_ERTEKU", nev: "Kis értékű leltári tárgyak", nevRo: "Obiecte de inventar" },
];

/** Az Excelből alszámmal (pl. „375/2”) átvett tételek helyettesítő számai innen indulnak; a következő szabad számot nem befolyásolják. */
export const HELYETTES_SZAMTOL = 900_000;

/** Ugyanaz a vásárlás-e: a beszerzés legfeljebb 31 napra a kiadástól, az érték 1 lejnél kisebb eltéréssel a kiadás összege. */
export function egyezoVasarlas(targy: { beszerzesDatuma: string | null; milli: number; egysegBani: number }, kiadas: { datum: string; bani: number }): boolean {
  if (!targy.beszerzesDatuma) return false;
  const napok = Math.abs(Date.parse(targy.beszerzesDatuma) - Date.parse(kiadas.datum)) / 86_400_000;
  return napok <= 31 && Math.abs(ertekBani(targy.milli, targy.egysegBani) - kiadas.bani) < 100;
}

export interface LeltarSelejtAdat {
  milli: number;
  hatarozatSzam: string;
  hatarozatDatuma: string; // ÉÉÉÉ-HH-NN
  ok: string | null;
  sztorno: boolean;
}

export interface LeltarAdat {
  id: string;
  leltariSzam: number;
  csoport: LeltarCsoport;
  megnevezes: string;
  leiras: string | null;
  mertekEgyseg: string;
  milli: number;
  egysegBani: number;
  beszerzesDatuma: string | null;
  beszerzesModja: string | null;
  hely: string | null;
  megjegyzes: string | null;
  vedett: boolean;
  selejtezesek: LeltarSelejtAdat[];
}

/** Az érvényes (nem sztornózott) selejtezett mennyiség; `datumig` megadásakor csak az addig (bezárólag) hozott határozatoké. */
export function selejtezettMilli(t: Pick<LeltarAdat, "selejtezesek">, datumig?: string): number {
  return t.selejtezesek.reduce((o, s) => (s.sztorno || (datumig !== undefined && s.hatarozatDatuma > datumig) ? o : o + s.milli), 0);
}

export interface LeltarivSor {
  leltariSzam: number;
  megnevezes: string;
  leiras: string | null;
  mertekEgyseg: string;
  milli: number;
  egysegBani: number;
  ertekBani: number;
  hely: string | null;
}

export interface LeltarivCsoport {
  csoport: LeltarCsoport;
  nev: string;
  nevRo: string;
  sorok: LeltarivSor[];
  osszegBani: number;
}

/**
 * Leltárív (Lista de inventariere) a megadott napra: a már beszerzett (vagy ismeretlen beszerzési idejű) és még nem teljesen
 * leselejtezett tárgyak, csoportonként, leltári szám szerint.
 */
export function leltariv(targyak: LeltarAdat[], datum: string): { csoportok: LeltarivCsoport[]; osszegBani: number } {
  const csoportok = LELTAR_CSOPORTOK.map((c): LeltarivCsoport => {
    const sorok: LeltarivSor[] = [];
    for (const t of targyak) {
      if (t.csoport !== c.id || (t.beszerzesDatuma !== null && t.beszerzesDatuma > datum)) continue;
      const milli = t.milli - selejtezettMilli(t, datum);
      if (milli <= 0) continue;
      sorok.push({
        leltariSzam: t.leltariSzam, megnevezes: t.megnevezes, leiras: t.leiras, mertekEgyseg: t.mertekEgyseg, milli,
        egysegBani: t.egysegBani, ertekBani: ertekBani(milli, t.egysegBani), hely: t.hely,
      });
    }
    sorok.sort((a, b) => a.leltariSzam - b.leltariSzam);
    return { csoport: c.id, nev: c.nev, nevRo: c.nevRo, sorok, osszegBani: sorok.reduce((o, s) => o + s.ertekBani, 0) };
  });
  return { csoportok, osszegBani: csoportok.reduce((o, c) => o + c.osszegBani, 0) };
}

export interface LeltarVagyonSor {
  targycsoport: string;
  elozoEgyenlegBani: number;
  bevetelBani: number;
  kiadasBani: number;
  egyenlegBani: number;
}

/**
 * Vagyonleltári jelentés csoportonként, a Raktár vagyonleltári jelentésének oszlopaival: előző évi egyenleg (a), az évi
 * bevétel / beszerzés (b), az évi kiadás / törlés, azaz selejtezés (c), egyenleg (a+b-c). A kiadást értékkülönbségként
 * számoljuk, így a kerekítés miatt sem térhet el az egyenleg a leltárív összegétől.
 */
export function leltarVagyonleltar(targyak: LeltarAdat[], evKezdet: string, datumig: string): LeltarVagyonSor[] {
  return LELTAR_CSOPORTOK.map((c) => {
    const s: LeltarVagyonSor = { targycsoport: c.nev, elozoEgyenlegBani: 0, bevetelBani: 0, kiadasBani: 0, egyenlegBani: 0 };
    for (const t of targyak) {
      if (t.csoport !== c.id || (t.beszerzesDatuma !== null && t.beszerzesDatuma > datumig)) continue;
      const elozo = t.beszerzesDatuma === null || t.beszerzesDatuma < evKezdet;
      const elozoSelejt = t.selejtezesek.reduce((o, x) => (x.sztorno || x.hatarozatDatuma >= evKezdet ? o : o + x.milli), 0);
      const nyito = elozo ? ertekBani(Math.max(0, t.milli - elozoSelejt), t.egysegBani) : ertekBani(t.milli, t.egysegBani);
      const zaro = ertekBani(Math.max(0, t.milli - selejtezettMilli(t, datumig)), t.egysegBani);
      if (elozo) s.elozoEgyenlegBani += nyito;
      else s.bevetelBani += nyito;
      s.kiadasBani += nyito - zaro;
      s.egyenlegBani += zaro;
    }
    return s;
  });
}

/** A vagyonleltári jelentés sorai (a Leltár-munkafüzet lapjai szerint). */
export type JelentesFaj = "FOLD" | "ALAPESZKOZ" | "CSEKELY" | "KONYV" | "KEGYSZER" | "KARPOTLASI" | "BIZOMANYI";

export const JELENTES_FAJOK: JelentesFaj[] = ["FOLD", "ALAPESZKOZ", "CSEKELY", "KONYV", "KEGYSZER", "KARPOTLASI", "BIZOMANYI"];

/**
 * Melyik sorba tartozik a tárgy. Az alkalmazásban három csoport van, a jelentés ennél részletesebb: az Excelből betöltött
 * tételeknél az azonosító őrzi a forráslapot (…-lt-T-…: telkek, A: alapeszközök, G: kegyszerek, K: könyvek, R: kárpótlási
 * jegyek, B: bizományi), a kézzel felvetteknél a csoport és (ingatlannál) a megnevezés dönt.
 */
export function jelentesFaj(t: Pick<LeltarAdat, "id" | "csoport" | "megnevezes">): JelentesFaj {
  if (t.csoport === "KIS_ERTEKU") return "CSEKELY";
  const lap = /^xl-.+-lt-([TAGKCRB])-\d+$/.exec(t.id)?.[1];
  if (lap === "G") return "KEGYSZER";
  if (lap === "K") return "KONYV";
  if (lap === "R") return "KARPOTLASI";
  if (lap === "B") return "BIZOMANYI";
  if (lap === "T") return "FOLD";
  if (lap === "A") return "ALAPESZKOZ";
  if (t.csoport === "INGATLAN" && /(föld|telek|erdő|temető|udvar|kert|szántó|legelő|kaszáló|szőlő)/i.test(t.megnevezes)) return "FOLD";
  return "ALAPESZKOZ";
}

/** A vagyonleltári jelentés leltári sorai: a három csoport összege helyett jelentés-soronként. */
export function leltarJelentesSorok(targyak: LeltarAdat[], evKezdet: string, datumig: string): Record<JelentesFaj, LeltarVagyonSor> {
  const ki = {} as Record<JelentesFaj, LeltarVagyonSor>;
  for (const faj of JELENTES_FAJOK) {
    const resz = leltarVagyonleltar(targyak.filter((t) => jelentesFaj(t) === faj), evKezdet, datumig);
    ki[faj] = resz.reduce((o, s) => ({
      targycsoport: faj,
      elozoEgyenlegBani: o.elozoEgyenlegBani + s.elozoEgyenlegBani, bevetelBani: o.bevetelBani + s.bevetelBani,
      kiadasBani: o.kiadasBani + s.kiadasBani, egyenlegBani: o.egyenlegBani + s.egyenlegBani,
    }), { targycsoport: faj, elozoEgyenlegBani: 0, bevetelBani: 0, kiadasBani: 0, egyenlegBani: 0 });
  }
  return ki;
}

/** CSV-cella: idézőjelezés, és a táblázatkezelőben képletnek értelmezhető kezdet (=, +, -, @) hatástalanítása. */
function csvSzoveg(v: string | null): string {
  let s = v ?? "";
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const csvLej = (bani: number) => (bani / 100).toFixed(2).replace(".", ",");

/**
 * A leltár elektronikus változata (a szabályzat szerint kötelező): minden tétel, a leselejtezettek is, a selejtezési
 * határozatokkal. Magyar Excelhez: pontosvessző, tizedesvessző, UTF-8 BOM.
 */
export function leltarCsv(targyak: LeltarAdat[]): string {
  const fej = [
    "Leltári szám", "Csoport", "Megnevezés", "Leírás", "Mértékegység", "Mennyiség", "Selejtezett", "Jelenlegi mennyiség",
    "Egységérték (lej)", "Jelenlegi érték (lej)", "Beszerzés dátuma", "Beszerzés módja", "Hely", "Nem selejtezhető",
    "Selejtezési határozat(ok)", "Megjegyzés",
  ];
  const sorok = [...targyak]
    .sort((a, b) => a.leltariSzam - b.leltariSzam)
    .map((t) => {
      const sel = selejtezettMilli(t);
      const marad = Math.max(0, t.milli - sel);
      const hatarozatok = t.selejtezesek
        .filter((x) => !x.sztorno)
        .map((x) => `${x.hatarozatSzam} (${x.hatarozatDatuma}): ${mennyisegSzoveg(x.milli)} ${t.mertekEgyseg}`)
        .join(", ");
      return [
        String(t.leltariSzam), csvSzoveg(LELTAR_CSOPORTOK.find((c) => c.id === t.csoport)!.nev), csvSzoveg(t.megnevezes), csvSzoveg(t.leiras),
        csvSzoveg(t.mertekEgyseg), mennyisegSzoveg(t.milli), mennyisegSzoveg(sel), mennyisegSzoveg(marad), csvLej(t.egysegBani),
        csvLej(ertekBani(marad, t.egysegBani)), t.beszerzesDatuma ?? "", csvSzoveg(t.beszerzesModja), csvSzoveg(t.hely), t.vedett ? "igen" : "",
        csvSzoveg(hatarozatok), csvSzoveg(t.megjegyzes),
      ].join(";");
    });
  return "﻿" + [fej.join(";"), ...sorok].join("\r\n") + "\r\n";
}
