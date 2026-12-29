import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { esc, lej } from "../../lib/gyulEv";
import type { Bizonylat } from "./common";

/**
 * Az anyagraktár nyomtatványai az Anyagraktarkonyv.xlsx lapjai szerint (az Excel a mérvadó: feliratok, oszlopszélességek,
 * margók, halvány rács csak a kitöltött sorokon):
 *  - Kisero_iv: Bevételezési bizonylat / Anyagraktári kiadási utalvány (A4 álló, két példány egy lapon, 10 sor + összesen)
 *  - Anyagraktar_iv: Anyagraktárkönyv (A4 fekvő, cikkenként, 30 sor/lap áthozat / átvitel sorokkal)
 *  - Leltar_iv: Leltárív (A4 álló, 50 sor/lap, kétnyelvű fejléc és bizottsági aláírások)
 *  - Vagyonleltar_jelentes: a leltárba átírandó anyagraktári sor (A4 fekvő)
 */

const CSS = `
  .lap { font: 10pt/1.2 Arial, "Liberation Sans", Helvetica, sans-serif; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 0; padding: 0.2mm 1.2mm; vertical-align: middle; box-sizing: border-box; font-size: 9pt; overflow-wrap: anywhere; }
  th { border: 1px solid #000; font-weight: normal; text-align: center; }
  tr.t td { border: 1px solid #bfbfbf; }
  td.r { text-align: right; white-space: nowrap; }
  td.c { text-align: center; }
  .fejsor { display: flex; justify-content: space-between; align-items: baseline; }
  .egyseg { font-weight: bold; font-size: 12pt; }
  .cim { font-size: 14pt; text-align: center; margin: 0; }
  .peldany { height: 126mm; box-sizing: border-box; }
  .peldany + .peldany { border-top: 1px dotted #000; padding-top: 6mm; }
  .peldany td { height: 4.9mm; }
  .peldany tr.ossz td.o { font-weight: bold; font-style: italic; border-top-color: #000; }
  .sztorno { text-align: center; font-size: 15px; font-weight: bold; color: #b00; }
  .konyv td { height: 4.5mm; }
  .konyvfej { display: grid; grid-template-columns: 1fr 1fr; margin: 2mm 0; }
  .konyvfej .ertek { font-weight: bold; font-size: 12pt; }
  .leltar td { height: 3.8mm; font-size: 8.5pt; line-height: 1.15; padding-top: 0; padding-bottom: 0; }
  .leltar th { font-size: 8pt; }
  .leltar tr.szam th { font-size: 10pt; }
`;

const nyomtat = (cim: string, torzs: string, oldal: string) => nyomtatDokumentum({ cim, css: CSS, torzs, oldal });

/** ÉÉÉÉ-HH-NN -> ÉÉÉÉ.HH.NN */
const datumPont = (iso: string) => iso.slice(0, 10).replace(/-/g, ".");

// ---------------------------------------------------------------------------------------------------------------------
// Kísérőív: bevételezési bizonylat / anyagraktári kiadási utalvány
// ---------------------------------------------------------------------------------------------------------------------

