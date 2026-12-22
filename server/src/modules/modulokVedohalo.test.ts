import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sorbanAllit, SOROS_TRANZAKCIO } from "../lib/sorbanAllit.js";
import { utalvanyHiba } from "./utalvanyCalc.js";
import { osszegRomanBetuvel } from "../lib/romanSzamszoveg.js";

/**
 * Védőháló a Kifizetési utalvány / Elszámolás / Raktár / Munkanapló modulokhoz (2. tesztelői kör, adatbázis nélkül):
 * minden pont egy korábban ténylegesen talált hiba visszatérését akadályozza meg.
 */
const dir = dirname(fileURLToPath(import.meta.url));
const olvas = (f: string) => readFileSync(join(dir, f), "utf8");
const utalvany = olvas("utalvany.routes.ts");
const elszamolas = olvas("elszamolas.routes.ts");
const raktar = olvas("raktar.routes.ts");
const munkanaplo = olvas("munkanaplo.routes.ts");
const mind = { utalvany, elszamolas, raktar, munkanaplo };

test("mind a négy modul elutasítja a NUL karaktert (különben 500-as adatbázis-hiba)", () => {
  for (const [nev, src] of Object.entries(mind)) assert.match(src, /nulSzuro\(app\)/, nev);
  const seged = readFileSync(join(dir, "..", "lib", "gyulHozzaferes.ts"), "utf8");
  assert.match(seged, /includes\("\\\\u0000"\)/);
  assert.match(seged, /code\(400\)/);
});

