import test from "node:test";
import assert from "node:assert/strict";
import { deKell, egeszSzoveg, osszegRomanBetuvel } from "./romanSzamszoveg.js";

test("román számok szavakkal: 1–19, tízesek, összetett", () => {
  assert.equal(egeszSzoveg(1), "unu");
  assert.equal(egeszSzoveg(2), "doi");
  assert.equal(egeszSzoveg(2, "nonem"), "două");
  assert.equal(egeszSzoveg(12), "doisprezece");
  assert.equal(egeszSzoveg(12, "nonem"), "douăsprezece");
  assert.equal(egeszSzoveg(19), "nouăsprezece");
  assert.equal(egeszSzoveg(20), "douăzeci");
  assert.equal(egeszSzoveg(21), "douăzeci și unu");
  assert.equal(egeszSzoveg(55), "cincizeci și cinci");
  assert.equal(egeszSzoveg(99), "nouăzeci și nouă");
});

test("százasok, ezresek, milliók", () => {
  assert.equal(egeszSzoveg(100), "o sută");
  assert.equal(egeszSzoveg(200), "două sute");
  assert.equal(egeszSzoveg(101), "o sută unu");
  assert.equal(egeszSzoveg(999), "nouă sute nouăzeci și nouă");
  assert.equal(egeszSzoveg(1000), "o mie");
  assert.equal(egeszSzoveg(2000), "două mii");
  assert.equal(egeszSzoveg(12000), "douăsprezece mii");
  assert.equal(egeszSzoveg(20000), "douăzeci de mii");
  assert.equal(egeszSzoveg(21000), "douăzeci și una de mii");
  assert.equal(egeszSzoveg(101000), "o sută una mii");
  assert.equal(egeszSzoveg(100000), "o sută de mii");
  assert.equal(egeszSzoveg(999999), "nouă sute nouăzeci și nouă de mii nouă sute nouăzeci și nouă");
  assert.equal(egeszSzoveg(1000000), "un milion");
  assert.equal(egeszSzoveg(2000000), "două milioane");
  assert.equal(egeszSzoveg(22000000), "douăzeci și două de milioane");
  assert.equal(egeszSzoveg(1000001), "un milion unu");
  assert.throws(() => egeszSzoveg(-1));
  assert.throws(() => egeszSzoveg(1.5));
});

test("a 'de' szabály: az utolsó két számjegy 00 vagy ≥ 20", () => {
  assert.equal(deKell(1), false);
  assert.equal(deKell(19), false);
  assert.equal(deKell(20), true);
  assert.equal(deKell(100), true);
  assert.equal(deKell(101), false);
  assert.equal(deKell(119), false);
  assert.equal(deKell(120), true);
});

test("lei és bani: egyes szám, 'de', 'și'", () => {
  assert.equal(osszegRomanBetuvel(100), "un leu");
  assert.equal(osszegRomanBetuvel(200), "doi lei");
  assert.equal(osszegRomanBetuvel(1200), "doisprezece lei");
  assert.equal(osszegRomanBetuvel(1900), "nouăsprezece lei");
  assert.equal(osszegRomanBetuvel(2000), "douăzeci de lei");
  assert.equal(osszegRomanBetuvel(2200), "douăzeci și doi de lei");
  assert.equal(osszegRomanBetuvel(10000), "o sută de lei");
  assert.equal(osszegRomanBetuvel(10100), "o sută unu lei");
  assert.equal(osszegRomanBetuvel(25000), "două sute cincizeci de lei");
  assert.equal(osszegRomanBetuvel(100000), "o mie de lei");
  assert.equal(osszegRomanBetuvel(200000), "două mii de lei");
  assert.equal(osszegRomanBetuvel(123456), "o mie două sute treizeci și patru de lei și cincizeci și șase de bani");
  assert.equal(osszegRomanBetuvel(100001), "o mie de lei și un ban");
  assert.equal(osszegRomanBetuvel(102), "un leu și doi bani");
  assert.equal(osszegRomanBetuvel(120), "un leu și douăzeci de bani");
  assert.equal(osszegRomanBetuvel(50), "zero lei și cincizeci de bani");
  assert.equal(osszegRomanBetuvel(0), "zero lei");
  assert.equal(osszegRomanBetuvel(99999900), "nouă sute nouăzeci și nouă de mii nouă sute nouăzeci și nouă de lei");
  assert.equal(osszegRomanBetuvel(-150), "minus un leu și cincizeci de bani");
  assert.throws(() => osszegRomanBetuvel(1.5));
});
