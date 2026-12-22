import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sorbanAllit, SOROS_TRANZAKCIO } from "../lib/sorbanAllit.js";
import { TORLOTTEKKEL } from "../lib/prisma.js";

/**
 * 3. kör védőháló (adatbázis nélkül): (1) párhuzamos felvitel a pénzügyben és az iktatóban, (2) az elszámolás tételei és a
 * raktári bizonylat sorai puha törléssel a papírkosárba kerülnek, (3) a törzsben kapott idegen azonosító egységesen 400,
 * (4) az új modulok minden írása szerkesztési jogot ellenőriz, és nincs valódi (nem naplózott) tömeges törlés.
 */
const dir = dirname(fileURLToPath(import.meta.url));
const olvas = (...p: string[]) => readFileSync(join(dir, ...p), "utf8");
const konyveles = olvas("konyveles.routes.ts");
const iktato = olvas("iktato.routes.ts");
const utalvany = olvas("utalvany.routes.ts");
const elszamolas = olvas("elszamolas.routes.ts");
const raktar = olvas("raktar.routes.ts");
const munkanaplo = olvas("munkanaplo.routes.ts");
const trash = olvas("trash.routes.ts");
const prismaSrc = olvas("..", "lib", "prisma.ts");
const schema = olvas("..", "..", "prisma", "schema.prisma");
const modulok = { konyveles, iktato, utalvany, elszamolas, raktar, munkanaplo };

// ---------------------------------------------------------------------------------------------- (1) párhuzamosság

