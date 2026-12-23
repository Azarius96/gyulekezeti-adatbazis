import assert from "node:assert/strict";
import { test } from "node:test";
import { ellenorzes, keziUgyanaz, nevEgyezik, type KonyvSor, type MeglevoTetel, type Vizsgalando } from "./befizetesEllenorzesCalc.js";

const sor = (x: Partial<KonyvSor> = {}): KonyvSor => ({ id: "k1", datum: "2026-03-12", nev: "Kovács Béla, Fő utca 12", iratszam: "96500", osszegBani: 20000, maradekBani: 20000, ...x });
const v = (x: Partial<Vizsgalando> = {}): Vizsgalando => ({
  tipus: "JARULEK", bani: 20000, datum: "2026-12-23", ma: "2026-12-23", ev: 2026, nev: "Kovács Béla", rokonok: [], konyvSorok: [], korabbi: null, elsoEv: 2025, ...x,
});

test("név: ékezet, cím, sorrend nem számít; csak a vezetéknév nem elég", () => {
  assert.ok(nevEgyezik("kovacs bela, Fő utca 3", "Kovács Béla"));
  assert.ok(nevEgyezik("Özv. Kovács Béláné és Kovács Anna", "Kovács Anna"));
  assert.ok(!nevEgyezik("Kovács Anna", "Kovács Béla"));
  assert.ok(!nevEgyezik(null, "Kovács Béla"));
});

test("új, mai befizetés egyezés nélkül: könyvelhető", () => {
  assert.equal(ellenorzes(v()), null);
  assert.equal(ellenorzes(v({ konyvSorok: [sor({ nev: "Szabó Anna" })] })), null);
});

test("a könyvben már szereplő járulék nem kerül be újra", () => {
  const e = ellenorzes(v({ konyvSorok: [sor()] }))!;
  assert.equal(e.allapot, "FEDEZETT");
  assert.equal(e.fedezoId, "k1");
  assert.match(e.ok, /96500/);
});

test("a már elfogyott (összekapcsolt) könyvsor nem fedez még egy befizetést, de a személy saját ismétlése kérdés", () => {
  assert.equal(ellenorzes(v({ konyvSorok: [sor({ maradekBani: 0 })] })), null);
  assert.equal(ellenorzes(v({ konyvSorok: [sor({ maradekBani: 0 })], korabbi: "2026-12-20" }))!.allapot, "ELLENORZENDO");
});

test("családfő neve alatti vagy nagyobb tétel: kérdés, nem kettőzés", () => {
  assert.equal(ellenorzes(v({ nev: "Kovács Anna", rokonok: ["Kovács Béla"], konyvSorok: [sor()] }))!.allapot, "ELLENORZENDO");
  assert.equal(ellenorzes(v({ konyvSorok: [sor({ osszegBani: 40000, maradekBani: 40000 })] }))!.allapot, "ELLENORZENDO");
});

test("adomány: csak a közeli egyezés számít, és ott is kérdez", () => {
  assert.equal(ellenorzes(v({ tipus: "ADOMANY", konyvSorok: [sor()] })), null);
  assert.equal(ellenorzes(v({ tipus: "ADOMANY", konyvSorok: [sor({ datum: "2026-12-20" })] }))!.allapot, "ELLENORZENDO");
});

test("könyvelés előtti év és korábbi dátum: kérdés", () => {
  assert.equal(ellenorzes(v({ ev: 2019 }))!.allapot, "ELLENORZENDO");
  assert.equal(ellenorzes(v({ datum: "2026-05-01" }))!.allapot, "ELLENORZENDO");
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
