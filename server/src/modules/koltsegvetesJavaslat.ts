/**
 * Előre kitöltött költségvetés és költségvetés-módosítás a könyvelt tételekből. Csak javaslat: a lelkész átírhatja,
 * és a rendszer semmit nem ment el magától. Minden összeg bani-ban.
 */
import { atvezetes, type Tetel } from "./konyvelesCalc.js";
import { tetelIrany } from "../lib/szamadasTabla.js";

export type Osszegek = Record<string, number>;

/** Tételkódonkénti tényleges forgalom a [tol, ig] időszakban, ahogy a számadás is számolja. */
export function tenyKodonkent(tetelek: Tetel[], tol: string, ig: string): Osszegek {
  const o: Osszegek = {};
  for (const t of tetelek) {
    if (t.datum < tol || t.datum > ig || atvezetes(t) || t.tetelKod === null) continue;
    const irany = tetelIrany(t.tetelKod);
    if (!irany) continue;
    o[t.tetelKod] = (o[t.tetelKod] ?? 0) + (irany === t.irany ? t.bani : -t.bani);
  }
  return o;
}

/** 100 lejre felfelé kerekítés. */
const kerek = (bani: number) => Math.ceil(bani / 10_000) * 10_000;

/**
 * Az új év költségvetése: az utolsó 12 hónap ténye. Ha a könyvelés nem fedi a teljes időszakot, az előző évi terv és a
 * tény közül a nagyobb. A nyitó pénzmaradvány (S2 kassza, S3 bank) a pontos egyenleg.
 */
export function kezdoJavaslat(be: { teny: Osszegek; elozoTerv: Osszegek; teljesIdoszak: boolean; nyitoKassza: number; nyitoBank: number; tiltott: Set<string> }): Osszegek {
  const sorok: Osszegek = {};
  const vanTeny = Object.keys(be.teny).length > 0;
  for (const kod of new Set([...Object.keys(be.teny), ...Object.keys(be.elozoTerv)])) {
    if (!tetelIrany(kod) || be.tiltott.has(kod)) continue;
    const teny = Math.max(0, be.teny[kod] ?? 0);
    const terv = be.elozoTerv[kod] ?? 0;
    const alap = be.teljesIdoszak && vanTeny ? teny : Math.max(teny, terv);
    if (alap > 0) sorok[kod] = kerek(alap);
  }
  if (be.nyitoKassza) sorok.S2 = be.nyitoKassza;
  if (be.nyitoBank) sorok.S3 = be.nyitoBank;
  return sorok;
}

/**
 * Módosítás (különbözet): csak az a tétel emelkedik, ahol az eddigi tény + az év hátralévő részében várható összeg
 * meghaladja a tervet. A nyitó pénzmaradvány a tényleges nyitóegyenlegre igazodik.
 */
export function modositasJavaslat(be: { terv: Osszegek; teny: Osszegek; hatralevo: Osszegek; nyitoKassza: number | null; nyitoBank: number | null; tiltott: Set<string> }): Osszegek {
  const sorok: Osszegek = {};
  for (const kod of new Set([...Object.keys(be.teny), ...Object.keys(be.hatralevo)])) {
    if (!tetelIrany(kod) || be.tiltott.has(kod)) continue;
    const varhato = (be.teny[kod] ?? 0) + Math.max(0, be.hatralevo[kod] ?? 0);
    const terv = be.terv[kod] ?? 0;
    if (varhato > terv) sorok[kod] = kerek(varhato) - terv;
  }
  for (const [kulcs, nyito] of [["S2", be.nyitoKassza], ["S3", be.nyitoBank]] as const) {
    if (nyito === null) continue;
    const kulonbseg = nyito - (be.terv[kulcs] ?? 0);
    if (kulonbseg !== 0) sorok[kulcs] = kulonbseg;
  }
  return sorok;
}
