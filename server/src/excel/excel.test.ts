import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { JELENTES_MEZOK } from "../modules/jelentesMezok.js";
import { SZAMADAS_SOROK } from "../lib/szamadasTabla.js";
import { ujJelentes, type GyulekezetAdat, type KonyvelesAdat, type TetelAdat } from "./adatTipusok.js";
import { leltarKitoltes } from "./leltarKitoltes.js";
import { ADATLAP_SOROK, naploKitoltes, type NaploAdat } from "./naploKitoltes.js";
import { adatokKitoltes, anyagraktarKitoltes, atvezetesExcelNev, elszamolasKitoltes, iktatoKitoltes, kimutatasokKitoltes, szamadasSorTerkep, utalvanyKitoltes } from "./penzugyiKitoltes.js";
import { sablon, type SablonNev } from "./sablonok.js";
import { excelNap, kepletEltol, Munkafuzet } from "./xlsx.js";
import { zipIr, zipOlvas } from "./zip.js";

// EXCEL_KI=<mappa>: a kitalált adatokkal kitöltött fájlokat oda is kiírja (kézi / külső ellenőrzéshez)
const kiir = (nev: string, b: Buffer) => {
  if (!process.env.EXCEL_KI) return;
  mkdirSync(process.env.EXCEL_KI, { recursive: true });
  writeFileSync(`${process.env.EXCEL_KI}/${nev}`, b);
};
const gy: GyulekezetAdat = { nev: "Próbafalvi Református Egyházközség", rovid: "Próbafalvi", roRovid: "Probeni", egyhazmegyeRovid: "Nagyenyedi", lelkeszNev: "Minta Lelkész", gondnokNev: "Minta Gondnok", fogondnok: false };

const keplet = (mf: Munkafuzet) => mf.reszNevek().filter((n) => n.startsWith("xl/worksheets/sheet")).reduce((o, n) => o + (mf.resz(n)!.match(/<f[\s>/]/g)?.length ?? 0), 0);
const gyorsitotar = (mf: Munkafuzet) => mf.reszNevek().filter((n) => n.startsWith("xl/worksheets/sheet")).some((n) => /<\/f>\s*<v>|<f [^>]*\/>\s*<v>/.test(mf.resz(n)!));
function megorzott(nev: SablonNev, kesz: Buffer, felulirt = 0) {
  const a = Munkafuzet.megnyit(sablon(nev));
  const b = Munkafuzet.megnyit(kesz);
  assert.deepEqual(b.lapNevek, a.lapNevek);
  assert.ok(keplet(b) >= keplet(a) - felulirt, `${nev}: elveszett képlet (${keplet(a)} -> ${keplet(b)})`);
  assert.ok(!gyorsitotar(b), `${nev}: maradt gyorsítótárazott érték`);
  const wbA = a.resz("xl/workbook.xml")!;
  const wbB = b.resz("xl/workbook.xml")!;
  assert.equal(wbB.match(/<definedName /g)?.length, wbA.match(/<definedName /g)?.length);
  assert.ok(wbB.includes('fullCalcOnLoad="1"'));
  for (const r of a.reszNevek()) if (/styles|comments|printerSettings|vmlDrawing/.test(r)) assert.equal(b.resz(r), a.resz(r), `${nev}: ${r} megváltozott`);
  for (const l of a.lapNevek) {
    const x = a.resz(a.lapUtvonal(l))!;
    const y = b.resz(b.lapUtvonal(l))!;
    for (const elem of ["sheetProtection", "dataValidations", "pageSetup", "mergeCells", "conditionalFormatting"]) {
      const re = new RegExp(`<${elem}\\b[\\s\\S]*?(/>|</${elem}>)`);
      assert.equal(y.match(re)?.[0], x.match(re)?.[0], `${nev}/${l}: ${elem}`);
    }
  }
  return b;
}

test("zip oda-vissza és képleteltolás", () => {
  const z = zipOlvas(zipIr([{ nev: "a/é.txt", adat: Buffer.from("árvíz".repeat(100)) }]));
  assert.equal(z[0].nev, "a/é.txt");
  assert.equal(z[0].adat.toString(), "árvíz".repeat(100));
  assert.equal(kepletEltol(`IF(A1="A1",SUM($B1:B$2,Kassza!C3),LOG10(2))`, 2, 1), `IF(B3="A1",SUM($B3:C$2,Kassza!D5),LOG10(2))`);
});