function kiseroPeldany(gyulekezetNev: string, b: Bizonylat, lapIndex: number): string {
  const lap = b.kisero.lapok[lapIndex];
  const utolso = lapIndex === b.kisero.lapok.length - 1;
  const bevetel = b.irany === "BEVETEL";
  // az előző lapok összege (áthozat) és az eddigi összeg (átvitel), bani-ban számolva
  const bani = (lapok: typeof b.kisero.lapok) => lapok.reduce((o, l) => o + l.sorok.reduce((p, s) => p + Math.round(s.osszesen * 100), 0), 0);
  const athozat = bani(b.kisero.lapok.slice(0, lapIndex)) / 100;
  const atvitel = bani(b.kisero.lapok.slice(0, lapIndex + 1)) / 100;
  const tbody = lap.sorok
    .map(
      (x) => `<tr class="t"><td>${x.sz}</td><td>${esc(x.megnevezes)}</td><td class="c">${esc(x.mennyiseg)}</td><td class="r">${lej(x.egysegar)}</td><td class="r">${lej(x.osszesen)}</td></tr>`,
    )
    .join("");
  // az „Összesen” közvetlenül az utolsó tétel alatt áll; a maradék sor üres (11 sor, mint az Excelben)
  const ures = "<tr><td></td><td></td><td></td><td></td><td></td></tr>".repeat(Math.max(0, 10 - lap.sorok.length));
  return `<div class="peldany">
    <div class="egyseg" style="height:11mm">${esc(gyulekezetNev)}</div>
    <div style="text-align:right;font-weight:bold">Szám: ${esc(b.irat.replace("/", " / "))}${b.kisero.lapok.length > 1 ? ` · ${lap.oldal}/${lap.oldalDb}. lap` : ""}</div>
    <p class="cim">${bevetel ? "Bevételezési bizonylat" : "Anyagraktári kiadási utalvány"}</p>
    ${b.sztorno ? `<div class="sztorno">SZTORNÓ${b.sztornoOk ? ` – ${esc(b.sztornoOk)}` : ""}</div>` : ""}
    <div style="text-align:right;margin-top:3mm">${bevetel ? "Átadó:" : "Átvevő:"}</div>
    <div style="text-align:right;font-weight:bold;font-size:12pt;min-height:5mm">${esc(b.partner)}</div>
    ${lapIndex > 0 ? `<div style="text-align:right">Áthozat az előző lapról: <b>${lej(athozat)}</b></div>` : ""}
    <table style="margin-top:4mm">
      <thead><tr><th style="width:5.5%;text-align:left">Sz.</th><th style="width:56.5%;text-align:left">Anyag megnevezése</th><th style="width:12.1%;text-align:left">Mennyiség</th><th style="width:12.6%;text-align:left">Egységár</th><th style="width:13.3%;text-align:left">Összesen</th></tr></thead>
      <tbody>${tbody}<tr class="t ossz"><td></td><td></td><td></td><td class="o">${utolso ? "Összesen" : "Átvitel"}</td><td class="r o">${utolso ? lej(b.kisero.vegosszeg) : lej(atvitel)}</td></tr>${ures}</tbody>
    </table>
    <div style="margin-top:1mm">Kelt: &nbsp; ${datumPont(b.datum)}</div>
    <div style="display:flex;margin-top:3mm"><span style="margin-left:8%;width:62%">Átadta</span><span>Átvette</span></div>
  </div>`;
}

/** A bizonylat kísérőíve: minden lapon két egyforma példány (felül-alul), 10 sor/lap. */
export function kiseroNyomtat(gyulekezetNev: string, b: Bizonylat) {
  const lapok = b.kisero.lapok.map((_, i) => `<div class="oldal">${kiseroPeldany(gyulekezetNev, b, i)}${kiseroPeldany(gyulekezetNev, b, i)}</div>`);
  nyomtat(`${b.irany === "BEVETEL" ? "Bevételezési bizonylat" : "Kiadási utalvány"} ${b.irat}`, lapok.join(""), "size: A4 portrait; margin: 14mm 17mm 14mm 26mm;");
}

// ---------------------------------------------------------------------------------------------------------------------
// Anyagraktárkönyv
// ---------------------------------------------------------------------------------------------------------------------

export interface KonyvAdat {
  cikk: { id: string; megnevezes: string; mertekEgyseg: string; egysegar: number };
  lapok: {
    oldal: number;
    oldalDb: number;
    athozat: { mennyiseg: string; ertek: number } | null;
    atvitel: { mennyiseg: string; ertek: number } | null;
    sorok: { sz: number; datum: string; irat: string; magyarazat: string; bevetel: string | null; kiadas: string | null; egyenleg: string; bevetelErtek: number | null; kiadasErtek: number | null; egyenlegErtek: number }[];
  }[];
}

