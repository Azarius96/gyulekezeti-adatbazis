import test from "node:test";
import assert from "node:assert/strict";
import {
  KATEKEZIS_JELLEGEK, SZOLGALAT_JELLEGEK,
  kerekit, naploErtekek, osszesito, szarmaztat, tipusStatisztika,
  type KatekezisSor, type SzolgalatSor,
} from "./munkanaploCalc.js";
import { KONYVEK, enekSzamok, igehelyek } from "./munkanaploHivatkozas.js";
import { elemez, type ElemzesSzolgalat } from "./munkanaploElemzes.js";
import { EGYHAZMEGYEK, JELENTES_MEZOK, MEZO_KULCS_SZERINT, mezoErtek } from "./jelentesMezok.js";

// Minden adat kitalált.
const sz = (datum: string, jelleg: string, ferfi: number | null = null, no: number | null = null, napszak: string | null = null, extra: Partial<SzolgalatSor> = {}): SzolgalatSor => ({
  datum, jelleg, ferfi, no, napszak, ...extra,
});
const kat = (datum: string, jelleg: string, reszt: number | null): KatekezisSor => ({ datum, jelleg, reszt });

test("a listák a munkafüzet szerintiek", () => {
  assert.equal(SZOLGALAT_JELLEGEK.length, 37);
  assert.equal(new Set(SZOLGALAT_JELLEGEK).size, 37);
  assert.equal(SZOLGALAT_JELLEGEK[0], "Vasárnapi i.t.");
  assert.equal(SZOLGALAT_JELLEGEK[36], "Presbiteri felkészítő");
  assert.equal(KATEKEZIS_JELLEGEK.length, 11);
  assert.equal(EGYHAZMEGYEK.length, 15);
});

test("ROUND az Excel szerint: a fél a nullától el", () => {
  assert.equal(kerekit(2.25, 1), 2.3);
  assert.equal(kerekit(1.005, 2), 1.01);
  assert.equal(kerekit(-2.5, 0), -3);
});

test("szolgálatok száma és átlagok: napszak, második alkalom", () => {
  const r = naploErtekek(2027, [
    sz("2027-01-03", "Vasárnapi i.t.", 40, 60),
    sz("2027-01-03", "Vasárnapi i.t.", 40, 60, "De.2"), // ugyanaznap a második gyülekezet: hozzáadódik
    sz("2027-01-10", "Vasárnapi i.t.", 20, 31),
    sz("2027-01-10", "Vasárnapi i.t.", 5, 8, "Du."),
    sz("2027-01-17", "Vasárnapi i.t.", 6, 8, "Du."),
    sz("2026-12-27", "Vasárnapi i.t.", 100, 100), // más év
  ], [], []);
  assert.equal(r.ertekek.szVasDe, 3); // II.1.a: minden alkalom
  assert.equal(r.ertekek.szVasDu, 2);
  assert.equal(r.ertekek.atlVasDe, 83.7); // a munkafüzet képlete a de.2-t is osztóba veszi
  assert.equal(r.sugo.atlVasDe, 125.5); // súgó: (100 + 100 + 51) / 2
  assert.equal(r.ertekek.atlVasDu, 13.5);
  assert.equal(r.sugo.atlVasDu, undefined);
});

test("ünnepek: a sátoros ünnepeken összeg, a II.1.b-be beleszámítanak", () => {
  const r = naploErtekek(2027, [
    sz("2027-01-01", "Ünnepi i.t.", 10, 20),
    sz("2027-03-28", "Húsvét I. it.", 50, 70),
    sz("2027-03-28", "Húsvét I. it.", 10, 10, "Du."),
    sz("2027-12-25", "Karácsony I. it.", 40, 40),
    sz("2027-12-25", "Karácsony I. it.", 5, 5, "De.2"),
  ], [], []);
  assert.equal(r.ertekek.szUnnDe, 4);
  assert.equal(r.ertekek.szUnnDu, 1);
  assert.equal(r.ertekek.atlUnnDe, 30);
  assert.equal(r.ertekek.husIDe, 120);
  assert.equal(r.ertekek.husIDu, 20);
  assert.equal(r.ertekek.karIDe, 90);
  assert.equal(r.ertekek.punIDe, 0);
});

