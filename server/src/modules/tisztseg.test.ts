import { test } from "node:test";
import assert from "node:assert/strict";
import { evHozzaad, torvenyesLejarat } from "./tisztseg.js";

const nap = (s: string) => new Date(`${s}T00:00:00.000Z`);
const iso = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

test("a presbiter megbízatása 6 év, a pótpresbiteré, gondnoké és főgondnoké 3 év", () => {
  assert.equal(iso(torvenyesLejarat("PRESBITER", nap("2026-12-12"))), "2032-12-12");
  assert.equal(iso(torvenyesLejarat("POTPRESBITER", nap("2026-12-12"))), "2029-12-12");
  assert.equal(iso(torvenyesLejarat("GONDNOK", nap("2026-12-12"))), "2029-12-12");
  assert.equal(iso(torvenyesLejarat("FOGONDNOK", nap("2026-12-12"))), "2029-12-12");
});

test("a nőszövetségi tagságnak nincs törvényi időtartama", () => {
  assert.equal(torvenyesLejarat("NOSZOVETSEGI_TAG", nap("2026-12-12")), null);
});

test("február 29-éből nem szökőévben február 28 lesz", () => {
  assert.equal(iso(evHozzaad(nap("2028-02-29"), 3)), "2031-02-28");
  assert.equal(iso(evHozzaad(nap("2028-02-29"), 4)), "2032-02-29");
});
