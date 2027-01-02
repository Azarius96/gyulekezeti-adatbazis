import { nyomtatDokumentum } from "../../lib/nyomtatas";
import {
  HONAP_ROVID, atvezetes, atvezetesRo, elojeles, kerek, szamlaTetelei, tetelKodSzimbolum, tetelNev,
  type Fejlec, type Szamla, type Tabla, type Tetel,
} from "./common";

/**
 * A könyvelés nyomtatványai a hivatalos EREK-csomag munkalapjai szerint (elrendezés, feliratok, oszlopok, sorok, összesítők,
 * aláírások, lapméret, sorok száma laponként):
 *   kiadási kísérőív     – Kimutatasok: "Kiadasi_kiseroiv"
 *   kasszakönyv (napi)   – Adatok: "Kasszakonyv"
 *   kassza- / banknapló  – Kimutatasok: "Naplo" (a havi kasszakönyv is ez, kasszára)
 *   főkönyv              – Kimutatasok: "Fo_konyv"
 *   csoportnapló         – Kimutatasok: "Csoportnaplo"
 *   résszámadás          – Kimutatasok: "Resz_szamadas"
 *   költségvetés         – Adatok: "Koltsegvetes"
 *   számadás             – Adatok: "Szamadas"
 *   extras de cont       – Nyomtatvanyok/extras de cont.pdf
 * Ahol az Excel csak a kitöltött sorokat keretezi (feltételes formázás), ott az üres sorok itt is keret nélküliek.
 */

export const esc = (s: string | null | undefined) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Az Excel „#,##0.00" formátuma: az ezres tagolás a négyjegyű számoknál is megjelenik. */
const pNulla = (v: number) => v.toLocaleString("hu-HU", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });
const p = (v: number) => (v === 0 ? "" : pNulla(v));
const RO_HONAPOK = ["IANUARIE", "FEBRUARIE", "MARTIE", "APRILIE", "MAI", "IUNIE", "IULIE", "AUGUST", "SEPTEMBRIE", "OCTOMBRIE", "NOIEMBRIE", "DECEMBRIE"];
/** ISO dátumból „ÉÉÉÉ.HH.NN." (a hivatalos lapok dátumformája). */
const datumPont = (iso: string) => `${iso.replace(/-/g, ".")}.`;
/** Mint az Excel TRIM(a & " " & b & " " & c): a nem üres részek szóközzel. */
const szoveg = (...r: (string | null | undefined)[]) => r.map((x) => (x ?? "").trim()).filter(Boolean).join(" ");

const EGYHAZKOZSEG = /\s+(Református\s+|Ref\.\s*)?Egyházközség\s*$/i;
/** A gyülekezet neve a „Református Egyházközség" utótag nélkül (az Excel Koltsegvetes!B79 cellája). */
const rovidNev = (nev: string) => nev.replace(EGYHAZKOZSEG, "").trim();
/** „X Ref. Egyházközség" (a hivatalos lapok fejléce); ha a név nem „… Egyházközség" alakú, változatlan. */
const egyhazNev = (nev: string) => (EGYHAZKOZSEG.test(nev) ? `${rovidNev(nev)} Ref. Egyházközség` : nev);

const CSS = `
  .lap { font: 10pt/1.2 Arial, Helvetica, sans-serif; }
  .oldal { display: flow-root; page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  .oldal.teljes { display: flex; flex-direction: column; }
  table { width: 100%; border-collapse: collapse; }
  table.fix { table-layout: fixed; }
  th, td { border: 1px solid #000; padding: 0.3mm 1mm; vertical-align: top; overflow-wrap: anywhere; }
  th { font-weight: normal; text-align: center; vertical-align: middle; }
  /* a tételsorok halvány kerete (az Excel feltételes formázása) */
  table.halvany td { border-color: #bfbfbf; }
  td.r { text-align: right; white-space: nowrap; overflow-wrap: normal; }
  td.c { text-align: center; }
  td.d { white-space: nowrap; overflow-wrap: normal; }
  .b { font-weight: bold; }
  .kicsi { font-size: 8pt; }
  .lab { margin-top: auto; padding-top: 2mm; }
  .lab-sor { display: flex; justify-content: space-between; align-items: flex-end; gap: 10mm; }
  .lab-sor > span { display: inline-block; min-width: 40mm; }
  .lab-sor > span:last-child { text-align: right; }
  .pg { text-align: right; font-weight: bold; margin-bottom: 3mm; }
  .nyilatkozat { margin: 3mm 0; }
`;

/** Egy nyomtatvány lapja: tájolás és margók mm-ben (fent, jobbra, lent, balra), az Excel oldalbeállítása szerint. */
interface Lapmeret { fekvo: boolean; margo: [number, number, number, number] }
const oldalCss = (l: Lapmeret) => `size: A4 ${l.fekvo ? "landscape" : "portrait"}; margin: ${l.margo.map((m) => `${m}mm`).join(" ")};`;
const szelessegMm = (l: Lapmeret) => (l.fekvo ? 297 : 210) - l.margo[1] - l.margo[3];
const magassagMm = (l: Lapmeret) => (l.fekvo ? 210 : 297) - l.margo[0] - l.margo[2];
/** A nyomtatási terület képpontban (96 dpi), kis tartalékkal - a lapozás méréséhez. */
const terulet = (l: Lapmeret) => ({ szel: Math.floor((szelessegMm(l) * 96) / 25.4), mag: Math.floor(((magassagMm(l) - 4) * 96) / 25.4) });
/** A lap teljes magassága, hogy a láblécet a lap aljára lehessen tolni (kis tartalékkal, hogy ne legyen üres lap). */
const teljes = (l: Lapmeret) => `class="oldal teljes" style="min-height:${magassagMm(l) - 4}mm"`;

const LAP_KISERO: Lapmeret = { fekvo: false, margo: [9, 11, 11, 21] };
const LAP_KASSZA: Lapmeret = { fekvo: true, margo: [11, 11, 10, 12] };
const LAP_NAPLO: Lapmeret = { fekvo: true, margo: [8, 9, 9, 13] };
const LAP_FOKONYV: Lapmeret = { fekvo: true, margo: [10, 7, 9, 9] };
const LAP_CSOPORT: Lapmeret = { fekvo: false, margo: [9, 9, 9, 13] };
const LAP_SZAMADAS: Lapmeret = { fekvo: false, margo: [8, 8, 11, 14] };
const LAP_RESZ: Lapmeret = { fekvo: false, margo: [9, 16, 9, 20] };
const LAP_EXTRAS: Lapmeret = { fekvo: false, margo: [12, 18, 12, 18] };

/** Rögzített oszlopszélességek az Excel oszlopszélességeinek arányában. */
function oszlopok(...szelesseg: number[]) {
  const ossz = szelesseg.reduce((a, b) => a + b, 0);
  return `<colgroup>${szelesseg.map((w) => `<col style="width:${((w * 100) / ossz).toFixed(2)}%">`).join("")}</colgroup>`;
}

/**
 * A tételek lapokra osztása a soraik valódi magassága szerint, hogy minden lap (fejléccel, összesítő sorokkal és
 * lábléccel együtt) ráférjen egy A4-es oldalra: a hosszú magyarázat több sorba törik, ezért a sorszám nem elég.
 * `proba`: egy lap az ÖSSZES adatsorral (`<tr data-sor>`, a tételek sorrendjében) és a leghosszabb lábrésszel.
 */
