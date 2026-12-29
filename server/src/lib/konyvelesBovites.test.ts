import test from "node:test";
import assert from "node:assert/strict";
import { atvezetesKod, atvezetesNev, BANK_BETUK, szamlaSorrend } from "./atvezetesKod.js";
import { egyhazmegyeTipus, keruletFejlec, tetelTiltott, tiltottTetelek, FENNTARTOTT_UZENET } from "./fenntartottTetel.js";
import { atertekeles, devizaLejBani, jokerEgyezik, kiadasSzamok, modositasOszlopok } from "./konyvelesSeged.js";

// ---------- átvezetési szimbólumok (Hibak C198:E1137) ----------

test("átvezetés: a kassza a bankból kap készpénzt: 300.nn", () => {
  assert.equal(atvezetesKod("BEVETEL", "A", "K"), "300.01");
  assert.equal(atvezetesKod("BEVETEL", "T", "K"), "300.20");
  assert.equal(atvezetesKod("BEVETEL", "F", "K"), "300.06");
});

test("átvezetés: a bank a kasszából kap készpénzletétet: 30k.01", () => {
  assert.equal(atvezetesKod("BEVETEL", "K", "A"), "301.01");
  assert.equal(atvezetesKod("BEVETEL", "K", "B"), "302.01");
  assert.equal(atvezetesKod("BEVETEL", "K", "T"), "320.01");
});

test("átvezetés: bank -> bank bevételi oldal (a saját számla kimarad a számozásból)", () => {
  // az Excelben: Hibak C222 = AA102 -> 301.02 ("Átutalva a(z) B számláról - A")
  assert.equal(atvezetesKod("BEVETEL", "B", "A"), "301.02");
  assert.equal(atvezetesKod("BEVETEL", "T", "A"), "301.20");
  // a B számla első forrása az A (302.02), a másodikE a C (302.03)
  assert.equal(atvezetesKod("BEVETEL", "A", "B"), "302.02");
  assert.equal(atvezetesKod("BEVETEL", "C", "B"), "302.03");
  assert.equal(atvezetesKod("BEVETEL", "S", "T"), "320.20");
});

test("átvezetés: kiadási oldal 400.nn / 40k.01 / 40k.mm", () => {
  assert.equal(atvezetesKod("KIADAS", "K", "A"), "400.01");
  assert.equal(atvezetesKod("KIADAS", "K", "T"), "400.20");
  assert.equal(atvezetesKod("KIADAS", "A", "K"), "401.01");
  assert.equal(atvezetesKod("KIADAS", "B", "K"), "402.01");
  assert.equal(atvezetesKod("KIADAS", "A", "B"), "401.02");
  assert.equal(atvezetesKod("KIADAS", "B", "A"), "402.02");
  assert.equal(atvezetesKod("KIADAS", "B", "C"), "402.03");
  assert.equal(atvezetesKod("KIADAS", "T", "S"), "420.20");
});

test("átvezetés: érvénytelen betű vagy azonos számla -> null", () => {
  assert.equal(atvezetesKod("KIADAS", "A", "A"), null);
  assert.equal(atvezetesKod("KIADAS", "ZZ", "A"), null);
  assert.equal(atvezetesKod("BEVETEL", "K", "K"), null);
});

test("a hivatalos tábla (kassza + 19 bankszámla) 760 kódja egyedi", () => {
  const szamlak = BANK_BETUK.slice(0, 20); // A-T, benne a kassza "K"
  const lista = szamlak.flatMap((honnan) =>
    szamlak.flatMap((hova) => (["BEVETEL", "KIADAS"] as const).flatMap((irany) => (honnan === hova ? [] : [`${irany}|${atvezetesKod(irany, honnan, hova)}`]))),
  );
  assert.equal(lista.length, 760);
  assert.equal(new Set(lista).size, 760);
  for (const s of lista) assert.match(s, /^(BEVETEL\|3|KIADAS\|4)\d\d\.\d\d$/);
});