test("hétköznapi és bűnbánati átlag: a munkafüzet képlete, a helyes osztó szerinti szám külön", () => {
  const r = naploErtekek(2027, [
    sz("2027-02-03", "Hétköznapi i.t.", 4, 6, "Du."),
    sz("2027-02-10", "Hétköznapi i.t.", 8, 13, "Du."),
    sz("2027-03-22", "Bűnbánati i.t.", 10, 20, "Du."),
    sz("2027-03-28", "Húsvét I. it.", 30, 70, "Du."),
    sz("2027-03-29", "Húsvét II. it.", 20, 40, "Du."),
  ], [], []);
  assert.equal(r.ertekek.atlHetDu, 0.3); // 31 / Húsvét I. du. résztvevői (100)
  assert.equal(r.sugo.atlHetDu, 15.5);
  assert.equal(r.ertekek.atlBunDu, 0.5); // 30 / Húsvét II. du. résztvevői (60)
  assert.equal(r.sugo.atlBunDu, 30);
  assert.equal(r.ertekek.atlHetDe, 0);
});

test("úrvacsora: minden napszak számít; a férfiak és nők átlaga", () => {
  const r = naploErtekek(2027, [
    sz("2027-03-28", "Úrvacsora templomban", 30, 41),
    sz("2027-05-16", "Úrvacsora templomban", 20, 30, "Du."),
  ], [], []);
  assert.equal(r.ertekek.urvAlkalom, 1);
  assert.equal(r.sugo.urvAlkalom, 2);
  assert.equal(r.ertekek.urvF, 50);
  assert.equal(r.ertekek.urvN, 71);
  assert.equal(r.sugo.urvF, 25);
  assert.equal(r.sugo.urvN, 35.5);
  assert.equal(r.ertekek.szMas, 2);
});

test("I. fejezet, bibliaórák, kazuáliák, más és digitális alkalmak, látogatások", () => {
  const egy = (j: string, n = 1) => Array.from({ length: n }, () => sz("2027-05-05", j, 1, 2));
  const r = naploErtekek(2027, [
    ...egy("F. keresztelő", 2), ...egy("N. keresztelő"), ...egy("F. temetés"), ...egy("N. temetés", 3), ...egy("Azonos esketés"), ...egy("Vegyes esketés", 2),
    ...egy("Keresztelői felkészítő"), ...egy("Jegyesbeszélgetés"), ...egy("Virrasztó", 2),
    ...egy("Felnőtt bibliaóra", 3), ...egy("Ifj. vagy IKE bibliaóra", 2), ...egy("Presbiteri bibliaóra"), ...egy("Nőszöv. bibliaóra"), ...egy("Házasok bibliaórája"), ...egy("Más bibliaóra 1", 2), ...egy("Más bibliaóra 2"),
    ...egy("Vallásos ünnepély"), ...egy("Szeretetvendégség", 2), ...egy("Imahét", 4), ...egy("Betegúrvacsora"), ...egy("Egyéb szolgálat"), ...egy("Digitális alkalmak", 5), ...egy("Presbiteri felkészítő", 2),
  ], [], [
    { datum: "2027-01-05", jelleg: "CsL" }, { datum: "2027-01-06", jelleg: "CsL" }, { datum: "2027-01-07", jelleg: "BL" }, { datum: "2028-01-07", jelleg: "BL" },
  ]);
  const e = r.ertekek;
  assert.deepEqual([e.kerF, e.kerN, e.eltF, e.eltN, e.hazasEgyezo, e.hazasVegyes], [2, 1, 1, 3, 1, 2]);
  assert.equal(e.szKazualia, 2 + 1 + 1 + 3 + 1 + 2 + 1 + 1 + 2);
  assert.deepEqual([e.bibFelnott, e.bibIfj, e.bibPresb, e.bibNoszov, e.bibHazas, e.bibMas1, e.bibMas2, e.szBibliaora], [3, 2, 1, 1, 1, 2, 1, 11]);
  assert.equal(e.szMas, 1 + 2 + 4 + 1 + 1);
  assert.equal(e.szDigitalis, 5);
  assert.equal(e.presbFelkeszito, 2);
  assert.deepEqual([e.unnepelyek, e.szeretetvendegsegek, e.imahetAtlag, e.latogatasCsalad, e.latogatasBeteg], [1, 2, 3, 2, 1]);
});

