import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { LAPOZAS_CSS, lapozottOldalak } from "../../lib/nyomtatasLapozas";
import { esc, lej } from "../../lib/gyulEv";
import type { Katekezis, Latogatas, Szolgalat } from "./common";

/**
 * A nyomtatható munkanaplók a hivatalos munkafüzet lapjai szerint (oszlopok, címek, lábléc). A szolgálati napló a
 * „Nyomtatható munkanapló” lapot követi, a katekézis és a családlátogatás a saját naplólapját.
 */

/** A munkafüzet gyülekezetnévként „… Református Egyházközség” feliratot használ. */
export const egyhazkozsegNev = (nev: string) => (/egyházközség/i.test(nev) ? nev : `${nev.replace(/\s+(Református|Ref\.)$/u, "")} Református Egyházközség`);

/** ÉÉÉÉ/HH/NN, mint a munkafüzetben. */
const datumPer = (iso: string) => iso.slice(0, 10).replace(/-/g, "/");
/** Az énekek pontosvesszővel, szóköz nélkül (az Excel „Énekek” oszlopa). */
const enekSor = (s: Szolgalat) => [s.enek1, s.enek2, s.enek3, s.enek4, s.enek5, s.enek6].filter(Boolean).join(";");

const CSS = `
  .lap { font: 11pt/1.2 "Aptos Narrow", "Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  .egyseg { font-weight: bold; font-size: 12pt; text-align: center; }
  h1 { font-size: 11pt; text-align: center; margin: 1mm 0 2.5mm; }
  .nagy .egyseg { font-weight: normal; font-size: 14pt; }
  .nagy h1 { font-weight: normal; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #000; padding: .8mm 1.1mm; vertical-align: top; }
  th { font-weight: normal; text-align: left; font-size: 11pt; vertical-align: middle; }
  th { padding-left: .8mm; padding-right: .8mm; }
  .racs-halvany td { border-color: #bfbfbf; }
  .szurke th, .szurke td.sorsz { background: #f2f2f2; }
  td.r { text-align: right; white-space: nowrap; }
  td.c { text-align: center; white-space: nowrap; }
  ${LAPOZAS_CSS}
  .laplab-sor { gap: 6mm; }
`;

const lablec = (bal: string, kozep: string) => (n: number) =>
  `<div class="laplab-sor"><span>${bal}</span>${kozep ? `<span>${kozep}</span>` : ""}<span data-pecset="kicsi">PH</span><span>${n}. oldal</span></div>`;

interface Lap {
  cim: string;
  fajlNev: string;
  gyul: string;
  fekvo: boolean;
  /** A nyomtatható lap mérete és a margók (az Excel lapbeállítása). */
  margo: [number, number, number, number]; // fent, jobbra, lent, balra (mm)
  osztaly: string;
  oszlopok: number[]; // arányos szélességek
  fejsorok: string;
  sorok: string[];
  lab: (n: number) => string;
}

function nyomtat({ cim, fajlNev, gyul, fekvo, margo, osztaly, oszlopok, fejsorok, sorok, lab }: Lap) {
  const [fent, jobbra, lent, balra] = margo;
  const ossz = oszlopok.reduce((a, b) => a + b, 0);
  const colgroup = `<colgroup>${oszlopok.map((s) => `<col style="width:${((s / ossz) * 100).toFixed(2)}%">`).join("")}</colgroup>`;
  const oldalak = lapozottOldalak({
    css: CSS,
    szelessegMm: (fekvo ? 297 : 210) - balra - jobbra,
    magassagMm: (fekvo ? 210 : 297) - fent - lent,
    fej: `<div class="${osztaly}"><div class="egyseg">${esc(egyhazkozsegNev(gyul))}</div><h1>${esc(cim)}</h1></div>`,
    thead: `${colgroup}<thead class="${osztaly === "nagy" ? "szurke" : ""}">${fejsorok}</thead>`,
    sorok: sorok.length ? sorok : [`<tr><td colspan="${oszlopok.length}" style="padding:6mm;text-align:center">Nincs bejegyzés.</td></tr>`],
    lablec: lab,
  });
  nyomtatDokumentum({
    cim: fajlNev,
    css: CSS,
    torzs: `<div class="${osztaly === "nagy" ? "szurke" : "racs-halvany"}">${oldalak}</div>`,
    oldal: `size: A4 ${fekvo ? "landscape" : "portrait"}; margin: ${fent}mm ${jobbra}mm ${lent}mm ${balra}mm;`,
  });
}

const sz = (n: number | null) => (n === null ? "" : String(n));