test("pénzügy és iktató: minden interaktív tranzakció a tranzakció NYITÁSA ELŐTT sorba áll, hosszabb időkorláttal", () => {
  for (const [nev, src] of Object.entries({ konyveles, iktato })) {
    const sorok = src.split("\n").filter((s) => /\$transaction\(/.test(s));
    assert.ok(sorok.length >= 2, `${nev}: van tranzakció`);
    for (const s of sorok) assert.match(s, /sorbanAllit\(/, `${nev}: ${s.trim()}`);
    // minden $transaction( hívás zárása SOROS_TRANZAKCIO-val történik: ugyanannyi, mint ahány tranzakció
    assert.equal((src.match(/SOROS_TRANZAKCIO\)/g) ?? []).length, sorok.length, `${nev}: SOROS_TRANZAKCIO`);
  }
});

test("pénzügy: a sorszám kulcsa gyülekezet+év, a számlazárak számlaazonosító szerinti rendben veszik fel", () => {
  assert.match(konyveles, /export const konyvelesKulcs = \(gyulekezetId: string, ev: number\) => `konyveles:\$\{gyulekezetId\}:\$\{ev\}`/);
  // POST tétel, átvezetés, átértékelés, évváltó PATCH (tétel és pár), törlés: mind az évi kulcsot használja
  assert.ok((konyveles.match(/sorbanAllit\(konyvelesKulcs\(/g) ?? []).length >= 4);
  assert.match(konyveles, /sorbanAllit\(kulcs, /);
  assert.match(konyveles, /\[honnan, hova\]\.sort\(\(x, y\) => x\.id\.localeCompare\(y\.id\)\)/);
  assert.match(konyveles, /sort\(\(a, b\) => a\.szamlaId\.localeCompare\(b\.szamlaId\)\)/);
  assert.match(konyveles, /sorbanAllit\(`konyveles-szamla:/, "számlafelvétel is sorban");
});

test("a sorszámot adó lekérdezés a papírkosárban lévő tételeket is figyelembe veszi (a visszaállítás nem ütközik)", () => {
  assert.match(konyveles, /\.\.\.TORLOTTEKKEL/);
  assert.match(elszamolas, /elszamolasId: id, \.\.\.TORLOTTEKKEL/);
  assert.ok(!konyveles.includes("_max: { sor: true } });\n      return tx.konyvelesiTetel.create"), "nincs szűretlen aggregate");
  // a feltétel-töredék: a deletedAt kulcs jelen van (a Prisma-kiterjesztés nem szűr), az értéke undefined (a Prisma nem szűr)
  assert.ok(Object.prototype.hasOwnProperty.call({ ...TORLOTTEKKEL }, "deletedAt"));
  assert.equal(TORLOTTEKKEL.deletedAt, undefined);
});

test("szimuláció: kicsi kapcsolatkészlet mellett a zárra váró tranzakciók elakadnak, a sorbaállítással nem", async () => {
  // Modell: 3 kapcsolat; a tranzakció kapcsolatot foglal, utána a zárra vár, az audit írásához PLUSZ egy kapcsolat kell.
  const futtat = async (sorbaallit: boolean) => {
    let szabad = 3;
    const varo: Array<() => void> = [];
    const kerj = () => new Promise<void>((ok) => { if (szabad > 0) { szabad--; ok(); } else varo.push(() => { szabad--; ok(); }); });
    const felad = () => { szabad++; varo.shift()?.(); };
    let zarFoglalt = false;
    const zarVarok: Array<() => void> = [];
    const zarKer = () => new Promise<void>((ok) => { if (!zarFoglalt) { zarFoglalt = true; ok(); } else zarVarok.push(ok); });
    const zarFelad = () => { const k = zarVarok.shift(); if (k) k(); else zarFoglalt = false; };
    const tranzakcio = async () => {
      await kerj();
      await zarKer();
      await kerj(); // audit: másik kapcsolat
      felad();
      zarFelad();
      felad();
    };
    const feladat = sorbaallit ? () => sorbanAllit("k", tranzakcio) : tranzakcio;
    const mind = Promise.all(Array.from({ length: 30 }, feladat)).then(() => "kesz");
    const idokorlat = new Promise<string>((ok) => setTimeout(() => ok("elakadt"), 400));
    return Promise.race([mind, idokorlat]);
  };
  assert.equal(await futtat(false), "elakadt");
  assert.equal(await futtat(true), "kesz");
  assert.equal(SOROS_TRANZAKCIO.timeout, 30_000);
});

// ---------------------------------------------------------------------------------------------- (2) puha törlés

test("elszámolás tétele: puha törlés, a lista és az összeg a törölteket nem látja", () => {
  assert.doesNotMatch(elszamolas, /elszamolasTetel\.delete(Many)?\(/);
  assert.match(elszamolas, /elszamolasTetel\.update\(\{ where: \{ id: tid \}, data: \{ deletedAt: new Date\(\) \} \}\)/);
  assert.doesNotMatch(elszamolas, /include: \{ tetelek: true \}/, "a beágyazott include-ot a kiterjesztés nem szűri");
  assert.match(elszamolas, /const TETELEK = \{ where: \{ deletedAt: null \} \} as const/);
  assert.ok((elszamolas.match(/include: \{ tetelek: TETELEK \}/g) ?? []).length >= 6);
});

test("raktári bizonylat sorai: a módosításkor lecserélt sor puhán törlődik, a betöltések csak az érvényeseket kérik", () => {
  assert.doesNotMatch(raktar, /raktarSor\.delete(Many)?\(/);
  assert.match(raktar, /raktarSor\.update\(\{ where: \{ id: r\.id \}, data: \{ deletedAt: mikor \} \}\)/);
  assert.doesNotMatch(raktar, /sorok: \{ include: \{ cikk: true \} \}/);
  assert.ok((raktar.match(/include: SOROK_CIKKEL/g) ?? []).length >= 4);
  assert.match(raktar, /const SOROK_CIKKEL = \{ sorok: \{ where: \{ deletedAt: null \}, include: \{ cikk: true \} \} \} as const/);
  // a papírkosárban lévő sor is megakadályozza az egységár módosítását
  assert.match(raktar, /raktarSor\.count\(\{ where: \{ cikkId: id, \.\.\.TORLOTTEKKEL \} \}\)/);
});

test("papírkosár: az elszámolás törölt tételsora listázva és visszaállítható; a lecserélt raktári sor viszont nem", () => {
  for (const modell of ["ElszamolasTetel", "RaktarSor"]) {
    const soft = prismaSrc.match(/export const SOFT_DELETE_MODELS = new Set\(\[([\s\S]*?)\]\)/)![1];
    const audited = prismaSrc.match(/const AUDITED_MODELS = new Set\(\[([\s\S]*?)\]\)/)![1];
    assert.match(soft, new RegExp(`"${modell}"`), `${modell} puha törlős`);
    assert.match(audited, new RegExp(`"${modell}"`), `${modell} auditált`);
    assert.match(prismaSrc, new RegExp(`case "${modell}":`), `${modell} gyülekezet-azonosítója`);
    const reszlet = schema.match(new RegExp(`model ${modell} \\{[\\s\\S]*?\\n\\}`))![0];
    assert.match(reszlet, /deletedAt\s+DateTime\?/, `${modell} sémája`);
  }
  assert.match(trash, /ElszamolasTetel: "elszamolasTetel"/);
  assert.match(trash, /entity: "ElszamolasTetel"/);
  assert.match(trash, /Az elszámolás sztornózva van; előbb állítsd vissza a sztornót/);
  // a módosításkor lecserélt raktári sor felülírt változat: nem listázható és nem állítható vissza (megduplázná a készletet)
  assert.doesNotMatch(trash, /raktarSor|RaktarSor:|entity: "RaktarSor"/);
  assert.doesNotMatch(raktar, /raktarSorVisszaallit/);
  // egyetlen raktári sort törlő végpont nincs: sor csak a bizonylat teljes módosításakor cserélődik
  assert.doesNotMatch(raktar, /app\.delete\("\/api\/raktar\/(bizonylatok|sorok)/);
  assert.equal((raktar.match(/raktarSor\.update\(/g) ?? []).length, 1);
});

test("a puha törlés migrációja létezik és csak bővít", () => {
  const utolso = "20261222200000_elszamolas_raktar_puha_torles";
  const sql = olvas("..", "..", "prisma", "migrations", utolso, "migration.sql");
  assert.match(sql, /ALTER TABLE "ElszamolasTetel" ADD COLUMN "deletedAt" TIMESTAMP\(3\)/);
  assert.match(sql, /ALTER TABLE "RaktarSor" ADD COLUMN "deletedAt" TIMESTAMP\(3\)/);
  assert.doesNotMatch(sql, /\bDROP\b|\bTRUNCATE\b|\bDELETE\s+FROM\b/i);
});

// ---------------------------------------------------------------------------------------------- (3) idegen azonosító a törzsben

test("raktár: az ismeretlen/idegen anyag a törzsben egységesen 400 (nem 409, nem 403), a létezés nem derül ki", () => {
  assert.match(raktar, /return \{ hiba: "Ismeretlen anyag", kod: 400 \}/);
  assert.doesNotMatch(raktar, /Ismeretlen anyag a tételek között/);
  assert.match(raktar, /\(eredmeny as \{ kod\?: number \}\)\.kod \?\? 409/);
  // a pénzügyi törzs-hivatkozások (számla) szintén 400
  assert.ok((konyveles.match(/code\(400\)\.send\(\{ error: "Ismeretlen számla" \}\)/g) ?? []).length >= 3);
  // a munkanapló személye: nem létező és idegen személy ugyanazt a 400-as üzenetet kapja
  assert.match(munkanaplo, /p && p\.gyulekezetId === gyulekezetId \? null : "A kiválasztott személy nem ennek a gyülekezetnek a tagja"/);
});

// ---------------------------------------------------------------------------------------------- (4) áttekintés

test("minden írás (POST/PUT/PATCH/DELETE) szerkesztési jogot ellenőriz az új moduloknál", () => {
  for (const [nev, src] of Object.entries(modulok)) {
    const reszek = src.split(/\n\s*(?=app\.(?:post|put|patch|delete)\()/).filter((r) => /^app\.(?:post|put|patch|delete)\(/.test(r.trimStart()));
    assert.ok(reszek.length >= 3, `${nev}: írásvégpontok`);
    for (const r of reszek) {
      const fej = r.split("\n")[0].slice(0, 90);
      // sztornó-váltás: közös segédfüggvény ellenőriz; az átértékelés csak rögzítéskor ír (a hozzáférés szerkeszt = d.rogzit)
      const ok = /ozzaferes\(req, reply, [^,]+, (true|d\.rogzit)\)/.test(r) || /sztornoValtas\(/.test(r);
      assert.ok(ok, `${nev}: nincs szerkesztési jog ellenőrzés: ${fej}`);
    }
  }
  assert.match(raktar, /async function sztornoValtas[\s\S]*?gyulHozzaferes\(req, reply, b\.gyulekezetId, true\)/);
});

test("az új modulokban nincs tömeges (nem naplózott) törlés, a valódi törlés csak naplózott és nem helyreállítandó adatra megy", () => {
  for (const [nev, src] of Object.entries(modulok)) assert.doesNotMatch(src, /\.deleteMany\(/, `${nev}: deleteMany`);
  // a törölhető (papírkosaras) modellekre nincs valódi delete
  for (const src of Object.values(modulok)) {
    assert.doesNotMatch(src, /\.(konyvelesiTetel|elszamolasTetel|raktarSor|raktarCikk|munkanaplo\w+|utalvany|elszamolas|raktarBizonylat|iktatoTetel)\.delete\(/);
  }
  // a költségvetés és a kézi nyitóegyenleg átírása soronként (audit), nem deleteMany-vel
  assert.match(konyveles, /koltsegvetesSor\.delete\(\{ where: \{ id: r\.id \} \}\)/);
  assert.match(konyveles, /penzSzamlaEv\.delete\(\{ where: \{ id: r\.id \} \}\)/);
});

test("a groupBy / aggregate hívások a puha törlős modelleken kifejezetten szűrnek vagy nem puha törlős modellre mennek", () => {
  // KonyvelesiTetel.groupBy: deletedAt: null (a kiterjesztés a groupBy-t nem szűri)
  const g = konyveles.match(/konyvelesiTetel\.groupBy\(\{[\s\S]*?\}\);/)![0];
  assert.match(g, /deletedAt: null/);
  // a többi groupBy olyan modellen fut, amelynek nincs deletedAt mezője
  for (const m of [iktato, utalvany, elszamolas, raktar]) {
    for (const x of m.matchAll(/prisma\.(\w+)\.groupBy\(/g)) assert.doesNotMatch(prismaSrc.match(/export const SOFT_DELETE_MODELS = new Set\(\[([\s\S]*?)\]\)/)![1], new RegExp(`"${x[1][0].toUpperCase()}${x[1].slice(1)}"`), x[1]);
  }
});

test("a modulok a trash visszaállításhoz használt kiterjesztést nem kerülik meg: nincs nyers SQL a tételeken", () => {
  for (const [nev, src] of Object.entries(modulok)) {
    // a $queryRaw kizárólag a tanácsadó zárhoz (pg_advisory_xact_lock) használatos
    for (const m of src.matchAll(/\$queryRaw`([^`]*)`/g)) assert.match(m[1], /pg_advisory_xact_lock/, nev);
    assert.doesNotMatch(src, /\$executeRaw|\$queryRawUnsafe|\$executeRawUnsafe/, nev);
  }
});