test("vallásóra: az átlag osztója az 1. csoport óráinak száma (a súgó példája)", () => {
  const r = naploErtekek(2027, [], [
    kat("2027-01-05", "Vallásóra 1. csoport", 10),
    kat("2027-01-05", "Vallásóra 2. csoport", 20),
    kat("2027-01-12", "Vallásóra 1. csoport", 12),
    kat("2027-01-12", "Vallásóra 2. csoport", 18),
    kat("2027-01-13", "Gyermekistentisztelet", 9),
    kat("2027-01-14", "Vasárnapi iskola", 7),
    kat("2027-01-14", "Elsőéves konf. felkészítő", 5),
  ], []);
  assert.equal(r.ertekek.vallasoraAtlag, 30);
  assert.equal(r.ertekek.vallasorak, 4);
  assert.equal(r.ertekek.gyermekIt, 1);
  assert.equal(r.ertekek.vasarnapiIskola, 1);
});

test("perselypénz összege és figyelmeztetések a régi bejegyzésekre", () => {
  const r = naploErtekek(2027, [
    sz("2027-01-03", "Vasárnapi i.t.", null, null, null, { resztvevok: 50, perselyBani: 12345 }),
    sz("2027-01-04", "TEMETES"),
  ], [{ datum: "2027-01-05", jelleg: "vallás", reszt: 3, perselyBani: 655 }], []);
  assert.equal(r.perselyBani, 13000);
  assert.equal(r.ertekek.atlVasDe, 50); // régi, nem bontott résztvevőszám
  assert.equal(r.figyelmeztetesek.length, 3);
});

test("jelentés: lélekszám, szaporulat, családok, százalékok, pénzügyek", () => {
  const d = szarmaztat({
    elozoF: 100, elozoN: 120, kerF: 3, kerN: 2, eltF: 4, eltN: 4, tertF: 1, kitN: 2, beF: 5, beN: 5, kiF: 1, kulN: 3,
    csaladEgyezo: 50, csaladVegyes: 10, csaladOzvegy: 12, csaladEgyedulallo: 8,
    szVasDe: 50, szVasDu: 20, szBibliaora: 7, szDigitalis: 1, atlVasDe: 45, atlVasDu: 11.5, husIDe: 100, urvF: 30.2, urvN: 40.3,
    fenntartasEves: 22300, perselyEves: 4460, elozoEgyenleg: 1000.5, osszbevetel: 30000, osszkiadas: 25000, kintlevosegek: 200, tartozasok: 50,
    ujBeruhazas: 10, altalanosJavitas: 20.5, karbantartas: 30,
  });
  assert.deepEqual([d.kerEgyutt, d.eltEgyutt, d.termSzaporulat, d.termApadas], [5, 8, null, 3]);
  assert.deepEqual([d.lelekF, d.lelekN, d.lelek, d.elozoEgyutt], [104, 118, 222, 220]);
  assert.deepEqual([d.altSzaporulat, d.altApadas], [2, null]);
  assert.equal(d.csaladOsszes, 80);
  assert.equal(d.szolgalatOsszes, 78);
  assert.equal(d.atlVas.egyutt, 56.5);
  assert.equal(d.atlVas.deSzazalek, 20.27);
  assert.equal(d.satoros.husI.deSzazalek, 45);
  assert.equal(d.urvEgyutt, 70.5);
  assert.equal(d.urvSzazalek, 32);
  assert.equal(d.fenntartasLelkenkent, 100.45);
  assert.equal(d.egyenleg, 6000.5);
  assert.equal(d.zaras, 6150.5);
  assert.equal(d.ingatlanOsszes, 60.5);
  // üres lélekszámnál nincs nullával osztás
  assert.equal(szarmaztat({ atlVasDe: 2 }).atlVas.deSzazalek, 200);
});

