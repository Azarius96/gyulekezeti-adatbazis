/**
 * LELKIPÁSZTORI MUNKANAPLÓ ÉS LELKÉSZI JELENTÉS - tiszta számítások.
 *
 * A hivatalos munkafüzet („Munkanapló + Lelkészi jelentés”, az űrlapot az Igazgatótanács a 65/2025. számú határozattal
 * fogadta el) szerkezetét és képleteit követi: az „Adatlap” lap naplóból számolt sorait (`naploErtekek`), a „Jelentés” lap
 * származtatott értékeit (`szarmaztat`) és a többéves „Összesítő” oszlopot (`osszesito`).
 *
 * A munkafüzet néhány képlete ellentmond a saját súgójának. Az automatikus érték MINDIG a munkafüzet képlete szerinti (az Excel
 * az irányadó); ahol a súgó szerinti szám ettől eltér, az `sugo`-ban is visszaadódik, és a felületen egy kattintással átvehető:
 *  - a hétköznapi és a bűnbánati átlag a munkafüzetben a Húsvét I./II. résztvevőivel oszt (elcsúszott hivatkozás);
 *  - a súgó szerint a „de.2” / „du.2” alkalom résztvevői hozzáadódnak (nem növelik az átlag osztóját), a képlet viszont osztóként
 *    is számolja;
 *  - az úrvacsoraosztások számába a képlet csak a napszak nélküli sorokat veszi, a résztvevőkhöz viszont mindet.
 */

export const SZOLGALAT_JELLEGEK = [
  "Vasárnapi i.t.", "Ünnepi i.t.", "Bűnbánati i.t.", "Hétköznapi i.t.", "Úrvacsora templomban", "Betegúrvacsora",
  "Felnőtt bibliaóra", "Ifj. vagy IKE bibliaóra", "Presbiteri bibliaóra", "Nőszöv. bibliaóra", "Házasok bibliaórája",
  "Más bibliaóra 1", "Más bibliaóra 2", "F. keresztelő", "N. keresztelő", "Keresztelői felkészítő", "F. temetés", "N. temetés",
  "Virrasztó", "Azonos esketés", "Vegyes esketés", "Jegyesbeszélgetés", "Digitális alkalmak", "Imahét", "Húsvét I. it.",
  "Húsvét II. it.", "Húsvét III. it.", "Pünkösd I. it.", "Pünkösd II. it.", "Pünkösd III. it.", "Karácsony I. it.",
  "Karácsony II. it.", "Karácsony III. it.", "Vallásos ünnepély", "Szeretetvendégség", "Egyéb szolgálat", "Presbiteri felkészítő",
];

/** Napszak (a munkalap „Du.” oszlopa): üres = délelőtt; „De.2” / „Du.2” = második alkalom ugyanazon a napszakban. */
export const NAPSZAKOK = ["", "De.2", "Du.", "Du.2"];

export const KATEKEZIS_JELLEGEK = [
  "Vallásóra 1. csoport", "Elsőéves konf. felkészítő", "Másodéves konf. felkészítő", "Gyermekistentisztelet", "Vasárnapi iskola",
  "Vallásóra 2. csoport", "Vallásóra 3. csoport", "Vallásóra 4. csoport", "Vallásóra 5. csoport", "VBH - Vakációs Bibliahét",
  "Egyéb foglalkozás",
];

export const LATOGATAS_JELLEGEK = ["CsL", "BL"];

export interface SzolgalatSor {
  datum: string; // ÉÉÉÉ-HH-NN
  jelleg: string;
  napszak: string | null;
  ferfi: number | null;
  no: number | null;
  /** régi (nemek szerint nem bontott) résztvevőszám; csak akkor számít, ha a férfi és a nő is üres */
  resztvevok?: number | null;
  perselyBani?: number | null;
}
export interface KatekezisSor {
  datum: string;
  jelleg: string;
  reszt: number | null;
  perselyBani?: number | null;
}
export interface LatogatasSor {
  datum: string;
  jelleg: string;
}