test("a huszadik utáni bankszámlák is kapnak egyedi átvezetési kódot, a betűjel sorrendjében", () => {
  const utolso = BANK_BETUK[BANK_BETUK.length - 1];
  assert.equal(atvezetesKod("BEVETEL", "K", "U"), "321.01");
  assert.equal(atvezetesKod("BEVETEL", "K", utolso), "399.01");
  assert.equal(atvezetesKod("KIADAS", utolso, "A"), "499.02");
  assert.deepEqual(["AA", "B", "K", "Z"].sort(szamlaSorrend), ["K", "B", "Z", "AA"]);
});

test("átvezetés: a nevek a hivatalos román szöveggel", () => {
  assert.equal(atvezetesNev("BEVETEL", "A", "K").ro, "Ridicare numerar");
  assert.equal(atvezetesNev("BEVETEL", "K", "A").ro, "Depunere numerar din casă");
  assert.equal(atvezetesNev("BEVETEL", "B", "A").ro, "Transfer între conturi");
  assert.equal(atvezetesNev("KIADAS", "K", "A").ro, "Depunere numerar din casă");
  assert.equal(atvezetesNev("KIADAS", "A", "K").ro, "Ridicare numerar");
  assert.equal(atvezetesNev("KIADAS", "A", "B").hu, "Átutalva a(z) B számlára - A");
});

// ---------- egyházmegye részére fenntartott tételek ----------

test("fenntartott tételek: típus az egyházmegye nevéből", () => {
  assert.deepEqual(egyhazmegyeTipus("Küküllői Református Egyházmegye"), { tipus: 1, ismert: true });
  assert.deepEqual(egyhazmegyeTipus("Kolozsvári"), { tipus: 2, ismert: true });
  assert.deepEqual(egyhazmegyeTipus("Szatmári Református Egyházmegye"), { tipus: 4, ismert: true });
  assert.deepEqual(egyhazmegyeTipus("Enyedi Egyházmegye"), { tipus: 1, ismert: true });
  assert.deepEqual(egyhazmegyeTipus("Dési Egyházmegye", "Erdélyi Egyházkerület"), { tipus: 1, ismert: true });
  assert.deepEqual(egyhazmegyeTipus("Ismeretlen"), { tipus: 1, ismert: false });
  assert.deepEqual(egyhazmegyeTipus(null), { tipus: 1, ismert: false });
  assert.deepEqual(egyhazmegyeTipus("Valami", "Királyhágómelléki Református Egyházkerület"), { tipus: 4, ismert: true });
});

test("fenntartott tételek: küszöbök (Szamadas Q97-Q101)", () => {
  // Erdélyi (1): a nettó fizetés tiltott is, a kongrua is, a központi járulék is
  assert.equal(tetelTiltott("101.07", 1), true);
  assert.equal(tetelTiltott("105.03", 1), true);
  assert.equal(tetelTiltott("201.15", 1), true);
  assert.equal(tetelTiltott("201.16", 1), true);
  // Kolozsvár (2): a kongrua és a nettó fizetés elérhető, az adók/járulékok nem
  assert.equal(tetelTiltott("105.03", 2), false);
  assert.equal(tetelTiltott("201.15", 2), false);
  assert.equal(tetelTiltott("201.16", 2), true);
  assert.equal(tetelTiltott("101.07", 2), true);
  // helyben számolt fizetés (3): a 201.16-19 is elérhető, a 101.07 még nem
  assert.equal(tetelTiltott("201.19", 3), false);
  assert.equal(tetelTiltott("101.08", 3), true);
  // Királyhágómelléki (4): minden elérhető
  assert.deepEqual(tiltottTetelek(4), []);
  // közönséges tétel sosem tiltott
  assert.equal(tetelTiltott("101.01", 1), false);
  assert.equal(tetelTiltott("201.12", 1), false);
  assert.equal(tiltottTetelek(1).length, 18);
  assert.match(FENNTARTOTT_UZENET, /^Egyházmegye részére fenntartott tétel/);
});

