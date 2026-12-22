import test from "node:test";
import assert from "node:assert/strict";
import {
  datumModositasHiba, ervenyesNap, figyelmeztetesek, gyujtoValtasHiba, irattariJel, kovetkezoGyujtoSorszam, kovetkezoSzam,
  lapTartomanyok, szamozasHibak, ujDatumHiba, type IktatoSor,
} from "./iktatoCalc.js";
import { IRATGYUJTOK, UGYKOR_JEGYZEK } from "../lib/ugykorJegyzek.js";

let n = 0;
const s = (o: Partial<IktatoSor> & Pick<IktatoSor, "sor" | "szam" | "datum">): IktatoSor => ({
  id: `i${++n}`, valaszE: false, iratgyujto: null, gyujtoSorszam: null, lapok: 1, sztorno: false, ...o,
});

test("az első tétel iktatószáma 1, utána növekszik", () => {
  assert.deepEqual(kovetkezoSzam([], false), { ok: true, sor: 1, szam: 1 });
  const l = [s({ sor: 1, szam: 1, datum: "2027-01-05" }), s({ sor: 2, szam: 2, datum: "2027-01-06" })];
  assert.deepEqual(kovetkezoSzam(l, false), { ok: true, sor: 3, szam: 3 });
});

test("a válasz az előző sor iktatószámát kapja; az év első tétele nem lehet válasz", () => {
  const l = [s({ sor: 1, szam: 1, datum: "2027-01-05" }), s({ sor: 2, szam: 2, datum: "2027-01-06" })];
  assert.deepEqual(kovetkezoSzam(l, true), { ok: true, sor: 3, szam: 2 });
  // egymás utáni válaszok is ugyanazt a számot kapják, a következő új irat pedig +1
  const l2 = [...l, s({ sor: 3, szam: 2, datum: "2027-01-06", valaszE: true })];
  assert.deepEqual(kovetkezoSzam(l2, true), { ok: true, sor: 4, szam: 2 });
  assert.deepEqual(kovetkezoSzam(l2, false), { ok: true, sor: 4, szam: 3 });
  const r = kovetkezoSzam([], true);
  assert.equal(r.ok, false);
});

test("sztornózott tételre nem lehet válaszolni, de az új számozás nem ugrik vissza", () => {
  const l = [s({ sor: 1, szam: 1, datum: "2027-01-05" }), s({ sor: 2, szam: 2, datum: "2027-01-06", sztorno: true })];
  assert.equal(kovetkezoSzam(l, true).ok, false);
  assert.deepEqual(kovetkezoSzam(l, false), { ok: true, sor: 3, szam: 3 });
});

test("dátumszabály: nem lehet korábbi a legkésőbbinél, azonos nap és későbbi nap rendben; évhatár", () => {
  const l = [s({ sor: 1, szam: 1, datum: "2027-03-10" })];
  assert.equal(ujDatumHiba(l, "2027-03-10", 2027), null);
  assert.equal(ujDatumHiba(l, "2027-04-01", 2027), null);
  assert.match(ujDatumHiba(l, "2027-03-09", 2027)!, /korábbi/);
  assert.match(ujDatumHiba([], "2028-01-01", 2027)!, /2027/);
  assert.equal(ujDatumHiba([], "2027-01-01", 2027), null);
  assert.equal(ujDatumHiba([], "2027-02-30", 2027), "Érvénytelen dátum");
});

test("dátum módosítása csak a szomszédos sorok dátuma között", () => {
  const a = s({ sor: 1, szam: 1, datum: "2027-01-05" });
  const b = s({ sor: 2, szam: 2, datum: "2027-01-10" });
  const c = s({ sor: 3, szam: 3, datum: "2027-01-20" });
  const l = [a, b, c];
  assert.equal(datumModositasHiba(l, b.id, "2027-01-05", 2027), null);
  assert.equal(datumModositasHiba(l, b.id, "2027-01-20", 2027), null);
  assert.match(datumModositasHiba(l, b.id, "2027-01-04", 2027)!, /korábbi/);
  assert.match(datumModositasHiba(l, b.id, "2027-01-21", 2027)!, /későbbi/);
  assert.match(datumModositasHiba(l, b.id, "2028-01-10", 2027)!, /2027/);
});

test("iratgyűjtői sorszám: évi, iratgyűjtőnkénti számláló, a válasz és a sztornó is számít", () => {
  const l = [
    s({ sor: 1, szam: 1, datum: "2027-01-05", iratgyujto: "a", gyujtoSorszam: 1 }),
    s({ sor: 2, szam: 1, datum: "2027-01-05", iratgyujto: "a", gyujtoSorszam: 2, valaszE: true }),
    s({ sor: 3, szam: 2, datum: "2027-01-06", iratgyujto: "h", gyujtoSorszam: 1, sztorno: true }),
  ];
  assert.equal(kovetkezoGyujtoSorszam(l, "a"), 3);
  assert.equal(kovetkezoGyujtoSorszam(l, "h"), 2);
  assert.equal(kovetkezoGyujtoSorszam(l, "n"), 1);
});