test("a dátumokat valódi naptári napra ÉS 2000-2100 közötti évre ellenőrzik (nem csak formátumra)", () => {
  // az utalvány a dátumát az utalvanyHiba-n (utalvanyCalc) keresztül ellenőrzi, ld. a következő tesztet
  for (const [nev, src] of Object.entries({ elszamolas, raktar, munkanaplo })) assert.match(src, /ervenyesKonyvelesiNap/, nev);
  assert.match(olvas("utalvanyCalc.ts"), /ervenyesKonyvelesiNap/);
  assert.match(utalvany, /utalvanyHiba\(/);
  assert.doesNotMatch(elszamolas, /\bervenyesNap\(/, "az elszámolás ne használja a laza ervenyesNap-ot");
  assert.doesNotMatch(munkanaplo, /\bervenyesNap\(/, "a munkanapló ne használja a laza ervenyesNap-ot");
});

test("az utalvány dátuma: 1999 és 2101 érvénytelen, a visszadátumozás érvényes", () => {
  const ok = { tipus: "KIFIZETES" as const, datum: "2027-03-04", ev: 2027, osszegBani: 100 };
  assert.equal(utalvanyHiba(ok), null);
  assert.match(utalvanyHiba({ ...ok, datum: "1999-03-04", ev: 1999 })!, /2000 és 2100/);
  assert.match(utalvanyHiba({ ...ok, datum: "2101-03-04", ev: 2101 })!, /2000 és 2100/);
  assert.match(utalvanyHiba({ ...ok, datum: "0000-01-01", ev: 0 })!, /dátum/i);
  assert.match(utalvanyHiba({ ...ok, datum: "9999-12-31", ev: 9999 })!, /dátum/i);
});

test("az összegek felső korlátja megvan (Decimal(14,2) túlcsordulás = 500)", () => {
  assert.match(elszamolas, /ELSZAMOLAS_MAX_LEJ/);
  assert.match(raktar, /RAKTAR_MAX_EGYSEGAR\s*=\s*100_000/);
  assert.match(raktar, /RAKTAR_MAX_MENNYISEG\s*=\s*1_000_000/);
  assert.match(munkanaplo, /10_000_000/);
});

test("a sorszámot osztó felvitelek a sorbaállítást és a hosszabb tranzakció-időkorlátot használják", () => {
  assert.match(utalvany, /sorbanAllit\(/);
  assert.match(utalvany, /SOROS_TRANZAKCIO/);
  assert.ok((elszamolas.match(/sorbanAllit\(/g) ?? []).length >= 2, "elszámolás + tétel");
  assert.ok((raktar.match(/sorbanAllit\(/g) ?? []).length >= 4, "bizonylat POST/PUT, sztornó-váltás, cikk");
  assert.match(raktar, /sorbanAllit\(`raktar-cikk:/);
});

test("a sztornó visszavonása nem engedett, ha a bizonylat anyaga a papírkosárban van", () => {
  assert.match(raktar, /papírkosárban van; előbb állítsd vissza az anyagot/);
});

test("nincs valódi törlés a bizonylatokon / utalványon / elszámoláson; a munkanapló puha törlés", () => {
  for (const src of [utalvany, elszamolas, raktar]) {
    assert.doesNotMatch(src, /\.(raktarBizonylat|utalvany|elszamolas)\.delete(Many)?\(/);
  }
  assert.doesNotMatch(munkanaplo, /\.(istentisztelet|katekezis|csaladlatogatas|munkanaplo\w*)\.delete(Many)?\(/i);
  assert.match(munkanaplo, /deletedAt: new Date\(\)/);
});

test("sorbanAllit: azonos kulcson szigorúan egymás után fut, hiba után is halad, különböző kulcsok függetlenek", async () => {
  const naplo: string[] = [];
  const kesleltet = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const futas = (id: string, ms: number, hiba = false) => async () => {
    naplo.push(`be ${id}`);
    await kesleltet(ms);
    naplo.push(`ki ${id}`);
    if (hiba) throw new Error(id);
    return id;
  };
  const a = sorbanAllit("k", futas("1", 20));
  const b = sorbanAllit("k", futas("2", 1, true));
  const c = sorbanAllit("k", futas("3", 1));
  const masik = sorbanAllit("masik", futas("x", 1));
  assert.equal(await a, "1");
  await assert.rejects(b, /2/);
  assert.equal(await c, "3");
  assert.equal(await masik, "x");
  const k = naplo.filter((s) => !s.endsWith(" x"));
  assert.deepEqual(k, ["be 1", "ki 1", "be 2", "ki 2", "be 3", "ki 3"]);
  assert.ok(naplo.indexOf("ki x") < naplo.indexOf("ki 1"), "a másik kulcs nem várja be az elsőt");
  assert.ok(SOROS_TRANZAKCIO.timeout >= 30_000);
});

test("sorbanAllit: 50 párhuzamos felvitel pontosan 1..50 sorszámot kap, ismétlődés és kihagyás nélkül", async () => {
  let utolso = 0;
  const kiosztott = await Promise.all(
    Array.from({ length: 50 }, () =>
      sorbanAllit("sorszam", async () => {
        const olvasott = utolso;
        await new Promise((r) => setTimeout(r, Math.random() * 3));
        utolso = olvasott + 1;
        return utolso;
      }),
    ),
  );
  assert.deepEqual([...kiosztott].sort((x, y) => x - y), Array.from({ length: 50 }, (_, i) => i + 1));
});

test("román összeg betűvel: tagolt, nyelvtanilag helyes alakok (a kézi ellenőrzés mintaértékei)", () => {
  assert.equal(osszegRomanBetuvel(0), "zero lei");
  assert.equal(osszegRomanBetuvel(100), "un leu");
  assert.equal(osszegRomanBetuvel(2000), "douăzeci de lei");
  assert.equal(osszegRomanBetuvel(1100), "unsprezece lei");
  assert.equal(osszegRomanBetuvel(2100), "douăzeci și unu de lei");
  assert.equal(osszegRomanBetuvel(120000), "o mie două sute de lei");
  assert.equal(osszegRomanBetuvel(200000), "două mii de lei");
  assert.equal(osszegRomanBetuvel(123456), "o mie două sute treizeci și patru de lei și cincizeci și șase de bani");
  assert.equal(osszegRomanBetuvel(2100100), "douăzeci și una de mii unu lei");
  assert.equal(osszegRomanBetuvel(201), "doi lei și un ban");
  assert.equal(osszegRomanBetuvel(99_999_999), "nouă sute nouăzeci și nouă de mii nouă sute nouăzeci și nouă de lei și nouăzeci și nouă de bani");
  // a teljes tartományban nincs szétesett alak
  for (let b = 0; b <= 2_000_000; b += 7) {
    const s = osszegRomanBetuvel(b);
    assert.doesNotMatch(s, /\s{2,}|unu mii|doi mii|de o sută|^\s|\s$/, `${b}: ${s}`);
  }
});
