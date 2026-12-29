import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { PdfHiba } from "./kivonatPdf.js";
import { egyezesek, kivonatBani, kivonatOlvas, type KonyvSorJelolt } from "./kivonatCalc.js";

// Minden adat kitalált: nevek, számlaszámok, összegek. A PDF a banki kivonat elrendezését utánozza.

const IBAN = "RO00BTRL0000000000000001";
const MASIK_IBAN = "RO00BTRL0000000000000002";

type Elem = [x: number, y: number, szoveg: string];
// a jobbra zárt összegek bal széle (Helvetica 8 pt-on a számjegy 4,448, a pont és vessző 2,224 egység)
const szeles = (s: string) => [...s].reduce((a, c) => a + (c === "," || c === "." ? 2.224 : c === "-" ? 2.664 : 4.448), 0);
const T = (y: number, s: string): Elem => [474 - szeles(s), y, s]; // terhelés oszlop
const J = (y: number, s: string): Elem => [574 - szeles(s), y, s]; // jóváírás oszlop
const fejlec = (y: number): Elem[] => [[28, y, "Data"], [90, y, "Descriere"], [447.9, y, "Debit"], [547, y, "Credit"]];

function pdf(lapok: Elem[][], titkos = false): Buffer {
  const obj: Buffer[] = [];
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  obj.push(Buffer.from("<< /Type /Catalog /Pages 2 0 R >>"));
  obj.push(Buffer.from(`<< /Type /Pages /Kids [${lapok.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] /Count ${lapok.length} >>`));
  obj.push(Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"));
  lapok.forEach((elemek, i) => {
    obj.push(Buffer.from(`<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`));
    const tartalom = deflateSync(Buffer.from(`BT\n${elemek.map(([x, y, s]) => `1 0 0 1 ${x.toFixed(3)} ${y} Tm /F1 8 Tf (${esc(s)})Tj`).join("\n")}\nET`, "latin1"));
    obj.push(Buffer.concat([Buffer.from(`<< /Length ${tartalom.length} /Filter /FlateDecode >>\nstream\n`), tartalom, Buffer.from("\nendstream")]));
  });
  return Buffer.concat([
    Buffer.from("%PDF-1.6\n"),
    ...obj.flatMap((o, i) => [Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from("\nendobj\n")]),
    Buffer.from(`trailer\n<< /Root 1 0 R${titkos ? " /Encrypt 9 0 R" : ""} >>\n%%EOF`),
  ]);
}

/** Kétoldalas havi kivonat: díj, átutalás jutalékkal, kártyás fizetés, készpénzletét, bejövő átutalás. */
function minta(zaro = "1,570.49", iban = IBAN): Buffer {
  return pdf([
    [
      [22, 575, "EXTRAS CONT Numarul: 7 din 01/07/2026 - 31/07/2026"],
      [265, 560, `RON Cod IBAN: ${iban}`],
      ...fejlec(540),
      [90, 525, "SOLD ANTERIOR"], J(525, "1,000.00"),
      [28, 510, "01/07/2026"], [90, 510, "Pachet PJ"], T(510, "29.00"),
      [90, 500, "Nelimitat BT;"],
      [90, 490, "REF: 701IZ0000000001"],
      [28, 480, "01/07/2026"], [90, 480, "RULAJ ZI"], T(480, "29.00"), J(480, "0.00"),
      [90, 470, "SOLD FINAL ZI"], J(470, "971.00"),
      [28, 460, "05/07/2026"], [90, 460, "Plata OP inter - canal electronic"], T(460, "400.00"),
      [90, 450, "/ROC/Julius;24;PELDA EGYHAZMEGYE;"],
      [90, 440, "RO00RNCB0000000000000009;RNCBROBU;"],
      [90, 430, "REF: 701ZEXA000000001"],
      [90, 420, "Comision plata OP"], T(420, "0.51"),
      [90, 410, "REF: 701ZEXA000000001"],
      [90, 400, "Plata la POS non-BT cu card VISA"], T(400, "100.00"),
      [90, 390, "POS 03/07/2026 123456 TID:AB12 PELDABOLT 42 Valahol RO 1111 valoare"],
      [26, 31, "BANCA TRANSILVANIA S.A."],
    ],
    [
      // a tétel hivatkozása átcsúszik a következő lapra
      ...fejlec(753),
      [90, 739, "tranzactie: 100.00 RON; PROBA EGYHAZKOZSEG;"],
      [90, 729, "REF: 000NVPO000000001"],
      [28, 719, "05/07/2026"], [90, 719, "RULAJ ZI"], T(719, "500.51"), J(719, "0.00"),
      [90, 709, "SOLD FINAL ZI"], J(709, "470.49"),
      [28, 699, "10/07/2026"], [90, 699, "Depunere numerar ATM"], J(699, "1,050.00"),
      [90, 689, "ATM 10/07/2026 TID 000 PELDA ATM;"],
      [90, 679, "REF: 280ATCD000000001"],
      [90, 669, "Incasare OP"], J(669, "50.00"),
      [90, 659, "/ROC/adomany;Kitalalt Kalman;"],
      [90, 649, "RO00TREZ0000000000000003;TREZROBU;"],
      [90, 639, "REF: 701ZEXA000000002"],
      [28, 629, "10/07/2026"], [90, 629, "RULAJ ZI"], T(629, "0.00"), J(629, "1,100.00"),
      [90, 619, "SOLD FINAL ZI"], J(619, zaro),
      // az összesítő olyan lapra is kerülhet, ahol nincs újabb tétel
      [28, 609, "31/07/2026"], [90, 609, "RULAJ TOTAL CONT"], T(609, "529.51"), J(609, "1,100.00"),
      [90, 599, "SOLD FINAL CONT"], J(599, zaro),
      [164, 560, "TRANZACTII IN CURS DE DECONTARE : 77.00 RON"],
      ...fejlec(540),
      [28, 525, "01/08/2026"], [90, 525, "Fuggo tetel"], J(525, "77.00"),
      [90, 500, "SUME BLOCATE"],
    ],
  ]);
}

test("a kivonat összegei: ezres elválasztó és előjel", () => {
  assert.equal(kivonatBani("25,505.00"), 2550500);
  assert.equal(kivonatBani("-0.51"), -51);
});

test("a kétoldalas kivonat minden sora megvan, egyezik, és a függő tétel kimarad", () => {
  const [k, ...tobbi] = kivonatOlvas(minta());
  assert.equal(tobbi.length, 0);
  assert.equal(k.rendben, true, JSON.stringify(k.ellenorzesek.filter((e) => !e.ok)));
  assert.equal(k.iban, IBAN);
  assert.equal(k.valuta, "RON");
  assert.deepEqual([k.tol, k.ig, k.nyito, k.zaro], ["2026-07-01", "2026-07-31", 100000, 157049]);
  assert.deepEqual(k.tetelek.map((t) => [t.datum, t.irany, t.bani, t.fajta]), [
    ["2026-07-01", "KIADAS", 2900, "DIJ"],
    ["2026-07-05", "KIADAS", 40000, "ATUTALAS"],
    ["2026-07-05", "KIADAS", 51, "DIJ"],
    ["2026-07-05", "KIADAS", 10000, "KARTYA"],
    ["2026-07-10", "BEVETEL", 105000, "KESZPENZ_BE"],
    ["2026-07-10", "BEVETEL", 5000, "ATUTALAS"],
  ]);
  const [, op, , pos, , be] = k.tetelek;
  assert.deepEqual([op.partner, op.partnerIban, op.kozlemeny, op.ref], ["PELDA EGYHAZMEGYE", "RO00RNCB0000000000000009", "Julius", "701ZEXA000000001"]);
  assert.equal(pos.ref, "000NVPO000000001");
  assert.equal(pos.partnerKulcs, "kartya:peldabolt");
  assert.equal(be.partner, "Kitalalt Kalman");
  assert.equal(new Set(k.tetelek.map((t) => t.kulcs)).size, 6);
});

test("újrafeltöltéskor a sorok azonosítói ugyanazok, más számlán mások", () => {
  const a = kivonatOlvas(minta())[0].tetelek.map((t) => t.kulcs);
  assert.deepEqual(kivonatOlvas(minta())[0].tetelek.map((t) => t.kulcs), a);
  assert.notEqual(kivonatOlvas(minta("1,570.49", MASIK_IBAN))[0].tetelek[0].kulcs, a[0]);
});

test("ha a záró egyenleg nem jön ki, a kivonat nem könyvelhető, és megmondja, mi hibás", () => {
  const [k] = kivonatOlvas(minta("1,570.50"));
  assert.equal(k.rendben, false);
  const hibas = k.ellenorzesek.filter((e) => !e.ok).map((e) => e.nev);
  assert.ok(hibas.includes("Nyitó + jóváírás − terhelés = záró"), hibas.join());
  assert.ok(hibas.includes("Napi forgalmak és egyenlegek"), hibas.join());
});

test("a védett, a nem kivonat és a nem PDF fájl érthető hibát ad", () => {
  assert.throws(() => kivonatOlvas(pdf([[[10, 10, "x"]]], true)), (e: Error) => e instanceof PdfHiba && /jelszóval/.test(e.message));
  assert.throws(() => kivonatOlvas(pdf([[[10, 10, "Valami mas irat"]]])), /EXTRAS CONT/);
  assert.throws(() => kivonatOlvas(pdf([[]])), /nincs olvasható szöveg/);
  assert.throws(() => kivonatOlvas(Buffer.from("nem pdf")), PdfHiba);
});

test("devizaszámlán a bank által kiírt lej-ellenérték olvasható ki", () => {
  const [k] = kivonatOlvas(pdf([[
    [22, 575, "EXTRAS CONT Numarul: 1 din 02/10/2026"],
    [265, 560, `HUF Cod IBAN: ${IBAN}`],
    ...fejlec(540),
    [90, 525, "SOLD ANTERIOR"], J(525, "0.00"),
    [28, 510, "02/10/2026"], [90, 510, "Incasare valutara"], J(510, "10,000.00"),
    [90, 500, "Inv.No.:1; PELDA ALAPITVANY;PELDHUHBXXX; CURS 0.0140 RON ECHIVALENT LEI"],
    [90, 490, "140.00; REF: x"],
    [90, 480, "REF: 701ZEXA000000003"],
    [28, 470, "02/10/2026"], [90, 470, "RULAJ ZI"], T(470, "0.00"), J(470, "10,000.00"),
    [90, 460, "SOLD FINAL ZI"], J(460, "10,000.00"),
    [28, 450, "02/10/2026"], [90, 450, "RULAJ TOTAL CONT"], T(450, "0.00"), J(450, "10,000.00"),
    [90, 440, "SOLD FINAL CONT"], J(440, "10,000.00"),
  ]]));
  assert.equal(k.rendben, true, JSON.stringify(k.ellenorzesek.filter((e) => !e.ok)));
  assert.deepEqual([k.valuta, k.tetelek[0].bani, k.tetelek[0].lejBani, k.tetelek[0].partner], ["HUF", 1000000, 14000, "PELDA ALAPITVANY"]);
});

const konyvSor = (id: string, x: Partial<KonyvSorJelolt>): KonyvSorJelolt => ({ id, datum: "2026-07-01", irany: "KIADAS", bani: 2900, iratszam: null, atvezetes: false, megjegyzes: null, ...x });
const keres = (kulcs: string, x: { datum?: string; ref?: string; lejBani?: number | null; irany?: "BEVETEL" | "KIADAS" } = {}) => ({ kulcs, datum: "2026-07-01", irany: "KIADAS" as const, ref: "R1", lejBani: 2900, devizaJel: null, ...x });

test("a már könyvben lévő sor: banki hivatkozás vagy azonos nap és összeg; egy könyvsor csak egyszer számít", () => {
  const ref = egyezesek([keres("a")], [konyvSor("t1", { datum: "2026-07-05", iratszam: "r1" })]);
  assert.deepEqual(ref.get("a"), { id: "t1", mod: "hivatkozas" });
  const ket = egyezesek([keres("a", { ref: "X" }), keres("b", { ref: "Y" })], [konyvSor("t1", {})]);
  assert.deepEqual([...ket.keys()], ["a"]);
  assert.equal(egyezesek([keres("a", { datum: "2026-07-02" })], [konyvSor("t1", {})]).size, 0);
  // ugyanaz a hivatkozás, más összeg (a jutalék és az átutalás) nem egyezés
  assert.equal(egyezesek([keres("a", { lejBani: 51, datum: "2026-07-02" })], [konyvSor("t1", { iratszam: "R1" })]).size, 0);
});

test("a visszatérítés negatív kiadásként is felismerhető", () => {
  const e = egyezesek([keres("a", { irany: "BEVETEL" })], [konyvSor("t1", { bani: -2900 })]);
  assert.equal(e.get("a")?.id, "t1");
  assert.equal(egyezesek([keres("a", { irany: "BEVETEL" })], [konyvSor("t2", {})]).size, 0);
});