test("iratgyűjtő váltása: csak ha nem marad lyuk", () => {
  const a = s({ sor: 1, szam: 1, datum: "2027-01-05", iratgyujto: "a", gyujtoSorszam: 1 });
  const b = s({ sor: 2, szam: 2, datum: "2027-01-06", iratgyujto: "a", gyujtoSorszam: 2 });
  const c = s({ sor: 3, szam: 3, datum: "2027-01-07" });
  const l = [a, b, c];
  assert.match(gyujtoValtasHiba(l, a.id, "h")!, /lyukat/);
  assert.equal(gyujtoValtasHiba(l, b.id, "h"), null); // a legutolsó
  assert.equal(gyujtoValtasHiba(l, c.id, "a"), null); // még nem volt iratgyűjtője
  assert.equal(gyujtoValtasHiba(l, a.id, "a"), null); // nem változik
});

test("lapszámozás iratgyűjtőnként folyamatos tartományokkal; 0 lap az előző tartományt ismétli; sztornó nem fogyaszt", () => {
  const a = s({ sor: 1, szam: 1, datum: "2027-01-05", iratgyujto: "a", gyujtoSorszam: 1, lapok: 3 });
  const b = s({ sor: 2, szam: 2, datum: "2027-01-06", iratgyujto: "h", gyujtoSorszam: 1, lapok: 2 });
  const c = s({ sor: 3, szam: 3, datum: "2027-01-07", iratgyujto: "a", gyujtoSorszam: 2, lapok: 1 });
  const d = s({ sor: 4, szam: 4, datum: "2027-01-08", iratgyujto: "a", gyujtoSorszam: 3, lapok: 0 });
  const e = s({ sor: 5, szam: 5, datum: "2027-01-09", iratgyujto: "a", gyujtoSorszam: 4, lapok: 2, sztorno: true });
  const f = s({ sor: 6, szam: 6, datum: "2027-01-10", iratgyujto: "a", gyujtoSorszam: 5, lapok: 2 });
  const m = lapTartomanyok([a, b, c, d, e, f]);
  assert.equal(m.get(a.id), "1-3");
  assert.equal(m.get(b.id), "1-2");
  assert.equal(m.get(c.id), "4");
  assert.equal(m.get(d.id), "4");
  assert.equal(m.get(f.id), "5-6");
  assert.equal(m.get(e.id), "4"); // sztornó: nincs új lap
});

test("számozási épség: hibátlan sorozat nem ad hibát, lyukat és rossz számot jelez", () => {
  const jo = [
    s({ sor: 1, szam: 1, datum: "2027-01-05", iratgyujto: "a", gyujtoSorszam: 1 }),
    s({ sor: 2, szam: 1, datum: "2027-01-05", valaszE: true, iratgyujto: "a", gyujtoSorszam: 2 }),
    s({ sor: 3, szam: 2, datum: "2027-01-06" }),
  ];
  assert.deepEqual(szamozasHibak(jo), []);
  const lyuk = [jo[0], { ...jo[2], sor: 3 }];
  assert.ok(szamozasHibak(lyuk).length > 0);
  const rossz = [jo[0], { ...jo[2], sor: 2, szam: 5 }];
  assert.ok(szamozasHibak(rossz).some((h) => /várt szám 2/.test(h)));
  const gyujtoLyuk = [jo[0], { ...jo[1], gyujtoSorszam: 3 }];
  assert.ok(szamozasHibak(gyujtoLyuk).some((h) => /iratgyűjtő/.test(h)));
});

test("figyelmeztetések és segédek", () => {
  assert.deepEqual(figyelmeztetesek({ datum: "2027-01-05", kuldoKelte: "2027-01-04", irany: "ERKEZETT", ma: "2027-01-06" }), []);
  assert.equal(figyelmeztetesek({ datum: "2027-01-05", kuldoKelte: "2027-01-06", irany: "ERKEZETT", ma: "2027-01-06" }).length, 1);
  assert.equal(figyelmeztetesek({ datum: "2027-01-09", kuldoKelte: null, irany: "KULDOTT", ma: "2027-01-06" }).length, 1);
  assert.equal(irattariJel("6/1", 3), "6/1 / 3");
  assert.equal(irattariJel(null, null), "");
  assert.ok(ervenyesNap("2028-02-29"));
  assert.ok(!ervenyesNap("2027-02-29"));
});

test("az ügykörjegyzék: 50 sor, egyedi szám szintenként, az iratgyűjtők mind léteznek a B. részben", () => {
  assert.equal(UGYKOR_JEGYZEK.length, 50);
  assert.equal(new Set(UGYKOR_JEGYZEK.map((u) => `${u.szint}|${u.szam}`)).size, 50);
  assert.equal(IRATGYUJTOK.length, 13);
  for (const g of IRATGYUJTOK) {
    const u = UGYKOR_JEGYZEK.find((x) => x.szint === "B" && x.szam === g.szam);
    assert.ok(u, `${g.szam} hiányzik`);
    assert.equal(u.nev, g.nev);
  }
  assert.equal(new Set(IRATGYUJTOK.map((g) => g.kulcs)).size, 13);
});
