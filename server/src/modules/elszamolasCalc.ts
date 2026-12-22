/**
 * ELSZÁMOLÁS (Decont de cheltuieli) - tiszta számítások, az Elszamolas_2027.xlsx szerint.
 *  - Kapott előleg (Avans primit) és az elszámolt tételek összege (Total cheltuieli); a különbözet abszolút értéke:
 *    ha az előleg nagyobb az összköltségnél, a különbözetet VISSZA kell fizetni (de încasare), különben KI kell fizetni (de plată).
 *    Az Excel képlete: =IF(I10>I11, "visszafizetni", "kifizetni") - egyenlőségnél a "kifizetni" (0,00) áll.
 *  - Egy lapra 20 tételsor fér; az Excel ennél többnél új elszámolás kezdését kéri. Itt a nyomtatás lapozza a tételeket
 *    (Áthozat / Átvitel sorokkal), így tetszőleges számú tétel egy elszámoláson belül maradhat.
 * Minden összeg bani-ban (egész szám).
 */

export const ELSZAMOLAS_SOR_LAPONKENT = 20;

/** Egy előleg / tétel legfeljebb 99 999 999,99 lej lehet (az adatbázis mezője 12 számjegyű; a nagyobb érték elírás). */
export const ELSZAMOLAS_MAX_LEJ = 99_999_999.99;

export type KulonbozetIrany = "KIFIZETNI" | "VISSZAFIZETNI";

export interface Osszesito {
  elolegBani: number;
  osszkoltsegBani: number;
  /** a különbözet abszolút értéke */
  kulonbozetBani: number;
  /** KIFIZETNI: a költség több, mint az előleg (a kérelmezőnek fizet a gyülekezet); VISSZAFIZETNI: az előleg nagyobb */
  irany: KulonbozetIrany;
}

export function osszesito(elolegBani: number, tetelBanik: number[]): Osszesito {
  const osszkoltsegBani = tetelBanik.reduce((o, x) => o + x, 0);
  return {
    elolegBani,
    osszkoltsegBani,
    kulonbozetBani: Math.abs(elolegBani - osszkoltsegBani),
    irany: elolegBani > osszkoltsegBani ? "VISSZAFIZETNI" : "KIFIZETNI",
  };
}

export interface Lap<T> {
  oldal: number;
  oldalDb: number;
  sorok: T[];
  /** az előző lapokon összegzett tételek (az első lapon null) */
  athozatBani: number | null;
  /** az eddigi (ezen a lapon is) összegzett tételek, ha lesz még lap (az utolsó lapon null) */
  atvitelBani: number | null;
  /** az utolsó lapon: az összes tétel összege */
  vegosszegBani: number | null;
}

/** A tételeket lapokra osztja; mindig van legalább egy lap (üres elszámolás is kinyomtatható). */
export function lapokra<T extends { osszegBani: number }>(tetelek: T[], lapMeret = ELSZAMOLAS_SOR_LAPONKENT): Lap<T>[] {
  const db = Math.max(1, Math.ceil(tetelek.length / lapMeret));
  const lapok: Lap<T>[] = [];
  let eddig = 0;
  for (let i = 0; i < db; i++) {
    const sorok = tetelek.slice(i * lapMeret, (i + 1) * lapMeret);
    const athozat = i === 0 ? null : eddig;
    eddig += sorok.reduce((o, s) => o + s.osszegBani, 0);
    const utolso = i === db - 1;
    lapok.push({ oldal: i + 1, oldalDb: db, sorok, athozatBani: athozat, atvitelBani: utolso ? null : eddig, vegosszegBani: utolso ? eddig : null });
  }
  return lapok;
}

/** Az elszámolás aláírás alatti átvételi/visszafizetési szövege (az Excel C43/C44 sora), román + magyar. */
export function kulonbozetSzovegek(o: Osszesito, lej: string): { ro: string; hu: string } {
  return o.irany === "KIFIZETNI"
    ? { ro: `Diferența de plată ${lej} lei am primit azi`, hu: `${lej} lej, mint az elszámolás különbözetét, a mai nap megkaptam` }
    : { ro: `Diferența de ${lej} lei s-a încasat cu chit nr din data`, hu: `${lej} lej, mint az elszámolás különbözetét, visszafizettem (nyugtaszám, dátum)` };
}