/** Egy anyag, vagy az évvégi nyomtatásnál egyszerre több anyag lapjai. */
export function anyagraktarKonyvNyomtat(gyulekezetNev: string, konyvek: KonyvAdat[]) {
  const uresSor = `<tr><td>&nbsp;</td>${"<td></td>".repeat(9)}</tr>`;
  // áthozat / átvitel sor: csak a mennyiség és az érték egyenlege (H és K oszlop)
  const atvitelSor = (felirat: string, x: { mennyiseg: string; ertek: number } | null) =>
    x
      ? `<tr class="t"><td></td><td></td><td></td><td>${felirat}</td><td></td><td></td><td class="r">${x.mennyiseg}</td><td></td><td></td><td class="r">${lej(x.ertek)}</td></tr>`
      : uresSor;
  const lapok = konyvek.flatMap((k) => k.lapok.map((l) => {
    const sorok = Array.from({ length: 30 }, (_, i) => l.sorok[i] ?? null);
    const tbody = sorok
      .map((s) =>
        s
          ? `<tr class="t"><td>${s.sz}</td><td>${datumPont(s.datum)}</td><td>${esc(s.irat)}</td><td>${esc(s.magyarazat)}</td><td class="r">${s.bevetel ?? ""}</td><td class="r">${s.kiadas ?? ""}</td><td class="r">${s.egyenleg}</td><td class="r">${s.bevetelErtek === null ? "" : lej(s.bevetelErtek)}</td><td class="r">${s.kiadasErtek === null ? "" : lej(s.kiadasErtek)}</td><td class="r">${lej(s.egyenlegErtek)}</td></tr>`
          : uresSor,
      )
      .join("");
    return `<div class="oldal">
      <div class="egyseg" style="font-weight:normal;font-size:14pt">${esc(gyulekezetNev)}</div>
      <p class="cim">ANYAGRAKTÁRKÖNYV</p>
      <div class="konyvfej" style="grid-template-columns:52% 30% 18%">
        <span style="text-align:right;padding-right:2mm">Anyag megnevezése:</span><span class="ertek" style="grid-column:span 2">${esc(k.cikk.megnevezes)}</span>
        <span style="text-align:right;padding-right:2mm">Mértékegység:</span><span class="ertek">${esc(k.cikk.mertekEgyseg)}</span><span>Egységár (lejben): <span class="ertek">${lej(k.cikk.egysegar)}</span></span>
      </div>
      <table class="konyv">
        <thead>
          <tr><th rowspan="2" style="width:3.4%">S.<br/>sz</th><th rowspan="2" style="width:7.9%">Kelte<br/>Év/Hó/Nap</th><th rowspan="2" style="width:6.4%">Irat<br/>száma</th><th rowspan="2" style="width:37.5%">Magyarázat<br/>Kitől vettünk be / kinek adtuk ki</th><th colspan="3" style="width:18.6%">Mennyiség</th><th colspan="3" style="width:26.2%">Érték</th></tr>
          <tr><th style="width:6.2%">Bevétel</th><th style="width:6.2%">Kiadás</th><th style="width:6.2%">Egyenleg</th><th style="width:8.8%">Bevétel</th><th style="width:8.8%">Kiadás</th><th style="width:8.6%">Egyenleg</th></tr>
        </thead>
        <tbody>
          ${atvitelSor("Áthozat az előző lapról:", l.athozat)}
          ${tbody}
          ${atvitelSor("Átvitel a következő lapra:", l.atvitel)}
        </tbody>
      </table>
      <div style="display:flex;margin-top:4mm"><span style="width:74%">Készítette: <span data-alair="keszito" data-vonalban></span></span><span>Ellenőrízte:</span></div>
    </div>`;
  }));
  nyomtat(konyvek.length === 1 ? `Anyagraktárkönyv – ${konyvek[0].cikk.megnevezes}` : "Anyagraktárkönyv", lapok.join(""), "size: A4 landscape; margin: 12mm 10mm 10mm 15mm;");
}

// ---------------------------------------------------------------------------------------------------------------------
// Leltárív
// ---------------------------------------------------------------------------------------------------------------------

export interface LeltarAdat {
  datum: string;
  osszeg: number;
  lapok: { oldal: number; oldalDb: number; sorok: { sz: number; megnevezes: string; mertekEgyseg: string; mennyiseg: string; egysegar: number; ertek: number }[] }[];
}