test("kerület a fejlécben: DB kerület, ennek hiányában az egyházmegye alapján, végül Erdélyi", () => {
  assert.equal(keruletFejlec("Erdélyi Református Egyházkerület", "Küküllői"), "ERDÉLYI REFORMÁTUS EGYHÁZKERÜLET");
  assert.equal(keruletFejlec("Királyhágómelléki Református Egyházkerület", "Bihari"), "KIRÁLYHÁGÓMELLÉKI REFORMÁTUS EGYHÁZKERÜLET");
  assert.equal(keruletFejlec(null, "Bihari"), "KIRÁLYHÁGÓMELLÉKI REFORMÁTUS EGYHÁZKERÜLET");
  assert.equal(keruletFejlec(null, null), "ERDÉLYI REFORMÁTUS EGYHÁZKERÜLET");
  assert.equal(keruletFejlec("Valami más", "Ismeretlen"), "ERDÉLYI REFORMÁTUS EGYHÁZKERÜLET");
});

// ---------- joker-szűrő ----------

test("joker: kis- és nagybetű, részszó, ? és *", () => {
  assert.equal(jokerEgyezik("", "bármi"), true);
  assert.equal(jokerEgyezik("kovács", "Kovács János - perselypénz"), true);
  assert.equal(jokerEgyezik("KOVÁCS", "Kovács János"), true);
  assert.equal(jokerEgyezik("nagy", "Kovács János"), false);
  assert.equal(jokerEgyezik("kov?cs", "Kovács"), true);
  assert.equal(jokerEgyezik("kov?cs", "Kovcs"), false);
  assert.equal(jokerEgyezik("kov*s", "Kovács"), true);
  assert.equal(jokerEgyezik("kov*s", "Kovs"), true);
  assert.equal(jokerEgyezik("j*nos", "Kovács János"), true);
  assert.equal(jokerEgyezik("a?c", "xa c"), true);
});

test("joker: a regex-különleges karakterek szó szerint értendők, a ~ a jokert escape-eli", () => {
  assert.equal(jokerEgyezik("1.5", "1x5"), false);
  assert.equal(jokerEgyezik("1.5", "tétel 1.5 lej"), true);
  assert.equal(jokerEgyezik("(a)", "x (a) y"), true);
  assert.equal(jokerEgyezik("[", "a [ b"), true);
  assert.equal(jokerEgyezik("a~*b", "a*b"), true);
  assert.equal(jokerEgyezik("a~*b", "axxb"), false);
  assert.equal(jokerEgyezik("a~?b", "a?b"), true);
  assert.equal(jokerEgyezik("a~?b", "axb"), false);
});

// ---------- kiadási sorszám ----------

test("kiadási sorszám: számlánként, dátum szerint, az utólag pótolt beékelődik; bevétel és átvezetés kimarad", () => {
  const t = (id: string, szamlaId: string, datum: string, sor: number, irany: "BEVETEL" | "KIADAS", tetelKod: string | null, partner: string | null = null) => ({
    id, szamlaId, datum, sor, irany, tetelKod, partnerSzamlaId: partner,
  });
  const m = kiadasSzamok([
    t("a", "K", "2027-01-05", 1, "BEVETEL", "101.01"),
    t("b", "K", "2027-01-10", 2, "KIADAS", "201.01"),
    t("c", "K", "2027-01-20", 3, "KIADAS", "201.02"),
    t("d", "K", "2027-01-15", 4, "KIADAS", "201.03"), // utólag felvitt, a b és c közé esik
    t("e", "K", "2027-01-10", 5, "KIADAS", "201.04"), // azonos nap: a felvitel sorrendje dönt
    t("f", "K", "2027-01-25", 6, "KIADAS", null, "A"), // átvezetés (kiadás oldal)
    t("g", "A", "2027-02-01", 1, "KIADAS", "201.05"),
  ]);
  assert.equal(m.get("a"), undefined);
  assert.equal(m.get("b"), 1);
  assert.equal(m.get("e"), 2);
  assert.equal(m.get("d"), 3);
  assert.equal(m.get("c"), 4);
  assert.equal(m.get("f"), undefined);
  assert.equal(m.get("g"), 1);
});

