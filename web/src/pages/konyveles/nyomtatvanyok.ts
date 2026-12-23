import { nyomtatDokumentum } from "../../lib/nyomtatas";
import {
  HONAPOK, HONAP_ROVID, atvezetes, atvezetesRo, datumHu, elojeles, kerek, penz, szamlaTetelei, tetelKodSzimbolum, tetelNev,
  type Fejlec, type Szamla, type Tabla, type Tetel,
} from "./common";

/**
 * A könyvelés nyomtatványai (a hivatalos EREK-csomag lapjai): kasszakönyv, napló, főkönyv (registru-jurnal), csoportnapló,
 * kiadási kísérőív, költségvetés, számadás és az „extras de cont". Minden nyomtatvány kétnyelvű (magyar / román), ahogy a hivatalos minta.
 */

export const esc = (s: string | null | undefined) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const p = (v: number) => (v === 0 ? "" : penz(v));
const pNulla = (v: number) => penz(v);
const RO_HONAPOK = ["IANUARIE", "FEBRUARIE", "MARTIE", "APRILIE", "MAI", "IUNIE", "IULIE", "AUGUST", "SEPTEMBRIE", "OCTOMBRIE", "NOIEMBRIE", "DECEMBRIE"];
/** Szigorú ISO dátumból „ÉÉÉÉ.HH.NN." (a hivatalos kasszakönyv fejléce). */
const datumPont = (iso: string) => `${iso.replace(/-/g, ".")}.`;
const osszefuz = (...r: (string | null | undefined)[]) => r.map((x) => (x ?? "").trim()).filter(Boolean).join(" – ");

const CSS = `
  .lap { font: 11px/1.3 "Times New Roman", serif; }
  h1 { font-size: 16px; text-align: center; margin: 0 0 2px; letter-spacing: .5px; }
  h2 { font-size: 12px; text-align: center; margin: 0 0 8px; font-weight: normal; }
  .fej { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 11px; gap: 12px; }
  .hfej { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 8px; font-size: 11px; font-weight: bold; line-height: 1.5; }
  .hfej .jobb { text-align: right; }
  table { width: 100%; border-collapse: collapse; }
  table.fix { table-layout: fixed; }
  table.fix th, table.fix td { overflow-wrap: anywhere; }
  th, td { border: 1px solid #000; padding: 2px 4px; vertical-align: top; }
  th { font-weight: bold; text-align: center; background: #f0f0f0; font-size: 10px; }
  td.r { text-align: right; white-space: nowrap; }
  td.c { text-align: center; }
  tr.ossz td { font-weight: bold; background: #f7f7f7; }
  tr.fo td { font-weight: bold; }
  tr.ures td { height: 17px; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  .alairas { display: flex; justify-content: space-around; margin-top: 36px; text-align: center; }
  .alairas div { width: 30%; border-top: 1px solid #000; padding-top: 3px; }
  .doboz { border: 1px solid #000; padding: 6px 10px; margin: 6px 0; }
  .doboz .sor { display: flex; justify-content: space-between; padding: 3px 0; border-bottom: 1px dotted #888; }
  .doboz .sor:last-child { border-bottom: 0; }
  .kicsi { font-size: 9px; color: #333; }
  .hiba { border: 2px solid #b00; color: #b00; font-weight: bold; text-align: center; padding: 4px; margin: 6px 0; font-size: 13px; }
  .alairo { display: flex; justify-content: space-between; gap: 24px; margin-top: 18px; }
  .alairo .oszlop { flex: 1; }
  .alairo .vonal { margin-top: 26px; border-top: 1px solid #000; padding-top: 2px; }
  .nyilatkozat { margin: 12px 0 6px; font-size: 11px; }
  .adatsor { display: flex; gap: 8px; padding: 2px 0; }
  .adatsor .cimke { width: 110px; font-weight: bold; }
  .adatsor .ertek { flex: 1; border-bottom: 1px dotted #666; min-height: 14px; }
  .pontsor { letter-spacing: 3px; color: #444; margin: 8px 0; overflow: hidden; white-space: nowrap; }
`;

const A4_ALLO = "size: A4 portrait; margin: 12mm 10mm;";
const A4_FEKVO = "size: A4 landscape; margin: 10mm 10mm;";

function nyomtat(cim: string, torzs: string, fekvo = false) {
  nyomtatDokumentum({ cim, css: CSS, torzs, oldal: fekvo ? A4_FEKVO : A4_ALLO });
}

/**
 * Rögzített oszlopszélességek (százalék) a lapozott könyvekhez: így a sorok magassága minden lapon ugyanakkora, mint a
 * méréskor (automatikus elrendezésnél az oszlopok laponként eltérnének).
 */
const oszlopok = (...szazalek: number[]) => `<colgroup>${szazalek.map((w) => `<col style="width:${w}%">`).join("")}</colgroup>`;

/** A nyomtatási terület képpontban (A4 a fenti margókkal, 96 dpi), kis tartalékkal. */
const TERULET_ALLO = { szel: 718, mag: 1012 };
const TERULET_FEKVO = { szel: 1047, mag: 700 };

/**
 * A tételek lapokra osztása a soraik valódi magassága szerint, hogy minden lap (fejléccel, összesítő sorokkal és
 * aláírásokkal együtt) ráférjen egy A4-es oldalra: a hosszú magyarázat több sorba törik, ezért a sorszám nem elég.
 * `proba`: egy lap az ÖSSZES adatsorral (`<tr data-sor>`, a tételek sorrendjében) és a leghosszabb lábrésszel.
 */
function lapokraOszt<T>(elemek: T[], proba: string, terulet: { szel: number; mag: number }, maxSor: number): T[][] {
  const gazda = document.createElement("div");
  const arnyek = gazda.attachShadow({ mode: "open" });
  arnyek.innerHTML = `<style>:host { all: initial; } .lap { display: block; line-height: normal; } ${CSS}</style><div class="lap" lang="hu">${proba}</div>`;
  gazda.style.cssText = `position:absolute;left:-10000px;top:0;visibility:hidden;width:${terulet.szel}px`;
  document.body.appendChild(gazda);
  const magassagok = Array.from(arnyek.querySelectorAll("tr[data-sor]"), (sor) => sor.getBoundingClientRect().height);
  const keret = (arnyek.querySelector(".oldal")?.getBoundingClientRect().height ?? 0) - magassagok.reduce((a, b) => a + b, 0);
  gazda.remove();
  const lapok: T[][] = [[]];
  let hely = terulet.mag - keret;
  elemek.forEach((elem, i) => {
    let lap = lapok[lapok.length - 1];
    const m = magassagok[i] ?? 0;
    if (lap.length > 0 && (m > hely || lap.length >= maxSor)) {
      lapok.push((lap = []));
      hely = terulet.mag - keret;
    }
    lap.push(elem);
    hely -= m;
  });
  return lapok;
}

function szamlaCim(s: Szamla): string {
  return s.kod === "K" ? "Casa / Kassza" : `${s.kod} – ${s.nev}${s.iban ? ` (${s.iban})` : ""}`;
}

const szKod = (szamlak: Szamla[], id: string | null) => szamlak.find((s) => s.id === id)?.kod ?? "";

