import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { datumRo, esc, lej } from "../../lib/gyulEv";
import type { Bizonylat } from "./common";

/**
 * Az anyagraktár nyomtatványai az Anyagraktarkonyv.xlsx lapjai szerint:
 *  - Kisero_iv: Bevételezési bizonylat / Anyagraktári kiadási utalvány (A4 álló, két példány egy lapon, 10 sor + összesen)
 *  - Anyagraktar_iv: Anyagraktárkönyv (A4 fekvő, cikkenként, 30 sor/lap áthozat / átvitel sorokkal)
 *  - Leltar_iv: Leltárív (A4 álló, 50 sor/lap, kétnyelvű fejléc és bizottsági aláírások)
 *  - Vagyonleltar_jelentes: Vagyonleltári jelentés (A4 fekvő, tárgycsoportonként)
 */

const CSS = `
  .lap { font: 11px/1.3 "Times New Roman", serif; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #000; padding: 0.3mm 1.4mm; vertical-align: middle; box-sizing: border-box; font-size: 9.5px; }
  th { font-weight: bold; text-align: center; font-size: 9.5px; background: #f2f2f2; }
  td { height: 4.1mm; }
  td.r { text-align: right; white-space: nowrap; }
  td.c { text-align: center; }
  tr.ossz td { font-weight: bold; background: #f2f2f2; }
  .kicsi { font-size: 9px; color: #333; }
  h1 { font-size: 15px; text-align: center; margin: 1mm 0; letter-spacing: .5px; }
  .egyseg { font-weight: bold; font-size: 12px; }
  .peldany { height: 133mm; padding: 2mm 0; box-sizing: border-box; border-bottom: 1px dashed #777; }
  .peldany:last-child { border-bottom: 0; }
  .peldany table td { height: 6.6mm; }
  .alairas { display: flex; justify-content: space-around; margin-top: 5mm; text-align: center; }
  .alairas div { width: 35%; border-top: 1px solid #000; padding-top: 1mm; }
  .sztorno { text-align: center; font-size: 15px; font-weight: bold; color: #b00; }
  .fejsor { display: flex; justify-content: space-between; align-items: baseline; }
  .leltar td, .leltar th { height: 3.9mm; font-size: 9px; padding: 0.2mm 1.2mm; }
  .lablec { display: flex; justify-content: space-between; margin-top: 4mm; }
  .lablec div { width: 40%; }
`;

const nyomtat = (cim: string, torzs: string, fekvo: boolean) =>
  nyomtatDokumentum({ cim, css: CSS, torzs, oldal: fekvo ? "size: A4 landscape; margin: 8mm 10mm;" : "size: A4 portrait; margin: 8mm 12mm;" });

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
  const sorok = Array.from({ length: 10 }, (_, i) => lap.sorok[i] ?? null);
  const tbody = sorok
    .map(
      (s) => `<tr><td class="c">${s ? s.sz : ""}</td><td>${s ? esc(s.megnevezes) : ""}</td><td class="r">${s ? esc(s.mennyiseg) : ""}</td><td class="r">${s ? lej(s.egysegar) : ""}</td><td class="r">${s ? lej(s.osszesen) : ""}</td></tr>`,
    )
    .join("");
  return `<div class="peldany">
    <div class="fejsor"><span class="egyseg">${esc(gyulekezetNev)}</span><b>Szám: ${esc(b.irat.replace("/", " / "))}${b.kisero.lapok.length > 1 ? ` · ${lap.oldal}/${lap.oldalDb}. lap` : ""}</b></div>
    <h1>${bevetel ? "Bevételezési bizonylat" : "Anyagraktári kiadási utalvány"}</h1>
    ${b.sztorno ? `<div class="sztorno">SZTORNÓ${b.sztornoOk ? ` – ${esc(b.sztornoOk)}` : ""}</div>` : ""}
    <div><b>${bevetel ? "Átadó:" : "Átvevő:"}</b> ${esc(b.partner) || "______________________________"}</div>
    ${lapIndex > 0 ? `<div class="kicsi" style="text-align:right;margin-top:1mm">Áthozat az előző lapról: <b>${lej(athozat)}</b></div>` : ""}
    <table style="margin-top:2mm">
      <thead><tr><th style="width:6%">Sz.</th><th>Anyag megnevezése / Megjegyzés</th><th style="width:16%">Mennyiség</th><th style="width:14%">Egységár</th><th style="width:16%">Összesen</th></tr></thead>
      <tbody>${tbody}<tr class="ossz"><td colspan="3"></td><td class="r">${utolso ? "Összesen" : "Átvitel"}</td><td class="r">${utolso ? lej(b.kisero.vegosszeg) : lej(atvitel)}</td></tr></tbody>
    </table>
    <div style="margin-top:3mm"><b>Kelt:</b> ${datumRo(b.datum)}</div>
    <div class="alairas"><div>${bevetel ? "Átadta" : "Átadta"}</div><div>Átvette</div></div>
  </div>`;
}