test("a sablonokban nincs szerzői adat és gyorsítótárazott érték", () => {
  for (const nev of ["adatok", "kimutatasok", "iktato", "utalvany", "elszamolas", "anyagraktar", "munkanaplo"] as const) {
    const mf = Munkafuzet.megnyit(sablon(nev));
    assert.ok(!/dc:creator>|lastModifiedBy>/.test(mf.resz("docProps/core.xml") ?? ""), nev);
    assert.ok(!gyorsitotar(mf), nev);
    for (const r of mf.reszNevek()) assert.ok(!/https?:\/\/d\.docs|absPath/.test(mf.resz(r)!), `${nev}: ${r}`);
  }
});

const tetel = (szamlaId: string, i: number, tobbi: Partial<TetelAdat> = {}): TetelAdat => ({
  szamlaId, datum: `2027-0${1 + Math.floor(i / 400) % 9}-10`, irany: "BEVETEL", osszeg: 10 + i, tetelKod: "101.01", partnerSzamlaId: null,
  iratszam: String(i + 1), iratTipus: "nyugta", nev: "Kitalált Befizető", megjegyzes: null, magyarazat: null, ...tobbi,
});

test("könyvelés: a beviteli cellák a helyükön, átvezetés, visszatérítés, kapacitás", async () => {
  const szamla = (id: string, kod: string, kezdo: number) => ({ id, kod, nev: kod, bankNev: kod === "K" ? null : "Minta Bank", iban: null, valuta: "RON", kezdo });
  const adat: KonyvelesAdat = {
    szamlak: [szamla("k", "K", 100.5), szamla("a", "A", 2000), szamla("d", "D", 0)],
    tetelek: [
      tetel("k", 0),
      tetel("k", 1, { irany: "KIADAS", tetelKod: null, partnerSzamlaId: "a", osszeg: 50 }),
      tetel("a", 2, { irany: "BEVETEL", tetelKod: null, partnerSzamlaId: "k", osszeg: 50 }),
      tetel("k", 3, { irany: "KIADAS", tetelKod: "101.01", osszeg: 5 }),
      ...Array.from({ length: 200 }, (_, i) => tetel("d", i)),
    ],
    koltsegvetes: [{ verzio: 0, tetelKod: "101.01", osszeg: 1234 }, { verzio: 1, tetelKod: "S2", osszeg: 7 }],
    jovahagyasok: [{ tipus: "KV0", gyulesDatuma: "2027-01-05", hatarozatSzam: "1/2027", iktatoszam: "3" }],
    kezi: [{ sor: 117, osszeg: 9 }],
  };
  const j = ujJelentes();
  const kesz = adatokKitoltes(gy, 2027, adat, j);
  kiir("Adatok_2027.xlsx", kesz);
  const mf = megorzott("adatok", kesz);
  const k = mf.lap("Kassza");
  assert.equal(k.szoveg("H6"), "100.5");
  assert.equal(k.szoveg("D7"), String(excelNap("2027-01-10")));
  assert.equal(k.szoveg("H7"), "10");
  const terkep = szamadasSorTerkep(mf);
  assert.equal(k.szoveg("I7"), terkep.kod.get("101.01")!.nev);
  assert.equal(k.szoveg("K8"), atvezetesExcelNev(mf, "K", "A", "KIADAS"));
  assert.equal(mf.lap("A").szoveg("I7"), atvezetesExcelNev(mf, "A", "K", "BEVETEL"));
  assert.equal(k.szoveg("H9"), "-5"); // visszatérítés a bevételi tételen
  assert.equal(mf.lap("Szamadas").szoveg(`J${terkep.kod.get("101.01")!.excelSor}`), "1234");
  assert.equal(mf.lap("Szamadas").szoveg(`K${terkep.sorszam.get(2)}`), "7");
  assert.equal(mf.lap("Szamadas").szoveg(`G${terkep.sorszam.get(117)}`), "9");
  assert.equal(mf.lap("Koltsegvetes").szoveg("B78"), "Nagyenyedi");
  assert.equal(mf.lap("D").szoveg("H206"), "209"); // a 200. tétel is bekerült
  assert.equal(mf.lap("D").olvas("C206").tipus, "keplet"); // a képletek folytatódnak
  assert.ok(j.figyelmeztetesek.some((f) => f.includes('"D" lapon')));
});

