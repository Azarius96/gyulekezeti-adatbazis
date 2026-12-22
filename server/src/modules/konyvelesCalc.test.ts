import test from "node:test";
import assert from "node:assert/strict";
import { baniba, ervenyesKonyvelesiNap, ervenyesNap, hibakKeres, lejSzoveg, szamadasSzamit, szamlaEgyenleg, type Szamla, type Tetel } from "./konyvelesCalc.js";
import { CSOPORTOK, SOR_KOD_SZERINT, SZAMADAS_SOROK, tetelIrany } from "../lib/szamadasTabla.js";

const K: Szamla = { id: "k", kod: "K", tipus: "KASSZA", nev: "Kassza" };
const A: Szamla = { id: "a", kod: "A", tipus: "BANK", nev: "Bank" };
let n = 0;
const t = (o: Partial<Tetel> & Pick<Tetel, "szamlaId" | "datum" | "irany" | "bani">): Tetel => ({
  id: `t${++n}`, sor: n, tetelKod: null, partnerSzamlaId: null, parosId: null, ...o,
});
const bevetel = (szamlaId: string, datum: string, lej: number, tetelKod: string) => t({ szamlaId, datum, irany: "BEVETEL", bani: Math.round(lej * 100), tetelKod });
const kiadas = (szamlaId: string, datum: string, lej: number, tetelKod: string) => t({ szamlaId, datum, irany: "KIADAS", bani: Math.round(lej * 100), tetelKod });
/** kassza -> bank átvezetés (készpénzletétel) */
function atv(honnan: string, hova: string, datum: string, lej: number, id = `p${++n}`): Tetel[] {
  return [
    t({ szamlaId: honnan, datum, irany: "KIADAS", bani: Math.round(lej * 100), partnerSzamlaId: hova, parosId: id }),
    t({ szamlaId: hova, datum, irany: "BEVETEL", bani: Math.round(lej * 100), partnerSzamlaId: honnan, parosId: id }),
  ];
}

test("a számadási tábla: 134 sor, egyedi sorszámok, 87 könyvelhető tétel egyedi kóddal", () => {
  assert.equal(SZAMADAS_SOROK.length, 134);
  assert.equal(new Set(SZAMADAS_SOROK.map((s) => s.sor)).size, 134);
  assert.equal(SOR_KOD_SZERINT.size, 87);
  assert.equal(tetelIrany("101.03"), "BEVETEL");
  assert.equal(tetelIrany("201.08"), "KIADAS");
  assert.equal(tetelIrany("999.99"), null);
  // a csoportsorokba csak könyvelhető tételek esnek (a 116., 128. sor a kézi sorokat fogja össze)
  for (const [g, [a, b]] of Object.entries(CSOPORTOK)) {
    for (let i = a; i <= b; i++) {
      const s = SZAMADAS_SOROK.find((x) => x.sor === i)!;
      assert.ok(s.tipus === "tetel" || s.tipus === "kezi", `${g}. csoport, ${i}. sor`);
    }
  }
});

test("bani-átváltás: pontos, lebegőpontos hiba nélkül", () => {
  assert.equal(baniba("0.1") + baniba("0.2"), baniba("0.3"));
  assert.equal(baniba("1234.56"), 123456);
  assert.equal(baniba(null), 0);
  assert.equal(lejSzoveg(123456), "1234.56");
  assert.equal(lejSzoveg(-5), "-0.05");
});

test("egyenleg: kezdőérték + bevételek - kiadások, naptól függően", () => {
  const l = [bevetel("k", "2027-01-05", 100, "101.03"), kiadas("k", "2027-01-10", 30.5, "201.08"), bevetel("k", "2027-02-01", 10, "101.03")];
  assert.equal(szamlaEgyenleg(5000, l, "k", { ig: "2027-01-31" }), 5000 + 10000 - 3050);
  assert.equal(szamlaEgyenleg(5000, l, "k", { elott: "2027-01-10" }), 15000);
  assert.equal(szamlaEgyenleg(0, l, "a"), 0);
});

const tol = "2027-01-01";
const ig = "2027-12-31";
const alap = { szamlak: [K, A], koltsegvetes: {}, kezi: {}, tol, ig };

