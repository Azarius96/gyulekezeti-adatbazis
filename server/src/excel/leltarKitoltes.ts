/** Leltárkönyv egyszerű, önálló munkafüzetként (ehhez nincs hivatalos Excel-eredeti). */
import ExcelJS from "exceljs";
import type { GyulekezetAdat, LeltarTargyAdat } from "./adatTipusok.js";

const CSOPORT = { INGATLAN: "Ingatlanok", INGOSAG: "Ingóságok", KIS_ERTEKU: "Kis értékű leltári tárgyak" } as const;
const datum = (s: string | null) => (s ? new Date(`${s}T00:00:00.000Z`) : null);
const kerek3 = (n: number) => Math.round(n * 1000) / 1000;

export async function leltarKitoltes(gy: GyulekezetAdat, ev: number, targyak: LeltarTargyAdat[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const lap = wb.addWorksheet("Leltarkonyv", { views: [{ state: "frozen", ySplit: 3, xSplit: 1 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "3:3" } });
  const fejlec = ["Leltári szám", "Csoport", "Megnevezés", "Leírás", "M.e.", "Mennyiség", "Egységérték (lej)", "Érték (lej)", "Selejtezve", "Meglévő mennyiség", "Meglévő érték (lej)", "Beszerzés ideje", "Beszerzés módja", "Hely", "Védett", "Megjegyzés"];
  const szelesseg = [12, 24, 34, 30, 7, 11, 15, 15, 11, 12, 16, 13, 16, 18, 8, 30];
  szelesseg.forEach((w, i) => (lap.getColumn(i + 1).width = w));
  lap.getCell("A1").value = `${gy.nev} – Vagyonleltár, ${ev}. december 31.`;
  lap.getCell("A1").font = { bold: true, size: 14 };
  lap.getRow(3).values = fejlec;
  lap.getRow(3).font = { bold: true };
  lap.getRow(3).alignment = { wrapText: true, vertical: "middle" };

  const vege = `${ev}-12-31`;
  const lista = targyak.filter((t) => !t.beszerzesDatuma || t.beszerzesDatuma <= vege).sort((a, b) => a.leltariSzam - b.leltariSzam);
  lista.forEach((t, i) => {
    const r = 4 + i;
    const selejt = t.selejtezesek.filter((s) => !s.sztorno && s.hatarozatDatuma <= vege).reduce((o, s) => o + s.mennyiseg, 0);
    lap.getRow(r).values = [
      t.leltariSzam, CSOPORT[t.csoport], t.megnevezes, t.leiras ?? "", t.mertekEgyseg, t.mennyiseg, t.egysegErtek,
      { formula: `ROUND(F${r}*G${r},2)` }, kerek3(selejt), { formula: `F${r}-I${r}` }, { formula: `ROUND(J${r}*G${r},2)` },
      datum(t.beszerzesDatuma), t.beszerzesModja ?? "", t.hely ?? "", t.vedett ? "igen" : "", t.megjegyzes ?? "",
    ];
  });
  const utolso = 3 + lista.length;
  if (lista.length) {
    const o = utolso + 1;
    lap.getCell(`C${o}`).value = "Összesen";
    lap.getCell(`H${o}`).value = { formula: `SUM(H4:H${utolso})` };
    lap.getCell(`K${o}`).value = { formula: `SUM(K4:K${utolso})` };
    lap.getRow(o).font = { bold: true };
  }
  for (const o of ["G", "H", "K"]) lap.getColumn(o).numFmt = "#,##0.00";
  lap.getColumn("L").numFmt = "yyyy.mm.dd";

  const sel = wb.addWorksheet("Selejtezesek");
  sel.addRow(["Leltári szám", "Megnevezés", "Mennyiség", "Határozat száma", "Határozat dátuma", "Ok", "Sztornózva"]).font = { bold: true };
  [12, 34, 11, 18, 16, 40, 11].forEach((w, i) => (sel.getColumn(i + 1).width = w));
  for (const t of lista) {
    for (const s of t.selejtezesek) {
      if (s.hatarozatDatuma > vege) continue;
      sel.addRow([t.leltariSzam, t.megnevezes, s.mennyiseg, s.hatarozatSzam, datum(s.hatarozatDatuma), s.ok ?? "", s.sztorno ? "igen" : ""]);
    }
  }
  sel.getColumn(5).numFmt = "yyyy.mm.dd";
  return Buffer.from(await wb.xlsx.writeBuffer());
}
