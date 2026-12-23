import test from "node:test";
import assert from "node:assert/strict";
import { csoportositUtolso, egyediSzovegek, javaslatKulcs, keresztnevNemek } from "./javaslatCalc.js";

test("a kulcs ékezet-, kisbetű- és szóközfüggetlen", () => {
  assert.equal(javaslatKulcs("  Kovács   JÁNOS "), "kovacs janos");
  assert.equal(javaslatKulcs(null), "");
});

test("kulcsonként a legutóbbi érték, a hiányzó mező a korábbiból, darabszámmal", () => {
  const r = csoportositUtolso(
    [
      { nev: "Teszt Elek", tetelKod: "101.01", magyarazat: null },
      { nev: "teszt elek", tetelKod: "101.02", magyarazat: "Contribuție" },
      { nev: "", tetelKod: "101.03", magyarazat: null },
    ],
    (s) => javaslatKulcs(s.nev),
  );
  assert.equal(r.length, 1);
  assert.deepEqual(r[0], { nev: "Teszt Elek", tetelKod: "101.01", magyarazat: "Contribuție", db: 2 });
});

test("egyedi szövegek az első írásmóddal", () => {
  assert.deepEqual(egyediSzovegek(["Gáz", "gaz", " ", null, "Víz"]), ["Gáz", "Víz"]);
});

test("a keresztnév neme a többség szerint; egyenlőségnél nincs javaslat", () => {
  const r = keresztnevNemek([
    { keresztnev: "Anna", nem: "NO" },
    { keresztnev: "Anna", nem: "NO" },
    { keresztnev: "Anna", nem: "FERFI" },
    { keresztnev: "Kiss", nem: "NO" },
    { keresztnev: "Kiss", nem: "FERFI" },
  ]);
  assert.deepEqual(r, [{ nev: "Anna", nem: "NO" }, { nev: "Kiss", nem: null }]);
});