export function leltarNyomtat(gyulekezetNev: string, l: LeltarAdat) {
  const lapok = l.lapok.map((lap) => {
    const utolso = lap.oldal === lap.oldalDb;
    const tbody = lap.sorok
      .map((s) => `<tr class="t"><td>${s.sz}</td><td>${esc(s.megnevezes)}</td><td></td><td>${esc(s.mertekEgyseg)}</td><td class="r">${esc(s.mennyiseg)}</td><td class="r">${lej(s.egysegar)}</td><td class="r">${lej(s.ertek)}</td><td></td></tr>`)
      .join("");
    const padding = Array.from({ length: Math.max(0, 50 - lap.sorok.length - (utolso ? 1 : 0)) }, () => `<tr><td>&nbsp;</td>${"<td></td>".repeat(7)}</tr>`).join("");
    const nevek = "1______________ 2____________ 3____________";
    return `<div class="oldal">
      <div class="fejsor"><span class="egyseg">${esc(gyulekezetNev)}</span><span><b>pg. ${lap.oldal} / ${datumPont(l.datum)}</b></span></div>
      <p style="margin:1mm 0 0;text-align:center;font-size:12pt">LISTA DE INVENTARIERE</p>
      <p style="margin:0 0 3mm;text-align:center;font-size:12pt">LELTÁRÍV - ANYAGRAKTÁR</p>
      <table class="leltar">
        <thead>
          <tr><th style="width:5.4%">Nr crt.<br/>S.sz.</th><th style="width:36.1%">Denumirea bunurilor inventariate<br/>Felleltározott tárgyak elnevezése</th><th style="width:9.2%">Cod<br/>Leltári sz.</th><th style="width:5.4%">U.M.<br/>M.E.</th><th style="width:7.8%">Cant<br/>Meny</th><th style="width:10.8%">Pret u. contabil<br/>Könyvelési e.ár</th><th style="width:14.5%">Val. contabilă<br/>Könyvelési ért.</th><th style="width:10.8%">Observatie<br/>Megjegyzes</th></tr>
          <tr class="szam"><th>0</th><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th><th>7</th></tr>
        </thead>
        <tbody>
          ${tbody}
          ${utolso ? `<tr class="t"><td></td><td>Total / Összesen:</td><td></td><td></td><td></td><td></td><td class="r">${lej(l.osszeg)}</td><td></td></tr>` : ""}
          ${padding}
        </tbody>
      </table>
      <table style="margin-top:3mm"><tbody>
        <tr><td style="width:68%">Comisia de inventariere / Leltározó bizottság</td><td style="width:16%">Átadó*</td><td style="width:16%">Átvevő*</td></tr>
        <tr><td style="height:7mm">Numele şi prenumele / Név &nbsp; ${nevek}</td><td>______________</td><td>______________</td></tr>
        <tr><td style="height:7mm">Semnătura / Aláírás &nbsp; ${nevek}</td><td>______________</td><td>______________</td></tr>
        <tr><td colspan="3">* Átadás - átvétel esetén</td></tr>
      </tbody></table>
    </div>`;
  });
  nyomtat(`Leltárív ${l.datum}`, lapok.join(""), "size: A4 portrait; margin: 12mm 10mm 12mm 18mm;");
}

// ---------------------------------------------------------------------------------------------------------------------
// Vagyonleltári jelentés
// ---------------------------------------------------------------------------------------------------------------------

export interface VagyonleltarAdat {
  ev: number;
  datum: string;
  sorok: { targycsoport: string; elozoEgyenleg: number; bevetel: number; kiadas: number; egyenleg: number }[];
  osszes: { targycsoport: string; elozoEgyenleg: number; bevetel: number; kiadas: number; egyenleg: number };
}

/**
 * A Vagyonleltar_jelentes lap: az anyagraktári sor, amelyet a vagyonleltári jelentésbe kell átírni (az Excelben sincs cím és
 * aláírássor). Ha az anyagok több tárgycsoportba vannak sorolva, azok az összesítő sor fölött külön is látszanak.
 */
export function vagyonleltarNyomtat(v: VagyonleltarAdat) {
  const sor = (nev: string, s: VagyonleltarAdat["osszes"]) =>
    `<tr class="t"><td>${esc(nev)}</td><td class="r">${lej(s.elozoEgyenleg)}</td><td class="r">${lej(s.bevetel)}</td><td class="r">${lej(s.kiadas)}</td><td class="r">${lej(s.egyenleg)}</td></tr>`;
  const pontok = (p: string) => `<tr class="t"><td>${p}</td><td></td><td></td><td></td><td></td></tr>`;
  nyomtat(
    `Vagyonleltári jelentés ${v.ev}`,
    `<div class="oldal">
      <table>
        <thead><tr><th style="width:51%;text-align:left">Tárgycsoport</th><th style="width:12.25%">Előző évi<br/>egyenleg<br/>a.</th><th style="width:12.25%">Bejövetel<br/>/Bevétel<br/>b.</th><th style="width:12.25%">Kiadás<br/>/Törlés<br/>c.</th><th style="width:12.25%">Egyenleg<br/>a+b-c</th></tr></thead>
        <tbody>${pontok("…………………")}${v.sorok.length > 1 ? v.sorok.map((s) => sor(s.targycsoport, s)).join("") : ""}${sor("Anyag raktári készletek", v.osszes)}${pontok("……………….")}</tbody>
      </table>
    </div>`,
    "size: A4 landscape; margin: 25mm 19mm;",
  );
}
