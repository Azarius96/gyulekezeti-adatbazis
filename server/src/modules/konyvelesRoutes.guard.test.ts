import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Forrás-szintű védőháló (adatbázis nélkül): a könyvelési útvonalakban korábban talált hibák ne térhessenek vissza.
 *  - a tétel törlése PAPÍRKOSÁRBA megy (deletedAt), nem valódi `prisma.delete()` (a Prisma-kiterjesztés a delete()-et nem alakítja át);
 *  - a groupBy-t a puha törlés szűrője nem fedi le, ezért a nyitóegyenleg-levezetésben kell a `deletedAt: null`;
 *  - minden szabad dátumot (tétel, átvezetés, jóváhagyás, számadás időszak) valódi naptári napként kell ellenőrizni;
 *  - az összeg legalább 1 bani legyen.
 */
const dir = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(dir, "konyveles.routes.ts"), "utf8");
const iktato = readFileSync(join(dir, "iktato.routes.ts"), "utf8");

test("könyvelés: a tétel törlése puha törlés (papírkosár), nem valódi delete", () => {
  assert.doesNotMatch(src, /konyvelesiTetel\.delete\(/);
  assert.doesNotMatch(src, /konyvelesiTetel\.deleteMany\(/);
  assert.match(src, /konyvelesiTetel\.update\(\{ where: \{ id: x \}, data: \{ deletedAt:/);
});

test("könyvelés: a groupBy a papírkosárban lévő tételeket kizárja", () => {
  const m = src.match(/konyvelesiTetel\.groupBy\(\{[\s\S]*?\}\);/);
  assert.ok(m, "van groupBy");
  assert.match(m![0], /deletedAt: null/);
});

// a tételeknél az Excelhez hasonlóan negatív és 0 összeg is könyvelhető; az átvezetés (POST és PATCH) legalább 1 bani
test("könyvelés: a dátumokat valódi naptári napra ellenőrzi, az átvezetés összegét legalább 1 banira", () => {
  assert.ok((src.match(/ervenyesKonyvelesiNap\(d\.datum\)/g) ?? []).length >= 3, "tétel POST, PATCH, átvezetés");
  assert.match(src, /ervenyesNap\(d\.gyulesDatuma\)/);
  assert.match(src, /ervenyesNap\(tol\) \|\| !ervenyesNap\(ig\)/);
  assert.ok((src.match(/osszegHiba\(/g) ?? []).length >= 2, "átvezetés POST és PATCH");
});

test("könyvelés és iktató: a NUL karaktert elutasítják (különben 500-as hiba az adatbázisból)", () => {
  assert.match(src, /includes\("\\\\u0000"\)/);
  assert.match(iktato, /includes\("\\\\u0000"\)/);
});

test("iktató: nincs törlő végpont (csak sztornó)", () => {
  assert.doesNotMatch(iktato, /app\.delete\(/);
  assert.doesNotMatch(iktato, /iktatoTetel\.delete/);
});
