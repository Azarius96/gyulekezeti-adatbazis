import test from "node:test";
import assert from "node:assert/strict";
import { csaladVallasBesorolas, romanHangzasuNev, egysegesVallas, vallasKulcs, type CsaladTag } from "./vallasTipus.js";

const tag = (vezeteknev: string, keresztnev: string, vallas: string | null = null, extra: Partial<CsaladTag> = {}): CsaladTag => ({
  vezeteknev, keresztnev, vallas, leanykoriNev: null, marriagesA: [], marriagesB: [], ...extra,
});

test("a vallás írásmódja (Ref, Református, református) nem számít eltérésnek", () => {
  assert.equal(vallasKulcs("Ref"), vallasKulcs("református"));
  assert.equal(vallasKulcs("Református"), vallasKulcs("reformatus"));
  assert.notEqual(vallasKulcs("ortodox"), vallasKulcs("református"));
  const b = csaladVallasBesorolas(null, [tag("Nagy", "Péter", "Református"), tag("Nagy", "Éva", "ref"), tag("Nagy", "Ádám", "református")]);
  assert.equal(b.tipus, "EGYEZO");
});

test("különböző rögzített vallás, vagy más vallású házastárs: vegyes", () => {
  assert.equal(csaladVallasBesorolas(null, [tag("A", "B", "református"), tag("A", "C", "ortodox")]).forras, "VALLAS");
  const h = csaladVallasBesorolas(null, [tag("A", "B", null, { marriagesA: [{ kulsoHazastarsVallasa: null, masVallasu: true }] })]);
  assert.deepEqual([h.tipus, h.forras], ["VEGYES", "VALLAS"]);
});

test("román hangzású név a magyar nevek között: vegyes (névből), az indokkal és a jelzett nevekkel", () => {
  const b = csaladVallasBesorolas(null, [tag("Nagy", "Tibor"), tag("Nagy", "Ioana"), tag("Nagy", "Róbert")], { nevekbol: true });
  assert.deepEqual([b.tipus, b.forras], ["VEGYES", "NEV"]);
  assert.deepEqual(b.nevJelzok, ["Nagy Ioana"]);
  assert.match(b.indok, /Ioana/);
});

test("román családnév vagy leánykori név is jelzés; csupa román nevű család nem lesz automatikusan vegyes", () => {
  assert.equal(csaladVallasBesorolas(null, [tag("Szabó", "Ilona", null, { leanykoriNev: "Mureșan" }), tag("Szabó", "János")], { nevekbol: true }).tipus, "VEGYES");
  assert.equal(csaladVallasBesorolas(null, [tag("Mureșan", "Julianna"), tag("Mureșan", "Maria")], { nevekbol: true }).tipus, "EGYEZO");
  assert.equal(csaladVallasBesorolas(null, [tag("Szabó", "János"), tag("Szabó", "Mihály"), tag("Szabó", "Krisztina")], { nevekbol: true }).tipus, "EGYEZO");
});

test("a kézi érték mindent felülír, mindkét irányban", () => {
  assert.deepEqual(csaladVallasBesorolas("EGYEZO", [tag("Nagy", "Tibor"), tag("Nagy", "Ioana")]).tipus, "EGYEZO");
  assert.equal(csaladVallasBesorolas("VEGYES", [tag("Nagy", "Tibor"), tag("Nagy", "Péter")]).tipus, "VEGYES");
  assert.equal(csaladVallasBesorolas("VEGYES", []).forras, "KEZI");
});

test("ékezetek és kisbetű nem számítanak a névfelismerésnél", () => {
  assert.equal(romanHangzasuNev({ vezeteknev: "Kovács", keresztnev: "MARINELA" }), true);
  assert.equal(romanHangzasuNev({ vezeteknev: "Ábrudán", keresztnev: "Hajnal" }), true);
  assert.equal(romanHangzasuNev({ vezeteknev: "Kovács", keresztnev: "Mihály" }), false);
});

test("a névszabály csak a gyülekezetnél bekapcsolva érvényes; kikapcsolva a román hangzású név nem számít", () => {
  const csalad = [tag("Nagy", "Tibor"), tag("Nagy", "Ioana"), tag("Nagy", "Róbert")];
  assert.equal(csaladVallasBesorolas(null, csalad).tipus, "EGYEZO");
  assert.equal(csaladVallasBesorolas(null, csalad, { nevekbol: false }).forras, "ALAP");
  assert.equal(csaladVallasBesorolas(null, csalad, { nevekbol: true }).forras, "NEV");
  // a rögzített vallás a névszabálytól függetlenül mindig számít
  assert.equal(csaladVallasBesorolas(null, [tag("A", "B", "református"), tag("A", "C", "ortodox")]).forras, "VALLAS");
});

test("egy felekezet egyféle alakban tárolódik", () => {
  for (const v of ["Ref", "ref.", "Református", " reformatus "]) assert.equal(egysegesVallas(v), "református");
  assert.equal(egysegesVallas("Ortodox"), "ortodox");
  assert.equal(egysegesVallas("jehova tanuja"), "Jehova tanúja");
  assert.equal(egysegesVallas("Hit Gyülekezete"), "Hit Gyülekezete");
  assert.equal(egysegesVallas("  "), null);
});
