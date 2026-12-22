import test from "node:test";
import assert from "node:assert/strict";
import { kulonbozetSzovegek, lapokra, osszesito } from "./elszamolasCalc.js";

test("különbözet: előleg < költség -> kifizetni; előleg > költség -> visszafizetni; egyenlő -> kifizetni 0", () => {
  const a = osszesito(10000, [100, 20000, 12000]);
  assert.equal(a.osszkoltsegBani, 32100);
  assert.equal(a.kulonbozetBani, 22100);
  assert.equal(a.irany, "KIFIZETNI");
  const b = osszesito(50000, [10000, 2550]);
  assert.equal(b.kulonbozetBani, 37450);
  assert.equal(b.irany, "VISSZAFIZETNI");
  const c = osszesito(500, [500]);
  assert.equal(c.kulonbozetBani, 0);
  assert.equal(c.irany, "KIFIZETNI");
  assert.equal(osszesito(0, []).osszkoltsegBani, 0);
});

test("lapozás: 20 sor/lap, áthozat és átvitel, végösszeg csak az utolsó lapon", () => {
  const t = Array.from({ length: 45 }, (_, i) => ({ osszegBani: (i + 1) * 100 }));
  const lapok = lapokra(t);
  assert.equal(lapok.length, 3);
  assert.deepEqual(lapok.map((l) => l.sorok.length), [20, 20, 5]);
  assert.equal(lapok[0].athozatBani, null);
  assert.equal(lapok[0].atvitelBani, 21000);
  assert.equal(lapok[1].athozatBani, 21000);
  assert.equal(lapok[1].atvitelBani, 82000);
  assert.equal(lapok[2].atvitelBani, null);
  assert.equal(lapok[2].vegosszegBani, (45 * 46 / 2) * 100);
  assert.equal(lapok[0].vegosszegBani, null);
  // pontosan 20 tétel: egy lap
  assert.equal(lapokra(t.slice(0, 20)).length, 1);
  assert.equal(lapokra(t.slice(0, 21)).length, 2);
  // üres: egy üres lap
  const u = lapokra([]);
  assert.equal(u.length, 1);
  assert.equal(u[0].vegosszegBani, 0);
});

test("különbözet-szövegek", () => {
  assert.match(kulonbozetSzovegek(osszesito(0, [100]), "1,00").ro, /de plată 1,00 lei am primit azi/);
  assert.match(kulonbozetSzovegek(osszesito(500, [100]), "4,00").hu, /visszafizettem/);
});