function lapokraOszt<T>(elemek: T[], proba: string, css: string, ter: { szel: number; mag: number }, maxSor: number): T[][] {
  const gazda = document.createElement("div");
  const arnyek = gazda.attachShadow({ mode: "open" });
  arnyek.innerHTML = `<style>:host { all: initial; } .lap { display: block; line-height: normal; } ${css}</style><div class="lap" lang="hu">${proba}</div>`;
  gazda.style.cssText = `position:absolute;left:-10000px;top:0;visibility:hidden;width:${ter.szel}px`;
  document.body.appendChild(gazda);
  const magassagok = Array.from(arnyek.querySelectorAll("tr[data-sor]"), (sor) => sor.getBoundingClientRect().height);
  const keret = (arnyek.querySelector(".oldal")?.getBoundingClientRect().height ?? 0) - magassagok.reduce((a, b) => a + b, 0);
  gazda.remove();
  const lapok: T[][] = [[]];
  let hely = ter.mag - keret;
  elemek.forEach((elem, i) => {
    let lap = lapok[lapok.length - 1];
    const m = magassagok[i] ?? 0;
    if (lap.length > 0 && (m > hely || lap.length >= maxSor)) {
      lapok.push((lap = []));
      hely = ter.mag - keret;
    }
    lap.push(elem);
    hely -= m;
  });
  return lapok;
}

/** Egy tétel szövege a nyomtatott könyvekben: név, megjegyzés, román magyarázat (a kasszakönyvben a román van elöl). */
function tetelSzoveg(t: Tetel, szamlak: Szamla[], tabla: Tabla, roElol: boolean): string {
  const ro = atvezetes(t) ? atvezetesRo(t, szamlak) : ((t.magyarazat ?? "").trim() || tetelNev(tabla, t.tetelKod).ro);
  // átvezetésnél a "magyarazat" mező a saját megnevezés, a román szöveg a hivatalos átvezetési szöveg
  const nev = atvezetes(t) ? t.magyarazat : t.nev;
  return roElol ? szoveg(ro, nev, t.megjegyzes) : szoveg(nev, t.megjegyzes, ro);
}

// ---------------------------------------------------------------------------------------------------------------------
// Kiadási kísérőív (Kimutatasok: "Kiadasi_kiseroiv"): egy NAP kiadásai számlánként, 20 sor / A4 álló lap
// ---------------------------------------------------------------------------------------------------------------------

const KISERO_SOR = 20;

const CSS_KISERO = `
  .kk-cim { text-align: center; font-weight: bold; font-size: 12pt; margin: 3mm 0 3mm; }
  .kk-sor2 { display: flex; justify-content: space-between; align-items: flex-end; gap: 4mm; margin-bottom: 1.5mm; }
  .kk-sor2 b { margin-left: 6mm; }
  table.kk th { height: 10mm; font-size: 8pt; text-align: left; }
  table.kk th.n { font-size: 10pt; text-align: center; }
  table.kk td { height: 8.4mm; border-color: #bfbfbf; }
  table.kk tr.ures td { border: 0; }
  table.kk tr.tobblet td { height: 5mm; }
  .kk-leltar { min-height: 14mm; margin: 1mm 0 0; }
  .kk-alair { display: flex; justify-content: space-between; margin-top: 9mm; }
  .kk-alair > div:first-child { width: 17%; text-align: center; }
  .kk-alair > div:last-child { width: 40%; text-align: right; }
  .kk-ellen { text-align: center; margin-top: 6mm; }
  .kk-pg { text-align: right; font-weight: bold; margin-top: 1mm; }
`;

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

/** A leltári szám megjegyzés a kísérőíven: a leltárba vett tárgy száma, ahol még nincs, kitöltendő vonal. */
export function leltariMegjegyzes(sorok: { kiadSzam: number; szamok: number[] }[]): string {
  if (sorok.length === 0) return "";
  const szam = (s: { szamok: number[] }) => (s.szamok.length ? s.szamok.join(", ") : "_________");
  if (sorok.length === 1) return `A(z) ${sorok[0].kiadSzam}. kiadási szám alatt vásárolt tárgy leltári száma: ${szam(sorok[0])}`;
  return `A(z) ${sorok.map((s) => s.kiadSzam).join("; ")}. kiadási számok alatt vásárolt tárgyak leltári száma: ${sorok.map(szam).join("; ")}`;
}

/**
 * Egy nap kiadási kísérőíve: a számla aznapi kiadásai, 20 soronként új oldal. Egy kiadási tételhez a tétel számlájával és
 * napjával hívandó (a kísérőív naponként készül). `false`, ha azon a napon nincs kiadás a számlán.
 */
