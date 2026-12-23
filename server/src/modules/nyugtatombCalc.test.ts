import test from "node:test";
import assert from "node:assert/strict";
import { nyugtatombCikk, partnerEgyezik, tartomany, tartomanyHiba, tombhozIgazit, tombok, tombokre, type TombMozgas } from "./nyugtatombCalc.js";

test("a nyugtatömb-anyag és a sorszámtartomány felismerése", () => {
  for (const n of ["Nyugtatömb", "nyugtatomb", "Chitanțier"]) assert.equal(nyugtatombCikk(n), true, n);
  assert.equal(nyugtatombCikk("Naptár"), false);
  assert.deepEqual(tartomany("96351-96850"), { tol: 96351, ig: 96850 });
  assert.deepEqual(tartomany("Nyugtatömb 14801 – 14900"), { tol: 14801, ig: 14900 });
  for (const s of ["kifizetve", "", null, "2026/15", "96850-96351"]) assert.equal(tartomany(s), null, String(s));
});

test("egy tömb 50 lap: bontás és hosszellenőrzés", () => {
  assert.equal(tombokre({ tol: 96351, ig: 96850 }).length, 10);
  assert.deepEqual(tombokre({ tol: 14801, ig: 14900 }), [{ tol: 14801, ig: 14850 }, { tol: 14851, ig: 14900 }]);
  assert.equal(tartomanyHiba({ tol: 21001, ig: 21500 }, 10), null);
  assert.match(tartomanyHiba({ tol: 21001, ig: 21400 }, 10)!, /21001-21500/);
});

test("a kiadás partnere a gyülekezet nevéhez a szó eleje alapján illeszkedik", () => {
  assert.equal(partnerEgyezik("Búzásbocsárdi Ref Egyh", "Búzásbocsárdi Református Egyházközség"), true);
  assert.equal(partnerEgyezik("Alsókarácsonyfalvi Ref. Egyh", "Alsókarácsonyfalva"), true);
  assert.equal(partnerEgyezik("Alsókarácsonyfalvi Ref. Egyh", "Karácsonyfalva"), false);
  assert.equal(partnerEgyezik("Kiss Mihály", "Búzásbocsárdi Református Egyházközség"), false);
});

const gy = { id: "b", nev: "Búzásbocsárdi Református Egyházközség" };
const mozg = (irany: "BEVETEL" | "KIADAS", datum: string, partner: string, tol: number, ig: number): TombMozgas => ({ gyulekezetId: "b", cikkId: "c", irany, datum, partner, tartomany: { tol, ig } });
const lista = (...tobbi: TombMozgas[]) =>
  tombok(
    [mozg("BEVETEL", "2024-12-16", "Egyházmegye", 96351, 96450), mozg("KIADAS", "2025-01-01", "Alsókarácsonyfalvi Ref. Egyh", 96351, 96400), mozg("KIADAS", "2025-01-01", "Búzásbocsárdi Ref Egyh", 96401, 96450), mozg("BEVETEL", "2026-11-12", "Egyházmegye", 21001, 21100), ...tobbi],
    ({ tol }) => (tol === 96401 ? [96401, 96402, 96450] : []),
  );

test("tömbök állapota: betelt, raktáron", () => {
  const l = lista();
  assert.equal(l.length, 4);
  assert.equal(l.find((t) => t.tol === 96401)!.allapot, "BETELT");
  assert.equal(l.find((t) => t.tol === 21001)!.allapot, "RAKTARON");
});

test("az elfogyott tömb után a következő tömb első lapja jön; kiadott tömb megelőzi a raktárit", () => {
  assert.equal(tombhozIgazit("96451", lista(), gy).szam, "21001");
  assert.equal(tombhozIgazit("96451", lista(mozg("KIADAS", "2026-12-01", "Búzásbocsárdi Ref Egyh", 21051, 21100)), gy).szam, "21051");
  // tömbön belüli, ismeretlen vagy betűs szám nem változik
  for (const s of ["96420", "21001", "500", "A-0099"]) assert.equal(tombhozIgazit(s, lista(), gy).szam, s, s);
});

test("egyszerre csak egy tömb van használatban: évkezdéskor nyitott új tömb lezárja a régit", () => {
  const k = "Alsókarácsonyfalvi Ref Egyh";
  const l = tombok(
    [mozg("KIADAS", "2025-01-01", "Alsókarácsonyfalvi Ref. Egyh", 96351, 96400), mozg("BEVETEL", "2026-01-01", "Egyházmegye", 14801, 14900), mozg("KIADAS", "2026-01-25", k, 14801, 14850)],
    ({ tol }) => (tol === 96351 ? [96351, 96380] : tol === 14801 ? [14801, 14818] : []),
  );
  assert.equal(l.find((t) => t.tol === 96351)!.allapot, "LEZARVA");
  assert.equal(l.find((t) => t.tol === 14801)!.allapot, "HASZNALATBAN");
  assert.equal(l.find((t) => t.tol === 14851)!.allapot, "RAKTARON");
  // amíg az új tömbből nem írtak, a régi marad használatban
  const csakKiadva = tombok([mozg("KIADAS", "2025-01-01", k, 96351, 96400), mozg("KIADAS", "2026-01-25", k, 14801, 14850)], ({ tol }) => (tol === 96351 ? [96380] : []));
  assert.equal(csakKiadva.find((t) => t.tol === 96351)!.allapot, "HASZNALATBAN");
});
