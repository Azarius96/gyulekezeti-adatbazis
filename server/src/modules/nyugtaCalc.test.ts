import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bukarestiNap, ervenyesNyugtaszam, kovetkezoSzam, nyugtaSorok, TIPUS_KOD, type KonyvelendoTetel } from "./nyugtaCalc.js";

test("a következő nyugtaszám a záró számjegyeket növeli, a szélesség és az előtag megmarad", () => {
  assert.equal(kovetkezoSzam("105"), "106");
  assert.equal(kovetkezoSzam("999"), "1000");
  assert.equal(kovetkezoSzam("000123"), "000124");
  assert.equal(kovetkezoSzam("00999"), "01000");
  assert.equal(kovetkezoSzam("A-0099"), "A-0100");
  assert.equal(kovetkezoSzam("2026/15"), "2026/16");
  assert.equal(kovetkezoSzam("99999999999999999999"), "100000000000000000000");
});

test("a nyugtaszám számjegyre végződik, legfeljebb 30 karakter", () => {
  for (const s of ["1", "000123", "A-0099", "sorozat B 12"]) assert.equal(ervenyesNyugtaszam(s), true, s);
  for (const s of ["", "A", "12a", " 12", "12 ", "1".repeat(31), "1\u00002"]) assert.equal(ervenyesNyugtaszam(s), false, JSON.stringify(s));
});

test("a befizetés napja romániai idő szerint; a régi dátumú befizetés nem könyvelődik magától", () => {
  assert.equal(bukarestiNap(new Date("2026-12-31T22:30:00Z")), "2027-01-01");
  assert.equal(bukarestiNap(new Date("2026-06-30T20:30:00Z")), "2026-06-30");
  assert.equal(bukarestiNap(new Date("2026-12-22")), "2026-12-22");
});

const t = (x: Partial<KonyvelendoTetel>): KonyvelendoTetel => ({ tipus: "JARULEK", bani: 5000, datum: "2026-12-22", ev: 2026, nev: "Próba Pál", leiras: null, ...x });

test("egy nyugta: tételkódonként és naponként egy sor, az évek felsorolásával", () => {
  const sorok = nyugtaSorok([
    t({ ev: 2026 }),
    t({ ev: 2025, bani: 4000 }),
    t({ tipus: "NYITO", ev: null, bani: 1000 }),
    t({ tipus: "ADOMANY", bani: 2000, leiras: "orgona" }),
  ]);
  assert.deepEqual(
    sorok.map((s) => [s.tetelKod, s.bani, s.nev, s.megjegyzes]),
    [
      ["101.01", 10000, "Próba Pál", "egyházfenntartói járulék 2025, 2026; korábbi tartozás törlesztése"],
      ["101.04", 2000, "Próba Pál", "adomány: orgona"],
    ],
  );
});

test("több befizető egy nyugtán; külön nap külön sor", () => {
  const sorok = nyugtaSorok([t({}), t({ nev: "Próba Anna" }), t({ tipus: "SIRHELY", datum: "2026-12-20", ev: null }), t({ tipus: "AJANDEK", ev: null, leiras: "Karácsony" })]);
  assert.equal(sorok.length, 3);
  const jarulek = sorok.find((s) => s.tetelKod === "101.01")!;
  assert.equal(jarulek.nev, "Próba Pál, Anna");
  assert.equal(jarulek.megjegyzes, "egyházfenntartói járulék 2026");
  assert.equal(sorok.find((s) => s.tetelKod === "101.06")!.datum, "2026-12-20");
  assert.equal(sorok.find((s) => s.tetelKod === "102.01")!.megjegyzes, "ajándék önrész: Karácsony");
});

test("a könyvben minden befizető neve a címével áll, egy címen lakók együtt", () => {
  const [sor] = nyugtaSorok([
    t({ cim: "Fő utca 3" }),
    t({ nev: "Próba Anna", cim: "Fő utca 3" }),
    t({ nev: "Minta Béla", cim: "Alsó utca 5" }),
    t({ nev: "Cím Nélkül" }),
  ]);
  assert.equal(sor.nev, "Próba Pál, Anna (Fő utca 3); Minta Béla (Alsó utca 5); Cím Nélkül");
  assert.equal(sor.bani, 20000);
  // az előtagos név teljes marad
  assert.equal(nyugtaSorok([t({ nev: "özv. Próba Éva" }), t({ nev: "Próba Pál" })])[0].nev, "özv. Próba Éva, Próba Pál");
});

test("a tételkódok a számadás bevételi kódjai", () => {
  assert.deepEqual(TIPUS_KOD, { JARULEK: "101.01", NYITO: "101.01", ADOMANY: "101.04", SIRHELY: "101.06", AJANDEK: "102.01" });
});

/** Forrás-szintű védőháló: a befizetés és a könyvelés ne válhasson szét. */
const dir = dirname(fileURLToPath(import.meta.url));
const olvas = (f: string) => readFileSync(join(dir, f), "utf8");

test("minden befizetés-útvonal a nyugta-tranzakción belül ír", () => {
  for (const f of ["dues.routes.ts", "gifts.routes.ts", "cemetery.routes.ts"]) {
    const src = olvas(f);
    assert.doesNotMatch(src, /prisma\.(duesPayment|donation|gravePurchase)\.(create|update|delete)\(/, f);
    assert.doesNotMatch(src, /prisma\.giftRecipient\.update\(/, f);
    assert.match(src, /befizetesRogzit\(/, f);
    assert.match(src, /befizetesTorol\(/, f);
  }
});