/** A bizonylat kísérőíve: minden lapon két egyforma példány (felül-alul), 10 sor/lap. */
export function kiseroNyomtat(gyulekezetNev: string, b: Bizonylat) {
  const lapok = b.kisero.lapok.map((_, i) => `<div class="oldal">${kiseroPeldany(gyulekezetNev, b, i)}${kiseroPeldany(gyulekezetNev, b, i)}</div>`);
  nyomtat(`${b.irany === "BEVETEL" ? "Bevételezési bizonylat" : "Kiadási utalvány"} ${b.irat}`, lapok.join(""), false);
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

export function anyagraktarKonyvNyomtat(gyulekezetNev: string, k: KonyvAdat) {
  const uresSor = `<tr><td>&nbsp;</td>${"<td></td>".repeat(9)}</tr>`;
  const lapok = k.lapok.map((l) => {
    const sorok = Array.from({ length: 30 }, (_, i) => l.sorok[i] ?? null);
    const tbody = sorok
      .map((s) =>
        s
          ? `<tr><td class="c">${s.sz}</td><td class="c">${s.datum.replace(/-/g, "/")}</td><td class="c">${esc(s.irat)}</td><td>${esc(s.magyarazat)}</td><td class="r">${s.bevetel ?? ""}</td><td class="r">${s.kiadas ?? ""}</td><td class="r">${s.egyenleg}</td><td class="r">${s.bevetelErtek === null ? "" : lej(s.bevetelErtek)}</td><td class="r">${s.kiadasErtek === null ? "" : lej(s.kiadasErtek)}</td><td class="r">${lej(s.egyenlegErtek)}</td></tr>`
          : uresSor,
      )
      .join("");
    return `<div class="oldal">
      <div class="fejsor"><span class="egyseg">${esc(gyulekezetNev)}</span><span class="kicsi">${l.oldal}. lap / ${l.oldalDb}</span></div>
      <h1>ANYAGRAKTÁRKÖNYV</h1>
      <div style="display:flex;justify-content:space-between;margin:2mm 0"><span><b>Anyag megnevezése:</b> ${esc(k.cikk.megnevezes)}</span><span><b>Mértékegység:</b> ${esc(k.cikk.mertekEgyseg)} &nbsp; <b>Egységár (lejben):</b> ${lej(k.cikk.egysegar)}</span></div>
      <table>
        <thead>
          <tr><th rowspan="2" style="width:4%">S.<br/>sz</th><th rowspan="2" style="width:9%">Kelte<br/>Év/Hó/Nap</th><th rowspan="2" style="width:8%">Irat<br/>száma</th><th rowspan="2">Magyarázat<br/>Kitől vettünk be / kinek adtuk ki</th><th colspan="3">Mennyiség</th><th colspan="3">Érték</th></tr>
          <tr><th style="width:7%">Bevétel</th><th style="width:7%">Kiadás</th><th style="width:7%">Egyenleg</th><th style="width:9%">Bevétel</th><th style="width:9%">Kiadás</th><th style="width:10%">Egyenleg</th></tr>
        </thead>
        <tbody>
          <tr><td></td><td></td><td></td><td>${l.athozat ? "Áthozat az előző lapról:" : ""}</td><td></td><td></td><td class="r">${l.athozat ? l.athozat.mennyiseg : ""}</td><td></td><td></td><td class="r">${l.athozat ? lej(l.athozat.ertek) : ""}</td></tr>
          ${tbody}
          <tr class="ossz"><td></td><td></td><td></td><td>${l.atvitel ? "Átvitel a következő lapra:" : ""}</td><td></td><td></td><td class="r">${l.atvitel ? l.atvitel.mennyiseg : ""}</td><td></td><td></td><td class="r">${l.atvitel ? lej(l.atvitel.ertek) : ""}</td></tr>
        </tbody>
      </table>
      <div class="lablec"><div>Készítette: <span data-alair="keszito" data-vonalban></span></div><div>Ellenőrizte:</div></div>
    </div>`;
  });
  nyomtat(`Anyagraktárkönyv – ${k.cikk.megnevezes}`, lapok.join(""), true);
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
      .map((s) => `<tr><td class="c">${s.sz}</td><td>${esc(s.megnevezes)}</td><td></td><td class="c">${esc(s.mertekEgyseg)}</td><td class="r">${esc(s.mennyiseg)}</td><td class="r">${lej(s.egysegar)}</td><td class="r">${lej(s.ertek)}</td><td></td></tr>`)
      .join("");
    const padding = Array.from({ length: Math.max(0, 50 - lap.sorok.length - (utolso ? 1 : 0)) }, () => '<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>').join("");
    return `<div class="oldal">
      <div class="fejsor"><span class="egyseg">${esc(gyulekezetNev)}</span><span><b>pg. ${lap.oldal} / ${datumRo(l.datum).split(".").reverse().join(".")}</b></span></div>
      <h1 style="margin:0">LISTA DE INVENTARIERE</h1>
      <h1 style="margin:0 0 1.5mm">LELTÁRÍV - ANYAGRAKTÁR</h1>
      <table class="leltar">
        <thead>
          <tr><th style="width:5%">Nr crt.<br/>S.sz.</th><th>Denumirea bunurilor inventariate<br/>Felleltározott tárgyak elnevezése</th><th style="width:8%">Cod<br/>Leltári sz.</th><th style="width:6%">U.M.<br/>M.E.</th><th style="width:8%">Cant<br/>Meny</th><th style="width:11%">Pret u. contabil<br/>Könyvelési e.ár</th><th style="width:13%">Val. contabilă<br/>Könyvelési ért.</th><th style="width:11%">Observatie<br/>Megjegyzés</th></tr>
          <tr><th>0</th><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th><th>7</th></tr>
        </thead>
        <tbody>
          ${tbody}
          ${utolso ? `<tr class="ossz"><td></td><td>Total / Összesen:</td><td></td><td></td><td></td><td></td><td class="r">${lej(l.osszeg)}</td><td></td></tr>` : ""}
          ${padding}
        </tbody>
      </table>
      <div style="margin-top:3mm"><b>Comisia de inventariere / Leltározó bizottság</b>
        <div style="display:flex;gap:10mm;margin-top:3mm">
          <div style="flex:1">Numele şi prenumele / Név 1__________________ 2______________ 3_________________<br/><br/>Semnătura / Aláírás &nbsp;&nbsp;&nbsp;&nbsp;1__________________ 2______________ 3_________________</div>
          <div style="width:60mm">Átadó*&nbsp; ______________________<br/><br/>Átvevő*&nbsp; ______________________</div>
        </div>
        <div class="kicsi" style="margin-top:2mm">* Átadás - átvétel esetén</div>
      </div>
    </div>`;
  });
  nyomtat(`Leltárív ${l.datum}`, lapok.join(""), false);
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