export function kiseroivNap(o: { gyulekezetNev: string; fejlec?: Fejlec | null; szamla: Szamla; nap: string; tetelek: Tetel[]; szamlak: Szamla[]; tabla: Tabla }): boolean {
  const { szamla, nap, tetelek } = o;
  const sorok = szamlaKiadasai(tetelek, szamla.id).filter((t) => t.datum === nap);
  if (sorok.length === 0) return false;
  const szamok = sorok.map((t) => t.kiadSzam).filter((n): n is number => typeof n === "number");
  const cimSzam = szamok.length === 0 ? "" : szamok[0] === szamok[szamok.length - 1] ? `${szamok[0]} sz. kiadás` : `${szamok[0]} - ${szamok[szamok.length - 1]} sz. kiadások`;
  const leltar = leltariMegjegyzes(
    sorok.flatMap((t) => (typeof t.kiadSzam === "number" && (t.tetelKod === "201.12" || t.leltariSzamok?.length) ? [{ kiadSzam: t.kiadSzam, szamok: t.leltariSzamok ?? [] }] : [])),
  );
  const ossz = kerek(sorok.reduce((s, t) => s + t.osszeg, 0));
  const lapok = Math.ceil(sorok.length / KISERO_SOR);
  const pgElozo = kiseroElozoOldalak(tetelek, szamla.id, nap);
  const szamlaFelirat = szamla.kod === "K" ? "Kasszakönyv" : `${szamla.nev} / ${szamla.kod.toUpperCase()} - számla`;
  const ures = `<tr class="ures"><td></td><td></td><td></td><td></td><td></td><td></td></tr>`;
  let html = "";
  for (let i = 0; i < lapok; i++) {
    const lap = sorok.slice(i * KISERO_SOR, (i + 1) * KISERO_SOR);
    const utolso = i === lapok - 1;
    const sorHtml = lap.map((t) => {
      const sz = tetelSzoveg(t, o.szamlak, o.tabla, false);
      return `<tr><td>${t.kiadSzam ?? ""}</td><td>${esc(t.iratszam)}</td><td>${esc(t.iratTipus)}</td><td class="c">${esc(t.tetelKod)}</td><td>${esc(sz)}</td><td class="r">${pNulla(t.osszeg)}</td></tr>`;
    });
    // az összesítő közvetlenül az utolsó tétel alatti sorban áll, a többi sor üresen (keret nélkül) marad
    if (utolso) sorHtml.push(`<tr${lap.length === KISERO_SOR ? ' class="tobblet"' : ""}><td></td><td></td><td></td><td></td><td>Összesen kiadás - ${datumPont(nap)}</td><td class="r">${pNulla(ossz)}</td></tr>`);
    while (sorHtml.length < KISERO_SOR) sorHtml.push(ures);
    // sok hosszú (háromnál több sorba törő) magyarázat esetén kicsinyítés, hogy a 20 sor egy lapon maradjon
    const tobbletMm = lap.reduce((s, t) => s + Math.max(0, Math.ceil(tetelSzoveg(t, o.szamlak, o.tabla, false).length / 40) - 2) * 4.3, 0);
    const zoom = tobbletMm > 6 ? ` style="zoom:${Math.max(0.6, 272 / (268 + tobbletMm)).toFixed(2)}"` : "";
    html += `<div class="oldal"${zoom}>
      <div>${esc(egyhazNev(o.fejlec?.gyulekezetNev || o.gyulekezetNev))}</div>
      <div class="kk-cim">KIADÁSI KÍSÉRŐÍV</div>
      <div class="kk-sor2"><span>${esc(szamlaFelirat)}</span><span><b>${esc(cimSzam)}</b><b>${datumPont(nap)}</b></span></div>
      <table class="fix kk">${oszlopok(5.6, 9.6, 10.9, 8.3, 40.7, 14.3)}
        <thead><tr><th>Kiad. sz.</th><th>Iratszám</th><th>Irat</th><th class="n">Költségv.<br/>Tétel</th><th class="n">Kiadás megnevezése:</th><th>Összeg</th></tr></thead>
        <tbody>${sorHtml.join("")}</tbody></table>
      <div class="kk-leltar">${utolso ? esc(leltar) : ""}</div>
      <div class="kk-alair"><div data-alair="lelkesz" data-pecset>Lelkipásztor</div><div>Főgondnok</div></div>
      <div class="kk-ellen">Ellenőrízte</div>
      <div class="kk-pg">pg. ${pgElozo + i + 1}</div>
    </div>`;
  }
  nyomtatDokumentum({ cim: `Kiadási kísérőív ${nap}`, css: CSS + CSS_KISERO, torzs: html, oldal: oldalCss(LAP_KISERO) });
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// Napi kasszakönyv (Adatok: "Kasszakonyv"): A4 fekvő, 30 sor / lap
// ---------------------------------------------------------------------------------------------------------------------

const KASSZA_SOR = 30;

const CSS_KASSZA = `
  table.kf { margin-bottom: 1.5mm; }
  table.kf td { vertical-align: middle; }
  table.kf td.cim { text-align: center; font-size: 12pt; line-height: 1.5; }
  table.kf td.datum { text-align: center; font-weight: bold; }
  table.kk th { font-size: 8pt; height: 7mm; }
  table.kk th.n { font-size: 10pt; }
  table.kk td { font-size: 9.5pt; line-height: 1.1; padding-top: 0.25mm; padding-bottom: 0.25mm; }
`;

/** Napi kasszakönyv: a kiválasztott nap tételei, az előző napi egyenleggel. */
export function kasszakonyvNap(gyulekezetNev: string, kassza: Szamla, tetelek: Tetel[], szamlak: Szamla[], tabla: Tabla, nap: string) {
  const mind = szamlaTetelei(tetelek, kassza.id);
  const elozo = kerek(kassza.kezdoEgyenleg + mind.filter((t) => t.datum < nap).reduce((s, t) => s + elojeles(t), 0));
  const aznapi = mind.filter((t) => t.datum === nap);
  // a lapszám az egész évben folyamatos: az előző napok lapjai után
  const naponta = new Map<string, number>();
  for (const t of mind) if (t.datum < nap) naponta.set(t.datum, (naponta.get(t.datum) ?? 0) + 1);
  let pgElozo = 0;
  for (const db of naponta.values()) pgElozo += Math.ceil(db / KASSZA_SOR);

  const sorHtml = (t: Tetel, n: number) =>
    `<tr data-sor><td>${n}</td><td>${esc(t.iratszam)}</td><td>${esc(t.iratTipus)}</td><td>${esc(tetelSzoveg(t, szamlak, tabla, true))}</td><td class="r">${t.irany === "BEVETEL" ? p(t.osszeg) : ""}</td><td class="r">${t.irany === "KIADAS" ? p(t.osszeg) : ""}</td><td class="c">${esc(tetelKodSzimbolum(tabla, t, szamlak))}</td></tr>`;
  const sum = (felirat: string, b: number | null, k: number | null, jobbra = false) =>
    `<tr><td></td><td></td><td></td><td${jobbra ? ' style="text-align:right"' : ""}>${felirat}</td><td class="r">${b === null ? "" : pNulla(b)}</td><td class="r">${k === null ? "" : pNulla(k)}</td><td></td></tr>`;
  const oldal = (attr: string, pg: number, tbody: string) => `<div ${attr}>
      <table class="fix kf">${oszlopok(6.7, 15, 12.9, 69.3, 11.7, 11.7, 11.6)}
        <tr><td colspan="3">${esc(rovidNev(gyulekezetNev))}</td><td class="cim" rowspan="3" colspan="3">REGISTRU DE CASĂ<br/>KASSZAKÖNYV</td><td class="datum" rowspan="2">${datumPont(nap)}</td></tr>
        <tr><td colspan="3">Ref. Egyházközség</td></tr>
        <tr><td colspan="3" class="kicsi">(unitate - egység)</td><td class="c kicsi">A/L/Z/ - É/H/N</td></tr>
      </table>
      <table class="fix kk halvany">${oszlopok(6.7, 15, 12.9, 69.3, 11.7, 11.7, 11.6)}
        <thead><tr><th>Nr.crt<br/>S.sz.</th><th>Nr.act.casă<br/>Iratszám</th><th>Act<br/>Irat</th><th class="n">Explicaţia - Magyarázat</th><th>Încasări<br/>Bevételek</th><th>Plăţi<br/>Kiadások</th><th>Simbol cont.<br/>Költségv.sz.</th></tr></thead>
        <tbody>${tbody}</tbody></table>
      <div class="lab"><div class="pg">pg. ${pg}</div><div class="lab-sor"><span data-alair="keszito">Intocmit - Készítette</span><span>Verificat - Ellenőrízte</span></div></div>
    </div>`;
  const proba = [sum("Report din pagina precedentă  - Áthozat az előző lapról: ", elozo, elozo), sum("Total - Összesen:", elozo, elozo), sum(`Sold zi - Napi egyenleg -  ${datumPont(nap)}`, elozo, null)].join("");
  const lapok = lapokraOszt(aznapi, oldal('class="oldal"', 1, proba + aznapi.map((t, i) => sorHtml(t, i + 1)).join("")), CSS + CSS_KASSZA, terulet(LAP_KASSZA), KASSZA_SOR);
  // a göngyölt bevételben az előző napi egyenleg is benne van (Kasszakonyv!E = SUM(E8:...))
  let futoB = elozo;
  let futoK = 0;
  let n = 0;
  let html = "";
  lapok.forEach((lap, i) => {
    const utolso = i === lapok.length - 1;
    const elso = i === 0 ? sum("Sold ziua precedentă - Előző napi egyenleg: ", elozo, null, true) : sum("Report din pagina precedentă  - Áthozat az előző lapról: ", futoB, futoK);
    let sorok = "";
    for (const t of lap) {
      if (t.irany === "BEVETEL") futoB = kerek(futoB + t.osszeg);
      else futoK = kerek(futoK + t.osszeg);
      sorok += sorHtml(t, ++n);
    }
    const lab = utolso
      ? sum("Total - Összesen:", futoB, futoK) + sum(`Sold zi - Napi egyenleg -  ${datumPont(nap)}`, kerek(futoB - futoK), null)
      : sum("De reportat pagina - Átvitel:", futoB, futoK);
    html += oldal(teljes(LAP_KASSZA), pgElozo + i + 1, elso + sorok + lab);
  });
  nyomtatDokumentum({ cim: `Kasszakönyv ${nap}`, css: CSS + CSS_KASSZA, torzs: html, oldal: oldalCss(LAP_KASSZA) });
}

// ---------------------------------------------------------------------------------------------------------------------
// Kassza- / banknapló (Kimutatasok: "Naplo"): A4 fekvő, 40 sor / lap; a havi kasszakönyv is ez a lap
// ---------------------------------------------------------------------------------------------------------------------

const NAPLO_SOR = 40;

const CSS_NAPLO = `
  .lap { font-size: 8pt; line-height: 1.1; }
  .nf { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 3mm; margin-bottom: 1mm; align-items: end; }
  .nf .k { text-align: center; }
  .nf .j { text-align: right; }
  table.nk th { font-size: 7.6pt; padding-top: 0; padding-bottom: 0; }
  table.nk td { padding-top: 0; padding-bottom: 0; }
`;

/** Számlánkénti napló egy hónapra vagy az egész évre (kasszához és bankszámlához is). */
export function szamlaNaplo(gyulekezetNev: string, szamla: Szamla, tetelek: Tetel[], szamlak: Szamla[], tabla: Tabla, ev: number, honap: number | null) {
  const mind = szamlaTetelei(tetelek, szamla.id);
  const tol = honap === null ? `${ev}-01-01` : `${ev}-${String(honap).padStart(2, "0")}-01`;
  const ig = honap === null ? `${ev}-12-31` : `${ev}-${String(honap).padStart(2, "0")}-31`;
  const nyito = kerek(szamla.kezdoEgyenleg + mind.filter((t) => t.datum < tol).reduce((s, t) => s + elojeles(t), 0));
  const idoszak = mind.filter((t) => t.datum >= tol && t.datum <= ig);
  const bank = szamla.tipus === "BANK";
  let futo = nyito;
  const egyenlegek = idoszak.map((t) => (futo = kerek(futo + elojeles(t))));

  /** `elso`: a nap vagy a lap első sora (dátum), a nap utolsó során a napi egyenleg. */
  const sorHtml = (t: Tetel, i: number, elso: boolean) => {
    const napVege = idoszak[i + 1]?.datum !== t.datum;
    return `<tr data-sor><td>${i + 1}</td><td class="d">${elso ? datumPont(t.datum) : ""}</td><td>${esc(t.iratTipus)}</td><td>${esc(t.iratszam)}</td><td>${esc(tetelSzoveg(t, szamlak, tabla, false))}</td><td class="r">${t.irany === "BEVETEL" ? p(t.osszeg) : ""}</td><td class="r">${t.irany === "KIADAS" ? p(t.osszeg) : ""}</td><td class="r">${napVege ? pNulla(egyenlegek[i]) : ""}</td><td class="c">${esc(tetelKodSzimbolum(tabla, t, szamlak))}</td></tr>`;
  };
  const sum = (felirat: string, b: number | null, k: number | null, egyenleg: number | null, jobbra = false) =>
    `<tr><td></td><td></td><td></td><td></td><td${jobbra ? ' style="text-align:right"' : ""}>${felirat}</td><td class="r">${b === null ? "" : pNulla(b)}</td><td class="r">${k === null ? "" : pNulla(k)}</td><td class="r">${egyenleg === null ? "" : pNulla(egyenleg)}</td><td></td></tr>`;
  const idoszakNev = honap === null ? "PERIOADA IANUARIE - DECEMBRIE" : `LUNA ${RO_HONAPOK[honap - 1]}`;
  const oldal = (attr: string, pg: number, tbody: string) => `<div ${attr}>
      <div class="nf"><b>${esc(egyhazNev(gyulekezetNev))}</b><span></span><b class="j">${idoszakNev} Anul: ${ev}</b></div>
      <div class="nf"><span>Unitate</span><b class="k">${bank ? "REGISTRU BANCĂ" : "REGISTRU CASĂ"}</b><b class="j">${bank ? `Operaţiuni prin ${esc(szamla.nev)}` : ""}</b></div>
      <table class="fix nk halvany">${oszlopok(5, 11.3, 10.3, 15.1, 75.9, 12.7, 12.7, 12.7, 7.3)}
        <thead>
          <tr><th>Nr</th><th>Data</th><th colspan="2">Document</th><th rowspan="2">Explicaţii</th><th colspan="2">Sume</th><th>Sold</th><th>Simb.</th></tr>
          <tr><th>crt</th><th>inreg.</th><th>Fel</th><th>Numar</th><th>Incasate</th><th>Platite</th><th>zi</th><th>cont.</th></tr>
          <tr><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th><th>7</th><th>8</th><th>9</th></tr>
        </thead><tbody>${tbody}</tbody></table>
      <div class="lab"><div class="pg">pg. ${pg}</div><div class="lab-sor"><span data-alair="keszito">Intocmit - Készítette</span><span>Verificat - Ellenőrízte</span></div></div>
    </div>`;
  const proba = sum("Sold pagina precedentă: ", nyito, null, null) + sum("TOTAL PAGINA", nyito, nyito, nyito);
  const lapok = lapokraOszt(idoszak, oldal('class="oldal"', 1, proba + idoszak.map((t, i) => sorHtml(t, i, true)).join("")), CSS + CSS_NAPLO, terulet(LAP_NAPLO), NAPLO_SOR);
  let n = 0;
  let atvitt = nyito;
  let html = "";
  lapok.forEach((lap, i) => {
    const utolso = i === lapok.length - 1;
    const elso = sum(i === 0 ? "Sold luna precedentă: " : "Sold pagina precedentă: ", atvitt, null, null, true);
    let sorok = "";
    let lapB = 0;
    let lapK = 0;
    lap.forEach((t, k) => {
      if (t.irany === "BEVETEL") lapB = kerek(lapB + t.osszeg);
      else lapK = kerek(lapK + t.osszeg);
      sorok += sorHtml(t, n, k === 0 || idoszak[n - 1]?.datum !== t.datum);
      n++;
    });
    const zaro = n === 0 ? nyito : egyenlegek[n - 1];
    // mint a hivatalos lapon: a lap összesenje a felső (átvitt) egyenleget is tartalmazza, a hónap összesenje csak a forgalmat
    const lab = utolso
      ? sum(
          honap === null ? "TOTAL" : "TOTAL LUNA",
          kerek(idoszak.filter((t) => t.irany === "BEVETEL").reduce((s, t) => s + t.osszeg, 0)),
          kerek(idoszak.filter((t) => t.irany === "KIADAS").reduce((s, t) => s + t.osszeg, 0)),
          zaro,
        )
      : sum("TOTAL PAGINA", kerek(atvitt + lapB), lapK, zaro);
    html += oldal(teljes(LAP_NAPLO), i + 1, elso + sorok + lab);
    atvitt = zaro;
  });
  nyomtatDokumentum({
    cim: `${bank ? "Banki napló" : "Kassza napló"} ${ev}${honap ? `-${honap}` : ""}`,
    css: CSS + CSS_NAPLO,
    torzs: html,
    oldal: oldalCss(LAP_NAPLO),
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Főkönyv (Kimutatasok: "Fo_konyv"): havonta, készpénz és bank külön oszlopban, A4 fekvő, 40 sor / lap
// ---------------------------------------------------------------------------------------------------------------------

const FOKONYV_SOR = 40;

const CSS_FOKONYV = `
  .lap { font-size: 7.6pt; line-height: 1.1; }
  .ff { display: flex; justify-content: space-between; align-items: end; gap: 6mm; font-size: 8.5pt; }
  .fcim { text-align: center; font-size: 9.5pt; margin: 1mm 0; }
  table.fk th { padding-top: 0; padding-bottom: 0; }
  table.fk td { padding-top: 0; padding-bottom: 0; }
`;

export function foKonyv(gyulekezetNev: string, szamlak: Szamla[], tetelek: Tetel[], tabla: Tabla, ev: number, honap: number) {
  const honapEleje = (h: number) => `${ev}-${String(h).padStart(2, "0")}-01`;
  const tol = honapEleje(honap);
  const ig = `${ev}-${String(honap).padStart(2, "0")}-31`;
  const kassza = new Set(szamlak.filter((s) => s.tipus === "KASSZA").map((s) => s.id));
  const kod = (id: string) => szamlak.find((s) => s.id === id)?.kod ?? "";
  // Az azonos napi tételek a számlabetű szerint (a kassza, K az első), majd a felvitel sorrendjében követik egymást.
  const rang = (id: string) => (kod(id) === "K" ? "" : kod(id));
  const hohoz = tetelek
    .filter((t) => t.datum >= tol && t.datum <= ig)
    .sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : rang(a.szamlaId).localeCompare(rang(b.szamlaId)) || a.sor - b.sor));
  // Az átvezetés mindkét oldala szerepel (a kiadás az egyik, a bevétel a másik oszlopban), így az egyenlegek stimmelnek.
  // Mint a hivatalos lapon: a "Report din luna precedentă" bevételi oszlopaiban az évi nyitóegyenleg is benne van,
  // ezért a "Total rulaj" tartalmazza, és a záró egyenleg egyszerűen bevétel − kiadás (6−8, 7−9).
  type Negy = { k: number; b: number; ki: number; kb: number };
  const nyitoOsszeg = (tipus: "KASSZA" | "BANK") => kerek(szamlak.filter((s) => s.tipus === tipus).reduce((o, s) => o + s.kezdoEgyenleg, 0));
  const oszlop = (t: Tetel): keyof Negy => (t.irany === "BEVETEL" ? (kassza.has(t.szamlaId) ? "k" : "b") : kassza.has(t.szamlaId) ? "ki" : "kb");
  const elozoHavi: Negy = { k: nyitoOsszeg("KASSZA"), b: nyitoOsszeg("BANK"), ki: 0, kb: 0 };
  const elozoTetelek = tetelek.filter((x) => x.datum < tol);
  for (const t of elozoTetelek) elozoHavi[oszlop(t)] = kerek(elozoHavi[oszlop(t)] + t.osszeg);
  const fut: Negy = { ...elozoHavi };

  // a sorszám és a lapszám az egész évben folyamatos
  let sorszam = elozoTetelek.length;
  let pgElozo = 0;
  for (let h = 1; h < honap; h++) pgElozo += Math.ceil(tetelek.filter((t) => t.datum >= honapEleje(h) && t.datum < honapEleje(h + 1)).length / FOKONYV_SOR);

  const negy = (v: Negy) => `<td class="r">${p(v.k)}</td><td class="r">${p(v.b)}</td><td class="r">${p(v.ki)}</td><td class="r">${p(v.kb)}</td>`;
  const cella = (v: number | null) => `<td class="r">${v === null ? "" : pNulla(v)}</td>`;
  const sum = (felirat: string, a: number | null, b: number | null, c: number | null, d: number | null, jobbra = false) =>
    `<tr><td></td><td></td><td></td><td></td><td></td><td${jobbra ? ' style="text-align:right"' : ""}>${felirat}</td>${cella(a)}${cella(b)}${cella(c)}${cella(d)}<td></td></tr>`;
  const sorHtml = (t: Tetel, n: number) => {
    const egy: Negy = { k: 0, b: 0, ki: 0, kb: 0, [oszlop(t)]: t.osszeg };
    const betu = kod(t.szamlaId) === "K" ? "" : kod(t.szamlaId).toUpperCase();
    return `<tr data-sor><td>${n}</td><td class="d">${datumPont(t.datum)}</td><td>${esc(t.iratTipus)}</td><td>${esc(betu)}</td><td>${esc(t.iratszam)}</td><td>${esc(tetelSzoveg(t, szamlak, tabla, false))}</td>${negy(egy)}<td class="c">${esc(tetelKodSzimbolum(tabla, t, szamlak))}</td></tr>`;
  };
  const oldal = (attr: string, pg: number, tbody: string) => `<div ${attr}>
      <div class="ff"><span>Unitate: <b>${esc(egyhazNev(gyulekezetNev))}</b></span><b>LUNA ${RO_HONAPOK[honap - 1]} ANUL ${ev}</b></div>
      <div class="fcim">REGISTRUL-JURNAL DE ÎNCASĂRI ŞI PLĂŢI</div>
      <table class="fix fk halvany">${oszlopok(5.7, 12, 7.7, 2.8, 11.4, 91.5, 12.3, 12.3, 12.3, 12.3, 7)}
        <thead>
          <tr><th>Nr.</th><th>Data</th><th colspan="3">Document</th><th rowspan="2">Explicaţii</th><th colspan="2">Încasări</th><th colspan="2">Plăți</th><th>Simb.</th></tr>
          <tr><th>crt.</th><th>inreg.</th><th colspan="2">Fel</th><th>Numar</th><th>Numerar</th><th>Bancă</th><th>Numerar</th><th>Bancă</th><th>cont.</th></tr>
          <tr><th>1</th><th>2</th><th colspan="2">3</th><th>4</th><th>5</th><th>6</th><th>7</th><th>8</th><th>9</th><th>10</th></tr>
        </thead><tbody>${tbody}</tbody></table>
      <div class="lab"><div class="pg">pg. ${pg}</div><div class="lab-sor"><span data-alair="lelkesz" data-pecset="kicsi">Conducătorul unității</span><span data-alair="keszito">Intocmit</span><span>Verificat &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;14 -1-1/b</span></div></div>
    </div>`;
  // a próbalapon az áthozat sor és a négy záró sor helye
  const x = fut.k + fut.b;
  const proba = ["Report din luna precedentă: ", "Total luna", "Total rulaj", "Sold numerar(6-8) / Sold bancă (7-9)", "Sold total (6+7)"].map((c) => sum(c, x, x, x, x)).join("");
  const lapok = lapokraOszt(hohoz, oldal('class="oldal"', 1, proba + hohoz.map((t, i) => sorHtml(t, sorszam + i + 1)).join("")), CSS + CSS_FOKONYV, terulet(LAP_FOKONYV), FOKONYV_SOR);
  let html = "";
  lapok.forEach((lap, i) => {
    const utolso = i === lapok.length - 1;
    const elso = sum(i === 0 ? "Report din luna precedentă: " : "Report pagina precedentă: ", fut.k, fut.b, fut.ki, fut.kb, true);
    let sorok = "";
    for (const t of lap) {
      fut[oszlop(t)] = kerek(fut[oszlop(t)] + t.osszeg);
      sorok += sorHtml(t, ++sorszam);
    }
    let lab: string;
    if (utolso) {
      const zk = kerek(fut.k - fut.ki);
      const zb = kerek(fut.b - fut.kb);
      lab =
        sum("Total luna", kerek(fut.k - elozoHavi.k), kerek(fut.b - elozoHavi.b), kerek(fut.ki - elozoHavi.ki), kerek(fut.kb - elozoHavi.kb)) +
        sum("Total rulaj", fut.k, fut.b, fut.ki, fut.kb) +
        sum("Sold numerar(6-8) / Sold bancă (7-9)", zk, zb, null, null) +
        sum("Sold total (6+7)", kerek(zk + zb), null, null, null);
    } else {
      lab = sum("De reportat pagina:", fut.k, fut.b, fut.ki, fut.kb);
    }
    html += oldal(teljes(LAP_FOKONYV), pgElozo + i + 1, elso + sorok + lab);
  });
  nyomtatDokumentum({ cim: `Főkönyv ${ev}-${honap}`, css: CSS + CSS_FOKONYV, torzs: html, oldal: oldalCss(LAP_FOKONYV) });
}

// ---------------------------------------------------------------------------------------------------------------------
// Csoportnapló (Kimutatasok: "Csoportnaplo"): egy költségvetési tétel (vagy szövegszűrő) összes tétele az évben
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

const CSS_CSOPORT = `
  .cf { display: flex; justify-content: space-between; gap: 6mm; font-weight: bold; }
  .ccim { text-align: center; font-weight: bold; font-size: 12pt; margin: 2mm 0 1mm; }
  .cj { text-align: right; font-weight: bold; }
  .cszam { text-align: right; font-size: 9pt; margin-bottom: 1mm; }
  table.cs th { font-size: 9pt; }
  table.cs td { font-size: 9pt; line-height: 1.1; padding-top: 0; padding-bottom: 0; }
`;

export function csoportNaploNyomtat(o: { gyulekezetNev: string; ev: number; tetel: string; szuro: string; sorok: CsoportSor[]; tabla: Tabla }) {
  const { tetel, sorok, tabla } = o;
  const szuro = o.szuro.trim();
  const nev = tetel ? tetelNev(tabla, tetel).hu : "";
  const cim = !szuro ? "Csoportnapló" : tetel ? `${nev} költségvetési tétel szűrése ${szuro} szerint` : `Bármelyik költségvetési tétel szűrése ${szuro} szerint`;
  const adatSor = (t: CsoportSor, n: number) => {
    const betu = t.szamla === "K" ? "" : t.szamla.toUpperCase();
    // a megjegyzés a név mellé kerül, ha van román magyarázat, különben a magyarázat helyére (Csoportnaplo!F, G)
    const nevOszlop = t.ro.trim() ? szoveg(t.nev, t.megjegyzes) : szoveg(t.nev);
    const magyarazat = t.ro.trim() || t.megjegyzes;
    return `<tr data-sor><td>${n}</td><td class="d">${datumPont(t.datum)}</td><td>${esc(t.irat)}</td><td>${esc(betu)}</td><td>${esc(t.iratszam)}</td><td>${esc(nevOszlop)}</td><td>${esc(magyarazat)}</td><td class="r">${pNulla(t.osszeg)}</td></tr>`;
  };
  const sum = (felirat: string, v: number) => `<tr><td></td><td></td><td></td><td></td><td></td><td></td><td style="text-align:right">${felirat}</td><td class="r">${pNulla(v)}</td></tr>`;
  const oldal = (attr: string, tbody: string) => `<div ${attr}>
      <div class="cf"><span>${esc(egyhazNev(o.gyulekezetNev))}</span><span>${o.ev}</span></div>
      <div class="ccim">${esc(cim)}</div>
      <div class="cj">${esc(nev) || "&nbsp;"}</div>
      <div class="cszam">${tetel ? `Költségvetési tétel száma: ${esc(tetel)}` : "&nbsp;"}</div>
      <table class="fix cs halvany">${oszlopok(5, 10.6, 6.1, 2.8, 9.3, 24.4, 21.9, 11.3)}
        <thead><tr><th>Sz.</th><th>Dátum</th><th>Irat</th><th></th><th>Szám</th><th>Név</th><th>Magyarázat</th><th>Összeg</th></tr></thead>
        <tbody>${tbody}</tbody></table>
      <div class="lab"><div class="lab-sor"><span data-alair="keszito">Készítette</span><span>Ellenőrízte</span></div></div>
    </div>`;
  const proba = sum("Áthozat az előző lapról: ", 0) + sum("Összesen: ", 0);
  const lapok = lapokraOszt(sorok, oldal('class="oldal"', proba + sorok.map((t, i) => adatSor(t, i + 1)).join("")), CSS + CSS_CSOPORT, terulet(LAP_CSOPORT), CSOPORT_SOR);
  let futo = 0;
  let n = 0;
  let html = "";
  lapok.forEach((lap, i) => {
    const utolso = i === lapok.length - 1;
    const elozo = i === 0 ? "" : sum("Áthozat az előző lapról: ", futo);
    let tbody = "";
    for (const t of lap) {
      futo = kerek(futo + t.osszeg);
      tbody += adatSor(t, ++n);
    }
    if (utolso) tbody += n === 0 ? `<tr><td colspan="8" class="c">Ezen a költségvetési tételen nem történt bevétel vagy kiadás.</td></tr>` : sum("Összesen: ", futo);
    html += oldal(teljes(LAP_CSOPORT), elozo + tbody);
  });
  nyomtatDokumentum({ cim: `Csoportnapló ${o.ev}${tetel ? ` ${tetel}` : ""}`, css: CSS + CSS_CSOPORT, torzs: html, oldal: oldalCss(LAP_CSOPORT) });
}

// ---------------------------------------------------------------------------------------------------------------------
// Költségvetés és számadás (Adatok: "Koltsegvetes", "Szamadas"): fedőlap, majd a tábla és az aláírások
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

const CSS_SZAMADAS = `
  .fedo { display: flex; flex-direction: column; }
  .fedo > div { display: flex; flex-direction: column; justify-content: flex-end; flex-shrink: 0; }
  .fedo .nagy { font-weight: bold; font-size: 14pt; }
  .fedo .ketto { flex-direction: row; justify-content: space-between; align-items: flex-end; font-size: 10pt; }
  .fedo .cim { text-align: center; font-weight: bold; font-size: 16pt; }
  .fedo .alcim { text-align: center; font-weight: bold; font-size: 12pt; }
  table.sz { font-size: 9pt; }
  table.sz th { font-size: 9pt; }
  table.sz th.n { font-size: 11pt; }
  table.sz td { vertical-align: middle; white-space: pre-line; }
  table.sz tr.fo td { font-weight: bold; }
  table.sz tr.fo td.m { text-align: center; }
  table.sz tr { page-break-inside: avoid; }
  .resz-cim { border: 1px solid #000; font-weight: bold; font-size: 12pt; }
  table.sz th.resz-cim { font-size: 12pt; text-align: left; }
  table.sz th.resz-cim.k { text-align: center; }
  .alairok { display: grid; grid-template-columns: 26% 34% 40%; row-gap: 1mm; margin-top: 6mm; align-items: end; page-break-inside: avoid; }
  .alairok .f { font-size: 8pt; }
  .alairok .j { text-align: right; }
  .alairok .a { font-size: 8pt; font-weight: bold; text-align: right; padding-right: 3mm; }
  .hibas { color: #b00; font-weight: bold; }
`;

/** A csoport- és összegsorok képlete a hivatalos lap felirata szerint (a megnevezés után). */
const KEPLET: Record<number, string> = {
  1: "2+3", 4: "5+…+12", 13: "14 + … + 19", 20: "21 + … + 29", 30: "31 + … + 35", 36: "4+13+20+30", 37: "38+39+40", 41: "36+37",
  42: "43 + … + 48", 49: "50+51", 52: "41+42+49", 53: "54 + ... + 72", 73: "74 + … + 81", 82: "83 + ... + 89", 90: "91 + … + 94",
  95: "53+73+82+90", 96: "97+98", 99: "95+96", 102: "103 + … + 108", 109: "111+112", 112: "99+102+109", 113: "1+52-112",
  116: "117+ … +127", 128: "129 + … + 133", 134: "113-116+128",
};
/** A számadásban a költségvetés oszlopában „x" áll ezeken a sorokon (egyenlegek, tartozások, kintlevőségek). */
const nincsPrevederi = (sor: number) => sor >= 114 && sor !== 126;

/** A tábla sorai: a csoport- és összegsorok összevont (román fent, magyar lent), a tételsorok két oszlopban (román | magyar). */
function tablaSorHtml(tabla: Tabla, mezok: (sor: number) => string[] | null, feliratok: Record<number, { ro: string; hu: string }> = {}): string {
  return tabla.sorok
    .map((eredeti) => {
      const s = { ...eredeti, ...feliratok[eredeti.sor] };
      const cellak = mezok(s.sor);
      if (!cellak) return "";
      const osszevont = (s.tipus === "csoport" || s.tipus === "osszeg") && s.sor !== 100 && s.sor !== 101;
      const keplet = KEPLET[s.sor] ? ` (${KEPLET[s.sor]})` : "";
      const atmeneti = s.sor === 42 || s.sor === 102 ? "\n- átmeneti tételek" : "";
      const megnevezes = osszevont
        ? `<td class="m" colspan="2">${esc(s.ro)}\n${esc(atmeneti ? s.hu.replace(/\s*[–-]\s*átmeneti tételek\s*$/i, "") : s.hu)}${atmeneti}${keplet}</td>`
        : `<td>${esc(s.ro)}</td><td>${esc(s.hu)}</td>`;
      return `<tr class="${osszevont ? "fo" : ""}">${megnevezes}<td class="c">${s.sor}</td><td class="c">${esc(s.kod)}</td>${cellak.map((c) => `<td class="r">${c}</td>`).join("")}</tr>`;
    })
    .join("");
}

const TABLA_FEJ = `<th class="n" colspan="2">Denumire - Megnevezés</th><th>Nr.<br/>rând<br/>Sor-<br/>szám</th><th>Capitol/<br/>subcapitol<br/>Fejezet/<br/>alfejezet</th>`;
const tablaOszlopok = (szamOszlop: number) =>
  // három összegoszlopnál (módosítás) a megnevezés szűkebb, hogy a „subcapitol" felirat ne törjön ketté
  oszlopok(...(szamOszlop > 2 ? [23.5, 23.5, 5.6, 10.4] : [25.3, 25.3, 5.6, 8.9]), ...Array<number>(szamOszlop).fill(12.7));

/** Jelzi, hibás-e a számadás (a számadási és a pénztári egyenleg eltér: az Excel B84/B85 jelzése). */
export const hibasSzamadas = (sz: Pick<SzamadasAdat, "egyenlegKulonbseg">) => Math.abs(sz.egyenlegKulonbseg ?? 0) > 0.004;

/** Jóváhagyási mondat a presbitériumi határozattal. */
function jovahagyasMondat(j: Jovahagyas | null | undefined): string {
  return `Tárgyalta és jóváhagyta a presbitérium a ${j?.gyulesDatuma ? datumPont(j.gyulesDatuma) : "____________"} tartott gyűlésén ${esc(j?.hatarozatSzam) || "______"} szám alatt.`;
}

/** A fedőlap (a hivatalos lap első oldala): kerület, egyházmegye, egyházközség, iktatószámok, cím, jóváhagyás, pénznem. */
function fedolap(f: Fejlec | null, gyulekezetNev: string, jov: Jovahagyas | null, cimHu: string, cimRo: string, mondatok: string[]): string {
  const kerulet = f?.kerulet ?? "ERDÉLYI REFORMÁTUS EGYHÁZKERÜLET";
  const egyhazmegye = `${(f?.egyhazmegyeRovid ?? "").toUpperCase() || VONAL} REFORMÁTUS EGYHÁZMEGYE`;
  const egyhaz = `${(f?.gyulekezetRovid || rovidNev(gyulekezetNev)).toUpperCase()} REFORMÁTUS EGYHÁZKÖZSÉG`;
  const sor = (magas: number, tartalom: string, osztaly = "") => `<div${osztaly ? ` class="${osztaly}"` : ""} style="height:${magas}pt">${tartalom}</div>`;
  return `<div class="oldal fedo">
    ${sor(70, esc(kerulet), "nagy")}
    ${sor(28, esc(egyhazmegye), "nagy")}
    ${sor(52, `<span>Egyházmegyei<br/>iktatószám: ${esc(jov?.emeiIktatoszam) || VONAL}</span><span>Esperes aláírása: _________________</span>`, "ketto")}
    ${sor(56, esc(egyhaz), "nagy")}
    ${sor(52, `<span>Egyházközségi<br/>iktatószám: ${esc(jov?.iktatoszam) || "_______________"}</span>`, "ketto")}
    ${sor(108, esc(cimHu), "cim")}
    ${sor(40, esc(cimRo), "alcim")}
    ${sor(110, mondatok[0] ?? "")}
    ${sor(48, mondatok[1] ?? "")}
    ${sor(130, "Kitöltendő lejben")}
    ${sor(18, "Se completează in lei")}
    ${sor(16, `<span style="text-align:right" class="kicsi">v 7.5b</span>`)}
  </div>`;
}

/** Aláírástábla (Conducatorii unitatii / Egyházközség képviselői, P.H.) és a számvevő aláírása, a hivatalos elrendezésben. */
function alairasTabla(f: Fejlec | null, cim: string): string {
  const gondnokSzerep = f?.fogondnok === false ? "Gondnok" : "Főgondnok";
  return `<div class="alairok">
      <span class="f">${cim}</span><span data-alair="lelkesz" data-nev="${esc(f?.lelkeszNev)}">${esc(f?.lelkeszNev)} ______________________</span><span></span>
      <span class="f">Egyházközség képviselői,</span><span class="a">Lelkipásztor / Aláírása</span><span></span>
      <span style="text-align:center; height:12mm" data-pecset>P.H.</span><span>${esc(f?.gondnokNev)} ______________________</span><span></span>
      <span></span><span class="a">${gondnokSzerep} / Aláírása</span><span class="j">______________________</span>
      <span></span><span></span><span class="j">Verificat - Ellenőrízte: Számvevő aláírása</span>
    </div>`;
}

export function szamadasNyomtat(gyulekezetNev: string, tabla: Tabla, sz: SzamadasAdat, kezi: Record<string, number>, fejlec: Fejlec | null = null) {
  const reszleges = sz.tol !== `${sz.ev}-01-01` || sz.ig !== `${sz.ev}-12-31`;
  const hibas = hibasSzamadas(sz);
  if (reszleges) return reszSzamadasNyomtat(gyulekezetNev, tabla, sz, kezi, hibas);
  const sorokHtml = tablaSorHtml(tabla, (sor) => {
    const s = sz.sorok[sor];
    if (!s) return null;
    const tipus = tabla.sorok.find((x) => x.sor === sor)!.tipus;
    const prevederi = nincsPrevederi(sor) ? "x" : p(s.prevederi);
    return [prevederi, p(tipus === "kezi" ? (kezi[String(sor)] ?? 0) : s.vegrehajtas)];
  });
  const gondnok = fejlec?.fogondnok === false ? "gondnok" : "főgondnok";
  const fej = TABLA_FEJ.replace("Denumire - Megnevezés", hibas ? `<span class="hibas">Figyelem, hibás számadás!</span>` : "Denumire - Megnevezés");
  nyomtatDokumentum({
    cim: `Számadás ${sz.ev}`,
    css: CSS + CSS_SZAMADAS,
    torzs: `${fedolap(fejlec, gyulekezetNev, sz.jovahagyas, `SZÁMADÁS A ${sz.ev}. ÉVRE`, `EXECUTIA BUGETARA PE ANUL ${sz.ev}`, [jovahagyasMondat(sz.jovahagyas)])}
    <div class="oldal">
      <table class="fix sz">${tablaOszlopok(2)}<thead><tr>${fej}<th>Prevederi<br/>Költségvetés</th><th>Executie<br/>Számadás</th></tr></thead>
      <tbody>${sorokHtml}</tbody></table>
      <p class="nyilatkozat">Alulírott lelkipásztor és ${gondnok} felelősségünk tudatában nyilatkozzuk, hogy a számadás adatai valósak és a számadás az egyházi rendelkezések szerint készült el.</p>
      ${alairasTabla(fejlec, "Conducatorii unității,")}
    </div>`,
    oldal: oldalCss(LAP_SZAMADAS),
  });
}

/** A Resz_szamadas lapon az időszak eleji és végi egyenleg felirata eltér az évi számadásétól. */
const RESZ_FELIRATOK = {
  1: { ro: "Disponibil din perioada precedentă", hu: "Kezdő egyenleg" },
  113: { ro: "Sold", hu: "Pénztári és banki egyenleg" },
};

/** Résszámadás (a hivatalos Resz_szamadas lap): csak a végrehajtás, a 115. sorig (tartozások nélkül). */
function reszSzamadasNyomtat(gyulekezetNev: string, tabla: Tabla, sz: SzamadasAdat, kezi: Record<string, number>, hibas: boolean) {
  const [, h1, n1] = sz.tol.split("-").map(Number);
  const [, h2, n2] = sz.ig.split("-").map(Number);
  const cim = `${hibas ? "Hibás " : ""}Számadás ${sz.ev}. ${HONAP_ROVID[h1 - 1]} ${n1}. - ${HONAP_ROVID[h2 - 1]} ${n2}. közötti időszakra`;
  const sorokHtml = tablaSorHtml(tabla, (sor) => {
    const s = sz.sorok[sor];
    if (!s || sor > 115) return null;
    const tipus = tabla.sorok.find((x) => x.sor === sor)!.tipus;
    return [p(tipus === "kezi" ? (kezi[String(sor)] ?? 0) : s.vegrehajtas)];
  }, RESZ_FELIRATOK);
  // a cím és a fejléc minden lapon ismétlődik (Resz_szamadas nyomtatási címsorai)
  nyomtatDokumentum({
    cim: `Résszámadás ${sz.ev}`,
    css: CSS + CSS_SZAMADAS,
    torzs: `<div class="oldal">
      <table class="fix sz">${tablaOszlopok(1)}<thead>
        <tr><th class="resz-cim" colspan="5">${esc(egyhazNev(gyulekezetNev))}</th></tr>
        <tr><th class="resz-cim k${hibas ? " hibas" : ""}" colspan="5">${esc(cim)}</th></tr>
        <tr><th class="n" colspan="2">Denumire - Megnevezés</th><th>Nr.<br/>Sor-<br/>szám</th><th>Capitol<br/>Fejezet/<br/>alfejezet</th><th>Executie<br/>Számadás</th></tr></thead>
      <tbody>${sorokHtml}</tbody></table>
      <div class="lab-sor" style="margin-top:6mm"><span data-alair="keszito">Intocmit - Készítette</span><span>Verificat - Ellenőrízte</span></div>
    </div>`,
    oldal: oldalCss(LAP_RESZ),
  });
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
  const eJ = o.elozoJov ?? null;
  const modositja =
    verzio === 0
      ? ""
      : `Jelen költségvetés-módosítás a ${eJ?.gyulesDatuma ? datumPont(eJ.gyulesDatuma) : "____________"} tartott gyűlés, ${esc(eJ?.hatarozatSzam) || "______"} szám alatt jóváhagyott költségvetést módosítja.`;
  const fejoszlop = modositas
    ? `<th>Prevederi initial<br/>Előző<br/>költségvetés</th><th>Modificare prevederi<br/>Költségvetés módosítás</th><th>Prevederi<br/>final<br/>Végleges<br/>költségvetés</th>`
    : `<th>Prevederi<br/>Költségvetés</th>`;
  nyomtatDokumentum({
    cim: `${nev} ${ev}`,
    css: CSS + CSS_SZAMADAS,
    torzs: `${fedolap(o.fejlec, o.gyulekezetNev, jov, cimHu, cimRo, [jovahagyasMondat(jov), modositja])}
    <div class="oldal">
      <table class="fix sz">${tablaOszlopok(modositas ? 3 : 1)}<thead><tr>${TABLA_FEJ}${fejoszlop}</tr></thead>
      <tbody>${sorokHtml}</tbody></table>
      ${alairasTabla(o.fejlec, "Conducatorii unitatii,")}
    </div>`,
    oldal: oldalCss(LAP_SZAMADAS),
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Extras de cont (a hivatalos „extras de cont.pdf" egyeztető nyomtatvány): két keretezett rész egy A4 álló lapon
// ---------------------------------------------------------------------------------------------------------------------

const CSS_EXTRAS = `
  .doboz { border: 1.5px solid #000; padding: 1mm 1mm 4mm; margin-bottom: 4mm; font-size: 10pt; line-height: 1.25; }
  .doboz table { margin: 0 -1mm; width: calc(100% + 2mm); }
  .doboz th { height: 9mm; }
  .doboz td { height: 4.6mm; }
  .doboz p { margin: 2mm 0; }
  .katre { margin: 2mm 0 0 23%; }
  .pontsor { margin: 1mm 0 3mm; text-align: center; white-space: nowrap; overflow: hidden; }
  .kozep { text-align: center; margin: 2mm 0; }
  .alahuz { display: inline-block; border-bottom: 1px solid #000; min-width: 34mm; text-align: center; }
  .alahuz.hosszu { min-width: 68%; }
  .ex-alair { display: flex; justify-content: space-between; margin-top: 4mm; }
  /* hosszú tételsornál a rész egyben kerüljön a következő lapra, ne vágja ketté az aláírást */
  .egyben, .doboz + .doboz { page-break-inside: avoid; }
  .ex-alair > div { width: 42%; text-align: center; }
  .bek { padding-left: 14%; }
  .ex-vonal { margin-top: 5mm; }
`;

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
  const unit = f?.gyulekezetNevRo || f?.gyulekezetNev || o.gyulekezetNev;
  const sediul = [f?.postaiCim, f?.telepulesRo, f?.cimRo].filter(Boolean).join(", ");
  const sor = (cimke: string, ertek: string | null | undefined) => `<div>${cimke}${ertek ? ` &nbsp;&nbsp;${esc(ertek)}` : ""}</div>`;
  const tablaSorok = sorok.map((t) => `<tr><td>${esc(szoveg(t.iratTipus, t.iratszam, datumPont(t.datum)))}</td><td>${esc(tetelSzoveg(t, o.szamlak, o.tabla, false))}</td><td class="r">${pNulla(t.osszeg)}</td></tr>`);
  // a hivatalos lapon hét sor van
  while (tablaSorok.length < 7) tablaSorok.push(`<tr><td></td><td></td><td></td></tr>`);
  const pontok = ". . . . . . . . . . . . . . .";
  // csak a saját aláírásblokk kaphat pecsétet és aláírást; a másodikat az adós egység tölti ki
  const alairo = (sajat: boolean) =>
    `<div class="ex-alair"><div>Conducatorul unității,<div${sajat ? " data-pecset" : ""}>L.S.</div><div class="ex-vonal"${sajat ? ' data-alair="lelkesz"' : ""}>${pontok}</div></div><div>Conducatorul compartimentului<br/>fincanciar contabil<div class="ex-vonal">${pontok}</div></div></div>`;
  nyomtatDokumentum({
    cim: `Extras de cont ${szamla.kod}`,
    css: CSS + CSS_EXTRAS,
    torzs: `<div class="oldal">
      <div class="doboz">
        ${sor("Unitate", unit)}${sor("Cod fiscal", f?.codFiscal)}${sor("Sediul", sediul)}${sor("Judetul", f?.megyeKod)}${sor("Cont", szamla.iban)}${sor("Banca", szamla.bankNev)}${sor("Nr inreg:", "")}
        <div class="katre">Către</div>
        <div class="pontsor">. . . . . . . . . . . . . . . . . . . . . . .</div>
        <div class="kozep">EXTRAS DE CONT</div>
        <p>Conform dispozițiilor în vigoare, vă inștiințăm, în evidențele noastre contabile, la data de <span class="alahuz">${datumPont(o.ig)}</span> , unitatea dvs figureaza cu următoare debite:</p>
        <table class="fix">${oszlopok(33, 33, 34)}<thead><tr><th>Documentul<br/>(felul, numărul și data)</th><th>Explicații</th><th>Suma</th></tr></thead>
        <tbody>${tablaSorok.join("")}</tbody></table>
        <div class="egyben"><p>În termen de 5 zile de la primire urmează să ne restituiți acest extras confirmat pentru suma acceptată, iar în cazul constatării de diferențe să ne anexați nota explicativă cuprinzând obiecțiile dvs.. Prezentul extras de cont ține loc de conciliera conform procedurii arbitrale, în caz de neconfirmare, nerestutituire considerăm că acceptați debitul.</p>
        ${alairo(true)}</div>
      </div>
      <div class="doboz">
        <div>Unitate debitoare: <span class="alahuz hosszu">&nbsp;</span></div>
        <div>Nr inregistrare . . . . . . . din data de . . . . . . . .</div>
        <div class="katre">Către</div>
        <div style="margin-left:23%"><span class="alahuz" style="min-width:90%">${esc(unit)}</span></div>
        <p>Confirmăm prezentul extras de cont pentru suma de . . . . . . . . . . . . . . . . Lei,<br/>pentru achitarea căreia (se va completa după caz):</p>
        <div class="bek">a) am depus la (bancă, oficiul poștal, etc.) . . . . . . . . . . . . . cu documentul (ordin de plată, mandat, etc.) . . . . . . . . . . nr . . . . . . din data de . . . . . . . . . . . .<br/>b) urmează să efectuăm plata într-un termen de . . . . . . . . . . . . . . . .</div>
        <p>Obiecțiile noastre privind sumele din prezentu extras de cont sunt cuprinse în nota explicativă anexată.</p>
        ${alairo(false)}
      </div>
    </div>`,
    oldal: oldalCss(LAP_EXTRAS),
  });
}