test("a számadás minden tételkódja és az átvezetések nevei megvannak a sablonban", () => {
  const mf = Munkafuzet.megnyit(sablon("adatok"));
  const terkep = szamadasSorTerkep(mf);
  for (const s of SZAMADAS_SOROK) if (s.tipus === "tetel") assert.ok(terkep.kod.get(s.kod)?.nev, s.kod);
  const b = ["K", "A", "B", "C", "D", "E", "F"];
  for (const x of b) for (const y of b) if (x !== y) for (const i of ["BEVETEL", "KIADAS"] as const) assert.ok(atvezetesExcelNev(mf, x, y, i), `${x}-${y}-${i}`);
});

test("kimutatások, iktató, utalvány, elszámolás, raktár, leltár", async () => {
  const j = ujJelentes();
  const kim = kimutatasokKitoltes(2028);
  kiir("Kimutatasok_2028.xlsx", kim);
  const k = megorzott("kimutatasok", kim);
  assert.ok(k.resz("xl/externalLinks/_rels/externalLink1.xml.rels")!.includes('Target="Adatok_2028.xlsx"'));

  const alap = { ev: 2027, kuldoIktatoszam: null, kuldoKelte: null, cim: "Minta Hivatal", targy: "Próba", iratgyujto: "a", lapok: 2, mellekletekSzama: null, elintezesDatuma: null, valaszE: false, megjegyzes: null, hivatkozas: null, sztorno: false, sztornoOk: null };
  const ik = iktatoKitoltes(gy, 2027, [{ ...alap, sor: 1, szam: 1, datum: "2027-01-02" }, { ...alap, sor: 2, szam: 1, datum: "2027-01-03", valaszE: true }, { ...alap, sor: 3, szam: 7, datum: "2027-01-04" }], null, j);
  kiir("Iktato.xlsx", ik);
  const il = megorzott("iktato", ik, 2).lap("Iktato");
  assert.equal(il.szoveg("J4"), "Próba");
  assert.equal(il.szoveg("K3"), "Levelezés");
  assert.equal(il.olvas("D4").tipus, "keplet");
  assert.equal(il.szoveg("D5"), "7"); // eltérő szám: az adat marad meg

  const u = utalvanyKitoltes(gy, 2027, [{ tipus: "KIFIZETES", sorszam: 1, datum: "2027-02-01", nev: "Minta Név", tisztseg: null, osszeg: 12.34, cel: "próba", okmanyTipus: null, okmanySzeria: null, okmanySzam: null, sztorno: false }], j);
  kiir("Dispozitie de plata_2027.xlsx", u);
  assert.equal(megorzott("utalvany", u).lap("Adatok").szoveg("F4"), "12.34");

  const e = elszamolasKitoltes(gy, 2027, [1, 2].map((n) => ({ sorszam: n, datum: "2027-03-01", nev: `Minta ${n}`, jelleg: "úti", elolegOsszeg: 100, sztorno: false, tetelek: [1, 2].map((m) => ({ iratSzam: String(m), irat: "számla", iratDatum: "2027-02-01", kiallito: "Minta Kft", magyarazat: "próba", osszeg: m })) })), j);
  kiir("Elszamolas_2027.xlsx", e);
  const el = megorzott("elszamolas", e).lap("Adatok");
  assert.equal(el.szoveg("D11"), "Minta 2");
  assert.equal(el.szoveg("D10"), "");
  assert.equal(el.szoveg("M12"), "2");

  const r = anyagraktarKitoltes(gy, 2027, {
    cikkek: [{ id: "c", nev: "Gyertya", megjegyzes: null, mertekEgyseg: "db", egysegar: 2.5 }],
    bizonylatok: [
      { ev: 2027, irany: "BEVETEL", sorszam: 1, datum: "2027-01-05", partner: "Minta Bolt", megjegyzes: null, sztorno: false, sorok: [{ cikkId: "c", mennyiseg: 10, megjegyzes: null }] },
      { ev: 2027, irany: "KIADAS", sorszam: 1, datum: "2027-02-05", partner: "Minta Név", megjegyzes: null, sztorno: false, sorok: [{ cikkId: "c", mennyiseg: 4, megjegyzes: null }] },
    ],
  }, j);
  kiir("Anyagraktarkonyv.xlsx", r);
  const rm = megorzott("anyagraktar", r);
  assert.equal(rm.lap("Keszlet").szoveg("E5"), "Gyertya");
  assert.deepEqual(rm.lap("Bevetel").olvas("G6"), { tipus: "keplet", keplet: "Keszlet!$C$5" });
  assert.equal(rm.lap("Kiadas").szoveg("I1006"), "4");

  const lt = await leltarKitoltes(gy, 2027, [{ leltariSzam: 1, csoport: "INGOSAG", megnevezes: "Pad", leiras: null, mertekEgyseg: "db", mennyiseg: 3, egysegErtek: 100, beszerzesDatuma: null, beszerzesModja: null, hely: null, megjegyzes: null, vedett: false, selejtezesek: [] }]);
  kiir("Leltarkonyv_2027.xlsx", lt);
  assert.ok(zipOlvas(lt).length > 0);
});