export function vagyonleltarNyomtat(gyulekezetNev: string, v: VagyonleltarAdat) {
  const sor = (s: VagyonleltarAdat["osszes"], osszes = false) =>
    `<tr class="${osszes ? "ossz" : ""}"><td>${esc(s.targycsoport)}</td><td class="r">${lej(s.elozoEgyenleg)}</td><td class="r">${lej(s.bevetel)}</td><td class="r">${lej(s.kiadas)}</td><td class="r">${lej(s.egyenleg)}</td></tr>`;
  nyomtat(
    `Vagyonleltári jelentés ${v.ev}`,
    `<div class="oldal">
      <div class="egyseg">${esc(gyulekezetNev)}</div>
      <h1>VAGYONLELTÁRI JELENTÉS – ANYAGRAKTÁR</h1>
      <div style="text-align:center;margin-bottom:4mm">${v.ev}. év, ${datumRo(v.datum)} állapot szerint (lej)</div>
      <table>
        <thead><tr><th>Tárgycsoport</th><th style="width:17%">Előző évi<br/>egyenleg<br/>a.</th><th style="width:17%">Bejövetel<br/>/Bevétel<br/>b.</th><th style="width:17%">Kiadás<br/>/Törlés<br/>c.</th><th style="width:17%">Egyenleg<br/>a+b-c</th></tr></thead>
        <tbody>${v.sorok.map((s) => sor(s)).join("") || '<tr><td colspan="5" style="padding:8mm">Nincs adat.</td></tr>'}${sor(v.osszes, true)}</tbody>
      </table>
      <div class="lablec" style="margin-top:14mm"><div>Készítette: <span data-alair="keszito" data-vonalban></span></div><div>Ellenőrizte:</div></div>
    </div>`,
    true,
  );
}
