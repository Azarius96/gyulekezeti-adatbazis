import test from "node:test";
import assert from "node:assert/strict";
import {
  NYOMTATASI_REND, evNyomtatasai, idoszakTeendok, idoszakonkent, kiseroivJelek, kiseroivTeendok, type Bemenet,
} from "../../../web/src/pages/konyveles/nyomtatasiRend.js";

/** A nyomtatási rend (a felület logikája): mi vár nyomtatásra. Kitalált adatokkal. */
type T = Bemenet["tetelek"][number];
let sor = 0;
const tetel = (id: string, datum: string, o: Partial<T> = {}): T => ({
  id, szamlaId: "k", ev: Number(datum.slice(0, 4)), datum, sor: ++sor, irany: "KIADAS", osszeg: 10, tetelKod: "201.02",
  partnerSzamlaId: null, parosId: null, iratszam: "1", iratTipus: "BF", nev: "Minta", megjegyzes: null, magyarazat: null, ...o,
});
const szamlak: Bemenet["szamlak"] = [
  { id: "k", kod: "K", tipus: "KASSZA" },
  { id: "b", kod: "A", tipus: "BANK" },
];
const bemenet = (tetelek: T[], o: Partial<Bemenet> = {}): Bemenet => ({
  szamlak, tetelek, jelek: [], ujTetelek: new Set(tetelek.map((t) => t.id)), ma: "2027-03-05", bevezetve: "2026-12-29", ...o,
});

test("kísérőív: minden kiadáshoz kell (kassza és bank), naponként; bevételhez és átvezetéshez nem", () => {
  const k = kiseroivTeendok(
    bemenet([
      tetel("1", "2027-03-02"),
      tetel("2", "2027-03-02", { osszeg: 5 }),
      tetel("3", "2027-03-02", { szamlaId: "b" }),
      tetel("4", "2027-03-03", { irany: "BEVETEL", tetelKod: "101.01" }),
      tetel("5", "2027-03-04", { tetelKod: null, partnerSzamlaId: "b" }),
    ]),
  );
  assert.deepEqual(k.map((t) => [t.nap, t.szamlaId, t.db, t.osszeg]), [["2027-03-02", "b", 1, 10], ["2027-03-02", "k", 2, 15]]);
});

test("kísérőív: kinyomtatás után eltűnik, új kiadásra és módosításra újra jelez", () => {
  const a = tetel("1", "2027-03-02");
  const jelek = kiseroivJelek([a], "k", "2027-03-02");
  assert.equal(kiseroivTeendok(bemenet([a], { jelek })).length, 0);
  const masodik = kiseroivTeendok(bemenet([a, tetel("2", "2027-03-02")], { jelek }));
  assert.equal(masodik[0].db, 1);
  assert.equal(masodik[0].jelek.length, 2, "a lapon a nap minden kiadása rajta van");
  const modositva = kiseroivTeendok(bemenet([{ ...a, osszeg: 11 }], { jelek, ujTetelek: new Set() }));
  assert.equal(modositva[0].modosult, true);
});

test("a bevezetés előtti adatok nem árasztják el a listát", () => {
  const regi = [tetel("1", "2025-03-02"), tetel("2", "2025-12-31", { szamlaId: "b" })];
  const b = bemenet(regi, { ujTetelek: new Set() });
  assert.equal(kiseroivTeendok(b).length, 0);
  assert.equal(idoszakTeendok(b).length, 0);
  // a bevezetés után lezáruló év viszont kéri az évi lapokat, a régi tételekből is (a lezárult hónapjait nem)
  const zarulo = idoszakTeendok(bemenet([tetel("3", "2026-03-02")], { ujTetelek: new Set() }));
  assert.ok(zarulo.length > 0 && zarulo.every((t) => t.honap === null));
});

