import test from "node:test";
import assert from "node:assert/strict";
import { kovetkezoSorszam, nrDin, utalvanyCim, utalvanyDto, utalvanyHiba } from "./utalvanyCalc.js";

test("sorszám: a legnagyobb + 1, üres esetén 1", () => {
  assert.equal(kovetkezoSorszam([]), 1);
  assert.equal(kovetkezoSorszam([1, 2, 5]), 6);
});

test("érvényesség: dátum az évben, összeg 0 < x <= 999 999 lej", () => {
  const ok = { tipus: "KIFIZETES" as const, datum: "2027-03-04", ev: 2027, osszegBani: 12345 };
  assert.equal(utalvanyHiba(ok), null);
  assert.match(utalvanyHiba({ ...ok, datum: "2027-02-30" })!, /dátum/i);
  assert.match(utalvanyHiba({ ...ok, datum: "2026-12-31" })!, /2027/);
  assert.match(utalvanyHiba({ ...ok, osszegBani: 0 })!, /nullánál/);
  assert.equal(utalvanyHiba({ ...ok, osszegBani: 99_999_900 }), null);
  assert.match(utalvanyHiba({ ...ok, osszegBani: 100_000_000 })!, /999 999/);
  // visszadátumozott tétel megengedett (utólagos pótlás)
  assert.equal(utalvanyHiba({ ...ok, datum: "2027-01-02" }), null);
});

test("felirat és nr/din", () => {
  assert.equal(utalvanyCim("KIFIZETES"), "Dispoziţie de PLATĂ către caserie");
  assert.equal(utalvanyCim("BEVETELEZES"), "Dispoziţie de INCASARE către caserie");
  assert.equal(nrDin(7, "2027-03-04"), "nr. 7 din 04.03.2027");
});

test("DTO: összeg románul betűvel", () => {
  const d = utalvanyDto({
    id: "x", ev: 2027, tipus: "KIFIZETES", sorszam: 1, datum: "2027-03-04", nev: "Teszt Elek", tisztseg: null, osszeg: 1234.56, cel: "teszt",
    okmanyTipus: "CI", okmanySzeria: "AB", okmanySzam: "123456", megjegyzes: null, sztorno: false, sztornoOk: null,
  });
  assert.equal(d.osszegRoBetuvel, "o mie două sute treizeci și patru de lei și cincizeci și șase de bani");
  assert.equal(d.osszeg, 1234.56);
});
