/**
 * ANYAGRAKTÁR - tiszta készlet- és értékszámítások, az Anyagraktarkonyv.xlsx képletei szerint.
 *
 * Az Excel szabályai:
 *  - Készlet (Keszlet!I) = bevételezett mennyiség - kiadott mennyiség; érték (J) = egységár x készlet.
 *  - Kiadni csak a készlet erejéig lehet ("Nincs ennyi készlet!!!"). Mivel itt a mozgások utólag, tetszőleges dátummal is
 *    pótolhatók (kifelejtett bevétel/kiadás), a készlet NEM LEHET NEGATÍV SEMMILYEN napon: a mozgásokat dátum szerint rendezve
 *    (azonos napon a bevétel megelőzi a kiadást) a futó egyenleg sehol sem mehet nulla alá (elsoNegativ).
 *  - Anyagraktárkönyv (cikkenként): 30 sor/lap, a lapok elején "Áthozat az előző lapról", végén "Átvitel a következő lapra";
 *    oszlopok: S.sz, Kelte, Irat száma, Magyarázat (kitől vettünk be / kinek adtuk ki), mennyiség (bevétel, kiadás, egyenleg),
 *    érték (bevétel, kiadás, egyenleg).
 *  - Leltárív: azon cikkek, amelyeknek a leltár napján van készletük, 50 sor/lap, a mennyiség x egységár két tizedesre
 *    kerekítve, az utolsó lapon "Total / Összesen".
 *  - Vagyonleltári jelentés: tárgycsoportonként az előző évi egyenleg (a), az év bevétele (b), kiadása/törlése (c), egyenleg a+b-c.
 * A mennyiség ezred egységben (egész szám), a pénz bani-ban (egész szám) számolódik, így nincs lebegőpontos hiba.
 */

export type RaktarIrany = "BEVETEL" | "KIADAS";

export interface Mozgas {
  id: string;
  cikkId: string;
  irany: RaktarIrany;
  /** ÉÉÉÉ-HH-NN */
  datum: string;
  /** a felvitel sorrendje (azonos napon és irányban ez dönt) */
  sorrend: number;
  /** a mennyiség ezredben (1,5 db = 1500) */
  milli: number;
  egysegarBani: number;
  /** a bizonylat jelzése, pl. "2027/3" */
  irat?: string;
  /** kitől vettük be / kinek adtuk ki + megjegyzés */
  magyarazat?: string;
}

/** Decimal / szöveg / szám -> ezred (kerekítve). */
export function mennyisegMilli(ertek: unknown): number {
  if (ertek === null || ertek === undefined || ertek === "") return 0;
  const n = typeof ertek === "number" ? ertek : parseFloat(String(ertek).replace(",", "."));
  if (!Number.isFinite(n)) return 0;
  const x = Number((Math.abs(n) * 1000).toPrecision(15));
  const m = Math.round(x);
  return n < 0 ? -m : m;
}

/** 12500 -> "12,5"; 3000 -> "3"; legfeljebb 3 tizedes, a felesleges nullák nélkül. */
export function mennyisegSzoveg(milli: number): string {
  const elojel = milli < 0 ? "-" : "";
  const a = Math.abs(milli);
  const egesz = Math.floor(a / 1000);
  const tort = String(a % 1000).padStart(3, "0").replace(/0+$/, "");
  return `${elojel}${egesz}${tort ? `,${tort}` : ""}`;
}

/** Mennyiség (ezred) x egységár (bani) = érték bani-ban, kerekítve (félbani nullától távolodva). */
export function ertekBani(milli: number, egysegarBani: number): number {
  const x = (Math.abs(milli) * Math.abs(egysegarBani)) / 1000;
  const r = Math.round(Number(x.toPrecision(15)));
  return milli < 0 !== egysegarBani < 0 ? -r : r;
}

/** Időrend: dátum, azonos napon a bevétel megelőzi a kiadást, majd a felvitel sorrendje. */
export function rendez<T extends Mozgas>(m: T[]): T[] {
  return [...m].sort((a, b) => {
    if (a.datum !== b.datum) return a.datum < b.datum ? -1 : 1;
    if (a.irany !== b.irany) return a.irany === "BEVETEL" ? -1 : 1;
    return a.sorrend - b.sorrend;
  });
}

const elojeles = (m: Mozgas) => (m.irany === "BEVETEL" ? m.milli : -m.milli);

/** Cikkenkénti készlet ezredben a megadott napig (az utolsó napot is beleértve); `datumig` nélkül az összes mozgás. */
export function keszletek(mozgasok: Mozgas[], datumig?: string): Map<string, number> {
  const ki = new Map<string, number>();
  for (const m of mozgasok) {
    if (datumig && m.datum > datumig) continue;
    ki.set(m.cikkId, (ki.get(m.cikkId) ?? 0) + elojeles(m));
  }
  return ki;
}

