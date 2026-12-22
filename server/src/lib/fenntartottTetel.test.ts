import test from "node:test";
import assert from "node:assert/strict";
import { FENNTARTOTT_KUSZOB, egyhazmegyeTipus, keruletFejlec, tetelTiltott, tiltottTetelek } from "./fenntartottTetel.js";

/**
 * Az egyházmegye részére fenntartott tételek (G9) szabálya: a "3 = helyben számolt fizetések" típus az adatbázisból nem
 * állapítható meg, ezért ISMERETLEN egyházmegyénél semmi sem tiltható, ismertnél pedig a táblázat szerint érvényesül a tiltás.
 */
test("ismeretlen vagy hiányzó egyházmegye: a típus nem ismert (a hívók ilyenkor nem tilthatnak)", () => {
  for (const nev of [null, undefined, "", "   ", "Ismeretlen Egyházmegye", "Xyz", "Egyházmegye"]) {
    const r = egyhazmegyeTipus(nev as string | null | undefined);
    assert.equal(r.ismert, false, `ismert: ${String(nev)}`);
    assert.equal(r.tipus, 1, "alapértelmezés (csak a jelzéshez)");
  }
  // ismeretlen egyházmegye + ismeretlen kerület: továbbra sem ismert
  assert.equal(egyhazmegyeTipus("Ismeretlen", "Valami kerület").ismert, false);
  // ismeretlen egyházmegye + erdélyi kerület: nincs elég adat a tiltáshoz
  assert.equal(egyhazmegyeTipus(null, "Erdélyi Református Egyházkerület").ismert, false);
});

test("a konyveles útvonalak csak ismert egyházmegyénél kényszerítik ki a tiltást", async () => {
  const { readFileSync } = await import("node:fs");
  const { dirname, join } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "modules", "konyveles.routes.ts"), "utf8");
  // tétel felvitele / kódváltás
  assert.match(src, /if \(ismert && tetelTiltott\(d\.tetelKod, tipus\)\)/);
  // költségvetés mentése
  assert.match(src, /const \{ ismert, tipus \} = await gyulekezetTipus\(gyulekezetId\);\s*if \(ismert\) \{/);
  // fejléc: ismeretlen egyházmegyénél üres a tiltott lista
  assert.match(src, /tiltott: ismert \? tiltottTetelek\(tipus\) : \[\]/);
  // a tiltást sehol sem a nyers (alapértelmezett) típusból számolják
  assert.doesNotMatch(src, /tetelTiltott\([^)]*egyhazmegyeTipus\(/);
});

test("ismert egyházmegyék típusa és a tiltott tételek a küszöbtábla szerint", () => {
  assert.deepEqual(egyhazmegyeTipus("Kolozsvári Református Egyházmegye"), { tipus: 2, ismert: true });
  assert.deepEqual(egyhazmegyeTipus("Kalotaszegi Református Egyházmegye"), { tipus: 1, ismert: true });
  assert.deepEqual(egyhazmegyeTipus("Szatmári Református Egyházmegye"), { tipus: 4, ismert: true });
  // ismeretlen nevű egyházmegye a Királyhágómelléki kerületben: minden tétel elérhető (4), semmi sem tiltott
  const k = egyhazmegyeTipus("Új egyházmegye", "Királyhágómelléki Református Egyházkerület");
  assert.deepEqual(k, { tipus: 4, ismert: true });
  assert.deepEqual(tiltottTetelek(4), []);
  // Erdélyi (1): a 101.07, 105.03, 106.0x, 201.15-19, 206.0x tiltott; Kolozsvári (2): a 105.03 és a 201.15 már nem
  assert.ok(tiltottTetelek(1).includes("105.03") && tiltottTetelek(1).includes("201.15") && tiltottTetelek(1).includes("201.19"));
  assert.ok(!tiltottTetelek(2).includes("105.03") && !tiltottTetelek(2).includes("201.15"));
  assert.ok(tiltottTetelek(2).includes("201.16") && tiltottTetelek(2).includes("101.07"));
  // a 3-as típus (helyben számolt fizetések) mindent enged, ami az 1-2 típusnál csak a fizetésekhez kötött
  for (const kod of ["105.03", "201.15", "201.16", "201.17", "201.18", "201.19"]) assert.equal(tetelTiltott(kod, 3), false, kod);
  assert.equal(tetelTiltott("101.07", 3), true, "a 101.07 küszöbe 3: csak a 4-es típusnál engedett");
});

test("a nem fenntartott tételek sosem tiltottak, bármelyik típusnál", () => {
  for (const tipus of [1, 2, 3, 4]) {
    for (const kod of ["101.01", "102.01", "201.01", "203.03", "999.99", ""]) assert.equal(tetelTiltott(kod, tipus), false, `${kod}/${tipus}`);
  }
  // a küszöbtábla minden kulcsa a hivatalos tételkód-alakú
  for (const kod of Object.keys(FENNTARTOTT_KUSZOB)) assert.match(kod, /^[12]0\d\.\d{2}$/);
});

test("a hivatalos fejléc kerülete: ismeretlen adatnál az erdélyi, a királyhágómellékinél a másik", () => {
  assert.equal(keruletFejlec(null, null), "ERDÉLYI REFORMÁTUS EGYHÁZKERÜLET");
  assert.equal(keruletFejlec(null, "Ismeretlen"), "ERDÉLYI REFORMÁTUS EGYHÁZKERÜLET");
  assert.equal(keruletFejlec("Királyhágómelléki Református Egyházkerület", null), "KIRÁLYHÁGÓMELLÉKI REFORMÁTUS EGYHÁZKERÜLET");
  assert.equal(keruletFejlec(null, "Bihari Református Egyházmegye"), "KIRÁLYHÁGÓMELLÉKI REFORMÁTUS EGYHÁZKERÜLET");
});
