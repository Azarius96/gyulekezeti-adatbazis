import test from "node:test";
import assert from "node:assert/strict";
import { meghivoTargy, presbiterLista } from "./presbiteriMeghivoCalc.js";

const t = (personId: string, tisztseg: string, kezdete: string, vege: string | null, keresztnev: string) => ({
  personId, tisztseg, kezdete: new Date(kezdete), mandatumVege: vege ? new Date(vege) : null, person: { vezeteknev: "Teszt", keresztnev },
});

test("az iktatókönyv tárgya a gyűlés napját mondja", () => {
  assert.equal(meghivoTargy("2027-01-03"), "Meghívó presbiteri gyűlésre – 2027. január 3.");
});

test("személyenként egy sor; a friss pótpresbiter csillagos és a lista végére kerül", () => {
  const lista = presbiterLista(
    [
      t("1", "POTPRESBITER", "2026-12-13", null, "Aladár"),
      t("2", "PRESBITER", "2026-12-12", null, "Zoltán"),
      t("3", "POTPRESBITER", "2024-01-01", "2029-12-13", "Béla"),
      t("3", "PRESBITER", "2024-01-01", "2029-12-13", "Béla"),
    ],
    new Date("2027-01-03"),
  );
  assert.deepEqual(lista.map((x) => [x.nev, x.mandatum, x.uj]), [
    ["Teszt Béla", "2024–2029", false],
    ["Teszt Zoltán", "2026–2032", false],
    ["Teszt Aladár", "2026–2029", true],
  ]);
});
