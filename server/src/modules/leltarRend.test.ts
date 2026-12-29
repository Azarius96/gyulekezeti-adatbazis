import { test } from "node:test";
import assert from "node:assert/strict";
import { bizonylatJel, leltarEv, leltarTeendok } from "../../../web/src/pages/leltar/leltarRend.js";
import { evNyomtatasai } from "../../../web/src/pages/konyveles/nyomtatasiRend.js";

const bizonylat = (id: string, datum: string, mennyiseg: number, sztorno = false) =>
  ({ id, ev: Number(datum.slice(0, 4)), irany: "BEVETEL", irat: `B-${id}`, datum, partner: "P", sztorno, sorok: [{ cikkId: "c", mennyiseg, egysegar: 1 }] }) as never;

test("leltárév: decemberben az idei, utána a tavalyi; 2026 előtt nincs", () => {
  assert.equal(leltarEv("2026-12-01"), 2026);
  assert.equal(leltarEv("2027-03-10"), 2026);
  assert.equal(leltarEv("2027-12-01"), 2027);
  assert.equal(leltarEv("2026-11-30"), null);
});

test("raktár: új bizonylat vár, a régi és a sztornózott nem; módosítás után újra", () => {
  const alap = { resz: "raktar" as const, ma: "2027-02-01", bevezetve: "2026-12-29", cikkDb: 0 };
  const bizonylatok = [bizonylat("1", "2027-01-05", 2), bizonylat("2", "2026-11-05", 2), bizonylat("3", "2027-01-06", 2, true)];
  const elso = leltarTeendok({ ...alap, jelek: [], bizonylatok });
  assert.deepEqual(elso.map((t) => t.id), ["1"]);
  assert.equal(leltarTeendok({ ...alap, jelek: [elso[0].jel], bizonylatok }).length, 0);
  const modositva = leltarTeendok({ ...alap, jelek: [elso[0].jel], bizonylatok: [bizonylat("1", "2027-01-05", 3)] });
  assert.equal(modositva[0].modosult, true);
  assert.notEqual(bizonylatJel(bizonylat("1", "2027-01-05", 3)).allapot, elso[0].jel.allapot);
});

test("leltár évvégi lista: törölt-lista csak mozgás esetén, a kinyomtatott eltűnik", () => {
  const targy = { id: "t", leltariSzam: 1, csoport: "KIS_ERTEKU", megnevezes: "Szék", egysegErtek: 10, mennyiseg: 1, maradek: 1, beszerzesDatuma: "2000-01-01", selejtezesek: [] } as never;
  const alap = { resz: "leltar" as const, ma: "2026-12-10", bevezetve: "2026-12-29", targyak: [targy] };
  const fajtak = leltarTeendok({ ...alap, jelek: [] }).map((t) => t.fajta);
  assert.deepEqual(fajtak, ["leltariv", "leltarjkv", "leltar", "reginventar", "leltarcsv"]);
  assert.equal(leltarTeendok({ ...alap, jelek: [{ fajta: "leltar", kulcs: "2026", allapot: null }] }).length, 4);
  assert.equal(leltarTeendok({ ...alap, targyak: [], jelek: [] }).length, 0);
});

test("évzárás: a leltározás csak a leltárív és a jegyzőkönyv kinyomtatása után kész", () => {
  const alap = { szamlak: [], tetelek: [] };
  const jel = (fajta: "leltariv" | "leltarjkv" | "anyagraktar") => ({ fajta, kulcs: "2026", allapot: null });
  const hianyzik = (jelek: ReturnType<typeof jel>[]) => evNyomtatasai({ ...alap, jelek: jelek as never }, 2026);
  assert.equal(hianyzik([]).leltarjkv?.hianyzik.length, 2);
  assert.equal(hianyzik([jel("leltarjkv")]).leltarjkv?.hianyzik.length, 1);
  assert.equal(hianyzik([jel("leltarjkv"), jel("leltariv")]).leltarjkv?.hianyzik.length, 0);
  assert.equal(hianyzik([jel("anyagraktar")]).anyagraktar?.hianyzik.length, 0);
});