export interface NegativKeszlet {
  cikkId: string;
  datum: string;
  egyenlegMilli: number;
}

/** Az első nap és cikk, ahol a futó készlet negatívba menne (időrendben), vagy null. */
export function elsoNegativ(mozgasok: Mozgas[]): NegativKeszlet | null {
  const futo = new Map<string, number>();
  for (const m of rendez(mozgasok)) {
    const uj = (futo.get(m.cikkId) ?? 0) + elojeles(m);
    futo.set(m.cikkId, uj);
    if (uj < 0) return { cikkId: m.cikkId, datum: m.datum, egyenlegMilli: uj };
  }
  return null;
}

export interface Lap<T> {
  oldal: number;
  oldalDb: number;
  sorok: T[];
}

/** Egyszerű lapozás; mindig van legalább egy (esetleg üres) lap. */
export function lapozas<T>(sorok: T[], lapMeret: number): Lap<T>[] {
  const db = Math.max(1, Math.ceil(sorok.length / lapMeret));
  return Array.from({ length: db }, (_, i) => ({ oldal: i + 1, oldalDb: db, sorok: sorok.slice(i * lapMeret, (i + 1) * lapMeret) }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Anyagraktárkönyv (egy cikk)
// ---------------------------------------------------------------------------------------------------------------------

export const KONYV_SOR_LAPONKENT = 30;

export interface KonyvSor {
  sz: number;
  datum: string;
  irat: string;
  magyarazat: string;
  bevetelMilli: number | null;
  kiadasMilli: number | null;
  egyenlegMilli: number;
  bevetelErtek: number | null;
  kiadasErtek: number | null;
  egyenlegErtek: number;
}

export interface KonyvLap {
  oldal: number;
  oldalDb: number;
  /** az előző lap végi egyenleg (az első lapon null) */
  athozat: { milli: number; ertek: number } | null;
  sorok: KonyvSor[];
  /** a lap végi egyenleg, ha van még következő lap */
  atvitel: { milli: number; ertek: number } | null;
}

/** Egy cikk teljes mozgásnaplója időrendben, futó egyenleggel és 30 soros lapokra bontva. */
export function anyagraktarKonyv(mozgasok: Mozgas[], lapMeret = KONYV_SOR_LAPONKENT): KonyvLap[] {
  let egyenlegMilli = 0;
  let egyenlegErtek = 0;
  const sorok: KonyvSor[] = rendez(mozgasok).map((m, i) => {
    const ertek = ertekBani(m.milli, m.egysegarBani);
    const bev = m.irany === "BEVETEL";
    egyenlegMilli += bev ? m.milli : -m.milli;
    egyenlegErtek += bev ? ertek : -ertek;
    return {
      sz: i + 1,
      datum: m.datum,
      irat: m.irat ?? "",
      magyarazat: m.magyarazat ?? "",
      bevetelMilli: bev ? m.milli : null,
      kiadasMilli: bev ? null : m.milli,
      egyenlegMilli,
      bevetelErtek: bev ? ertek : null,
      kiadasErtek: bev ? null : ertek,
      egyenlegErtek,
    };
  });
  const lapok = lapozas(sorok, lapMeret);
  return lapok.map((l, i) => {
    const elozo = i === 0 ? null : lapok[i - 1].sorok[lapok[i - 1].sorok.length - 1];
    const utolso = l.sorok[l.sorok.length - 1];
    return {
      oldal: l.oldal,
      oldalDb: l.oldalDb,
      athozat: elozo ? { milli: elozo.egyenlegMilli, ertek: elozo.egyenlegErtek } : null,
      sorok: l.sorok,
      atvitel: i < lapok.length - 1 && utolso ? { milli: utolso.egyenlegMilli, ertek: utolso.egyenlegErtek } : null,
    };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Leltárív és vagyonleltári jelentés
// ---------------------------------------------------------------------------------------------------------------------

export const LELTAR_SOR_LAPONKENT = 50;

export interface CikkAdat {
  id: string;
  nev: string;
  megjegyzes: string | null;
  mertekEgyseg: string;
  egysegarBani: number;
  targycsoport: string | null;
}

export interface LeltarSor {
  sz: number;
  cikkId: string;
  megnevezes: string;
  mertekEgyseg: string;
  milli: number;
  egysegarBani: number;
  ertekBani: number;
}

/** Cikk megjelenített neve: "Név - megjegyzés" (az Excel Keszlet!C oszlopa szerint, az árral együtt azonosítva). */
export const cikkMegnevezes = (c: { nev: string; megjegyzes: string | null }) => (c.megjegyzes ? `${c.nev} - ${c.megjegyzes}` : c.nev);

/** A leltár napján készlettel (nullától eltérő egyenleggel) rendelkező cikkek, névsorban, folyamatos sorszámmal. */
export function leltarSorok(cikkek: CikkAdat[], mozgasok: Mozgas[], datumig: string): LeltarSor[] {
  const ks = keszletek(mozgasok, datumig);
  return [...cikkek]
    .sort((a, b) => cikkMegnevezes(a).localeCompare(cikkMegnevezes(b), "hu"))
    .filter((c) => (ks.get(c.id) ?? 0) !== 0)
    .map((c, i) => {
      const milli = ks.get(c.id) ?? 0;
      return { sz: i + 1, cikkId: c.id, megnevezes: cikkMegnevezes(c), mertekEgyseg: c.mertekEgyseg, milli, egysegarBani: c.egysegarBani, ertekBani: ertekBani(milli, c.egysegarBani) };
    });
}

export const leltarOsszeg = (sorok: LeltarSor[]) => sorok.reduce((o, s) => o + s.ertekBani, 0);

export interface VagyonSor {
  targycsoport: string;
  elozoEgyenlegBani: number;
  bevetelBani: number;
  kiadasBani: number;
  egyenlegBani: number;
}

export const NINCS_CSOPORT = "(tárgycsoport nélkül)";

/**
 * Vagyonleltári jelentés `datumig` (pl. december 31.): a = a `evKezdet` előtti mozgások egyenlege, b = a bevétel, c = a kiadás
 * az `evKezdet` és a `datumig` között (Excel: P3/Q3 = Bevételek, P4/Q4 = Kiadások a Jan 1. előtt, ill. a dátumig).
 */
export function vagyonleltar(cikkek: CikkAdat[], mozgasok: Mozgas[], evKezdet: string, datumig: string): { sorok: VagyonSor[]; osszes: VagyonSor } {
  const csoport = new Map(cikkek.map((c) => [c.id, c.targycsoport?.trim() || NINCS_CSOPORT]));
  const sorok = new Map<string, VagyonSor>();
  const sor = (k: string) => {
    let s = sorok.get(k);
    if (!s) {
      s = { targycsoport: k, elozoEgyenlegBani: 0, bevetelBani: 0, kiadasBani: 0, egyenlegBani: 0 };
      sorok.set(k, s);
    }
    return s;
  };
  for (const m of mozgasok) {
    if (m.datum > datumig) continue;
    const s = sor(csoport.get(m.cikkId) ?? NINCS_CSOPORT);
    const ertek = ertekBani(m.milli, m.egysegarBani);
    if (m.datum < evKezdet) s.elozoEgyenlegBani += m.irany === "BEVETEL" ? ertek : -ertek;
    else if (m.irany === "BEVETEL") s.bevetelBani += ertek;
    else s.kiadasBani += ertek;
  }
  const lista = [...sorok.values()].sort((a, b) => a.targycsoport.localeCompare(b.targycsoport, "hu"));
  for (const s of lista) s.egyenlegBani = s.elozoEgyenlegBani + s.bevetelBani - s.kiadasBani;
  const osszes: VagyonSor = lista.reduce(
    (o, s) => ({
      targycsoport: "Összesen",
      elozoEgyenlegBani: o.elozoEgyenlegBani + s.elozoEgyenlegBani,
      bevetelBani: o.bevetelBani + s.bevetelBani,
      kiadasBani: o.kiadasBani + s.kiadasBani,
      egyenlegBani: o.egyenlegBani + s.egyenlegBani,
    }),
    { targycsoport: "Összesen", elozoEgyenlegBani: 0, bevetelBani: 0, kiadasBani: 0, egyenlegBani: 0 },
  );
  return { sorok: lista, osszes };
}

// ---------------------------------------------------------------------------------------------------------------------
// Kísérőív (bevételezési bizonylat / kiadási utalvány)
// ---------------------------------------------------------------------------------------------------------------------

export const KISERO_SOR_LAPONKENT = 10;

export interface KiseroSor {
  sz: number;
  megnevezes: string;
  mennyisegMilli: number;
  mertekEgyseg: string;
  egysegarBani: number;
  osszesenBani: number;
}

/** Egy bizonylat sorai 10 soros lapokra bontva; az "Összesen" az utolsó lapon áll (az Excel 10 sor + összesen sora). */
export function kiseroLapok(sorok: Omit<KiseroSor, "sz" | "osszesenBani">[], lapMeret = KISERO_SOR_LAPONKENT) {
  const teljes: KiseroSor[] = sorok.map((s, i) => ({ ...s, sz: i + 1, osszesenBani: ertekBani(s.mennyisegMilli, s.egysegarBani) }));
  const vegosszeg = teljes.reduce((o, s) => o + s.osszesenBani, 0);
  return { lapok: lapozas(teljes, lapMeret), vegosszegBani: vegosszeg };
}
