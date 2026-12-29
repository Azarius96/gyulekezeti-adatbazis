import { test } from "node:test";
import assert from "node:assert/strict";
import { evTeendoi, surgosTeendok } from "./teendok.js";
import { EVZARAS_CSOPORTOK, evzarasLista, type EvzarasAdatok } from "./evzaras.js";

const kesz = (teendoId: string, ev: number) => ({ teendoId, ev, teljesitve: new Date(ev, 4, 1) });
const surgos = (teendoId: string, most: Date, teljesitesek: ReturnType<typeof kesz>[] = []) =>
  surgosTeendok(teljesitesek, most).find((t) => t.teendoId === teendoId);
const nevjegyzek = (most: Date, t: ReturnType<typeof kesz>[] = []) => surgos("valasztoi-nevjegyzek", most, t);

test("a határidő napja még nem lejárt", () => {
  assert.equal(nevjegyzek(new Date(2026, 4, 15, 12))?.allapot, "hamarosan");
});

test("lejárat után a soron következő lépés látszik", () => {
  const s = nevjegyzek(new Date(2026, 4, 16))!;
  assert.equal(s.allapot, "lejart");
  assert.equal(s.kovetkezo?.datum, "2026-05-23");
});

test("az idei lépések után a jövő évi első a következő", () => {
  assert.deepEqual(nevjegyzek(new Date(2026, 11, 7))?.kovetkezo, { cim: "Választói névjegyzék összeállítása", datum: "2027-05-15" });
});

test("az elmaradt előző évi az új évben is megjelenik, a teljesített nem", () => {
  assert.equal(nevjegyzek(new Date(2027, 0, 10))?.ev, 2026);
  assert.deepEqual(nevjegyzek(new Date(2027, 3, 20))?.elmaradt.map((e) => e.ev), [2026]);
  assert.equal(nevjegyzek(new Date(2027, 0, 10), [kesz("valasztoi-nevjegyzek", 2026)]), undefined);
});

test("a 2027-es lista: negyedéves, féléves és havi alkalmak, határidő szerint", () => {
  const lista = evTeendoi(2027, [], new Date(2026, 11, 7));
  const db = (id: string) => lista.filter((t) => t.teendoId === id).length;
  assert.equal(db("presbiteri-gyules"), 4);
  assert.equal(db("penzforgalom-szambavetele"), 2);
  assert.equal(db("nyugdijjarulek"), 12);
  assert.equal(lista[0].hataridoDatum, "2027-01-25");
  assert.equal(lista.at(-1)!.hataridoDatum, null);
  assert.equal(new Set(lista.map((t) => t.id)).size, lista.length);
});

test("az ismétlődő teendők minden évben újra megjelennek, a választás háromévente", () => {
  const idk = (ev: number) => evTeendoi(ev, [], new Date(2026, 11, 7)).map((t) => t.id);
  assert.deepEqual(idk(2028), idk(2027));
  assert.ok(idk(2029).includes("presbitervalasztas"));
  assert.ok(!idk(2027).includes("presbitervalasztas"));
  assert.ok(!idk(2026).includes("presbiteri-gyules:1"), "az új teendőket 2026-ra nem kérjük számon");
});

test("egy alkalom teljesítése csak azt az alkalmat és évet érinti", () => {
  const lista = evTeendoi(2027, [kesz("presbiteri-gyules:1", 2027)], new Date(2027, 3, 10));
  const allapot = (id: string) => lista.find((t) => t.id === id)!.allapot;
  assert.equal(allapot("presbiteri-gyules:1"), "teljesitve");
  assert.equal(allapot("presbiteri-gyules:2"), "tavoli");
  assert.equal(evTeendoi(2028, [kesz("presbiteri-gyules:1", 2027)], new Date(2027, 3, 10)).find((t) => t.id === "presbiteri-gyules:1")!.allapot, "tavoli");
});

test("a harang alatt teendőnként egy sor, az elmaradt alkalmak felsorolásával", () => {
  const s = surgos("nyugdijjarulek", new Date(2027, 2, 20))!;
  assert.equal(s.id, "nyugdijjarulek:3");
  assert.equal(s.allapot, "hamarosan");
  assert.deepEqual(s.elmaradt.map((e) => e.id), ["nyugdijjarulek:1", "nyugdijjarulek:2"]);
  assert.equal(surgosTeendok([], new Date(2027, 2, 20)).filter((t) => t.teendoId === "nyugdijjarulek").length, 1);
});

const alapAdat: EvzarasAdatok = {
  lezarult: true, vanBank: true, vanDeviza: false, atertekelve: false, atmenetiElteres: null, nyitoElteres: [],
  koltsegvetesKesz: false, koltsegvetesHatarozat: false, szamadasHatarozat: false, szamadasEsperesiSzam: false, jarulekMegallapitva: false,
};

test("évzárás: ami nem vonatkozik a gyülekezetre, kimarad; a határidők a lezárt évhez igazodnak", () => {
  const lista = evzarasLista(2026, alapAdat, new Set());
  const t = (id: string) => lista.find((x) => x.id === id);
  assert.equal(t("atertekeles"), undefined);
  assert.equal(t("atmeneti"), undefined);
  assert.equal(t("koltsegvetes")?.hatarido, "2026-11-30");
  assert.equal(t("koltsegvetes")?.link, "/konyveles?ful=koltsegvetes&ev=2027");
  assert.equal(t("szabadsag")?.hatarido, "2027-03-31");
  assert.equal(new Set(lista.map((x) => x.id)).size, lista.length);
  // a csoportok a megadott sorrendben, egyben jönnek
  const sorrend = [...new Set(lista.map((x) => x.csoport))];
  assert.deepEqual(sorrend, EVZARAS_CSOPORTOK.map((c) => c.id).filter((c) => sorrend.includes(c)));
});

test("évzárás: amit a program lát, és amit kézzel pipáltak ki", () => {
  const lista = evzarasLista(2026, { ...alapAdat, szamadasHatarozat: true, atmenetiElteres: 10, nyitoElteres: ["A"] }, new Set(["evzaras:tartozasok", "lelkeszi-evi-jelentes"]));
  const t = (id: string) => lista.find((x) => x.id === id)!;
  assert.equal(t("szamadas-hatarozat").latja, true);
  assert.equal(t("atmeneti").latja, false);
  assert.match(t("atmeneti").reszlet!, /10,00 lej/);
  assert.equal(t("nyito").reszlet, "eltér: A");
  assert.equal(t("tartozasok").pipalva, true);
  // az általános teendőlistával közös pipa
  assert.equal(t("lelkeszi-jelentes").pipalva, true);
});