// ---------- deviza ----------

test("deviza: devizaösszeg × árfolyam = lej (bani, kerekítve)", () => {
  assert.equal(devizaLejBani(12345, 4.976), 61429); // 123,45 EUR × 4,9760 = 614,2872 lej
  assert.equal(devizaLejBani(10000, 4.5), 45000);
  assert.equal(devizaLejBani(1, 4.976), 5); // 0,01 EUR = 4,976 bani
  assert.equal(devizaLejBani(100, 1.005), 101); // lebegőpontos hiba nélkül: 1,005 lej = 100,5 bani -> 101
  assert.equal(devizaLejBani(-12345, 4.976), -61429);
  assert.equal(devizaLejBani(100, 0), null);
  assert.equal(devizaLejBani(100, -1), null);
  assert.equal(devizaLejBani(100, Number.NaN), null);
});

test("év végi átértékelés: nyereség 103.04, veszteség 203.03, egyezésnél nincs tétel", () => {
  // 1000,00 EUR a számlán, a könyvben 4 900,00 lej; december 31-én 4,9760 -> 4 976,00 lej: 76,00 lej nyereség
  const ny = atertekeles(100000, 4.976, 490000)!;
  assert.equal(ny.ertekBani, 497600);
  assert.equal(ny.kulonbsegBani, 7600);
  assert.equal(ny.irany, "BEVETEL");
  assert.equal(ny.tetelKod, "103.04");
  assert.equal(ny.osszegBani, 7600);
  // a könyvben 5 000,00 lej: 24,00 lej veszteség
  const v = atertekeles(100000, 4.976, 500000)!;
  assert.equal(v.irany, "KIADAS");
  assert.equal(v.tetelKod, "203.03");
  assert.equal(v.osszegBani, 2400);
  assert.equal(v.kulonbsegBani, -2400);
  // egyezés
  const e = atertekeles(100000, 4.976, 497600)!;
  assert.equal(e.tetelKod, null);
  assert.equal(e.osszegBani, 0);
  assert.equal(atertekeles(100000, 0, 1), null);
});

// ---------- költségvetés-módosítás oszlopai ----------

test("költségvetés-módosítás: F = kezdő + korábbi módosítások, G = ez a módosítás, H = F + G", () => {
  const v = {
    0: { "101.01": 1000, "201.01": 500 },
    1: { "101.01": 200, "201.02": 50 },
    2: { "101.01": -100, "201.01": 25 },
    3: {},
  };
  const m1 = modositasOszlopok(v, 1);
  assert.equal(m1.elozo["101.01"], 1000);
  assert.equal(m1.modositas["101.01"], 200);
  assert.equal(m1.vegleges["101.01"], 1200);
  assert.equal(m1.elozo["201.02"], 0);
  assert.equal(m1.vegleges["201.02"], 50);
  const m2 = modositasOszlopok(v, 2);
  assert.equal(m2.elozo["101.01"], 1200);
  assert.equal(m2.modositas["101.01"], -100);
  assert.equal(m2.vegleges["101.01"], 1100);
  assert.equal(m2.elozo["201.01"], 500);
  assert.equal(m2.vegleges["201.01"], 525);
  assert.equal(m2.vegleges["201.02"], 50);
  const m0 = modositasOszlopok(v, 0);
  assert.equal(m0.vegleges["101.01"], 1000);
  assert.equal(m0.modositas["101.01"], 1000);
  assert.equal(m0.elozo["101.01"], 0);
});