test("munkanapló: naplósorok és az Adatlap évoszlopai; a képlet marad, csak a kézi érték írja felül", () => {
  const kulcsok = JELENTES_MEZOK.map((m) => m.kulcs);
  assert.equal(kulcsok.length - 1, ADATLAP_SOROK.length);
  const adat: NaploAdat = {
    szolgalatok: [{ datum: "2027-01-03", jelleg: "Vasárnapi i.t.", napszak: "Du.", ferfi: 3, no: 4, bibliaolvasas: "Zsolt 1", alapige: "Jn 1", enekek: ["153", null, null, null, null, null], szolgalt: null, persely: 25, megjegyzes: null }],
    katekezisek: [{ datum: "2027-01-04", jelleg: "Vallásóra 1. csoport", reszt: 5, tananyag: "próba", persely: null, tartotta: null, megjegyzes: null }],
    latogatasok: [{ datum: "2027-01-05", jelleg: "CsL", csalad: "Minta család", cim: null, jelenVolt: null, jegyzet: null }],
    adatlapok: [
      { ev: 2027, mezok: { egyhazkozseg: { ertek: "Próbafalvi", forras: "nyilvantartas" }, elozoF: { ertek: 50, forras: "kezi" }, kerF: { ertek: 2, forras: "nyilvantartas", excel: 0 } } },
      { ev: 2028, mezok: { elozoF: { ertek: 51, forras: "atvitt" }, kerN: { ertek: 8, forras: "kezi" } } },
    ],
  };
  const j = ujJelentes();
  const kesz = naploKitoltes(2028, adat, kulcsok, new Set(), "naplo.xlsx", j);
  kiir("Munkanaplo.xlsx", kesz);
  const mf = megorzott("munkanaplo", kesz, 2);
  const sz = mf.lap("Szolgalati_alkalmak");
  assert.equal(sz.szoveg("F4"), "Vasárnapi i.t.");
  assert.equal(sz.szoveg("L4"), "153");
  assert.equal(mf.lap("Katekezis").szoveg("H4"), "próba");
  assert.equal(mf.lap("Csaladlatogatas").szoveg("G4"), "Minta család");
  const a = mf.lap("Adatlap");
  assert.equal(a.szoveg("C1"), "2027");
  assert.equal(a.szoveg("C3"), "Próbafalvi");
  assert.equal(a.szoveg("C12"), "50");
  assert.equal(a.olvas("C14").tipus, "keplet"); // az Excel az irányadó
  assert.equal(a.olvas("D12").tipus, "keplet"); // átvitt érték: a képlet viszi tovább
  assert.equal(a.szoveg("D15"), "8"); // kézi felülírás
});
