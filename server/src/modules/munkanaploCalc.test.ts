import test from "node:test";
import assert from "node:assert/strict";
import { ALKALMAK, evesOsszesito, alkalomFelirat } from "./munkanaploCalc.js";

test("alkalomtípusok: egyedi kulcsok, a kért típusok megvannak", () => {
  assert.equal(new Set(ALKALMAK.map((a) => a.kulcs)).size, ALKALMAK.length);
  for (const k of ["VASARNAPI", "UNNEPI", "URVACSORA", "BIBLIAORA", "TEMETES", "ESKUVO", "KERESZTELO", "KONFIRMACIO", "GYERMEK_IFJUSAGI", "EGYEB"]) assert.ok(ALKALMAK.some((a) => a.kulcs === k), k);
  assert.equal(alkalomFelirat("TEMETES"), "Temetés");
  assert.equal(alkalomFelirat("ISMERETLEN"), "ISMERETLEN");
});

test("éves összesítő: havonta és típusonként, csak a megadott év", () => {
  const ist = [
    { datum: "2027-01-03", alkalom: "VASARNAPI", resztvevok: 60, urvacsorazok: null, adomanyBani: 15000 },
    { datum: "2027-01-10", alkalom: "VASARNAPI", resztvevok: 40, urvacsorazok: null, adomanyBani: 10050 },
    { datum: "2027-01-17", alkalom: "URVACSORA", resztvevok: 80, urvacsorazok: 70, adomanyBani: 20000 },
    { datum: "2027-03-01", alkalom: "TEMETES", resztvevok: null, urvacsorazok: null, adomanyBani: null },
    { datum: "2026-12-25", alkalom: "UNNEPI", resztvevok: 200, urvacsorazok: 150, adomanyBani: 99900 }, // más év: kimarad
  ];
  const kat = [
    { datum: "2027-02-04", csoport: "Konfirmandusok", jelenlevok: 10 },
    { datum: "2027-02-11", csoport: "Konfirmandusok", jelenlevok: 12 },
    { datum: "2027-02-11", csoport: "Vasárnapi iskola", jelenlevok: null },
  ];
  const csl = [
    { datum: "2027-01-20", csalad: "Kovács család" },
    { datum: "2027-02-20", csalad: "kovács család" },
    { datum: "2027-02-21", csalad: "Nagy család" },
  ];
  const o = evesOsszesito(2027, ist, kat, csl);
  assert.equal(o.istentisztelet.alkalmak, 4);
  assert.equal(o.istentisztelet.resztvevok, 180);
  assert.equal(o.istentisztelet.letszamosAlkalmak, 3);
  assert.equal(o.istentisztelet.atlag, 60);
  assert.equal(o.istentisztelet.urvacsorazok, 70);
  assert.equal(o.istentisztelet.adomanyBani, 45050);
  assert.deepEqual(o.tipusonkent.map((t) => [t.kulcs, t.osszesito.alkalmak]), [["VASARNAPI", 2], ["URVACSORA", 1], ["TEMETES", 1]]);
  assert.equal(o.tipusonkent[0].osszesito.atlag, 50);
  assert.equal(o.havonta.length, 12);
  assert.equal(o.havonta[0].istentisztelet.alkalmak, 3);
  assert.equal(o.havonta[2].istentisztelet.alkalmak, 1);
  assert.equal(o.havonta[2].istentisztelet.atlag, null);
  assert.equal(o.havonta[1].katekezisAlkalom, 3);
  assert.equal(o.havonta[1].katekezisJelenlevok, 22);
  assert.equal(o.katekezis.alkalmak, 3);
  assert.equal(o.katekezis.jelenlevok, 22);
  assert.equal(o.katekezis.atlag, 11);
  assert.deepEqual(o.katekezis.csoportok.map((c) => c.csoport), ["Konfirmandusok", "Vasárnapi iskola"]);
  assert.equal(o.csaladlatogatas.latogatasok, 3);
  assert.equal(o.csaladlatogatas.kulonbozoCsaladok, 2);
  assert.equal(o.havonta[1].csaladlatogatas, 2);
});

test("üres év: nullák, átlag nélkül", () => {
  const o = evesOsszesito(2027, [], [], []);
  assert.equal(o.istentisztelet.alkalmak, 0);
  assert.equal(o.istentisztelet.atlag, null);
  assert.equal(o.tipusonkent.length, 0);
  assert.equal(o.katekezis.atlag, null);
});
