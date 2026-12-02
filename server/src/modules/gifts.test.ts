import test from "node:test";
import assert from "node:assert/strict";
import { ajandekAllapotValtozas, gyerekSor, haztartasSorrend, localDay, szuroGyerekek, type GyerekForras } from "./gifts.js";

const szem = (id: string, szul: string | null, konf?: string): GyerekForras => ({
  id, vezeteknev: id, leanykoriNev: null, keresztnev: "X", nem: null,
  szuletesiDatum: szul ? new Date(`${szul}T00:00:00.000Z`) : null,
  confirmation: konf ? { datuma: new Date(`${konf}T00:00:00.000Z`) } : null,
  householdMemberships: [],
});
const nap = localDay("2026-12-24");
const sor = (p: GyerekForras) => gyerekSor(p, 2026, nap, false);
const ids = (r: { id: string }[]) => r.map((x) => x.id).sort().join(",");

test("a 15 évnél fiatalabb, nem konfirmált gyerekek (alapszűrő) - a kor az előző év dec. 31-én számít", () => {
  const rows = [
    szem("a", "2012-12-25"), // 2025. dec. 31-én 13
    szem("b", "2011-01-01"), // 2025. dec. 31-én 14 (a 15. szülinap épp 2026. jan. 1.) -> benne van
    szem("c", "2010-12-31"), // 2025. dec. 31-én 15 -> nem
    szem("d", "2012-05-05", "2026-05-17"), // 13, konfirmált
    szem("e", null), // nincs dátum -> nem
    szem("f", "2020-01-01"), // 5
  ].map(sor);
  assert.equal(ids(szuroGyerekek(rows, { maxEletkor: 15, konfirmaltIs: false })), "a,b,f");
});

test("a kor sosem az alkalom napjához igazodik: ugyanaz az év ugyanazt adja az alkalom napjától függetlenül", () => {
  const p = szem("a", "2011-06-01");
  assert.equal(gyerekSor(p, 2026, localDay("2026-01-02"), false).kor, 14);
  assert.equal(gyerekSor(p, 2026, localDay("2026-12-24"), false).kor, 14);
  assert.equal(gyerekSor(p, 2027, localDay("2026-12-24"), false).kor, 15);
});

test("a konfirmáltság a megadott naptól számít (jövőbeli konfirmáció még nem)", () => {
  const rows = [szem("a", "2012-01-01", "2027-05-16"), szem("b", "2012-01-01", "2026-12-24"), szem("c", "2012-01-01", "2026-12-25")].map(sor);
  assert.deepEqual(rows.map((r) => r.konfirmalt), [false, true, false]);
});

test("a konfirmáltak csak a \"konfirmáltak is\" pipával jelennek meg", () => {
  const rows = [szem("a", "2012-01-01"), szem("b", "2012-01-01", "2026-05-17")].map(sor);
  assert.equal(ids(szuroGyerekek(rows, { maxEletkor: 15, konfirmaltIs: false })), "a");
  assert.equal(ids(szuroGyerekek(rows, { maxEletkor: 15, konfirmaltIs: true })), "a,b");
});

test("a korhatár állítható", () => {
  const rows = [szem("a", "2012-01-01"), szem("b", "2018-01-01")].map(sor);
  assert.equal(ids(szuroGyerekek(rows, { maxEletkor: 10, konfirmaltIs: false })), "b");
});

const U = { igenyelt: false, fizetett: false, fizetettOsszeg: null };
test("fizetés bejelölése: igényelt is lesz, az összeg az önrész (módosítható)", () => {
  const a = ajandekAllapotValtozas(U, { fizetett: true }, 50);
  assert.deepEqual(a, { igenyelt: true, fizetett: true, fizetettOsszeg: 50 });
  assert.deepEqual(ajandekAllapotValtozas(a, { fizetettOsszeg: 30 }, 50), { igenyelt: true, fizetett: true, fizetettOsszeg: 30 });
});

test("csak igényelt: fizetés nélkül is bejelölhető", () => {
  assert.deepEqual(ajandekAllapotValtozas(U, { igenyelt: true }, 50), { igenyelt: true, fizetett: false, fizetettOsszeg: null });
});

test("a fizetés visszavonása törli az összeget, de az igénylés marad; az igénylés visszavonása a fizetést is törli", () => {
  const f = { igenyelt: true, fizetett: true, fizetettOsszeg: 50 };
  assert.deepEqual(ajandekAllapotValtozas(f, { fizetett: false }, 50), { igenyelt: true, fizetett: false, fizetettOsszeg: null });
  assert.deepEqual(ajandekAllapotValtozas(f, { igenyelt: false }, 50), { igenyelt: false, fizetett: false, fizetettOsszeg: null });
});

test("pozitív összeg beírása fizetettnek számít (és igényeltnek is); 0 nem", () => {
  assert.deepEqual(ajandekAllapotValtozas(U, { fizetettOsszeg: 20 }, 50), { igenyelt: true, fizetett: true, fizetettOsszeg: 20 });
  assert.deepEqual(ajandekAllapotValtozas(U, { fizetettOsszeg: 0 }, 50), { igenyelt: false, fizetett: false, fizetettOsszeg: null });
});

test("háztartás szerinti sorrend: utca ABC, házszám számként, azonos háztartás egymás mellett, cím nélküliek a végén", () => {
  const e = (nev: string, utca: string, hazszam: string) => ({ nev, utca, hazszam });
  const lista = [
    e("Zita", "Petőfi", "10"), e("Béla", "", ""), e("Anna", "Kossuth", "2"), e("Cili", "Petőfi", "2"),
    e("Dóri", "Petőfi", "10"), e("Emil", "Árpád", "7"), e("Fanni", "Petőfi", "12/B"), e("Gina", "Petőfi", "12/A"),
  ].sort(haztartasSorrend);
  assert.deepEqual(lista.map((x) => x.nev), ["Emil", "Anna", "Cili", "Dóri", "Zita", "Gina", "Fanni", "Béla"]);
});