test("hónap: csak a lezárult hónap kér kasszakönyvet, banki kivonatot és főkönyvet", () => {
  const tetelek = [tetel("1", "2027-02-10"), tetel("2", "2027-02-11", { szamlaId: "b" }), tetel("3", "2027-03-01")];
  const t = idoszakTeendok(bemenet(tetelek));
  assert.deepEqual(t.map((x) => [x.fajta, x.honap, x.szamlaId]), [["kasszakonyv", 2, "k"], ["bankkivonat", 2, "b"], ["fokonyv", 2, null]]);
  assert.equal(idoszakTeendok(bemenet(tetelek, { ma: "2027-02-28" })).length, 0, "a hónap utolsó napján még nem zárult le");
  assert.equal(idoszakTeendok(bemenet(tetelek, { jelek: t.flatMap((x) => x.jelek) })).length, 0);
});

test("hónap: utólagos tétel a kinyomtatott hónapban: a könyvek újra kellenek, a banki kivonat nem", () => {
  const elso = [tetel("1", "2027-02-10"), tetel("2", "2027-02-11", { szamlaId: "b" })];
  const jelek = idoszakTeendok(bemenet(elso)).flatMap((x) => x.jelek);
  const t = idoszakTeendok(bemenet([...elso, tetel("3", "2027-02-12"), tetel("4", "2027-02-12", { szamlaId: "b" })], { jelek }));
  assert.deepEqual(t.map((x) => [x.fajta, x.modosult]), [["kasszakonyv", true], ["fokonyv", true]]);
});

test("év vége: banknapló bankszámlánként, csoportnapló tételenként, számadás és leltár - az év lezárása után", () => {
  const tetelek = [tetel("1", "2027-01-10"), tetel("2", "2027-02-11", { szamlaId: "b", tetelKod: "203.03" })];
  assert.ok(!idoszakTeendok(bemenet(tetelek, { ma: "2027-12-31" })).some((x) => x.honap === null));
  const i = idoszakonkent(idoszakTeendok(bemenet(tetelek, { ma: "2028-01-02" })));
  const ev = i.at(-1)!;
  assert.equal(ev.honap, null);
  assert.deepEqual(ev.teendok.map((x) => x.fajta), ["banknaplo", "csoportnaplo", "csoportnaplo", "szamadas", "leltar"]);
});

test("minden szabálynak van forrása és egy rövid leírása", () => {
  for (const r of Object.values(NYOMTATASI_REND)) {
    assert.ok(r.forras.length > 0, r.fajta);
    assert.ok(r.leiras.length > 0 && r.leiras.length <= 80, `${r.fajta}: ${r.leiras.length}`);
  }
});

test("évzárás: az év minden lapja számít, a bevezetés előtti hónapoké is; a nyomtatás jelei után kész", () => {
  const tetelek = [tetel("1", "2026-02-10"), tetel("2", "2026-03-11", { szamlaId: "b" }), tetel("3", "2027-01-05")];
  const elotte = evNyomtatasai({ szamlak, tetelek, jelek: [] }, 2026);
  assert.equal(elotte.kiseroiv?.hianyzik.length, 2);
  assert.equal(elotte.fokonyv?.hianyzik.length, 2);
  assert.equal(elotte.banknaplo?.hianyzik.length, 1);
  const jelek = Object.values(elotte).flatMap((f) => f.mind);
  const utana = evNyomtatasai({ szamlak, tetelek, jelek }, 2026);
  assert.ok(Object.values(utana).every((f) => f.hianyzik.length === 0 && f.mind.length > 0));
  // módosítás után a tartalomtól függő lapok újra hiányoznak
  const modositott = evNyomtatasai({ szamlak, tetelek: [{ ...tetelek[0], osszeg: 99 }, tetelek[1]], jelek }, 2026);
  assert.equal(modositott.kasszakonyv?.hianyzik.length, 1);
  assert.equal(modositott.kiseroiv?.hianyzik.length, 1);
  assert.equal(modositott.bankkivonat?.hianyzik.length, 0);
});