test("többéves összesítő: kezdő adat az első évből, összegek és átlagok", () => {
  const o = osszesito([
    { elozoF: 100, elozoN: 110, elozoEgyenleg: 500, kerF: 2, atlVasDe: 40, osszbevetel: 100.1, lelkipasztor: "A" },
    { elozoF: 101, elozoN: 111, kerF: 3, atlVasDe: 45, osszbevetel: 200.2, lelkipasztor: "B" },
  ]);
  assert.deepEqual([o.elozoF, o.elozoN, o.elozoEgyenleg, o.kerF, o.atlVasDe, o.osszbevetel, o.lelkipasztor], [100, 110, 500, 5, 42.5, 300.3, "B"]);
  assert.equal(o.valasztok, undefined);
  assert.deepEqual(osszesito([]), {});
});

test("statisztika jellegenként, de./du. bontásban", () => {
  const t = tipusStatisztika(2027, [
    sz("2027-01-10", "Vasárnapi i.t.", 10, 20, "Du."),
    sz("2027-01-03", "Vasárnapi i.t.", 30, 40, null, { perselyBani: 100 }),
    sz("2027-01-04", "Virrasztó", 5, 5),
  ]);
  assert.deepEqual(t.map((x) => x.jelleg), ["Vasárnapi i.t.", "Virrasztó"]);
  assert.deepEqual([t[0].deDb, t[0].duDb, t[0].osszes, t[0].atlag, t[0].perselyBani], [1, 1, 100, 50, 100]);
});

test("adatlap mezők: egyedi kulcsok, minden naplóból számolt érték létező mező, ellenőrzés", () => {
  assert.equal(MEZO_KULCS_SZERINT.size, JELENTES_MEZOK.length);
  const ures = naploErtekek(2027, [], [], []);
  for (const k of Object.keys(ures.ertekek)) assert.ok(MEZO_KULCS_SZERINT.has(k), k);
  const m = (k: string) => MEZO_KULCS_SZERINT.get(k)!;
  assert.deepEqual(mezoErtek(m("kerF"), 0), { ertek: 0 });
  assert.deepEqual(mezoErtek(m("kerF"), null), { ertek: null });
  assert.ok("hiba" in mezoErtek(m("kerF"), -1));
  assert.ok("hiba" in mezoErtek(m("kerF"), 1.5));
  assert.ok("hiba" in mezoErtek(m("kerF"), "3"));
  assert.deepEqual(mezoErtek(m("elozoEgyenleg"), -12.5), { ertek: -12.5 });
  assert.deepEqual(mezoErtek(m("imahet"), "vendégszolgálatokkal"), { ertek: "vendégszolgálatokkal" });
  assert.ok("hiba" in mezoErtek(m("imahet"), "talán"));
  assert.ok("hiba" in mezoErtek(m("presbiteriDatum"), "2027-02-30"));
  assert.deepEqual(mezoErtek(m("terv1"), "  x  "), { ertek: "x" });
  assert.ok("hiba" in mezoErtek(m("terv1"), "x".repeat(401)));
});

/* -------------------------------------------------------------------------------------------- lelkészi statisztika */

const cimek = (s: string) => igehelyek(s).helyek.map((h) => h.cim);

