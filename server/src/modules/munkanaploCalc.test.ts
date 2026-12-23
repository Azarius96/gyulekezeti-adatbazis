import test from "node:test";
import assert from "node:assert/strict";
import {
  KATEKEZIS_JELLEGEK, SZOLGALAT_JELLEGEK,
  kerekit, naploErtekek, osszesito, szarmaztat, tipusStatisztika,
  type KatekezisSor, type SzolgalatSor,
} from "./munkanaploCalc.js";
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