/** Egy tétel szövege a nyomtatott könyvekben: név, megjegyzés és a román magyarázat (a hivatalos lapok oszlopsorrendje szerint). */
function tetelSzoveg(t: Tetel, szamlak: Szamla[], tabla: Tabla, roElol: boolean): string {
  const atv = atvezetes(t);
  const nev = atv ? (t.magyarazat ?? "") : (t.nev ?? "");
  const megj = atv ? (t.megjegyzes ?? "") : (t.megjegyzes ?? "");
  const ro = atv ? atvezetesRo(t, szamlak) : ((t.magyarazat ?? "").trim() || tetelNev(tabla, t.tetelKod).ro);
  return roElol ? osszefuz(ro, nev, megj) : osszefuz(nev, megj, ro);
}

// ---------------------------------------------------------------------------------------------------------------------
// Kiadási kísérőív: egy NAP kiadásai számlánként (20 sor / oldal)
// ---------------------------------------------------------------------------------------------------------------------

const KISERO_SOR = 20;

/** A számla kiadásai (átvezetés nélkül) a nyilvántartás sorrendjében - ezek kapnak évi kiadási sorszámot. */
const szamlaKiadasai = (tetelek: Tetel[], szamlaId: string) =>
  szamlaTetelei(tetelek, szamlaId).filter((t) => t.irany === "KIADAS" && t.tetelKod !== null);

/** A számlán a nap előtti napok kísérőív-oldalainak száma (a „pg. N" számozás az egész évben folyamatos). */
export function kiseroElozoOldalak(tetelek: Tetel[], szamlaId: string, nap: string): number {
  const naponta = new Map<string, number>();
  for (const t of szamlaKiadasai(tetelek, szamlaId)) if (t.datum < nap) naponta.set(t.datum, (naponta.get(t.datum) ?? 0) + 1);
  let o = 0;
  for (const db of naponta.values()) o += Math.ceil(db / KISERO_SOR);
  return o;
}

/** Azok a napok, amelyeken a számlán van kiadás (csak ezekre lehet kísérőívet kérni). */
export function kiadasosNapok(tetelek: Tetel[], szamlaId: string): string[] {
  return [...new Set(szamlaKiadasai(tetelek, szamlaId).map((t) => t.datum))].sort();
}

/** A leltári szám megjegyzés a 201.12 (kis értékű leltári tárgy) kiadásokhoz. */
export function leltariMegjegyzes(szamok: number[]): string {
  if (szamok.length === 0) return "";
  if (szamok.length === 1) return `A(z) ${szamok[0]}. kiadási szám alatt vásárolt tárgy leltári száma: ______`;
  return `A(z) ${szamok.join("; ")}. kiadási számok alatt vásárolt tárgyak leltári száma: ${szamok.map(() => "_____").join(" ")}`;
}

