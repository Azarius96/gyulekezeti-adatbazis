import test from "node:test";
import assert from "node:assert/strict";
import { leltarCsv, leltariv, leltarVagyonleltar, selejtezettMilli, type LeltarAdat, egyezoVasarlas } from "./leltarCalc.js";

const targy = (o: Partial<LeltarAdat> & { leltariSzam: number }): LeltarAdat => ({
  id: `t${o.leltariSzam}`, csoport: "INGOSAG", megnevezes: "Pad", leiras: null, mertekEgyseg: "db", milli: 1000, egysegBani: 10000,
  beszerzesDatuma: "2020-01-01", beszerzesModja: null, hely: null, megjegyzes: null, vedett: false, selejtezesek: [], ...o,
});
const selejt = (milli: number, datum: string, sztorno = false) => ({ milli, hatarozatSzam: "3/2027", hatarozatDatuma: datum, ok: null, sztorno });

const lista = [
  targy({ leltariSzam: 2, milli: 10_000, selejtezesek: [selejt(3000, "2027-05-01"), selejt(5000, "2027-06-01", true)] }),
  targy({ leltariSzam: 1, csoport: "INGATLAN", megnevezes: "Templom", egysegBani: 100_000_00, beszerzesDatuma: null }),
  targy({ leltariSzam: 3, csoport: "KIS_ERTEKU", megnevezes: "Kanna", beszerzesDatuma: "2027-03-01", milli: 2000, egysegBani: 500 }),
  targy({ leltariSzam: 4, megnevezes: "Régi szék", selejtezesek: [selejt(1000, "2026-12-31")] }),
];

test("selejtezett mennyiség: a sztornózott nem számít, a napig szűrve", () => {
  assert.equal(selejtezettMilli(lista[0]), 3000);
  assert.equal(selejtezettMilli(lista[0], "2027-04-30"), 0);
  assert.equal(selejtezettMilli(lista[0], "2027-05-01"), 3000);
});

test("leltárív: a napon meglévő tárgyak (a korábban selejtezett és a később beszerzett nem), csoportösszegekkel", () => {
  const marc = leltariv(lista, "2027-02-28");
  assert.deepEqual(marc.csoportok.map((c) => c.sorok.map((s) => s.leltariSzam)), [[1], [2], []]);
  assert.equal(marc.osszegBani, 100_000_00 + 100_000);
  const ev = leltariv(lista, "2027-12-31");
  assert.deepEqual(ev.csoportok.map((c) => c.sorok.map((s) => s.leltariSzam)), [[1], [2], [3]]);
  assert.equal(ev.csoportok[1].sorok[0].milli, 7000);
  assert.deepEqual(ev.csoportok.map((c) => c.osszegBani), [100_000_00, 70_000, 1000]);
  assert.equal(ev.osszegBani, 100_000_00 + 71_000);
  // a 4. tárgyat 2026. utolsó napján írták le: előtte még szerepel
  assert.deepEqual(leltariv(lista, "2026-12-30").csoportok[1].sorok.map((s) => s.leltariSzam), [2, 4]);
});

test("vagyonleltár: a + b - c = egyenleg, és egyezik a leltárív összegeivel", () => {
  const s = leltarVagyonleltar(lista, "2027-01-01", "2027-12-31");
  assert.deepEqual(s.map((x) => [x.elozoEgyenlegBani, x.bevetelBani, x.kiadasBani, x.egyenlegBani]), [
    [100_000_00, 0, 0, 100_000_00],
    [100_000, 0, 30_000, 70_000],
    [0, 1000, 0, 1000],
  ]);
  const iv = leltariv(lista, "2027-12-31");
  s.forEach((x, i) => assert.equal(x.egyenlegBani, iv.csoportok[i].osszegBani));
  // törtmennyiségnél a kerekítés sem téríti el
  const tort = [targy({ leltariSzam: 9, milli: 1000, egysegBani: 1, selejtezesek: [selejt(333, "2027-02-02")] })];
  const v = leltarVagyonleltar(tort, "2027-01-01", "2027-12-31")[1];
  assert.equal(v.elozoEgyenlegBani - v.kiadasBani, leltariv(tort, "2027-12-31").osszegBani);
});

test("CSV: minden tétel (a selejtezett is), magyar formátum, képlet-injektálás ellen védve", () => {
  const csv = leltarCsv([...lista, targy({ leltariSzam: 5, megnevezes: '=HYPERLINK("x");', egysegBani: 12345 })]);
  assert.ok(csv.startsWith("﻿Leltári szám;"));
  const sorok = csv.trim().split("\r\n");
  assert.equal(sorok.length, 6);
  assert.match(sorok[2], /^2;Ingóságok;Pad;;db;10;3;7;100,00;700,00;2020-01-01;;;;3\/2027 \(2027-05-01\): 3 db;$/);
  assert.match(sorok[4], /Régi szék;;db;1;1;0;/);
  assert.match(sorok[5], /"'=HYPERLINK\(""x""\);"/);
});

test("egyező vásárlás: 31 napon belül és 1 lejnél kisebb eltéréssel", () => {
  const targy = { beszerzesDatuma: "2025-03-15", milli: 2000, egysegBani: 17747 };
  assert.equal(egyezoVasarlas(targy, { datum: "2025-03-31", bani: 35494 }), true);
  assert.equal(egyezoVasarlas(targy, { datum: "2025-03-31", bani: 35593 }), true);
  assert.equal(egyezoVasarlas(targy, { datum: "2025-03-31", bani: 35594 }), false);
  assert.equal(egyezoVasarlas(targy, { datum: "2025-04-16", bani: 35494 }), false);
  assert.equal(egyezoVasarlas({ ...targy, beszerzesDatuma: null }, { datum: "2025-03-31", bani: 35494 }), false);
});
