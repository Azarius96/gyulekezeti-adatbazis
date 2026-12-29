import assert from "node:assert/strict";
import { test } from "node:test";
import { keziUgyanaz, nevEgyezik, type MeglevoTetel } from "./befizetesEllenorzesCalc.js";

test("név: ékezet, cím, sorrend nem számít; csak a vezetéknév nem elég", () => {
  assert.ok(nevEgyezik("kovacs bela, Fő utca 3", "Kovács Béla"));
  assert.ok(nevEgyezik("Özv. Kovács Béláné és Kovács Anna", "Kovács Anna"));
  assert.ok(!nevEgyezik("Kovács Anna", "Kovács Béla"));
  assert.ok(!nevEgyezik(null, "Kovács Béla"));
});

const uj = { irany: "BEVETEL" as const, datum: "2026-12-23", nev: "Kovács Béla", iratszam: null, iratTipus: "CH" };
const m = (x: Partial<MeglevoTetel> = {}): MeglevoTetel => ({ datum: "2026-12-23", nev: "Kovács Béla", iratszam: "96850", iratTipus: "CH", befizetesbol: false, ...x });

test("kézi felvitel: ugyanaz a szám vagy ugyanaz a név és nap kettőzés", () => {
  assert.ok(keziUgyanaz({ ...uj, iratszam: "96850" }, m()));
  assert.ok(keziUgyanaz(uj, m()));
  assert.ok(keziUgyanaz(uj, m({ datum: "2026-12-21", befizetesbol: true })));
  assert.ok(!keziUgyanaz({ ...uj, iratszam: "96851" }, m()));
  assert.ok(!keziUgyanaz(uj, m({ nev: "Szabó Anna" })));
  assert.ok(!keziUgyanaz({ ...uj, nev: null }, m({ nev: null })));
  assert.ok(!keziUgyanaz(uj, m({ datum: "2026-12-21" })));
});
