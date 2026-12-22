import test from "node:test";
import assert from "node:assert/strict";
import {
  anyagraktarKonyv, elsoNegativ, ertekBani, keszletek, kiseroLapok, leltarOsszeg, leltarSorok, mennyisegMilli, mennyisegSzoveg,
  vagyonleltar, type CikkAdat, type Mozgas,
} from "./raktarCalc.js";

let n = 0;
const m = (cikkId: string, irany: "BEVETEL" | "KIADAS", datum: string, db: number, egysegarBani = 1000): Mozgas => ({
  id: `m${++n}`, cikkId, irany, datum, sorrend: n, milli: Math.round(db * 1000), egysegarBani,
});

test("mennyiség: ezred-átváltás és szöveg", () => {
  assert.equal(mennyisegMilli("12,5"), 12500);
  assert.equal(mennyisegMilli(0.001), 1);
  assert.equal(mennyisegMilli("1.005"), 1005);
  assert.equal(mennyisegSzoveg(12500), "12,5");
  assert.equal(mennyisegSzoveg(3000), "3");
  assert.equal(mennyisegSzoveg(1), "0,001");
  assert.equal(mennyisegSzoveg(-1500), "-1,5");
});

test("érték: mennyiség x egységár bani-ban, kerekítve", () => {
  assert.equal(ertekBani(3000, 1250), 3750);
  assert.equal(ertekBani(1500, 333), 500); // 1,5 x 3,33 = 4,995 -> 5,00
  assert.equal(ertekBani(333, 100), 33);
  assert.equal(ertekBani(0, 500), 0);
});

test("készlet = bevétel - kiadás, a megadott napig", () => {
  const mozg = [m("a", "BEVETEL", "2027-01-05", 10), m("a", "KIADAS", "2027-02-01", 4), m("a", "BEVETEL", "2027-03-01", 2), m("b", "BEVETEL", "2027-01-10", 1)];
  assert.equal(keszletek(mozg).get("a"), 8000);
  assert.equal(keszletek(mozg, "2027-02-15").get("a"), 6000);
  assert.equal(keszletek(mozg, "2027-02-15").get("b"), 1000);
});

test("negatív készlet: dátum szerint, azonos napon a bevétel megelőzi a kiadást; utólagos bevétel pótolható", () => {
  assert.equal(elsoNegativ([m("a", "BEVETEL", "2027-01-05", 5), m("a", "KIADAS", "2027-01-05", 5)]), null);
  const rossz = elsoNegativ([m("a", "BEVETEL", "2027-01-05", 5), m("a", "KIADAS", "2027-01-06", 6)]);
  assert.equal(rossz?.datum, "2027-01-06");
  assert.equal(rossz?.egyenlegMilli, -1000);
  // a kifelejtett, korábbi dátumú bevétel pótlása rendbe hozza (a felvitel sorrendje nem számít)
  assert.equal(elsoNegativ([m("a", "KIADAS", "2027-02-01", 3), m("a", "BEVETEL", "2027-01-15", 3)]), null);
  // egy utólagos KIADÁS egy korábbi dátumra elbukhat, ha akkor még nem volt készlet
  assert.ok(elsoNegativ([m("a", "BEVETEL", "2027-02-01", 3), m("a", "KIADAS", "2027-01-15", 1)]));
});

test("anyagraktárkönyv: futó egyenleg, 30 soros lapok, áthozat/átvitel", () => {
  const mozg = [m("a", "BEVETEL", "2027-01-01", 100, 250)];
  for (let i = 0; i < 40; i++) mozg.push(m("a", "KIADAS", `2027-02-${String((i % 28) + 1).padStart(2, "0")}`, 1, 250));
  const lapok = anyagraktarKonyv(mozg);
  assert.equal(lapok.length, 2);
  assert.equal(lapok[0].sorok.length, 30);
  assert.equal(lapok[1].sorok.length, 11);
  assert.equal(lapok[0].athozat, null);
  assert.equal(lapok[0].atvitel?.milli, 100000 - 29 * 1000);
  assert.equal(lapok[1].athozat?.milli, lapok[0].atvitel?.milli);
  assert.equal(lapok[1].atvitel, null);
  assert.equal(lapok[1].sorok[10].egyenlegMilli, 100000 - 40 * 1000);
  assert.equal(lapok[1].sorok[10].egyenlegErtek, 60 * 250);
  assert.equal(lapok[0].sorok[0].bevetelMilli, 100000);
  assert.equal(lapok[0].sorok[1].kiadasMilli, 1000);
  // üres cikk: egy üres lap
  assert.equal(anyagraktarKonyv([]).length, 1);
});