/** Egy nap kiadási kísérőíve (a hivatalos „Kiadási kísérőív" lap): a számla aznapi kiadásai, 20 soronként új oldal. */
export function kiseroivNap(o: { gyulekezetNev: string; fejlec?: Fejlec | null; szamla: Szamla; nap: string; tetelek: Tetel[]; szamlak: Szamla[]; tabla: Tabla }): boolean {
  const { szamla, nap, tetelek } = o;
  const sorok = szamlaKiadasai(tetelek, szamla.id).filter((t) => t.datum === nap);
  if (sorok.length === 0) return false;
  const szamok = sorok.map((t) => t.kiadSzam).filter((n): n is number => typeof n === "number");
  const cimSzam = szamok.length === 0 ? "" : szamok.length === 1 || szamok[0] === szamok[szamok.length - 1] ? `${szamok[0]} sz. kiadás` : `${szamok[0]} - ${szamok[szamok.length - 1]} sz. kiadások`;
  const leltar = leltariMegjegyzes(sorok.filter((t) => t.tetelKod === "201.12").map((t) => t.kiadSzam).filter((n): n is number => typeof n === "number"));
  const ossz = kerek(sorok.reduce((s, t) => s + t.osszeg, 0));
  const lapok = Math.ceil(sorok.length / KISERO_SOR);
  const pgElozo = kiseroElozoOldalak(tetelek, szamla.id, nap);
  let html = "";
  for (let i = 0; i < lapok; i++) {
    const lap = sorok.slice(i * KISERO_SOR, (i + 1) * KISERO_SOR);
    const utolso = i === lapok - 1;
    const sorHtml = lap
      .map((t) => `<tr><td class="c">${t.kiadSzam ?? ""}</td><td>${esc(t.iratszam)}</td><td>${esc(t.iratTipus)}</td><td class="c">${esc(t.tetelKod)}</td><td>${esc(tetelSzoveg(t, o.szamlak, o.tabla, false))}</td><td class="r">${pNulla(t.osszeg)}</td></tr>`)
      .join("");
    const ures = Array.from({ length: KISERO_SOR - lap.length }, () => `<tr class="ures"><td></td><td></td><td></td><td></td><td></td><td></td></tr>`).join("");
    html += `<div class="oldal">
      <div class="fej"><strong>${esc(o.gyulekezetNev)}</strong><span>${esc(szamlaCim(szamla))} · pg. ${pgElozo + i + 1}</span></div>
      <h1>KIADÁSI KÍSÉRŐÍV</h1>
      <h2>${esc(cimSzam)}${cimSzam ? " · " : ""}${datumHu(nap)}</h2>
      <table><thead><tr><th>Kiad. sz.</th><th>Iratszám</th><th>Irat</th><th>Költségv.<br/>Tétel</th><th>Kiadás megnevezése</th><th>Összeg (lej)</th></tr></thead>
      <tbody>${sorHtml}${ures}
      ${utolso ? `<tr class="ossz"><td colspan="5">Összesen kiadás – ${datumHu(nap)}</td><td class="r">${pNulla(ossz)}</td></tr>` : ""}</tbody></table>
      ${utolso && leltar ? `<p style="margin:8px 0 0">${esc(leltar)}</p>` : ""}
      ${utolso ? `<div class="alairas"><div data-alair="lelkesz" data-pecset>Lelkipásztor</div><div>Főgondnok</div><div>Ellenőrizte</div></div>` : ""}
    </div>`;
  }
  nyomtat(`Kiadási kísérőív ${nap}`, html);
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// Lapozott könyv (kasszakönyv és napló): áthozat / átvitel sorokkal
// ---------------------------------------------------------------------------------------------------------------------

interface KonyvSor {
  datum: string;
  iratszam: string;
  irat: string;
  szoveg: string;
  bevetel: number;
  kiadas: number;
  kod: string;
  /** Napló: a nap utolsó során a napi egyenleg (Sold zi); a dátum csak a nap első során látszik. */
  napEgyenleg: number | null;
  napElso: boolean;
}

function konyvSorok(tetelek: Tetel[], szamlak: Szamla[], tabla: Tabla, roElol: boolean, nyito: number): KonyvSor[] {
  let futo = nyito;
  const ki: KonyvSor[] = tetelek.map((t, i) => {
    futo = kerek(futo + elojeles(t));
    const kovetkezo = tetelek[i + 1];
    return {
      datum: t.datum,
      iratszam: t.iratszam ?? "",
      irat: t.iratTipus ?? "",
      szoveg: tetelSzoveg(t, szamlak, tabla, roElol),
      bevetel: t.irany === "BEVETEL" ? t.osszeg : 0,
      kiadas: t.irany === "KIADAS" ? t.osszeg : 0,
      kod: tetelKodSzimbolum(tabla, t, szamlak),
      napEgyenleg: !kovetkezo || kovetkezo.datum !== t.datum ? futo : null,
      napElso: i === 0 || tetelek[i - 1].datum !== t.datum,
    };
  });
  return ki;
}

interface KonyvOpt {
  mod: "kassza" | "naplo";
  gyulekezet: string;
  cimRo: string;
  cimHu: string;
  /** A fejléc második sora (HTML, a hívó escape-eli). */
  alcimHtml: string;
  sorok: KonyvSor[];
  nyitoEgyenleg: number;
  nyitoCimke: string;
  maxSor: number;
  /** Kassza: az összesen sor felirata; napló: a hónap / időszak összesen felirata. */
  osszCimke: string;
  zaroCimke: string;
  elozoLapCimke: string;
  atvitelCimke: string;
  lapCimke?: string;
  pgKezdet?: number;
}

function konyvLapok(opt: KonyvOpt): string {
  const naplo = opt.mod === "naplo";
  const { sorok } = opt;
  // lapon: 1 áthozat sor + sorok + (utolsó lapon 2-3 záró sor); legfeljebb ennyi tételsor, hosszú szövegnél kevesebb
  const maxTetel = Math.max(1, opt.maxSor - (naplo ? 4 : 3));
  const labelCols = naplo ? 5 : 4;
  const farok = naplo ? `<td></td><td></td>` : `<td></td>`;
  const fej = naplo
    ? `<tr><th>Nr.crt.<br/>S.sz.</th><th>Data<br/>Dátum</th><th>Nr. act<br/>Iratszám</th><th>Act<br/>Irat</th><th>Explicaţia<br/>Magyarázat</th><th>Încasări<br/>Bevételek</th><th>Plăţi<br/>Kiadások</th><th>Sold zi<br/>Napi egyenleg</th><th>Simbol cont<br/>Költségv. sz.</th></tr>`
    : `<tr><th>Nr.crt.<br/>S.sz.</th><th>Nr. act<br/>Iratszám</th><th>Act<br/>Irat</th><th>Explicaţia<br/>Magyarázat</th><th>Încasări<br/>Bevételek</th><th>Plăţi<br/>Kiadások</th><th>Simbol cont<br/>Költségv. sz.</th></tr>`;
  const sorHtml = (s: KonyvSor, n: number) =>
    naplo
      ? `<tr data-sor><td class="c">${n}</td><td class="c">${s.napElso ? datumHu(s.datum) : ""}</td><td>${esc(s.iratszam)}</td><td>${esc(s.irat)}</td><td>${esc(s.szoveg)}</td><td class="r">${p(s.bevetel)}</td><td class="r">${p(s.kiadas)}</td><td class="r">${s.napEgyenleg === null ? "" : pNulla(s.napEgyenleg)}</td><td class="c">${esc(s.kod)}</td></tr>`
      : `<tr data-sor><td class="c">${n}</td><td>${esc(s.iratszam)}</td><td>${esc(s.irat)}</td><td>${esc(s.szoveg)}</td><td class="r">${p(s.bevetel)}</td><td class="r">${p(s.kiadas)}</td><td class="c">${esc(s.kod)}</td></tr>`;
  const oldal = (pg: number, tbody: string) => `<div class="oldal">
      <div class="fej"><span>(unitate - egység): <strong>${esc(opt.gyulekezet)}</strong></span><span>${opt.lapCimke ?? ""}pg. ${pg}</span></div>
      <h1>${opt.cimRo}</h1><h2>${opt.cimHu}</h2>
      <div style="text-align:center;margin:0 0 6px"><strong>${opt.alcimHtml}</strong></div>
      <table class="fix">${naplo ? oszlopok(4, 7.5, 8, 9, 38.5, 8.5, 8.5, 9, 7) : oszlopok(5, 10, 11, 40, 12, 12, 10)}<thead>${fej}</thead><tbody>${tbody}</tbody></table>
      <div class="alairas"><div data-alair="keszito">Intocmit - Készítette</div><div>Verificat - Ellenőrízte</div></div>
    </div>`;
  // a próbalapon az áthozat és a záró sorok helye: a leghosszabb lábrész (napló: 3 sor, kasszakönyv: 2 sor)
  const keretSor = (cimke: string) => `<tr class="ossz"><td colspan="${labelCols}">${cimke}</td><td class="r">${pNulla(opt.nyitoEgyenleg)}</td><td class="r">${pNulla(opt.nyitoEgyenleg)}</td>${farok}</tr>`;
  const probaKeret = [opt.elozoLapCimke, opt.osszCimke, opt.zaroCimke, ...(naplo ? ["TOTAL PAGINA / Oldal összesen"] : [])].map(keretSor).join("");
  const lapok = lapokraOszt(sorok, oldal(1, probaKeret + sorok.map((s, i) => sorHtml(s, i + 1)).join("")), naplo ? TERULET_FEKVO : TERULET_ALLO, maxTetel);
  // Kasszakönyv: a göngyölt bevételben az előző napi egyenleg is benne van (Kasszakonyv!E = SUM(E8:...)).
  const alap = naplo ? 0 : opt.nyitoEgyenleg;
  let futoB = alap;
  let futoK = 0;
  let sorszam = 0;
  let html = "";
  lapok.forEach((lap, i) => {
    const utolso = i === lapok.length - 1;
    const egyenleg = (b: number, k: number) => kerek((naplo ? opt.nyitoEgyenleg : 0) + b - k);
    const elso =
      i === 0
        ? `<tr class="fo"><td colspan="${labelCols}">${opt.nyitoCimke}</td><td class="r" colspan="2">${pNulla(opt.nyitoEgyenleg)}</td>${farok}</tr>`
        : naplo
          ? `<tr class="fo"><td colspan="${labelCols}">${opt.elozoLapCimke}</td><td class="r" colspan="2">${pNulla(egyenleg(futoB, futoK))}</td>${farok}</tr>`
          : `<tr class="fo"><td colspan="${labelCols}">${opt.elozoLapCimke}</td><td class="r">${pNulla(futoB)}</td><td class="r">${pNulla(futoK)}</td>${farok}</tr>`;
    let sorokHtml = "";
    let lapB = 0;
    let lapK = 0;
    for (const s of lap) {
      sorszam++;
      futoB = kerek(futoB + s.bevetel);
      futoK = kerek(futoK + s.kiadas);
      lapB = kerek(lapB + s.bevetel);
      lapK = kerek(lapK + s.kiadas);
      sorokHtml += sorHtml(s, sorszam);
    }
    let lab: string;
    if (naplo) {
      lab = `<tr class="ossz"><td colspan="${labelCols}">TOTAL PAGINA / Oldal összesen</td><td class="r">${pNulla(lapB)}</td><td class="r">${pNulla(lapK)}</td>${farok}</tr>`;
      if (utolso) {
        lab += `<tr class="ossz"><td colspan="${labelCols}">${opt.osszCimke}</td><td class="r">${pNulla(futoB)}</td><td class="r">${pNulla(futoK)}</td>${farok}</tr>
                <tr class="ossz"><td colspan="${labelCols}">${opt.zaroCimke}</td><td class="r" colspan="2">${pNulla(egyenleg(futoB, futoK))}</td>${farok}</tr>`;
      }
    } else if (utolso) {
      lab = `<tr class="ossz"><td colspan="${labelCols}">${opt.osszCimke}</td><td class="r">${pNulla(futoB)}</td><td class="r">${pNulla(futoK)}</td>${farok}</tr>
             <tr class="ossz"><td colspan="${labelCols}">${opt.zaroCimke}</td><td class="r" colspan="2">${pNulla(egyenleg(futoB, futoK))}</td>${farok}</tr>`;
    } else {
      lab = `<tr class="ossz"><td colspan="${labelCols}">${opt.atvitelCimke}</td><td class="r">${pNulla(futoB)}</td><td class="r">${pNulla(futoK)}</td>${farok}</tr>`;
    }
    html += oldal((opt.pgKezdet ?? 0) + i + 1, elso + sorokHtml + lab);
  });
  return html;
}

/** Napi kasszakönyv: a kiválasztott nap tételei, az előző napi egyenleggel. */
export function kasszakonyvNap(gyulekezetNev: string, kassza: Szamla, tetelek: Tetel[], szamlak: Szamla[], tabla: Tabla, nap: string) {
  const mind = szamlaTetelei(tetelek, kassza.id);
  const elozo = kerek(kassza.kezdoEgyenleg + mind.filter((t) => t.datum < nap).reduce((s, t) => s + elojeles(t), 0));
  const aznapi = mind.filter((t) => t.datum === nap);
  nyomtat(
    `Kasszakönyv ${nap}`,
    konyvLapok({
      mod: "kassza",
      cimRo: "REGISTRU DE CASĂ",
      cimHu: "KASSZAKÖNYV",
      gyulekezet: gyulekezetNev,
      alcimHtml: `${datumPont(nap)} <span class="kicsi">A/L/Z/ - É/H/N</span>`,
      sorok: konyvSorok(aznapi, szamlak, tabla, true, elozo),
      nyitoEgyenleg: elozo,
      nyitoCimke: "Sold ziua precedentă - Előző napi egyenleg: ",
      elozoLapCimke: "Report din pagina precedentă  - Áthozat az előző lapról: ",
      osszCimke: "Total - Összesen:",
      zaroCimke: "Sold zi - Napi egyenleg -  ",
      atvitelCimke: "De reportat pagina - Átvitel:",
      maxSor: 30,
    }),
  );
}

/** Számlánkénti napló egy hónapra vagy az egész évre (kasszához és bankszámlához is). */
export function szamlaNaplo(gyulekezetNev: string, szamla: Szamla, tetelek: Tetel[], szamlak: Szamla[], tabla: Tabla, ev: number, honap: number | null) {
  const mind = szamlaTetelei(tetelek, szamla.id);
  const tol = honap === null ? `${ev}-01-01` : `${ev}-${String(honap).padStart(2, "0")}-01`;
  const ig = honap === null ? `${ev}-12-31` : `${ev}-${String(honap).padStart(2, "0")}-31`;
  const elozo = kerek(szamla.kezdoEgyenleg + mind.filter((t) => t.datum < tol).reduce((s, t) => s + elojeles(t), 0));
  const idoszak = mind.filter((t) => t.datum >= tol && t.datum <= ig);
  const bank = szamla.tipus === "BANK";
  nyomtat(
    `${bank ? "Banki napló" : "Kassza napló"} ${ev}${honap ? `-${honap}` : ""}`,
    konyvLapok({
      mod: "naplo",
      cimRo: "REGISTRU CASĂ/BANCĂ",
      cimHu: bank ? "BANKNAPLÓ" : "KASSZANAPLÓ",
      gyulekezet: gyulekezetNev,
      alcimHtml: `${esc(szamlaCim(szamla))} · ${honap === null ? "PERIOADA IANUARIE - DECEMBRIE" : `LUNA ${RO_HONAPOK[honap - 1]}`} Anul: ${ev}`,
      sorok: konyvSorok(idoszak, szamlak, tabla, false, elozo),
      nyitoEgyenleg: elozo,
      nyitoCimke: honap === null ? "Sold anul precedent: " : "Sold luna precedentă: ",
      elozoLapCimke: "Sold pagina precedentă: ",
      osszCimke: honap === null ? "TOTAL" : "TOTAL LUNA",
      zaroCimke: "Sold final / Záró egyenleg: ",
      atvitelCimke: "TOTAL PAGINA",
      maxSor: 40,
    }),
    true,
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Főkönyv (Registrul-jurnal de încasări şi plăţi) - havonta, készpénz és bank külön oszlopban
// ---------------------------------------------------------------------------------------------------------------------

export function foKonyv(gyulekezetNev: string, szamlak: Szamla[], tetelek: Tetel[], tabla: Tabla, ev: number, honap: number) {
  const tol = `${ev}-${String(honap).padStart(2, "0")}-01`;
  const ig = `${ev}-${String(honap).padStart(2, "0")}-31`;
  const kassza = new Set(szamlak.filter((s) => s.tipus === "KASSZA").map((s) => s.id));
  const nyito = (tipus: "KASSZA" | "BANK", elott: string) =>
    kerek(
      szamlak.filter((s) => s.tipus === tipus).reduce((o, s) => o + s.kezdoEgyenleg, 0) +
        tetelek.filter((t) => t.datum < elott && (tipus === "KASSZA") === kassza.has(t.szamlaId)).reduce((o, t) => o + elojeles(t), 0),
    );
  // Az azonos napi tételek a számlabetű szerint (a kassza, K az első), majd a felvitel sorrendjében követik egymást.
  const rang = (id: string) => {
    const k = szKod(szamlak, id);
    return k === "K" ? "" : k;
  };
  const hohoz = tetelek
    .filter((t) => t.datum >= tol && t.datum <= ig)
    .sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : rang(a.szamlaId).localeCompare(rang(b.szamlaId)) || a.sor - b.sor));
  // Az átvezetés mindkét oldala szerepel (a kiadás az egyik, a bevétel a másik oszlopban), így az egyenlegek stimmelnek.
  // Mint a hivatalos Fo_konyv lapon: a "Report din luna precedentă" bevételi oszlopaiban az évi nyitóegyenleg is benne van,
  // ezért a "Total rulaj" tartalmazza, és a záró egyenleg egyszerűen bevétel − kiadás (6−8, 7−9).
  const nyitoOsszeg = (tipus: "KASSZA" | "BANK") => kerek(szamlak.filter((s) => s.tipus === tipus).reduce((o, s) => o + s.kezdoEgyenleg, 0));
  const elozoHavi = { k: nyitoOsszeg("KASSZA"), b: nyitoOsszeg("BANK"), ki: 0, kb: 0 };
  for (const t of tetelek.filter((x) => x.datum < tol)) {
    const k = kassza.has(t.szamlaId);
    if (t.irany === "BEVETEL") k ? (elozoHavi.k += t.osszeg) : (elozoHavi.b += t.osszeg);
    else k ? (elozoHavi.ki += t.osszeg) : (elozoHavi.kb += t.osszeg);
  }
  for (const kulcs of ["k", "b", "ki", "kb"] as const) elozoHavi[kulcs] = kerek(elozoHavi[kulcs]);
  const fut = { ...elozoHavi };
  let sorszam = 0;
  let html = "";
  const nk = nyito("KASSZA", tol);
  const nb = nyito("BANK", tol);
  const sorHtml = (t: Tetel, n: number) => {
    const k = kassza.has(t.szamlaId);
    return `<tr data-sor><td class="c">${n}</td><td class="c">${datumHu(t.datum)}</td><td>${esc(t.iratTipus)}</td><td>${esc(t.iratszam)}</td><td class="c">${esc(szKod(szamlak, t.szamlaId))}</td><td>${esc(tetelSzoveg(t, szamlak, tabla, false))}</td>
        <td class="r">${t.irany === "BEVETEL" && k ? penz(t.osszeg) : ""}</td><td class="r">${t.irany === "BEVETEL" && !k ? penz(t.osszeg) : ""}</td>
        <td class="r">${t.irany === "KIADAS" && k ? penz(t.osszeg) : ""}</td><td class="r">${t.irany === "KIADAS" && !k ? penz(t.osszeg) : ""}</td><td class="c">${esc(tetelKodSzimbolum(tabla, t, szamlak))}</td></tr>`;
  };
  const oldal = (pg: number, tbody: string) => `<div class="oldal">
      <div class="fej"><span>(unitate - egység): <strong>${esc(gyulekezetNev)}</strong></span><span>${ev}. ${HONAPOK[honap - 1]} · pg. ${pg}</span></div>
      <h1>REGISTRUL-JURNAL DE ÎNCASĂRI ŞI PLĂŢI</h1><h2>ÖSSZESÍTETT NAPLÓKÖNYV (FŐKÖNYV)</h2>
      <table class="fix">${oszlopok(4, 7.5, 8, 7, 4, 30.5, 8, 8, 8, 8, 7)}<thead>
        <tr><th rowspan="2">Nr.crt.<br/>S.sz.</th><th rowspan="2">Data înreg.<br/>Dátum</th><th colspan="2">Document / Irat</th><th rowspan="2">Cont<br/>Számla</th><th rowspan="2">Explicaţii<br/>Magyarázat</th><th colspan="2">Încasări / Bevételek</th><th colspan="2">Plăţi / Kiadások</th><th rowspan="2">Simb. cont<br/>Költségv. sz.</th></tr>
        <tr><th>Fel / Fajta</th><th>Număr / Szám</th><th>Numerar<br/>Készpénz</th><th>Bancă<br/>Bank</th><th>Numerar<br/>Készpénz</th><th>Bancă<br/>Bank</th></tr>
      </thead><tbody>${tbody}</tbody></table>
      <div class="alairas"><div data-alair="lelkesz" data-pecset>Conducătorul unității</div><div data-alair="keszito">Intocmit</div><div>Verificat</div></div>
      <div class="kicsi" style="text-align:right">14-1-1/b</div>
    </div>`;
  // a próbalapon az áthozat sor és a négy záró sor helye
  const probaKeret = [`Report din luna precedentă: (egyenleg: készpénz ${pNulla(nk)}, bank ${pNulla(nb)})`, "Total luna / Hónap összesen", "Total rulaj / Forgalom összesen (jan. 1-től)", "Sold numerar(6-8) / Sold bancă (7-9) – Záró egyenleg: készpénz | bank", "Sold total (6+7) / Összes egyenleg"]
    .map((c) => `<tr class="ossz"><td colspan="6">${c}</td><td class="r">${pNulla(nk)}</td><td class="r">${pNulla(nb)}</td><td class="r">${pNulla(nk)}</td><td class="r">${pNulla(nb)}</td><td></td></tr>`)
    .join("");
  const lapok = lapokraOszt(hohoz, oldal(1, probaKeret + hohoz.map((t, i) => sorHtml(t, i + 1)).join("")), TERULET_FEKVO, 40 - 5);
  lapok.forEach((lap, i) => {
    const utolso = i === lapok.length - 1;
    const kezdet = { ...fut };
    let sorokHtml = "";
    for (const t of lap) {
      sorszam++;
      const o = kulcsOszlop(t, kassza.has(t.szamlaId));
      fut[o] = kerek(fut[o] + t.osszeg);
      sorokHtml += sorHtml(t, sorszam);
    }
    const negy = (v: { k: number; b: number; ki: number; kb: number }) =>
      `<td class="r">${pNulla(v.k)}</td><td class="r">${pNulla(v.b)}</td><td class="r">${pNulla(v.ki)}</td><td class="r">${pNulla(v.kb)}</td>`;
    let lab: string;
    if (utolso) {
      const zk = kerek(fut.k - fut.ki);
      const zb = kerek(fut.b - fut.kb);
      const honapi = { k: kerek(fut.k - elozoHavi.k), b: kerek(fut.b - elozoHavi.b), ki: kerek(fut.ki - elozoHavi.ki), kb: kerek(fut.kb - elozoHavi.kb) };
      lab = `<tr class="ossz"><td colspan="6">Total luna / Hónap összesen</td>${negy(honapi)}<td></td></tr>
        <tr class="ossz"><td colspan="6">Total rulaj / Forgalom összesen (jan. 1-től)</td>${negy(fut)}<td></td></tr>
        <tr class="ossz"><td colspan="6">Sold numerar(6-8) / Sold bancă (7-9) – Záró egyenleg: készpénz | bank</td><td class="r" colspan="2">${pNulla(zk)}</td><td class="r" colspan="2">${pNulla(zb)}</td><td></td></tr>
        <tr class="ossz"><td colspan="6">Sold total (6+7) / Összes egyenleg</td><td class="r" colspan="4">${pNulla(kerek(zk + zb))}</td><td></td></tr>`;
    } else {
      lab = `<tr class="ossz"><td colspan="6">De reportat pagina: / Átvitel</td>${negy(fut)}<td></td></tr>`;
    }
    const elso =
      i === 0
        ? `<tr class="fo"><td colspan="6">Report din luna precedentă: <span class="kicsi">(egyenleg: készpénz ${pNulla(nk)}, bank ${pNulla(nb)})</span></td>${negy(kezdet)}<td></td></tr>`
        : `<tr class="fo"><td colspan="6">Report pagina precedentă: </td>${negy(kezdet)}<td></td></tr>`;
    html += oldal(i + 1, elso + sorokHtml + lab);
  });
  nyomtat(`Főkönyv ${ev}-${honap}`, html, true);
}

function kulcsOszlop(t: Tetel, kassza: boolean): "k" | "b" | "ki" | "kb" {
  return t.irany === "BEVETEL" ? (kassza ? "k" : "b") : kassza ? "ki" : "kb";
}

// ---------------------------------------------------------------------------------------------------------------------
// Csoportnapló: egy költségvetési tétel (vagy szövegszűrő) összes tétele az évben
// ---------------------------------------------------------------------------------------------------------------------

/** A szerver /csoportnaplo válaszának egy sora. */
export interface CsoportSor {
  id: string;
  datum: string;
  szamla: string;
  irat: string;
  iratszam: string;
  nev: string;
  megjegyzes: string;
  ro: string;
  irany: "BEVETEL" | "KIADAS";
  osszeg: number;
  tetelKod: string | null;
  atvezetes: boolean;
}

const CSOPORT_SOR = 50;

export function csoportNaploNyomtat(o: { gyulekezetNev: string; ev: number; tetel: string; szuro: string; sorok: CsoportSor[]; tabla: Tabla }) {
  const { tetel, szuro, sorok, tabla } = o;
  const nev = tetel ? tetelNev(tabla, tetel) : null;
  const kod = tetel ? tetel : "";
  const vegyes = !tetel;
  const cim = nev ? `${esc(nev.hu)}${nev.ro ? `<br/><span class="kicsi">${esc(nev.ro)}</span>` : ""}` : "Bármelyik költségvetési tétel szűrése";
  const oszlopSzam = vegyes ? 9 : 8;
  let futoB = 0;
  let futoK = 0;
  let sorszam = 0;
  let html = "";
  const adatSor = (t: CsoportSor, n: number) => {
    const osszegCella = vegyes
      ? `<td class="r">${t.irany === "BEVETEL" ? pNulla(t.osszeg) : ""}</td><td class="r">${t.irany === "KIADAS" ? pNulla(t.osszeg) : ""}</td>`
      : `<td class="r">${pNulla(t.osszeg)}</td>`;
    return `<tr data-sor><td class="c">${n}</td><td class="c">${datumHu(t.datum)}</td><td>${esc(t.irat)}</td><td class="c">${esc(t.szamla)}</td><td>${esc(t.iratszam)}</td><td>${esc(osszefuz(t.nev, t.megjegyzes))}</td><td>${esc(t.ro)}</td>${vegyes ? `<td class="c">${esc(t.tetelKod)}</td>` : ""}${osszegCella}</tr>`;
  };
  const oldal = (pg: number, tbody: string) => `<div class="oldal">
      <div class="fej"><span><strong>${esc(o.gyulekezetNev)}</strong> · ${o.ev}. év</span><span>pg. ${pg}</span></div>
      <h1>CSOPORTNAPLÓ</h1>
      <h2>Költségvetési tétel száma: <strong>${esc(kod)}</strong><br/>${cim}${szuro.trim() ? `<br/><span class="kicsi">Szűrő: „${esc(szuro.trim())}"</span>` : ""}</h2>
      <table class="fix">${vegyes ? oszlopok(4.5, 10.5, 10, 4.5, 8, 21, 17, 6.5, 9, 9) : oszlopok(5, 11, 11, 5, 10, 26, 21, 11)}<thead><tr><th>Sz.</th><th>Dátum</th><th>Irat</th><th>Cont</th><th>Szám</th><th>Név</th><th>Magyarázat</th>${vegyes ? "<th>Tétel</th>" : ""}${vegyes ? "<th>Bevétel</th><th>Kiadás</th>" : "<th>Összeg (lej)</th>"}</tr></thead>
      <tbody>${tbody}</tbody></table>
      <div class="alairas"><div data-alair="keszito">Készítette</div><div>Ellenőrízte</div></div>
    </div>`;
  const ossz = (b: number, k: number) => (vegyes ? `<td class="r">${pNulla(b)}</td><td class="r">${pNulla(k)}</td>` : `<td class="r">${pNulla(kerek(b + k))}</td>`);
  const probaKeret = ["Áthozat az előző lapról: ", "Átvitel a következő lapra: "].map((c) => `<tr class="ossz"><td colspan="${vegyes ? 8 : 7}">${c}</td>${ossz(0, 0)}</tr>`).join("");
  const lapok = lapokraOszt(sorok, oldal(1, probaKeret + sorok.map((t, i) => adatSor(t, i + 1)).join("")), TERULET_ALLO, CSOPORT_SOR);
  lapok.forEach((lap, i) => {
    const utolso = i === lapok.length - 1;
    const kezdetB = futoB;
    const kezdetK = futoK;
    const sorHtml = lap
      .map((t) => {
        sorszam++;
        if (t.irany === "BEVETEL") futoB = kerek(futoB + t.osszeg);
        else futoK = kerek(futoK + t.osszeg);
        return adatSor(t, sorszam);
      })
      .join("");
    const elozo = i === 0 ? "" : `<tr class="fo"><td colspan="${vegyes ? 8 : 7}">Áthozat az előző lapról: </td>${ossz(kezdetB, kezdetK)}</tr>`;
    const lab = utolso
      ? `<tr class="ossz"><td colspan="${vegyes ? 8 : 7}">Összesen: </td>${ossz(futoB, futoK)}</tr>`
      : `<tr class="ossz"><td colspan="${vegyes ? 8 : 7}">Átvitel a következő lapra: </td>${ossz(futoB, futoK)}</tr>`;
    html += oldal(i + 1, `${elozo}${sorHtml || `<tr><td colspan="${oszlopSzam}" class="c">Ezen a költségvetési tételen nem történt bevétel vagy kiadás.</td></tr>`}${sorHtml ? lab : ""}`);
  });
  nyomtat(`Csoportnapló ${o.ev}${tetel ? ` ${tetel}` : ""}`, html);
}

// ---------------------------------------------------------------------------------------------------------------------
// Költségvetés és számadás: hivatalos fejléc és lábléc
// ---------------------------------------------------------------------------------------------------------------------

export interface Jovahagyas {
  gyulesDatuma: string | null;
  hatarozatSzam: string | null;
  iktatoszam: string | null;
  emeiIktatoszam: string | null;
}

export interface SzamadasAdat {
  ev: number;
  tol: string;
  ig: string;
  sorok: Record<string, { vegrehajtas: number; prevederi: number; verziok: number[]; elteres: number }>;
  jovahagyas: Jovahagyas | null;
  /** A számadási egyenleg és a pénztári egyenleg különbsége: nem nulla esetén a nyomtatvány „Figyelem, hibás számadás!" jelzést kap. */
  egyenlegKulonbseg?: number;
}

const VONAL = "________________";

/** A hivatalos fejléc: kerület, egyházmegye (esperes aláírása), egyházközség, iktatószámok, cím (HU/RO), pénznem és verziójelzés. */
function hivatalosFejlec(f: Fejlec | null, gyulekezetNev: string, jov: Jovahagyas | null, cimHu: string, cimRo: string, hibas: boolean): string {
  const kerulet = f?.kerulet ?? "ERDÉLYI REFORMÁTUS EGYHÁZKERÜLET";
  const egyhazmegye = `${(f?.egyhazmegyeRovid ?? "").toUpperCase() || VONAL} REFORMÁTUS EGYHÁZMEGYE`;
  const egyhaz = f ? `${f.gyulekezetRovid.toUpperCase()} REFORMÁTUS EGYHÁZKÖZSÉG` : gyulekezetNev.toUpperCase();
  return `<div class="hfej">
      <div><div>${esc(kerulet)}</div><div>${esc(egyhazmegye)}</div><div style="font-weight:normal">Egyházmegyei iktatószám: ${esc(jov?.emeiIktatoszam) || VONAL}</div><div style="font-weight:normal">Esperes aláírása: _________________</div></div>
      <div class="jobb"><div>${esc(egyhaz)}</div><div style="font-weight:normal">Egyházközségi iktatószám: ${esc(jov?.iktatoszam) || VONAL}</div></div>
    </div>
    ${hibas ? `<div class="hiba">Figyelem, hibás számadás!</div>` : ""}
    <h1>${esc(cimHu)}</h1><h2>${esc(cimRo)}</h2>
    <div class="fej" style="font-size:10px"><span>Kitöltendő lejben / Se completează in lei</span><span>v 7.5b</span></div>`;
}

function alairasRendszer(f: Fejlec | null): { lelkesz: string; gondnok: string; gondnokSzerep: string } {
  return { lelkesz: f?.lelkeszNev ?? "", gondnok: f?.gondnokNev ?? "", gondnokSzerep: f?.fogondnok ? "Főgondnok" : "Gondnok" };
}

/** Aláírástábla (Conducatorii unitatii / Egyházközség képviselői, P.H.) és a számvevő aláírása. */
function alairasTabla(f: Fejlec | null): string {
  const a = alairasRendszer(f);
  return `<div class="alairo">
      <div class="oszlop"><div>Conducatorii unitatii,<br/>Egyházközség képviselői,</div><div class="vonal" data-alair="lelkesz" data-nev="${esc(a.lelkesz)}">${esc(a.lelkesz)} ______________________<br/>Lelkipásztor / Aláírása</div><div style="margin-top:10px; width:14mm" data-pecset>P.H.</div></div>
      <div class="oszlop"><div>&nbsp;<br/>&nbsp;</div><div class="vonal">${esc(a.gondnok)} ______________________<br/>${a.gondnokSzerep} / Aláírása</div></div>
      <div class="oszlop"><div>&nbsp;<br/>&nbsp;</div><div class="vonal">______________________<br/>Verificat - Ellenőrízte: Számvevő aláírása</div></div>
    </div>`;
}

const tablaSorHtml = (tabla: Tabla, mezok: (sor: number) => string[] | null): string =>
  tabla.sorok
    .map((s) => {
      const cellak = mezok(s.sor);
      if (!cellak) return "";
      const fo = s.tipus !== "tetel" && s.tipus !== "kezi";
      return `<tr class="${fo ? "fo" : ""}"><td class="c">${s.sor}</td><td class="c">${s.kod === "x" ? "" : esc(s.kod)}</td><td>${esc(s.hu)}${s.ro ? `<br/><span class="kicsi">${esc(s.ro)}</span>` : ""}</td>${cellak.map((c) => `<td class="r">${c}</td>`).join("")}</tr>`;
    })
    .join("");

/** Jelzi, hibás-e a számadás (a számadási és a pénztári egyenleg eltér: az Excel B84/B85 jelzése). */
export const hibasSzamadas = (sz: Pick<SzamadasAdat, "egyenlegKulonbseg">) => Math.abs(sz.egyenlegKulonbseg ?? 0) > 0.004;

export function szamadasNyomtat(gyulekezetNev: string, tabla: Tabla, sz: SzamadasAdat, kezi: Record<string, number>, fejlec: Fejlec | null = null) {
  const reszleges = sz.tol !== `${sz.ev}-01-01` || sz.ig !== `${sz.ev}-12-31`;
  const hibas = hibasSzamadas(sz);
  if (reszleges) return reszSzamadasNyomtat(gyulekezetNev, tabla, sz, kezi, fejlec, hibas);
  const sorokHtml = tablaSorHtml(tabla, (sor) => {
    const s = sz.sorok[sor];
    if (!s) return null;
    const tipus = tabla.sorok.find((x) => x.sor === sor)!.tipus;
    if (tipus === "kezi") return ["", p(kezi[String(sor)] ?? 0)];
    const nincsKv = sor <= 3 || sor === 100 || sor === 101 || tipus === "szamla" || sor >= 113;
    return [nincsKv ? "" : p(s.prevederi), p(s.vegrehajtas), nincsKv ? "" : p(s.elteres)];
  });
  const a = alairasRendszer(fejlec);
  const j = sz.jovahagyas;
  const jovSor = `<p class="nyilatkozat">Tárgyalta és jóváhagyta a presbitérium a <strong>${j?.gyulesDatuma ? datumHu(j.gyulesDatuma) : "____________"}</strong> tartott gyűlésén <strong>${esc(j?.hatarozatSzam) || "______"}</strong> szám alatt.</p>`;
  nyomtat(
    `Számadás ${sz.ev}`,
    `<div class="oldal">${hivatalosFejlec(fejlec, gyulekezetNev, j, `SZÁMADÁS A ${sz.ev}. ÉVRE`, `EXECUTIA BUGETARA PE ANUL ${sz.ev}`, hibas)}
      <table><thead><tr><th>Nr.<br/>Sor</th><th>Cap.<br/>Fejezet</th><th>Denumire – Megnevezés</th><th>Prevederi<br/>Költségvetés</th><th>Executie<br/>Számadás</th><th>Követés</th></tr></thead>
      <tbody>${sorokHtml}</tbody></table>
      <p class="nyilatkozat">Alulírott lelkipásztor és ${a.gondnokSzerep.toLowerCase()} felelősségünk tudatában nyilatkozzuk, hogy a számadás adatai valósak és a számadás az egyházi rendelkezések szerint készült el.</p>
      ${jovSor}
      ${alairasTabla(fejlec)}
    </div>`,
  );
}

/** Résszámadás (a hivatalos Resz_szamadas lap): csak a végrehajtás, a 115. sorig (tartozások nélkül). */
function reszSzamadasNyomtat(gyulekezetNev: string, tabla: Tabla, sz: SzamadasAdat, kezi: Record<string, number>, fejlec: Fejlec | null, hibas: boolean) {
  const [, h1, n1] = sz.tol.split("-").map(Number);
  const [, h2, n2] = sz.ig.split("-").map(Number);
  const cim = `${hibas ? "Hibás " : ""}Számadás ${sz.ev}. ${HONAP_ROVID[h1 - 1]} ${n1}. - ${HONAP_ROVID[h2 - 1]} ${n2}. közötti időszakra`;
  const sorokHtml = tablaSorHtml(tabla, (sor) => {
    const s = sz.sorok[sor];
    if (!s || sor > 115) return null;
    const tipus = tabla.sorok.find((x) => x.sor === sor)!.tipus;
    if (tipus === "kezi") return [p(kezi[String(sor)] ?? 0)];
    return [p(s.vegrehajtas)];
  });
  nyomtat(
    `Résszámadás ${sz.ev}`,
    `<div class="oldal">
      <div class="fej"><span><strong>${esc(gyulekezetNev)}</strong></span><span>v 7.5b · Kitöltendő lejben / Se completează in lei</span></div>
      ${hibas ? `<div class="hiba">Figyelem, hibás számadás!</div>` : ""}
      <h1>${esc(cim)}</h1><h2>EXECUTIA BUGETARA PARTIALA</h2>
      <table><thead><tr><th>Nr.<br/>Sor</th><th>Cap.<br/>Fejezet</th><th>Denumire – Megnevezés</th><th>Executie<br/>Számadás</th></tr></thead>
      <tbody>${sorokHtml}</tbody></table>
      <div class="alairas"><div data-alair="keszito">Intocmit - Készítette</div><div>Verificat - Ellenőrízte</div></div>
    </div>`,
  );
  void fejlec;
}

export interface KoltsegvetesNyomtatOpt {
  gyulekezetNev: string;
  fejlec: Fejlec | null;
  tabla: Tabla;
  ev: number;
  verzio: number;
  jov: Jovahagyas | null;
  /** A kezdő költségvetés jóváhagyása (a módosításnál az „előző" költségvetésre hivatkozik). */
  elozoJov?: Jovahagyas | null;
  /** sorszám -> a verzió összege az adott sorban (a csoport- és összegsorokkal együtt); módosításnál a módosítás maga */
  ertekek: Record<number, number>;
  /** Módosításnál: az előző (végleges) költségvetés sorai */
  elozo?: Record<number, number>;
  /** Módosításnál: a végleges költségvetés sorai (előző + módosítás) */
  vegleges?: Record<number, number>;
}

export function koltsegvetesNyomtat(o: KoltsegvetesNyomtatOpt) {
  const { tabla, ev, verzio, jov } = o;
  const modositas = verzio > 0 && !!o.elozo && !!o.vegleges;
  const sorokHtml = tablaSorHtml(tabla, (sor) => {
    const tipus = tabla.sorok.find((x) => x.sor === sor)!.tipus;
    if (tipus === "kezi" || sor > 113) return null;
    if (modositas) return [p(o.elozo![sor] ?? 0), p(o.ertekek[sor] ?? 0), p(o.vegleges![sor] ?? 0)];
    return [p(o.ertekek[sor] ?? 0)];
  });
  const nev = verzio === 0 ? "Költségvetés" : `${verzio}. Költségvetés módosítás`;
  const cimHu = `${nev} a ${ev}. ÉVRE`.toUpperCase();
  const cimRo = verzio === 0 ? `BUGET DE  VENITURI SI CHELTUIELI PE ANUL ${ev}` : `MODIFICARE BUGET DE  VENITURI SI CHELTUIELI PE ANUL ${ev}`;
  const datum = (d: string | null | undefined) => (d ? `<strong>${datumHu(d)}</strong>` : "____________");
  const eJ = o.elozoJov ?? null;
  const mondat =
    verzio === 0
      ? `<p class="nyilatkozat">Tárgyalta és jóváhagyta a presbitérium a ${datum(jov?.gyulesDatuma)} tartott gyűlésén <strong>${esc(jov?.hatarozatSzam) || "______"}</strong> szám alatt.</p>`
      : `<p class="nyilatkozat">Jelen költségvetés-módosítás a ${datum(eJ?.gyulesDatuma)} tartott gyűlés, <strong>${esc(eJ?.hatarozatSzam) || "______"}</strong> szám alatt jóváhagyott költségvetést módosítja.</p>
         <p class="nyilatkozat">Tárgyalta és jóváhagyta a presbitérium a ${datum(jov?.gyulesDatuma)} tartott gyűlésén <strong>${esc(jov?.hatarozatSzam) || "______"}</strong> szám alatt.</p>`;
  const fejoszlop = modositas
    ? `<th>Prevederi<br/>Előző költségvetés</th><th>Modificare prevederi<br/>Költségvetés módosítás</th><th>Prevederi final<br/>Végleges költségvetés</th>`
    : `<th>${verzio === 0 ? "Prevederi<br/>Költségvetés" : "Módosítás (lej)"}</th>`;
  nyomtat(
    `${nev} ${ev}`,
    `<div class="oldal">${hivatalosFejlec(o.fejlec, o.gyulekezetNev, jov, cimHu, cimRo, false)}
      <table><thead><tr><th>Nr.<br/>Sor</th><th>Cap.<br/>Fejezet</th><th>Denumire – Megnevezés</th>${fejoszlop}</tr></thead>
      <tbody>${sorokHtml}</tbody></table>
      ${mondat}
      ${alairasTabla(o.fejlec)}
    </div>`,
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Extras de cont (a hivatalos „Extras de cont" egyeztető nyomtatvány)
// ---------------------------------------------------------------------------------------------------------------------

export function extrasDeCont(o: {
  gyulekezetNev: string;
  fejlec: Fejlec | null;
  szamla: Szamla;
  szamlak: Szamla[];
  tabla: Tabla;
  tetelek: Tetel[];
  tol: string;
  ig: string;
  irany: "BEVETEL" | "KIADAS" | "MIND";
}) {
  const { fejlec: f, szamla } = o;
  const sorok = szamlaTetelei(o.tetelek, szamla.id).filter((t) => t.datum >= o.tol && t.datum <= o.ig && (o.irany === "MIND" || t.irany === o.irany));
  const ossz = kerek(sorok.reduce((s, t) => s + t.osszeg, 0));
  const unit = f?.gyulekezetNevRo || f?.gyulekezetNev || o.gyulekezetNev;
  const sediul = [f?.postaiCim, f?.telepulesRo, f?.cimRo].filter(Boolean).join(", ");
  const sor = (cimke: string, ertek: string | null | undefined) => `<div class="adatsor"><span class="cimke">${cimke}</span><span class="ertek">${esc(ertek)}</span></div>`;
  const tablaSor = sorok
    .map((t) => `<tr><td>${esc(osszefuz([t.iratTipus, t.iratszam].filter(Boolean).join(" "), datumHu(t.datum)))}</td><td>${esc(tetelSzoveg(t, o.szamlak, o.tabla, false))}</td><td class="r">${pNulla(t.osszeg)}</td></tr>`)
    .join("");
  // csak a saját aláírásblokk kaphat pecsétet és aláírást; a másodikat az adós egység tölti ki
  const alairo = (sajat: boolean) => `<div class="alairas"><div${sajat ? ' data-alair="lelkesz" data-pecset' : ""}>Conducatorul unității,<br/>L.S.</div><div>Conducatorul compartimentului<br/>fincanciar contabil</div></div>`;
  nyomtat(
    `Extras de cont ${szamla.kod}`,
    `<div class="oldal">
      ${sor("Unitate", unit)}${sor("Cod fiscal", f?.codFiscal)}${sor("Sediul", sediul)}${sor("Județul", f?.megyeKod)}${sor("Cont", szamla.iban)}${sor("Banca", szamla.bankNev)}${sor("Nr inreg:", "")}${sor("Către", "")}
      <div class="pontsor">. . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .</div>
      <h1>EXTRAS DE CONT</h1>
      <p>Conform dispozițiilor în vigoare, vă inștiințăm, în evidențele noastre contabile, la data de <strong>${datumHu(o.ig)}</strong>, unitatea dvs figureaza cu următoare debite:</p>
      <table><thead><tr><th style="width:28%">Documentul<br/>(felul, numărul și data)</th><th>Explicații</th><th style="width:14%">Suma</th></tr></thead>
      <tbody>${tablaSor || `<tr class="ures"><td></td><td></td><td></td></tr>`}<tr class="ossz"><td colspan="2">Total</td><td class="r">${pNulla(ossz)}</td></tr></tbody></table>
      <p>În termen de 5 zile de la primire urmează să ne restituiți acest extras confirmat pentru suma acceptată, iar în cazul constatării de diferențe să ne anexați nota explicativă cuprinzând obiecțiile dvs.. Prezentul extras de cont ține loc de conciliera conform procedurii arbitrale, în caz de neconfirmare, nerestutituire considerăm că acceptați debitul.</p>
      ${alairo(true)}
      <div class="pontsor">. . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .</div>
      <p><strong>Unitate debitoare:</strong> . . . . . . . . . . . . . . . . . . . . . . .<br/>Nr inregistrare . . . . . . . din data de . . . . . . . .<br/>Către ${esc(unit)}</p>
      <p>Confirmăm prezentul extras de cont pentru suma de . . . . . . . . . . . . . . . . Lei, pentru achitarea căreia (se va completa după caz):<br/>
      a) am depus la (bancă, oficiul poștal, etc.) . . . . . . . . . . . . . cu documentul (ordin de plată, mandat, etc.) . . . . . . . . . . nr . . . . . . din data de . . . . . . . . . . . .<br/>
      b) urmează să efectuăm plata într-un termen de . . . . . . . . . . . . . . . .</p>
      <p>Obiecțiile noastre privind sumele din prezentu extras de cont sunt cuprinse în nota explicativă anexată.</p>
      ${alairo(false)}
    </div>`,
  );
}
