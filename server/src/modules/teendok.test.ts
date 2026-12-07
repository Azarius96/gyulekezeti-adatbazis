import { test } from "node:test";
import assert from "node:assert/strict";
import { TEENDO_KATALOGUS, teendoStatusz, filterUrgent } from "./teendok.js";

const nevjegyzek = TEENDO_KATALOGUS.find((t) => t.id === "valasztoi-nevjegyzek")!;
const allapot = (most: Date, teljesitettEvek: number[] = []) =>
  teendoStatusz(
    nevjegyzek,
    teljesitettEvek.map((ev) => ({ teendoId: nevjegyzek.id, ev, teljesitve: new Date(ev, 4, 1) })),
    most
  );

test("a határidő napja még nem lejárt", () => {
  assert.equal(allapot(new Date(2026, 4, 15, 12)).allapot, "hamarosan");
});

test("lejárat után a soron következő lépés látszik", () => {
  const s = allapot(new Date(2026, 4, 16));
  assert.equal(s.allapot, "lejart");
  assert.equal(s.kovetkezo?.datum, "2026-05-23");
});

test("az idei lépések után a jövő évi első a következő", () => {
  assert.deepEqual(allapot(new Date(2026, 11, 7)).kovetkezo, { cim: "Választói névjegyzék összeállítása", datum: "2027-05-15" });
});

test("az elmaradt előző évi az új évben is megjelenik, a teljesített nem", () => {
  const elmaradt = allapot(new Date(2027, 0, 10));
  assert.equal(elmaradt.elozoNincsTeljesitve, 2026);
  assert.equal(filterUrgent([elmaradt]).length, 1);
  assert.equal(filterUrgent([allapot(new Date(2027, 0, 10), [2026])]).length, 0);
});

test("teljesített teendőnél nincs következő lépés", () => {
  const s = allapot(new Date(2026, 11, 7), [2026]);
  assert.equal(s.allapot, "teljesitve");
  assert.equal(s.kovetkezo, null);
});