test("számadás: összegek, átvezetés kimarad, záróegyenleg = kassza + bank", () => {
  const tetelek = [
    bevetel("k", "2027-01-03", 1000, "101.01"),
    bevetel("k", "2027-01-10", 400, "101.03"),
    kiadas("k", "2027-01-15", 150, "201.08"),
    ...atv("k", "a", "2027-01-20", 800),
    kiadas("a", "2027-02-02", 300, "201.02"),
  ];
  const r = szamadasSzamit({ ...alap, kezdo: { k: 20000, a: 50000 }, tetelek });
  assert.equal(r.sorok[5].vegrehajtas, 100000); // 101.01
  assert.equal(r.sorok[4].vegrehajtas, 140000); // 101 csoport
  assert.equal(r.sorok[52].vegrehajtas, 140000); // összbevétel
  assert.equal(r.sorok[2].vegrehajtas, 20000); // nyitó kassza
  assert.equal(r.sorok[3].vegrehajtas, 50000); // nyitó bank
  assert.equal(r.sorok[1].vegrehajtas, 70000);
  assert.equal(r.sorok[53].vegrehajtas, 45000); // működési költségek: 150 + 300
  assert.equal(r.sorok[112].vegrehajtas, 45000);
  assert.equal(r.sorok[113].vegrehajtas, 70000 + 140000 - 45000);
  assert.equal(r.kassza, 20000 + 140000 - 15000 - 80000); // 65 000.00 bani = 650 lej
  assert.equal(r.bank, 50000 + 80000 - 30000);
  assert.equal(r.egyenlegKulonbseg, 0);
  assert.equal(r.sorok[100].vegrehajtas, 140000 - 45000); // többlet
  assert.equal(r.sorok[101].vegrehajtas, 0);
  assert.deepEqual(hibakKeres({ szamlak: [K, A], kezdo: { k: 20000, a: 50000 }, tetelek, ev: 2027 }), []);
});

test("számadás: ha egy tételnek nincs költségvetési tétele, a számadási egyenleg eltér, és ezt a Hibák jelzik", () => {
  const tetelek = [bevetel("k", "2027-03-01", 100, "101.03"), t({ szamlaId: "k", datum: "2027-03-02", irany: "KIADAS", bani: 2500 })];
  const r = szamadasSzamit({ ...alap, kezdo: {}, tetelek });
  assert.equal(r.egyenlegKulonbseg, 2500);
  const h = hibakKeres({ szamlak: [K, A], kezdo: {}, tetelek, ev: 2027 }).map((x) => x.kod);
  assert.ok(h.includes("NINCS_TETEL"));
  assert.ok(h.includes("SZAMADAS_EGYENLEG"));
});

test("résszámadás: az időszak előtti tételek a nyitóegyenlegbe kerülnek", () => {
  const tetelek = [bevetel("k", "2027-01-05", 100, "101.03"), bevetel("k", "2027-04-05", 50, "101.03")];
  const r = szamadasSzamit({ ...alap, kezdo: { k: 1000 }, tetelek, tol: "2027-04-01", ig: "2027-06-30" });
  assert.equal(r.sorok[2].vegrehajtas, 1000 + 10000);
  assert.equal(r.sorok[7].vegrehajtas, 5000);
  assert.equal(r.sorok[114].vegrehajtas, 1000 + 10000 + 5000);
});

test("költségvetés: verziók összege, követés iránya (bevételnél tény - terv, kiadásnál terv - tény)", () => {
  const tetelek = [bevetel("k", "2027-02-01", 900, "101.01"), kiadas("k", "2027-02-02", 300, "201.08")];
  const r = szamadasSzamit({
    ...alap, kezdo: { k: 100000 }, tetelek,
    koltsegvetes: { 0: { "101.01": 100000, "201.08": 50000 }, 1: { "101.01": -10000 } },
  });
  assert.equal(r.sorok[5].prevederi, 90000);
  assert.equal(r.sorok[5].elteres, 90000 - 90000);
  assert.equal(r.sorok[61].prevederi, 50000);
  assert.equal(r.sorok[61].elteres, 50000 - 30000);
});

test("kézzel beírt tartozás/kintlevőség: záróegyenleg = 113 - 116 + 128", () => {
  const r = szamadasSzamit({ ...alap, kezdo: { k: 100000 }, tetelek: [], kezi: { 117: 20000, 129: 5000 } });
  assert.equal(r.sorok[116].vegrehajtas, 20000);
  assert.equal(r.sorok[128].vegrehajtas, 5000);
  assert.equal(r.sorok[134].vegrehajtas, 100000 - 20000 + 5000);
});

test("hibák: hiányzó pár, eltérő összeg, negatív kassza, kasszaplafon", () => {
  const hianyos = t({ szamlaId: "k", datum: "2027-01-05", irany: "KIADAS", bani: 10000, partnerSzamlaId: "a", parosId: "x1" });
  let h = hibakKeres({ szamlak: [K, A], kezdo: { k: 50000 }, tetelek: [hianyos], ev: 2027 }).map((x) => x.kod);
  assert.ok(h.includes("ATVEZETES_HIANYOS"));

  const [ki, be] = atv("k", "a", "2027-01-06", 100, "x2");
  be.bani = 9000;
  h = hibakKeres({ szamlak: [K, A], kezdo: { k: 50000 }, tetelek: [ki, be], ev: 2027 }).map((x) => x.kod);
  assert.ok(h.includes("ATVEZETES_OSSZEG"));

  h = hibakKeres({ szamlak: [K, A], kezdo: {}, tetelek: [kiadas("k", "2027-01-07", 10, "201.08")], ev: 2027 }).map((x) => x.kod);
  assert.ok(h.includes("NEGATIV_EGYENLEG"));

  h = hibakKeres({ szamlak: [K, A], kezdo: {}, tetelek: [bevetel("k", "2027-01-07", 60000, "101.03")], ev: 2027 }).map((x) => x.kod);
  assert.ok(h.includes("KASSZAPLAFON"));
});