test("igehely: a 66 könyv, rövidítések és írásmódok", () => {
  assert.equal(KONYVEK.length, 66);
  assert.equal(KONYVEK.filter((k) => k.szovetseg === "O").length, 39);
  for (const k of KONYVEK) assert.deepEqual(cimek(`${k.rov} 1`), [k.fejezetek === 1 ? `${k.rov} 1,1` : `${k.rov} 1`], k.rov);
  const parok: [string, string][] = [
    ["Mt 22.8-10", "Mt 22,8–10"], ["Rm1,17", "Róm 1,17"], ["Róma 16,17-20", "Róm 16,17–20"], ["I. Móz 3,1", "1Móz 3,1"],
    ["1 Kor 13", "1Kor 13"], ["1Moz 42,1-2", "1Móz 42,1–2"], ["Ezs 42,1", "Ézs 42,1"], ["Ez 17,1", "Ez 17,1"], ["Ezsd 1,1", "Ezsd 1,1"],
    ["Jn 3,16", "Jn 3,16"], ["1Jn 3,16", "1Jn 3,16"], ["Jón 2,1", "Jón 2,1"], ["Jóel 2,1", "Jóel 2,1"], ["Ap. Csel. 2,1-4", "ApCsel 2,1–4"],
    ["Jel, 17, 9-18", "Jel 17,9–18"], ["Lk 12, 22-26. 28. 31-32", "Lk 12,22–26.28.31–32"], ["Mt 6,1-8,14-21", "Mt 6,1–8.14–21"],
    ["Mt 5,48-6,4", "Mt 5,48–6,4"], ["Mt 5.17-", "Mt 5,17"], ["90. zsoltár", "Zsolt 90"], ["Jakab 3", "Jak 3"], ["Júd 24", "Júd 1,24"],
  ];
  for (const [be, ki] of parok) assert.deepEqual(cimek(be), [ki], be);
  assert.deepEqual(cimek("Mt 5,1-12; 6,9 és Zsolt 23"), ["Mt 5,1–12", "Mt 6,9", "Zsolt 23"]);
  for (const s of ["", " ", "-", null]) assert.deepEqual(igehelyek(s), { helyek: [], hiba: null });
});

test("igehely: amit nem értünk, azt jelezzük, nem találgatjuk", () => {
  for (const s of ["Szabad ige", "Kor 13", "Jak 1-22", "2Sám 12-15-23", "Mt 40,1", "Mt 5,9-3", "Zsolt"]) assert.ok(igehelyek(s).hiba, s);
  assert.deepEqual(igehelyek("Jak 1-22").helyek.map((h) => [h.konyv.rov, h.szakaszok.length]), [["Jak", 0]]);
  assert.equal(igehelyek("Zsolt 90; valami").helyek.length, 1);
  assert.ok(igehelyek("Zsolt 90; valami").hiba);
});

test("énekszámok: versszakok, több ének, zsoltárjelölés", () => {
  const parok: [string, number[]][] = [
    ["151", [151]], ["151.", [151]], ["90. zsoltár", [90]], ["Zs 90,1-3", [90]], ["151,1.4", [151]], ["151 1-3. v.", [151]],
    ["254, 262", [254, 262]], ["151; 25", [151, 25]], ["90/1,3", [90]], ["25 és 447", [25, 447]], ["151. dicséret", [151]], ["", []],
  ];
  for (const [be, ki] of parok) assert.deepEqual(enekSzamok(be), { szamok: ki, hiba: null }, be);
  for (const s of ["Tebenned bíztunk", "0", "1234", "200. zsoltár"]) assert.ok(enekSzamok(s).hiba, s);
});

const alk = (datum: string, extra: Partial<ElemzesSzolgalat> = {}): ElemzesSzolgalat => ({
  datum, jelleg: "Vasárnapi i.t.", alapige: null, olvasas: null, enekek: [], ferfi: null, no: null, szolgalt: null, ...extra,
});
const ures = { katekezisek: [], latogatasok: [] };

