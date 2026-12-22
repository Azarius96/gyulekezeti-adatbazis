/**
 * Összeg román betűvel (lei + bani) a Dispoziţie de plată / încasare "(în litere)" sorához.
 *
 * A hivatalos Excel (Dispozitie de plata_2027.xlsx) az összeget számjegyekkel és betűvel is kiírja ("Suma: ... lei adică ...").
 * Az Excel képlete egyszerűsített (pl. az ezreseket hímnemben írja), ezért itt a román nyelvtan szerinti, helyes alakot
 * készítjük el:
 *  - nem (nemek): leu/lei hímnemű: "un leu", "doi lei", "doisprezece lei"; a bani (ban) szintén: "un ban", "doi bani";
 *    a "sută", "mie" nőnemű: "o sută", "două sute", "o mie", "două mii", "douăzeci și una de mii" (a mii előtt az utolsó számjegy nőnemű);
 *    a "milion" semleges: "un milion", "două milioane".
 *  - "de" szabály: a 20-nál nagyobb (az utolsó két számjegy 00 vagy 20–99) mennyiség után "de" áll a megnevezés előtt:
 *    "douăzeci de lei", "o sută de lei", "treizeci și patru de lei", "douăzeci de mii", de "o sută unu lei", "nouăsprezece lei".
 *  - a lei és a bani közé "și" kerül: "... lei și cincizeci și șase de bani"; nulla bani esetén csak a lei áll.
 * Az összeget bani-ban (egész szám) kapja, így nincs lebegőpontos kerekítési hiba.
 */

const EGYES_HIM = ["zero", "unu", "doi", "trei", "patru", "cinci", "șase", "șapte", "opt", "nouă"];
const EGYES_NO = ["zero", "una", "două", "trei", "patru", "cinci", "șase", "șapte", "opt", "nouă"];
const TIZENX_HIM = ["zece", "unsprezece", "doisprezece", "treisprezece", "paisprezece", "cincisprezece", "șaisprezece", "șaptesprezece", "optsprezece", "nouăsprezece"];
const TIZENX_NO = ["zece", "unsprezece", "douăsprezece", "treisprezece", "paisprezece", "cincisprezece", "șaisprezece", "șaptesprezece", "optsprezece", "nouăsprezece"];
const TIZES = ["", "", "douăzeci", "treizeci", "patruzeci", "cincizeci", "șaizeci", "șaptezeci", "optzeci", "nouăzeci"];

export type Nem = "himnem" | "nonem";

/** 0–99 szavakkal az adott nemben (a 0 is "zero"). */
function kisSzam(n: number, nem: Nem): string {
  const egyes = nem === "nonem" ? EGYES_NO : EGYES_HIM;
  const tizenx = nem === "nonem" ? TIZENX_NO : TIZENX_HIM;
  if (n < 10) return egyes[n];
  if (n < 20) return tizenx[n - 10];
  const t = Math.floor(n / 10);
  const e = n % 10;
  return e === 0 ? TIZES[t] : `${TIZES[t]} și ${egyes[e]}`;
}

/** 1–999 szavakkal; a százasok nőneműek ("două sute"), az utolsó két számjegy neme paraméter. */
function szazasCsoport(n: number, nem: Nem): string {
  const szaz = Math.floor(n / 100);
  const marad = n % 100;
  const reszek: string[] = [];
  if (szaz === 1) reszek.push("o sută");
  else if (szaz > 1) reszek.push(`${EGYES_NO[szaz]} sute`);
  if (marad > 0) reszek.push(kisSzam(marad, nem));
  return reszek.join(" ");
}

/** Kell-e "de" a megnevezés elé: az utolsó két számjegy 00 vagy ≥ 20 (a 0 mennyiségre nem hívjuk). */
export function deKell(n: number): boolean {
  const k = n % 100;
  return k === 0 || k >= 20;
}

/**
 * Egy pozitív egész szám (< 10^12) szavakkal a megnevezett dolog nemében, a megnevezés ("leu"/"lei") nélkül.
 * `nem`: a legalacsonyabb helyiértékű csoport neme (a lei hímnemű, a mii/milioane előtti csoport nőnemű).
 */
export function egeszSzoveg(n: number, nem: Nem = "himnem"): string {
  if (!Number.isInteger(n) || n < 0) throw new RangeError("Csak nemnegatív egész számot lehet szavakkal kiírni");
  if (n === 0) return "zero";
  if (n >= 1e12) throw new RangeError("Az összeg túl nagy a szavakkal íráshoz");
  const milliardok = Math.floor(n / 1e9);
  const milliok = Math.floor((n % 1e9) / 1e6);
  const ezrek = Math.floor((n % 1e6) / 1e3);
  const egyseg = n % 1e3;
  const reszek: string[] = [];

  // a milion és a miliard semleges nemű: "un milion", "două milioane", "douăzeci și două de milioane", "douăzeci și unu de milioane"
  const semleges = (db: number): Nem => (db % 10 === 2 ? "nonem" : "himnem");
  if (milliardok > 0) {
    reszek.push(milliardok === 1 ? "un miliard" : `${szazasCsoport(milliardok, semleges(milliardok))}${deKell(milliardok) ? " de" : ""} miliarde`);
  }
  if (milliok > 0) {
    reszek.push(milliok === 1 ? "un milion" : `${szazasCsoport(milliok, semleges(milliok))}${deKell(milliok) ? " de" : ""} milioane`);
  }
  if (ezrek > 0) {
    reszek.push(ezrek === 1 ? "o mie" : `${szazasCsoport(ezrek, "nonem")}${deKell(ezrek) ? " de" : ""} mii`);
  }
  if (egyseg > 0) reszek.push(szazasCsoport(egyseg, nem));
  return reszek.join(" ");
}

/** Egész mennyiség + megnevezés a "de" szabállyal: "un leu", "doi lei", "douăzeci de lei", "o sută unu lei". */
function mennyisegEsNev(n: number, egyes: string, tobbes: string): string {
  if (n === 1) return `un ${egyes}`;
  return `${egeszSzoveg(n, "himnem")}${deKell(n) ? " de" : ""} ${tobbes}`;
}

/**
 * Összeg román betűvel. `bani`: az összeg bani-ban (pl. 123456 = 1234,56 lei).
 * "1234,56" -> "o mie două sute treizeci și patru de lei și cincizeci și șase de bani".
 */
export function osszegRomanBetuvel(bani: number): string {
  if (!Number.isFinite(bani) || !Number.isInteger(bani)) throw new RangeError("Az összeg bani-ban egész szám kell legyen");
  if (bani < 0) return `minus ${osszegRomanBetuvel(-bani)}`;
  const lei = Math.floor(bani / 100);
  const banik = bani % 100;
  if (lei === 0 && banik === 0) return "zero lei";
  const reszek: string[] = [];
  // csak bani esetén is kiírjuk a "zero lei"-t, így a nagyságrend egyértelmű
  reszek.push(lei === 0 ? "zero lei" : mennyisegEsNev(lei, "leu", "lei"));
  if (banik > 0) reszek.push(mennyisegEsNev(banik, "ban", "bani"));
  return reszek.join(" și ");
}