/** Az Excel ROUND függvénye (a felet a nullától el kerekíti). */
export function kerekit(x: number, tizedes: number): number {
  const s = 10 ** tizedes;
  return (Math.sign(x) * Math.round(Math.abs(x) * s + 1e-7)) / s;
}

const hanyados = (szamlalo: number, nevezo: number) => (nevezo !== 0 ? kerekit(szamlalo / nevezo, 1) : 0);

const DE = ["", "De.2"];
const DU = ["Du.", "Du.2"];
const MIND = NAPSZAKOK;

const UNNEPEK: { kulcs: string; jelleg: string }[] = [
  { kulcs: "karI", jelleg: "Karácsony I. it." },
  { kulcs: "karII", jelleg: "Karácsony II. it." },
  { kulcs: "karIII", jelleg: "Karácsony III. it." },
  { kulcs: "husI", jelleg: "Húsvét I. it." },
  { kulcs: "husII", jelleg: "Húsvét II. it." },
  { kulcs: "husIII", jelleg: "Húsvét III. it." },
  { kulcs: "punI", jelleg: "Pünkösd I. it." },
  { kulcs: "punII", jelleg: "Pünkösd II. it." },
  { kulcs: "punIII", jelleg: "Pünkösd III. it." },
];
export const SATOROS_UNNEPEK = UNNEPEK;

export interface NaploEredmeny {
  /** az Adatlap naplóból számolt sorai (kulcs -> érték) */
  ertekek: Record<string, number>;
  /** ahol a súgó szerinti számítás mást ad, mint a munkafüzet képlete: a súgó szerinti érték */
  sugo: Record<string, number>;
  /** perselypénz a naplóból (bani): szolgálatok + katekézis */
  perselyBani: number;
  /** figyelmeztetések (pl. átsorolandó régi bejegyzés, hiányzó férfi/nő bontás) */
  figyelmeztetesek: string[];
}

