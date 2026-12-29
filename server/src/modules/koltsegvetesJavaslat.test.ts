import { test } from "node:test";
import assert from "node:assert/strict";
import { kezdoJavaslat, modositasJavaslat, tenyKodonkent } from "./koltsegvetesJavaslat.js";
import type { Tetel } from "./konyvelesCalc.js";

const t = (datum: string, tetelKod: string | null, irany: "BEVETEL" | "KIADAS", bani: number, partnerSzamlaId: string | null = null): Tetel => ({
  id: `${datum}${tetelKod}${bani}`, szamlaId: "k", datum, sor: 1, irany, bani, tetelKod, partnerSzamlaId, parosId: null,
});

test("a tény: időszakon kívüli és átvezetés nem számít, a fordított irány levonódik", () => {
  const teny = tenyKodonkent(
    [
      t("2026-01-05", "101.01", "BEVETEL", 50_000),
      t("2026-02-05", "101.01", "KIADAS", 1_000),
      t("2025-12-31", "101.01", "BEVETEL", 9_999),
      t("2026-03-01", null, "KIADAS", 7_000, "bank"),
      t("2026-03-02", "201.02", "KIADAS", 3_000),
    ],
    "2026-01-01",
    "2026-12-31",
  );
  assert.deepEqual(teny, { "101.01": 49_000, "201.02": 3_000 });
});

test("kezdő javaslat: 100 lejre felfelé, a nyitó egyenleg pontos, a fenntartott tétel kimarad", () => {
  const s = kezdoJavaslat({
    teny: { "101.01": 1_234_500, "201.02": 3_500, "201.15": 100_000 },
    elozoTerv: { "101.04": 500_000 },
    teljesIdoszak: true,
    nyitoKassza: 12_345,
    nyitoBank: 0,
    tiltott: new Set(["201.15"]),
  });
  assert.deepEqual(s, { "101.01": 1_240_000, "201.02": 10_000, S2: 12_345 });
});

test("kezdő javaslat hiányos évnél: a tény és az előző terv közül a nagyobb", () => {
  const s = kezdoJavaslat({ teny: { "101.01": 100_000 }, elozoTerv: { "101.01": 300_000, "201.02": 50_000 }, teljesIdoszak: false, nyitoKassza: 0, nyitoBank: 0, tiltott: new Set() });
  assert.deepEqual(s, { "101.01": 300_000, "201.02": 50_000 });
});

test("módosítás: csak a tervet meghaladó tétel emelkedik, a hátralévő időszakkal együtt", () => {
  const s = modositasJavaslat({
    terv: { "201.02": 100_000, "201.07": 100_000, "201.09": 100_000, S2: 5_000 },
    teny: { "201.02": 123_400, "201.07": 40_000, "201.09": 90_000 },
    hatralevo: { "201.09": 20_000 },
    nyitoKassza: 8_000,
    nyitoBank: null,
    tiltott: new Set(),
  });
  assert.deepEqual(s, { "201.02": 30_000, "201.09": 10_000, S2: 3_000 });
});