test("fordított irányú tétel (pl. visszatérítés) levonódik a tételből, és figyelmeztetést ad", () => {
  const tetelek = [kiadas("k", "2027-01-02", 100, "201.08"), bevetel("k", "2027-01-03", 20, "201.08"), bevetel("k", "2027-01-01", 500, "101.03")];
  const r = szamadasSzamit({ ...alap, kezdo: {}, tetelek });
  assert.equal(r.sorok[61].vegrehajtas, 8000);
  const h = hibakKeres({ szamlak: [K, A], kezdo: {}, tetelek, ev: 2027 });
  assert.ok(h.some((x) => x.kod === "IRANY" && x.szint === "figyelmeztetes"));
});

test("bani-átváltás: lebegőpontos határesetek (1,005; 0,1+0,2; 1234,565; negatív; vessző; óriás összeg)", () => {
  assert.equal(baniba(1.005), 101); // 1.005 * 100 = 100.49999999999999 szorzással, kerekítve mégis 1,01
  assert.equal(baniba(1234.565), 123457);
  assert.equal(baniba(0.1 + 0.2), 30);
  assert.equal(baniba(-1.005), -101);
  assert.equal(baniba("-0.1"), -10);
  assert.equal(baniba("12,5"), 1250);
  assert.equal(baniba(0.004), 0); // fél bani alatt 0: az útvonal ezt elutasítja (legalább 0,01 lej)
  assert.equal(baniba(0.005), 1);
  assert.equal(baniba(999_999_999.99), 99_999_999_999);
  assert.equal(baniba(Number.NaN), 0);
  assert.equal(baniba("abc"), 0);
  // sok kis tétel összege nem csúszik el
  let ossz = 0;
  for (let i = 0; i < 1000; i++) ossz += baniba(0.1);
  assert.equal(ossz, 10_000);
  assert.equal(lejSzoveg(ossz), "100.00");
});

test("érvényes naptári nap: nem létező napot nem fogadunk el (a JS Date a 02-30-at március 2-ra írná át)", () => {
  assert.equal(ervenyesNap("2027-02-30"), false);
  assert.equal(ervenyesNap("2027-02-29"), false);
  assert.equal(ervenyesNap("2028-02-29"), true); // szökőév
  assert.equal(ervenyesNap("2100-02-29"), false); // a 2100 nem szökőév
  assert.equal(ervenyesNap("2027-04-31"), false);
  assert.equal(ervenyesNap("2027-13-01"), false);
  assert.equal(ervenyesNap("2027-00-10"), false);
  assert.equal(ervenyesNap("2027-1-1"), false);
  assert.equal(ervenyesNap("2027-12-31"), true);
  assert.equal(ervenyesKonyvelesiNap("1999-12-31"), false);
  assert.equal(ervenyesKonyvelesiNap("9999-12-31"), false);
  assert.equal(ervenyesKonyvelesiNap("2000-01-01"), true);
  assert.equal(ervenyesKonyvelesiNap("2100-12-31"), true);
});

test("számadás: a fordított irányú tétel levonódik, a nyitó egyenleg a megadott nap előtti tételekből áll, évhatár", () => {
  const tetelek = [
    bevetel("k", "2027-12-31", 100, "101.01"),
    kiadas("k", "2027-12-31", 30, "201.02"),
    // visszatérítés: bevétel a 201.02 kiadási tételen (levonás)
    t({ szamlaId: "k", datum: "2027-06-01", irany: "BEVETEL", bani: 500, tetelKod: "201.02" }),
  ];
  const r = szamadasSzamit({ ...alap, kezdo: { k: 1000 }, tetelek });
  assert.equal(r.sorok[55].vegrehajtas, 3000 - 500); // 201.02 = 55. sor
  assert.equal(r.sorok[5].vegrehajtas, 10000);
  assert.equal(r.kassza, 1000 + 10000 - 3000 + 500);
  // résszámadás december 31-re: a nyitó a korábbi tételekkel
  const resz = szamadasSzamit({ ...alap, kezdo: { k: 1000 }, tetelek, tol: "2027-12-31", ig: "2027-12-31" });
  assert.equal(resz.sorok[2].vegrehajtas, 1000 + 500);
  assert.equal(resz.sorok[5].vegrehajtas, 10000);
});