/** Az „Adatlap” lap naplóból számolt sorai az adott évre. */
export function naploErtekek(ev: number, szolgalatok: SzolgalatSor[], katekezisek: KatekezisSor[], latogatasok: LatogatasSor[]): NaploEredmeny {
  const evben = (d: string) => d.startsWith(`${ev}-`);
  const sz = szolgalatok.filter((s) => evben(s.datum));
  const kat = katekezisek.filter((s) => evben(s.datum));
  const lat = latogatasok.filter((s) => evben(s.datum));

  const valogat = (jelleg: string, napszak: string[]) => sz.filter((s) => s.jelleg === jelleg && napszak.includes(s.napszak ?? ""));
  const db = (jelleg: string, napszak: string[] = MIND) => valogat(jelleg, napszak).length;
  const letszam = (s: SzolgalatSor) => (s.ferfi === null && s.no === null ? (s.resztvevok ?? 0) : (s.ferfi ?? 0) + (s.no ?? 0));
  const reszt = (jelleg: string, napszak: string[] = MIND) => valogat(jelleg, napszak).reduce((n, s) => n + letszam(s), 0);
  const tobbDb = (jellegek: string[]) => jellegek.reduce((n, j) => n + db(j), 0);

  const e: Record<string, number> = {};
  const sugo: Record<string, number> = {};
  /** a súgó szerinti átlag: a második alkalom (de.2 / du.2) résztvevői hozzáadódnak, de az osztót nem növelik */
  const sugoAtlag = (jelleg: string, napszak: string[]) => {
    const elso = db(jelleg, [napszak[0]]);
    return hanyados(reszt(jelleg, napszak), elso > 0 ? elso : db(jelleg, napszak));
  };
  const elteres = (kulcs: string, kepletSzerint: number, sugoSzerint: number) => {
    e[kulcs] = kepletSzerint;
    if (sugoSzerint !== kepletSzerint) sugo[kulcs] = sugoSzerint;
  };

  // I. fejezet (2., 3., 23. pont)
  e.kerF = db("F. keresztelő");
  e.kerN = db("N. keresztelő");
  e.eltF = db("F. temetés");
  e.eltN = db("N. temetés");
  e.hazasEgyezo = db("Azonos esketés");
  e.hazasVegyes = db("Vegyes esketés");

  // II.1. a szolgálatok száma
  e.szVasDe = db("Vasárnapi i.t.", DE);
  e.szVasDu = db("Vasárnapi i.t.", DU);
  const unnepiJellegek = ["Ünnepi i.t.", ...UNNEPEK.map((u) => u.jelleg)];
  e.szUnnDe = unnepiJellegek.reduce((n, j) => n + db(j, DE), 0);
  e.szUnnDu = unnepiJellegek.reduce((n, j) => n + db(j, DU), 0);
  e.szHetDe = db("Hétköznapi i.t.", DE);
  e.szHetDu = db("Hétköznapi i.t.", DU);
  e.szBunDe = db("Bűnbánati i.t.", DE);
  e.szBunDu = db("Bűnbánati i.t.", DU);

  // III.1. bibliaórák
  e.bibFelnott = db("Felnőtt bibliaóra");
  e.bibIfj = db("Ifj. vagy IKE bibliaóra");
  e.bibPresb = db("Presbiteri bibliaóra");
  e.bibNoszov = db("Nőszöv. bibliaóra");
  e.bibHazas = db("Házasok bibliaórája");
  e.bibMas1 = db("Más bibliaóra 1");
  e.bibMas2 = db("Más bibliaóra 2");
  e.szBibliaora = e.bibFelnott + e.bibIfj + e.bibPresb + e.bibNoszov + e.bibHazas + e.bibMas1 + e.bibMas2;

  e.szKazualia = tobbDb(["F. keresztelő", "N. keresztelő", "F. temetés", "N. temetés", "Azonos esketés", "Vegyes esketés", "Keresztelői felkészítő", "Jegyesbeszélgetés", "Virrasztó"]);
  e.szMas = tobbDb(["Vallásos ünnepély", "Szeretetvendégség", "Imahét", "Úrvacsora templomban", "Betegúrvacsora", "Egyéb szolgálat"]);
  e.szDigitalis = db("Digitális alkalmak");

  // II.2-6. átlagok
  const atlagSor = (kulcs: string, jelleg: string, napszak: string[]) => elteres(kulcs, hanyados(reszt(jelleg, napszak), db(jelleg, napszak)), sugoAtlag(jelleg, napszak));
  atlagSor("atlVasDe", "Vasárnapi i.t.", DE);
  atlagSor("atlVasDu", "Vasárnapi i.t.", DU);
  atlagSor("atlUnnDe", "Ünnepi i.t.", DE);
  atlagSor("atlUnnDu", "Ünnepi i.t.", DU);
  // a sátoros ünnepeken a résztvevők összege szerepel
  for (const u of UNNEPEK) {
    e[`${u.kulcs}De`] = reszt(u.jelleg, DE);
    e[`${u.kulcs}Du`] = reszt(u.jelleg, DU);
  }
  // a képlet a hétköznapit a Húsvét I., a bűnbánatit a Húsvét II. résztvevőivel osztja
  elteres("atlHetDe", hanyados(reszt("Hétköznapi i.t.", DE), e.husIDe), sugoAtlag("Hétköznapi i.t.", DE));
  elteres("atlHetDu", hanyados(reszt("Hétköznapi i.t.", DU), e.husIDu), sugoAtlag("Hétköznapi i.t.", DU));
  elteres("atlBunDe", hanyados(reszt("Bűnbánati i.t.", DE), e.husIIDe), sugoAtlag("Bűnbánati i.t.", DE));
  elteres("atlBunDu", hanyados(reszt("Bűnbánati i.t.", DU), e.husIIDu), sugoAtlag("Bűnbánati i.t.", DU));

  // II.7-8. úrvacsora
  const urv = valogat("Úrvacsora templomban", MIND);
  const urvF = urv.reduce((n, s) => n + (s.ferfi ?? 0), 0);
  const urvN = urv.reduce((n, s) => n + (s.no ?? 0), 0);
  const urvKeplet = db("Úrvacsora templomban", [""]);
  elteres("urvAlkalom", urvKeplet, urv.length);
  elteres("urvF", hanyados(urvF, urvKeplet), hanyados(urvF, urv.length));
  elteres("urvN", hanyados(urvN, urvKeplet), hanyados(urvN, urv.length));

  // III.2-5., 8.
  e.unnepelyek = db("Vallásos ünnepély");
  e.szeretetvendegsegek = db("Szeretetvendégség");
  e.imahetAtlag = hanyados(reszt("Imahét"), db("Imahét"));
  e.latogatasCsalad = lat.filter((l) => l.jelleg === "CsL").length;
  e.latogatasBeteg = lat.filter((l) => l.jelleg === "BL").length;
  e.presbFelkeszito = db("Presbiteri felkészítő");

  // V. vallásos oktatás: az átlag osztója a vallásórás hetek száma (= az 1. csoport óráinak száma)
  const vallasora = kat.filter((k) => k.jelleg.startsWith("Vallásóra"));
  e.vallasoraAtlag = hanyados(vallasora.reduce((n, k) => n + (k.reszt ?? 0), 0), kat.filter((k) => k.jelleg === "Vallásóra 1. csoport").length);
  e.vallasorak = vallasora.length;
  e.gyermekIt = kat.filter((k) => k.jelleg === "Gyermekistentisztelet").length;
  e.vasarnapiIskola = kat.filter((k) => k.jelleg === "Vasárnapi iskola").length;

  const figyelmeztetesek: string[] = [];
  const atsorolSz = sz.filter((s) => !SZOLGALAT_JELLEGEK.includes(s.jelleg)).length;
  if (atsorolSz) figyelmeztetesek.push(`${atsorolSz} szolgálati alkalom jellege átsorolandó (régi típus) – addig nem számít bele a jelentésbe.`);
  const atsorolKat = kat.filter((k) => !KATEKEZIS_JELLEGEK.includes(k.jelleg)).length;
  if (atsorolKat) figyelmeztetesek.push(`${atsorolKat} katekézis-bejegyzés jellege átsorolandó – a lista valamelyik elemét kell választani.`);
  const bontatlan = sz.filter((s) => s.ferfi === null && s.no === null && (s.resztvevok ?? 0) > 0).length;
  if (bontatlan) figyelmeztetesek.push(`${bontatlan} régi alkalomnál nincs férfi / nő bontás – az úrvacsorával élők átlagába csak a bontott alkalmak résztvevői számítanak.`);

  const perselyBani = sz.reduce((n, s) => n + (s.perselyBani ?? 0), 0) + kat.reduce((n, k) => n + (k.perselyBani ?? 0), 0);
  return { ertekek: e, sugo, perselyBani, figyelmeztetesek };
}

