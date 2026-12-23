import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { LAPOZAS_CSS, lapozottOldalak } from "../../lib/nyomtatasLapozas";
import { datumRo, esc, lej } from "../../lib/gyulEv";
import { enekek, type Katekezis, type Latogatas, type Szolgalat } from "./common";

/**
 * A nyomtatható munkanaplók a hivatalos munkafüzet lapjai szerint (oszlopok, címek, lábléc). A szolgálati napló a
 * „Nyomtatható munkanapló” lapot követi, a katekézis és a családlátogatás a saját naplólapját.
 */

/** A munkafüzet gyülekezetnévként „… Református Egyházközség” feliratot használ. */
export const egyhazkozsegNev = (nev: string) => (/egyházközség/i.test(nev) ? nev : `${nev.replace(/\s+(Református|Ref\.)$/u, "")} Református Egyházközség`);

const CSS = `
  .lap { font: 10.5px/1.25 "Times New Roman", serif; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  .egyseg { font-weight: bold; font-size: 13px; text-align: center; }
  h1 { font-size: 15px; text-align: center; margin: 1mm 0 2.5mm; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #000; padding: .8mm 1.1mm; vertical-align: top; }
  th { font-weight: bold; text-align: center; font-size: 10px; vertical-align: middle; }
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
  oszlopok: number[]; // arányos szélességek
  fejsorok: string;
  sorok: string[];
  lab: (n: number) => string;
}

function nyomtat({ cim, fajlNev, gyul, fekvo, oszlopok, fejsorok, sorok, lab }: Lap) {
  const ossz = oszlopok.reduce((a, b) => a + b, 0);
  const colgroup = `<colgroup>${oszlopok.map((s) => `<col style="width:${((s / ossz) * 100).toFixed(2)}%">`).join("")}</colgroup>`;
  const oldalak = lapozottOldalak({
    css: CSS,
    szelessegMm: fekvo ? 277 : 186,
    magassagMm: fekvo ? 190 : 273,
    fej: `<div class="egyseg">${esc(egyhazkozsegNev(gyul))}</div><h1>${esc(cim)}</h1>`,
    thead: `${colgroup}<thead>${fejsorok}</thead>`,
    sorok: sorok.length ? sorok : [`<tr><td colspan="${oszlopok.length}" style="padding:6mm;text-align:center">Nincs bejegyzés.</td></tr>`],
    lablec: lab,
  });
  nyomtatDokumentum({ cim: fajlNev, css: CSS, torzs: oldalak, oldal: fekvo ? "size: A4 landscape; margin: 10mm;" : "size: A4 portrait; margin: 12mm;" });
}

const sz = (n: number | null) => (n === null ? "" : String(n));

export function szolgalatNyomtat(gyul: string, ev: number, sorok: Szolgalat[]) {
  nyomtat({
    cim: `Szolgálati munkanapló - ${ev}`,
    fajlNev: `Szolgálati munkanapló ${ev}`,
    gyul,
    fekvo: true,
    // a munkafüzet oszlopszélességei
    oszlopok: [4, 10.9, 22.4, 14.3, 14.3, 22.7, 4.4, 4.1, 16.3, 7.3, 15.7],
    fejsorok: `<tr><th rowspan="2">Sz.</th><th rowspan="2">Dátum</th><th rowspan="2">Szolgálat jellege</th><th rowspan="2">Bibliaolvasás</th><th rowspan="2">Alapige</th><th rowspan="2">Énekek</th><th colspan="2">Részt vett</th><th rowspan="2">Szolgált</th><th rowspan="2">P. pénz</th><th rowspan="2">Jegyzet</th></tr><tr><th>Férfi</th><th>Nő</th></tr>`,
    sorok: sorok.map(
      (s) =>
        `<tr><td class="c">${s.sorszam}</td><td class="c">${datumRo(s.datum)}</td><td>${esc(`${s.jelleg} ${s.napszak}`.trim())}</td><td>${esc(s.bibliaolvasas)}</td><td>${esc(s.alapige)}</td><td>${esc(enekek(s))}</td><td class="r">${sz(s.ferfi)}</td><td class="r">${sz(s.no)}</td><td>${esc(s.szolgalt)}</td><td class="r">${s.persely === null ? "" : lej(s.persely)}</td><td>${esc([s.megjegyzes, s.regi].filter(Boolean).join(" · "))}</td></tr>`,
    ),
    lab: lablec('Készítette: <span data-alair="keszito" data-vonalban></span>', "Ellenőrízte:"),
  });
}

export function katekezisNyomtat(gyul: string, ev: number, sorok: Katekezis[]) {
  nyomtat({
    cim: `A katekézis munkanaplója - ${ev}`,
    fajlNev: `Katekézis munkanapló ${ev}`,
    gyul,
    fekvo: true,
    oszlopok: [6, 11, 24, 8, 40, 9, 20, 24],
    fejsorok: `<tr><th>Sorszám</th><th>Dátum</th><th>Katekézis jellege</th><th>Részt vett</th><th>Tananyag</th><th>Persely pénz</th><th>A katekézist tartotta</th><th>Megjegyzés</th></tr>`,
    sorok: sorok.map(
      (s) =>
        `<tr><td class="c">${s.sorszam}</td><td class="c">${datumRo(s.datum)}</td><td>${esc(s.jelleg)}</td><td class="r">${sz(s.reszt)}</td><td>${esc(s.tananyag)}</td><td class="r">${s.persely === null ? "" : lej(s.persely)}</td><td>${esc(s.tartotta)}</td><td>${esc(s.megjegyzes)}</td></tr>`,
    ),
    lab: lablec('Készítette: <span data-alair="keszito" data-vonalban>____________________</span>', ""),
  });
}

export function latogatasNyomtat(gyul: string, ev: number, sorok: Latogatas[]) {
  nyomtat({
    cim: `Családlátogatási-beteglátogatási munkanapló - ${ev}`,
    fajlNev: `Családlátogatási munkanapló ${ev}`,
    gyul,
    fekvo: false,
    oszlopok: [7, 11, 6, 20, 22, 16, 28],
    fejsorok: `<tr><th>Sorszám</th><th>Dátum</th><th>CsL BL</th><th>A meglátogatott család neve</th><th>A meglátogatott család címe</th><th>Jelen volt</th><th>Jegyzet (Olvasott bibliai rész, ének, egyéb)</th></tr>`,
    sorok: sorok.map(
      (s) =>
        `<tr><td class="c">${s.sorszam}</td><td class="c">${datumRo(s.datum)}</td><td class="c">${esc(s.jelleg)}</td><td>${esc(s.csalad)}</td><td>${esc(s.cim)}</td><td>${esc(s.jelenVolt)}</td><td>${esc([s.jegyzet, s.regi].filter(Boolean).join(" · "))}</td></tr>`,
    ),
    lab: lablec('Készítette: <span data-alair="keszito" data-vonalban>____________________</span>', ""),
  });
}