test("statisztika: napok, ismétlés, régen énekelt, előző évi átlag", () => {
  const r = elemez(
    {
      ...ures,
      szolgalatok: [
        alk("2026-02-01", { ferfi: 10, no: 20, enekek: ["25"] }),
        alk("2027-01-03", { alapige: "Mt 22,8-10", olvasas: "Ézs 5,1", enekek: ["90", "151", "90"], ferfi: 10, no: 10 }),
        alk("2027-01-03", { alapige: "Mt 22,8-10", enekek: ["90"], ferfi: 20, no: 20 }), // ugyanaznap másik helyen
        alk("2027-03-07", { alapige: "Mt 22,1-14", enekek: ["90", "x"] }),
        alk("2027-03-09", { alapige: "Mt 22,9", jelleg: "Betegúrvacsora" }),
        alk("2027-12-26", { alapige: "Jn 1,1" }), // a kért időszakon kívül
      ],
    },
    { tol: "2027-01-01", ig: "2027-06-30", ma: "2027-08-01" },
  );
  const mt = r.ige.konyvek.find((k) => k.rov === "Mt")!;
  assert.equal(mt.alapige.napok, 3);
  assert.equal(mt.alapige.alkalmak.length, 4);
  assert.equal(mt.alapige.utolso, "2027-03-09");
  assert.equal(r.ige.konyvek.find((k) => k.rov === "Jn")!.alapige.utolso, null);
  assert.deepEqual(r.ige.ismetlodo.map((i) => [i.mezo, i.napok, i.legkisebbKoz]), [["alapige", 2, 63]]);
  assert.deepEqual(r.enek.lista.map((e) => [e.szam, e.napok]), [[90, 2], [151, 1]]);
  assert.deepEqual(r.enek.regen.map((e) => [e.szam, e.utolso]), [[25, "2026-02-01"], [151, "2027-01-03"], [90, "2027-03-07"]]);
  assert.equal(r.enek.nemErtett.length, 1);
  assert.deepEqual(r.jelenlet.vasarnap, { atlag: 30, alkalom: 2 });
  assert.deepEqual(r.jelenlet.elozoEv, { atlag: 30, alkalom: 1 });
});

test("statisztika: úrvacsora naponként, látogatott családok", () => {
  const r = elemez(
    {
      szolgalatok: [
        alk("2027-04-04", { jelleg: "Úrvacsora templomban", ferfi: 5, no: 7 }),
        alk("2027-04-04", { jelleg: "Úrvacsora templomban", ferfi: 1, no: 2 }),
      ],
      katekezisek: [{ datum: "2027-02-01", jelleg: "Vallásóra 1. csoport", reszt: 4 }, { datum: "2027-02-08", jelleg: "Vallásóra 1. csoport", reszt: null }],
      latogatasok: [
        { datum: "2026-01-05", jelleg: "CsL", csalad: "Minta Család", szemelyId: null },
        { datum: "2027-01-05", jelleg: "BL", csalad: "Példa Anna", szemelyId: "p1" },
        { datum: "2027-02-05", jelleg: "BL", csalad: "Példa A.", szemelyId: "p1" },
      ],
    },
    { tol: "2027-01-01", ig: "2027-12-31", ma: "2027-06-01" },
  );
  assert.deepEqual(r.jelenlet.urvacsora, [{ datum: "2027-04-04", ferfi: 6, no: 9, osszes: 15 }]);
  assert.deepEqual(r.jelenlet.katekezis, [{ jelleg: "Vallásóra 1. csoport", alkalom: 2, atlag: 4 }]);
  assert.equal(r.latogatas.bl, 2);
  assert.deepEqual(r.latogatas.csaladok.map((c) => [c.nev, c.db]), [["Példa A.", 2]]);
  assert.deepEqual(r.latogatas.regen.map((c) => c.nev), ["Minta Család"]);
});