export type Ertek = number | string;
export type Ertekek = Record<string, Ertek | undefined>;

export const szamErtek = (v: Ertekek, kulcs: string): number => {
  const n = Number(v[kulcs] ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** A „Jelentés” lap képletekkel számolt értékei a (végleges) Adatlap-értékekből. */
export function szarmaztat(v: Ertekek) {
  const n = (k: string) => szamErtek(v, k);
  const kerEgyutt = n("kerF") + n("kerN");
  const eltEgyutt = n("eltF") + n("eltN");
  const lelekF = n("elozoF") + n("kerF") - n("eltF") + n("tertF") - n("kitF") + n("beF") - n("kiF") - n("kulF");
  const lelekN = n("elozoN") + n("kerN") - n("eltN") + n("tertN") - n("kitN") + n("beN") - n("kiN") - n("kulN");
  const lelek = lelekF + lelekN;
  const elozo = n("elozoF") + n("elozoN");
  /** a százalékszámítás osztója (S64): nulla lélekszámnál 1 */
  const alap = lelek === 0 ? 1 : lelek;
  const szazalek = (x: number, tizedes = 2) => kerekit((x * 100) / alap, tizedes);

  const szolgalatOsszes = ["szVasDe", "szVasDu", "szUnnDe", "szUnnDu", "szHetDe", "szHetDu", "szBunDe", "szBunDu", "szBibliaora", "szKazualia", "szMas", "szDigitalis"].reduce((s, k) => s + n(k), 0);
  const parAtlag = (de: string, du: string) => {
    const egyutt = kerekit(n(de) + n(du), 2);
    return { egyutt, deSzazalek: szazalek(n(de)), duSzazalek: szazalek(n(du)), egyuttSzazalek: szazalek(egyutt) };
  };
  const unnep = (de: string, du: string) => {
    const egyutt = kerekit(n(de) + n(du), 2);
    return { egyutt, deSzazalek: szazalek(n(de), 1), duSzazalek: szazalek(n(du), 1), egyuttSzazalek: szazalek(egyutt, 1) };
  };
  const urvEgyutt = kerekit(n("urvF") + n("urvN"), 1);
  const egyenleg = kerekit(n("elozoEgyenleg") + n("osszbevetel") - n("osszkiadas"), 2);

  return {
    kerEgyutt,
    eltEgyutt,
    termSzaporulat: kerEgyutt > eltEgyutt ? kerEgyutt - eltEgyutt : null,
    termApadas: eltEgyutt > kerEgyutt ? eltEgyutt - kerEgyutt : null,
    tertEgyutt: n("tertF") + n("tertN"),
    kitEgyutt: n("kitF") + n("kitN"),
    beEgyutt: n("beF") + n("beN"),
    kiEgyutt: n("kiF") + n("kiN"),
    kulEgyutt: n("kulF") + n("kulN"),
    elozoEgyutt: elozo,
    altSzaporulat: lelek > elozo ? lelek - elozo : null,
    altApadas: elozo > lelek ? elozo - lelek : null,
    lelekF,
    lelekN,
    lelek,
    nemzetisegOsszes: n("roman") + n("nemet") + n("roma") + n("masNemzetDb"),
    csaladOsszes: n("csaladEgyezo") + n("csaladVegyes") + n("csaladOzvegy") + n("csaladEgyedulallo"),
    hazasOsszes: n("hazasEgyezo") + n("hazasVegyes"),
    szolgalatOsszes,
    vasEgyutt: n("szVasDe") + n("szVasDu"),
    unnEgyutt: n("szUnnDe") + n("szUnnDu"),
    hetEgyutt: n("szHetDe") + n("szHetDu"),
    bunEgyutt: n("szBunDe") + n("szBunDu"),
    atlVas: parAtlag("atlVasDe", "atlVasDu"),
    atlUnn: parAtlag("atlUnnDe", "atlUnnDu"),
    atlHet: parAtlag("atlHetDe", "atlHetDu"),
    atlBun: parAtlag("atlBunDe", "atlBunDu"),
    satoros: Object.fromEntries(UNNEPEK.map((u) => [u.kulcs, unnep(`${u.kulcs}De`, `${u.kulcs}Du`)])),
    urvEgyutt,
    urvSzazalek: szazalek(urvEgyutt, 0),
    bibliaoraOsszes: n("bibFelnott") + n("bibIfj") + n("bibPresb") + n("bibNoszov") + n("bibHazas") + n("bibMas1") + n("bibMas2"),
    imahetSzazalek: szazalek(n("imahetAtlag")),
    konfEgyutt: n("konfFiu") + n("konfLany"),
    fenntartasLelkenkent: kerekit(n("fenntartasEves") / alap, 2),
    perselyLelkenkent: kerekit(n("perselyEves") / alap, 2),
    egyenleg,
    zaras: kerekit(egyenleg + n("kintlevosegek") - n("tartozasok"), 2),
    ingatlanOsszes: kerekit(n("ujBeruhazas") + n("altalanosJavitas") + n("karbantartas"), 2),
  };
}

export type Szarmaztatott = ReturnType<typeof szarmaztat>;

/* -------------------------------------------------------------------------------------------- többéves összesítő */

const OSSZEG_KULCSOK = [
  "kerF", "kerN", "eltF", "eltN", "tertF", "tertN", "kitF", "kitN", "beF", "beN", "kiF", "kiN", "kulF", "kulN",
  "hazasEgyezo", "hazasVegyes", "hazasAzonosNemz", "hazasNemAzonosNemz",
  "szVasDe", "szVasDu", "szUnnDe", "szUnnDu", "szHetDe", "szHetDu", "szBunDe", "szBunDu", "szBibliaora", "szKazualia", "szMas", "szDigitalis",
  "urvAlkalom", "bibFelnott", "bibIfj", "bibPresb", "bibNoszov", "bibHazas", "bibMas1", "bibMas2", "unnepelyek", "szeretetvendegsegek",
  "latogatasCsalad", "latogatasBeteg", "presbFelkeszito", "fegyelmiDb", "kozgyulesek",
  "vallasorak", "gyermekIt", "vasarnapiIskola", "konfI", "kiskonfReszt", "konfII", "konfFiu", "konfLany", "atteroKonf",
  "diakIntezmenyOsszeg", "diakRendszeresOsszeg", "diakAlkalmiOsszeg",
  "fenntartasEves", "perselyEves", "osszbevetel", "osszkiadas", "ujBeruhazas", "altalanosJavitas", "karbantartas", "alapeszkoz", "adomanyErtek",
];
const ATLAG_KULCSOK = [
  "atlVasDe", "atlVasDu", "atlUnnDe", "atlUnnDu", "atlHetDe", "atlHetDu", "atlBunDe", "atlBunDu", "urvF", "urvN", "imahetAtlag", "vallasoraAtlag",
  ...UNNEPEK.flatMap((u) => [`${u.kulcs}De`, `${u.kulcs}Du`]),
];

/**
 * A munkafüzet „Összesítő” oszlopa: a kezdő adatok (előző évi lélekszám, előző évi egyenleg) az első évből, a mozgások és
 * darabszámok összeadva, az átlagok az évek átlaga. A többi (szöveges, állapot jellegű) sor üres.
 */
export function osszesito(evek: Ertekek[]): Ertekek {
  const ki: Ertekek = {};
  if (evek.length === 0) return ki;
  const osszeg = (k: string) => kerekit(evek.reduce((s, e) => s + szamErtek(e, k), 0), 2);
  for (const k of ["elozoF", "elozoN", "elozoEgyenleg", "egyhazmegye", "egyhazkozseg", "lelkipasztor", "gondnokCim", "gondnokNev"]) {
    ki[k] = k.startsWith("elozo") ? evek[0][k] : evek[evek.length - 1][k];
  }
  for (const k of OSSZEG_KULCSOK) ki[k] = osszeg(k);
  for (const k of ATLAG_KULCSOK) ki[k] = kerekit(osszeg(k) / evek.length, 2);
  return ki;
}

/* -------------------------------------------------------------------------------------------- statisztika */

export interface TipusSor {
  jelleg: string;
  deDb: number;
  duDb: number;
  ferfi: number;
  no: number;
  osszes: number;
  atlag: number | null;
  perselyBani: number;
}

/** A szolgálati lap segédtáblája: alkalmak és résztvevők jellegenként (a lista sorrendjében). */
export function tipusStatisztika(ev: number, szolgalatok: SzolgalatSor[]): TipusSor[] {
  const sz = szolgalatok.filter((s) => s.datum.startsWith(`${ev}-`));
  const jellegek = [...SZOLGALAT_JELLEGEK, ...new Set(sz.map((s) => s.jelleg).filter((j) => !SZOLGALAT_JELLEGEK.includes(j)))];
  return jellegek.flatMap((jelleg) => {
    const sorok = sz.filter((s) => s.jelleg === jelleg);
    if (sorok.length === 0) return [];
    const ferfi = sorok.reduce((n, s) => n + (s.ferfi ?? 0), 0);
    const no = sorok.reduce((n, s) => n + (s.no ?? 0), 0);
    const osszes = sorok.reduce((n, s) => n + (s.ferfi === null && s.no === null ? (s.resztvevok ?? 0) : (s.ferfi ?? 0) + (s.no ?? 0)), 0);
    const du = sorok.filter((s) => DU.includes(s.napszak ?? "")).length;
    return [{ jelleg, deDb: sorok.length - du, duDb: du, ferfi, no, osszes, atlag: kerekit(osszes / sorok.length, 2), perselyBani: sorok.reduce((n, s) => n + (s.perselyBani ?? 0), 0) }];
  });
}