const cikkek: CikkAdat[] = [
  { id: "a", nev: "Cement", megjegyzes: "25 kg", mertekEgyseg: "zsák", egysegarBani: 3550, targycsoport: "Építőanyag" },
  { id: "b", nev: "Deszka", megjegyzes: null, mertekEgyseg: "m", egysegarBani: 1000, targycsoport: "Építőanyag" },
  { id: "c", nev: "Gyertya", megjegyzes: null, mertekEgyseg: "db", egysegarBani: 200, targycsoport: null },
];

test("leltár: csak a napon készlettel bíró cikkek, érték kerekítve, összeg", () => {
  const mozg = [
    m("a", "BEVETEL", "2027-01-01", 10, 3550), m("a", "KIADAS", "2027-06-01", 10, 3550), // elfogyott
    m("b", "BEVETEL", "2027-01-01", 2.5, 1000),
    m("c", "BEVETEL", "2027-03-01", 7, 200),
  ];
  const s = leltarSorok(cikkek, mozg, "2027-12-31");
  assert.deepEqual(s.map((x) => x.cikkId), ["b", "c"]); // névsor: Deszka, Gyertya (a Cement elfogyott)
  assert.deepEqual(s.map((x) => x.sz), [1, 2]);
  assert.equal(s[0].milli, 2500);
  assert.equal(s[0].ertekBani, 2500); // 2,5 m x 10,00 lej
  assert.equal(s[1].ertekBani, 1400);
  assert.equal(leltarOsszeg(s), 3900);
  // a leltár napja előtti állapot: március 1. előtt a gyertya még nincs
  assert.deepEqual(leltarSorok(cikkek, mozg, "2027-02-01").map((x) => x.cikkId), ["a", "b"]);
});

test("vagyonleltári jelentés: előző évi egyenleg + bevétel - kiadás tárgycsoportonként", () => {
  const mozg = [
    m("a", "BEVETEL", "2026-05-01", 10, 3550), // 355,00 az előző évből
    m("a", "KIADAS", "2026-06-01", 2, 3550), // -71,00
    m("a", "BEVETEL", "2027-02-01", 4, 3550), // +142,00
    m("b", "BEVETEL", "2027-03-01", 5, 1000), // +50,00
    m("b", "KIADAS", "2027-04-01", 1, 1000), // -10,00
    m("c", "BEVETEL", "2027-05-01", 10, 200), // +20,00 (tárgycsoport nélkül)
    m("c", "BEVETEL", "2028-01-01", 10, 200), // a jelentés napja után: kimarad
  ];
  const v = vagyonleltar(cikkek, mozg, "2027-01-01", "2027-12-31");
  const epito = v.sorok.find((x) => x.targycsoport === "Építőanyag")!;
  assert.equal(epito.elozoEgyenlegBani, 28400);
  assert.equal(epito.bevetelBani, 14200 + 5000);
  assert.equal(epito.kiadasBani, 1000);
  assert.equal(epito.egyenlegBani, 28400 + 19200 - 1000);
  assert.equal(v.sorok.find((x) => x.targycsoport === "(tárgycsoport nélkül)")!.egyenlegBani, 2000);
  assert.equal(v.osszes.egyenlegBani, epito.egyenlegBani + 2000);
  assert.equal(v.osszes.elozoEgyenlegBani + v.osszes.bevetelBani - v.osszes.kiadasBani, v.osszes.egyenlegBani);
});

test("kísérőív: 10 sor/lap, végösszeg", () => {
  const sorok = Array.from({ length: 12 }, (_, i) => ({ megnevezes: `T${i}`, mennyisegMilli: 1500, mertekEgyseg: "db", egysegarBani: 200 }));
  const k = kiseroLapok(sorok);
  assert.equal(k.lapok.length, 2);
  assert.equal(k.lapok[0].sorok.length, 10);
  assert.equal(k.lapok[1].sorok[1].sz, 12);
  assert.equal(k.vegosszegBani, 12 * 300);
  assert.equal(kiseroLapok([]).lapok.length, 1);
});
