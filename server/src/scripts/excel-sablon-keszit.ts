/**
 * Egyszeri segédeszköz (fejlesztői gépen): a hivatalos, üres Excel-fájlokból elkészíti a tárolóban őrzött sablonokat
 * (server/assets/sablonok). A forrásfájlokat csak olvassa.
 *
 *   npx tsx src/scripts/excel-sablon-keszit.ts <Konyveles_mappa> [munkanaplo.xlsx]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { metaadatTisztit, munkanaploUrit } from "../excel/sablonTisztit.js";
import { SABLON_MAPPA } from "../excel/sablonok.js";
import { Munkafuzet } from "../excel/xlsx.js";

const forras = process.argv[2];
// a második (elhagyható) paraméter a hivatalos munkanapló - akár kitöltött példány: minden bevitt adat törlődik belőle
const naplo = process.argv[3];
if (!forras) {
  console.error("Használat: excel-sablon-keszit.ts <Konyveles_mappa> [munkanaplo.xlsx]");
  process.exit(1);
}

const PENZUGYI: [string, string][] = [
  ["Adatok_2027.xlsx", "adatok.xlsx"],
  ["Kimutatasok_2027.xlsx", "kimutatasok.xlsx"],
  ["Nyomtatvanyok/Iktato.xlsx", "iktato.xlsx"],
  ["Nyomtatvanyok/Dispozitie de plata_2027.xlsx", "utalvany.xlsx"],
  ["Nyomtatvanyok/Elszamolas_2027.xlsx", "elszamolas.xlsx"],
  ["Nyomtatvanyok/Anyagraktarkonyv.xlsx", "anyagraktar.xlsx"],
];

mkdirSync(SABLON_MAPPA, { recursive: true });
for (const [eredeti, sablon] of PENZUGYI) {
  const mf = Munkafuzet.megnyit(readFileSync(join(forras, eredeti)));
  metaadatTisztit(mf);
  writeFileSync(join(SABLON_MAPPA, sablon), mf.ment());
  console.log("kész:", sablon);
}
if (naplo) {
  const mf = Munkafuzet.megnyit(readFileSync(naplo));
  metaadatTisztit(mf);
  munkanaploUrit(mf);
  writeFileSync(join(SABLON_MAPPA, "munkanaplo.xlsx"), mf.ment());
  console.log("kész: munkanaplo.xlsx");
}