export function szolgalatNyomtat(gyul: string, ev: number, sorok: Szolgalat[]) {
  nyomtat({
    cim: `Szolgálati munkanapló - ${ev}`,
    fajlNev: `Szolgálati munkanapló ${ev}`,
    gyul,
    // Nyomtathato_munkanaplo lap
    fekvo: true,
    margo: [13, 8, 10, 17],
    osztaly: "",
    oszlopok: [4, 10.9, 22.4, 14.3, 14.3, 22.4, 4.8, 4.1, 16, 7.3, 15.4],
    fejsorok: `<tr><th rowspan="2">Sz.</th><th rowspan="2">Dátum</th><th rowspan="2">Szolgálat jellege</th><th rowspan="2">Bibliaolvasás</th><th rowspan="2">Alapige</th><th rowspan="2">Énekek</th><th colspan="2">Részt vett</th><th rowspan="2">Szolgált</th><th rowspan="2">P.<br/>pénz</th><th rowspan="2">Jegyzet</th></tr><tr><th>Férfi</th><th>Nő</th></tr>`,
    sorok: sorok.map(
      (s) =>
        `<tr><td class="r">${s.sorszam}</td><td class="c">${datumPer(s.datum)}</td><td>${esc(`${s.jelleg} ${s.napszak}`.trim())}</td><td>${esc(s.bibliaolvasas)}</td><td>${esc(s.alapige)}</td><td>${esc(enekSor(s))}</td><td class="r">${sz(s.ferfi)}</td><td class="r">${sz(s.no)}</td><td>${esc(s.szolgalt)}</td><td class="r">${s.persely === null ? "" : lej(s.persely)}</td><td>${esc([s.megjegyzes, s.regi].filter(Boolean).join(" · "))}</td></tr>`,
    ),
    lab: lablec('Készítette: <span data-alair="keszito" data-vonalban></span>', "Ellenőrízte:"),
  });
}

export function katekezisNyomtat(gyul: string, ev: number, sorok: Katekezis[]) {
  nyomtat({
    cim: "A katekézis munkanaplója",
    fajlNev: `Katekézis munkanapló ${ev}`,
    gyul,
    // Katekezis lap
    fekvo: true,
    margo: [19, 18, 19, 18],
    osztaly: "nagy",
    oszlopok: [7.3, 11.3, 23.3, 6, 31.7, 8.4, 17, 25.9],
    fejsorok: `<tr><th>Sor<br/>szám</th><th>Dátum</th><th>Katekézis<br/>jellege</th><th>Részt<br/>vett</th><th>Tananyag</th><th>Persely<br/>pénz</th><th>A katekézist<br/>tartotta</th><th>Megjegyzés</th></tr>`,
    sorok: sorok.map(
      (s) =>
        `<tr><td class="r sorsz">${s.sorszam}</td><td class="c">${datumPer(s.datum)}</td><td>${esc(s.jelleg)}</td><td class="r">${sz(s.reszt)}</td><td>${esc(s.tananyag)}</td><td class="r">${s.persely === null ? "" : lej(s.persely)}</td><td>${esc(s.tartotta)}</td><td>${esc(s.megjegyzes)}</td></tr>`,
    ),
    lab: lablec('Készítette: <span data-alair="keszito" data-vonalban>_________________</span>', ""),
  });
}

export function latogatasNyomtat(gyul: string, ev: number, sorok: Latogatas[]) {
  nyomtat({
    cim: "Családlátogatási-beteglátogatási munkanapló",
    fajlNev: `Családlátogatási munkanapló ${ev}`,
    gyul,
    // Csaladlatogatas lap
    fekvo: false,
    margo: [15, 8, 19, 18],
    osztaly: "nagy",
    oszlopok: [5.1, 11.3, 5, 24.4, 16, 8.9, 20.3],
    fejsorok: `<tr><th>Sor<br/>szám</th><th>Dátum</th><th>CsL<br/>BL</th><th>A meglátogatott család neve</th><th>A meglátogatott<br/>család címe</th><th>Jelen volt</th><th>Jegyzet (Olvasott bibliai<br/>rész, ének, egyéb)</th></tr>`,
    sorok: sorok.map(
      (s) =>
        `<tr><td class="r sorsz">${s.sorszam}</td><td class="c">${datumPer(s.datum)}</td><td class="c">${esc(s.jelleg)}</td><td>${esc(s.csalad)}</td><td>${esc(s.cim)}</td><td>${esc(s.jelenVolt)}</td><td>${esc([s.jegyzet, s.regi].filter(Boolean).join(" · "))}</td></tr>`,
    ),
    lab: lablec('Készítette: <span data-alair="keszito" data-vonalban>___________________</span>', ""),
  });
}
