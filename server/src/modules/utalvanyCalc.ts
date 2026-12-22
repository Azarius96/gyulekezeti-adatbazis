import { baniba, ervenyesKonyvelesiNap } from "./konyvelesCalc.js";
import { osszegRomanBetuvel } from "../lib/romanSzamszoveg.js";

/**
 * KIFIZETÉSI UTALVÁNY / BEVÉTELI ELISMERVÉNY (Dispoziţie de plată / încasare către casierie) - tiszta szabályok.
 * A Dispozitie de plata_2027.xlsx "Adatok" lapja szerint:
 *  - a "Nr" (sorszám) évente és típusonként (Kifizetés / Bevételezés) külön számlálódik: COUNTIF($C$4:C4,C4);
 *  - a dátum az adott évbe essen ("Ebbe az oszlopba 2027 jan.1 - dec.31 közötti dátum írható");
 *  - az összeg legfeljebb 999 999 ("Milliós tételt kiadni DP-n. Nem sok?"), két tizedessel;
 *  - a személyazonosság (CI, BI, útlevél; Seria, Nr) csak kifizetésnél tartozik a nyomtatványra.
 * A szabálykészlet szándékosan nem tiltja a "visszadátumozott" tételt: a kifelejtett utalvány bármikor pótolható, a sorszámot
 * ilyenkor a felvitel sorrendje adja (a már kiadott számok nem csúsznak el).
 */

export type UtalvanyTipus = "KIFIZETES" | "BEVETELEZES";

export const UTALVANY_MAX_BANI = 99_999_900;

/** A következő sorszám: a legnagyobb meglévő + 1 (sztornózottak is számítanak, a számozás nem tud lyukas lenni). */
export function kovetkezoSorszam(meglevok: number[]): number {
  return meglevok.reduce((m, x) => (x > m ? x : m), 0) + 1;
}

export interface UtalvanyBemenet {
  tipus: UtalvanyTipus;
  datum: string;
  ev: number;
  osszegBani: number;
}

/** Hibaüzenet magyarul, vagy null, ha rendben van. */
export function utalvanyHiba(b: UtalvanyBemenet): string | null {
  if (!ervenyesKonyvelesiNap(b.datum)) return "Érvénytelen dátum (ÉÉÉÉ-HH-NN, 2000 és 2100 között)";
  if (Number(b.datum.slice(0, 4)) !== b.ev) return `A dátum a(z) ${b.ev}. évre essen`;
  if (!Number.isInteger(b.osszegBani) || b.osszegBani <= 0) return "Az összeg legyen nullánál nagyobb";
  if (b.osszegBani > UTALVANY_MAX_BANI) return "Milliós tételt kiadni utalványon? Az összeg legfeljebb 999 999 lej lehet";
  return null;
}

export const utalvanyJelzo = (t: UtalvanyTipus) => (t === "KIFIZETES" ? "PLATĂ" : "INCASARE");

/** A nyomtatvány felirata román nyelven: "Dispoziţie de PLATĂ către caserie" / "Dispoziţie de INCASARE către caserie". */
export const utalvanyCim = (t: UtalvanyTipus) => `Dispoziţie de ${utalvanyJelzo(t)} către caserie`;

/** "nr. 5 din 03.04.2027" (a hivatalos nyomtatvány G6 cellája). */
export function nrDin(sorszam: number, datum: string): string {
  const [e, h, n] = datum.split("-");
  return `nr. ${sorszam} din ${n}.${h}.${e}`;
}

export interface UtalvanySor {
  id: string;
  ev: number;
  tipus: UtalvanyTipus;
  sorszam: number;
  datum: string;
  nev: string | null;
  tisztseg: string | null;
  osszeg: number;
  cel: string | null;
  okmanyTipus: string | null;
  okmanySzeria: string | null;
  okmanySzam: string | null;
  megjegyzes: string | null;
  sztorno: boolean;
  sztornoOk: string | null;
}

/** A felületnek adott alak: a nyomtatáshoz kész szövegekkel (nr/din, az összeg románul betűvel). */
export function utalvanyDto(u: UtalvanySor) {
  const bani = baniba(u.osszeg);
  return {
    ...u,
    osszeg: bani / 100,
    cim: utalvanyCim(u.tipus),
    nrDin: nrDin(u.sorszam, u.datum),
    osszegRoBetuvel: osszegRomanBetuvel(bani),
  };
}
