import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Védőháló a gyülekezetenkénti mentéshez (adatbázis nélkül): új modell ne maradhasson ki észrevétlenül. */
const dir = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(dir, "gyulekezetBackup.ts"), "utf8");
const schema = readFileSync(join(dir, "..", "..", "prisma", "schema.prisma"), "utf8");

// Szándékosan NEM része a gyülekezet-mentés tábláinak (a Gyulekezet és az Address külön kezelt).
const KIHAGYOTT = new Set([
  "Kerulet", "Egyhazmegye", "Gyulekezet", "Address", "User", "UserRole", "UserCapability", "Tovabbkepzes", "AuditLog",
  "ConfirmationClass", "ConfirmationClassMember", "GyulekezetLogo", "GyulekezetPecset", "FelhasznaloAlairas",
]);
const delegate = (m: string) => m[0].toLowerCase() + m.slice(1);

test("minden gyülekezeti modell benne van a gyülekezet-mentésben", () => {
  const modellek = [...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]);
  assert.ok(modellek.length > 30);
  for (const m of modellek.filter((m) => !KIHAGYOTT.has(m))) assert.match(src, new RegExp(`delegate: "${delegate(m)}"`), `${m} hiányzik a mentésből`);
});

test("szülő a gyermek előtt; a számozott iratok sztornózódnak; a fájlból hiányzó adatfajtához nem nyúl", () => {
  const hely = (k: string) => {
    const i = src.indexOf(`{ key: "${k}"`);
    assert.ok(i > 0, k);
    return i;
  };
  for (const [szulo, gyerek] of [
    ["penzSzamlak", "penzSzamlaEvek"], ["penzSzamlak", "konyvelesiTetelek"], ["elszamolasok", "elszamolasTetelek"],
    ["raktarCikkek", "raktarSorok"], ["raktarBizonylatok", "raktarSorok"], ["leltarTargyak", "leltarSelejtezesek"],
    ["giftOccasions", "giftRecipients"],
  ]) assert.ok(hely(szulo) < hely(gyerek), `${szulo} < ${gyerek}`);
  for (const k of ["iktatoTetelek", "utalvanyok", "elszamolasok", "raktarBizonylatok", "leltarSelejtezesek"]) {
    assert.match(src.slice(hely(k), src.indexOf("\n", hely(k))), /ujSor: "sztorno"/, k);
  }
  assert.match(src, /TABLES\.filter\(\(table\) => Array\.isArray\(snapshot\.data\[table\.key\]\)\)/);
  assert.doesNotMatch(src.slice(src.indexOf("export async function restoreGyulekezetData")), /of \[\.\.\.TABLES\]|of TABLES\)/);
});

test("más gyülekezet adata védett: a szülőn keresztül hatókörözött táblák ellenőrzik a hivatkozást; a csonka fájl és a beágyazott írás tiltott", () => {
  for (const sor of src.split("\n").filter((l) => /^\s*\{ key: ".*scopeWhere: \(id\) => \(\{ (person|household|parent|spouseA|occasion|cemetery|parcella|sirhely|szamla):/.test(l))) {
    assert.match(sor, /hivatkozik: \[/, sor.trim().slice(0, 40));
  }
  assert.match(src, /!Array\.isArray\(snapshot\.data\.persons\) \|\| !Array\.isArray\(snapshot\.data\.households\)/);
  assert.match(src, /csakEgyszeruMezok\(eredeti\)/);
});
