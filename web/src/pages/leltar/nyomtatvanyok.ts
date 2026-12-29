import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { LAPOZAS_CSS, lapozottOldalak } from "../../lib/nyomtatasLapozas";
import { datumRo, esc, lej } from "../../lib/gyulEv";
import { CSOPORTOK, csoportNev, type Hatarozat, type Targy } from "./common";

/**
 * A vagyonleltár nyomtatványai. A Leltár-munkafüzet lapjai szerint (az Excel a mérvadó): Leltárív (Leltariv), alapeszköz
 * nyilvántartási lap (Fisa), vagyonleltári jelentés (Vagyonleltari_jel), Registru inventar (Reg_Inv) és a törölt / felvett
 * tárgyak listája (Torolt_felvett). A leltárkönyv, a leltárszám-regiszter és a selejtezési jegyzőkönyv az Excelben nem külön
 * nyomtatvány. A lapokat a lapozó állítja össze.
 */

const CSS = `
  .lap { font: 11px/1.3 "Times New Roman", serif; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #000; padding: 0.6mm 1.2mm; vertical-align: middle; box-sizing: border-box; font-size: 9.5px; }
  th { font-weight: bold; text-align: center; background: #f2f2f2; }
  td.r { text-align: right; white-space: nowrap; }
  td.c { text-align: center; }
  tr.csop td { font-weight: bold; background: #e8e8e8; font-size: 10.5px; }
  tr.ossz td { font-weight: bold; background: #f2f2f2; }
  h1 { font-size: 15px; text-align: center; margin: 1mm 0 0; letter-spacing: .5px; }
  .egyseg { font-weight: bold; font-size: 12px; margin: 0; }
  .alcim { text-align: center; margin: 0 0 2.5mm; font-size: 11px; }
  .ro { font-weight: normal; font-style: italic; font-size: .9em; }
  .szoveg { margin: 2mm 0 3mm; font-size: 12px; }
  .zaro { margin-top: 5mm; font-size: 11px; }
  .alairas { display: flex; justify-content: space-around; gap: 8mm; margin-top: 11mm; text-align: center; }
  .alairas div { flex: 1; max-width: 62mm; border-top: 1px solid #000; padding-top: 1mm; }
  .fisa td { height: 6.5mm; font-size: 10.5px; }
  .fisa-adat th { width: 58mm; text-align: left; font-size: 10.5px; }
  .fisa-adat { margin-bottom: 4mm; }
  ${LAPOZAS_CSS}
`;

/** Az Excel nyomtatványlapjai: Arial, fekete rács, szürke kitöltés nélkül. */
const XLS_CSS = `${CSS}
  .lap { font: 10pt/1.2 Arial, "Liberation Sans", Helvetica, sans-serif; }
  th, td { font-size: 9pt; }
  th { background: none; vertical-align: middle; }
  .sima, .sima td, .sima th { border: 0; }
  .sima td { padding: 0.3mm 0; vertical-align: top; }
  .nyit { display: flex; justify-content: space-between; align-items: baseline; gap: 6mm; }
  .nagy { font-size: 12pt; font-weight: bold; }
  .kozep { text-align: center; }
  .jobb { text-align: right; }
  .vj td { height: 8.6mm; font-size: 10pt; padding: 0.3mm 1.5mm; }
  .vj th { font-size: 10pt; font-weight: bold; }
  .vj tr.vastag td { font-weight: bold; }
  .iv td { height: 4.9mm; }
  .szamsor th { font-weight: normal; }
  .biz { font-size: 9pt; }
  .biz td { height: 5.5mm; white-space: nowrap; }
  .fisa-fej td { border: 0; padding: 0.6mm 1mm; vertical-align: top; font-size: 8pt; }
  .fisa-fej td.ertek { font-size: 12pt; }
  .kitolt { font-size: 10pt; }
`;

const ALLO = { css: CSS, szelessegMm: 186, magassagMm: 277 };
const FEKVO = { css: CSS, szelessegMm: 277, magassagMm: 190 };

const nyomtat = (cim: string, torzs: string, fekvo: boolean) =>
  nyomtatDokumentum({ cim, css: CSS, torzs, oldal: fekvo ? "size: A4 landscape; margin: 10mm;" : "size: A4 portrait; margin: 10mm 12mm;" });

// az Excel lapok margói
const nyomtatXls = (cim: string, torzs: string, oldal: string) => nyomtatDokumentum({ cim, css: XLS_CSS, torzs, oldal });

/** ÉÉÉÉ-HH-NN -> ÉÉÉÉ.HH.NN. (az Excel lapjain így áll) */
const datumPont = (iso: string) => `${iso.slice(0, 10).replace(/-/g, ".")}.`;
/** „2027. december 31.” */
const datumSzoveg = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("hu-HU", { year: "numeric", month: "long", day: "numeric" });

const lablec = (oldal: number, oldalDb: number) =>
  `<div class="laplab-sor"><span>Készítette / <span class="ro">Întocmit</span>: <span data-alair="keszito" data-vonalban>______________________</span></span><span>${oldal}. oldal / ${oldalDb}</span></div>`;

const fej = (gyulekezetNev: string, cim: string, alcim: string) =>
  `<p class="egyseg">${esc(gyulekezetNev)}</p><h1>${cim}</h1><p class="alcim">${alcim}</p>`;

const alairas = (...nevek: [string, string][]) =>
  `<div class="alairas">${nevek.map(([hu, ro]) => `<div${hu === "Lelkipásztor" ? ' data-alair="lelkesz" data-pecset' : ""}>${hu}<br/><span class="ro">${ro}</span></div>`).join("")}</div>`;

const osszead = (ertekek: number[]) => ertekek.reduce((o, v) => o + Math.round(v * 100), 0) / 100;

/** Leltárkönyv: minden tárgy (a selejtezettek is), tárgycsoportonként, a selejtezés határozatával. */
export function leltarKonyv(gyulekezetNev: string, targyak: Targy[]) {
  const sorok: string[] = [];
  for (const c of CSOPORTOK) {
    const tetelek = targyak.filter((t) => t.csoport === c.id);
    if (tetelek.length === 0) continue;
    sorok.push(`<tr class="csop" data-egyutt><td colspan="10">${c.nev}</td></tr>`);
    for (const t of tetelek) {
      const selejtezes = t.selejtezesek
        .filter((s) => !s.sztorno)
        .map((s) => `${esc(s.hatarozatSzam)} / ${datumRo(s.hatarozatDatuma)}: ${esc(s.mennyisegSzoveg)} ${esc(t.mertekEgyseg)}`)
        .join("<br/>");
      sorok.push(`<tr>
        <td class="c">${t.leltariSzam}</td>
        <td>${esc(t.megnevezes)}${t.leiras ? ` – ${esc(t.leiras)}` : ""}${t.vedett ? " <em>(nem selejtezhető)</em>" : ""}</td>
        <td class="c">${[t.beszerzesDatuma && datumRo(t.beszerzesDatuma), esc(t.beszerzesModja)].filter(Boolean).join("<br/>")}</td>
        <td class="c">${esc(t.mertekEgyseg)}</td>
        <td class="r">${esc(t.mennyisegSzoveg)}</td>
        <td class="r">${lej(t.egysegErtek)}</td>
        <td class="r">${lej(t.beszerzesiErtek)}</td>
        <td>${esc(t.hely)}</td>
        <td>${selejtezes}</td>
        <td>${esc(t.megjegyzes)}</td>
      </tr>`);
    }
    sorok.push(
      `<tr class="ossz"><td colspan="6">${c.nev} – jelenlegi állomány értéke (selejtezettek nélkül)</td><td class="r">${lej(osszead(tetelek.map((t) => t.ertek)))}</td><td colspan="3"></td></tr>`,
    );
  }
  sorok.push(`<tr class="ossz"><td colspan="6">Mindösszesen</td><td class="r">${lej(osszead(targyak.map((t) => t.ertek)))}</td><td colspan="3"></td></tr>`);
  nyomtat(
    "Leltárkönyv",
    lapozottOldalak({
      ...FEKVO,
      fej: fej(gyulekezetNev, "LELTÁRKÖNYV", `<span class="ro">Registrul-inventar</span> – vagyonleltár (lej)`),
      thead: `<thead><tr>
        <th style="width:5%">Leltári<br/>szám</th><th style="width:22%">Megnevezés, leírás</th><th style="width:9%">Beszerzés<br/>ideje, módja</th>
        <th style="width:4%">Me.</th><th style="width:6%">Mennyiség</th><th style="width:8%">Egység&shy;érték</th><th style="width:9%">Beszerzési<br/>érték</th>
        <th style="width:11%">Hely</th><th style="width:15%">Selejtezés (presbiteri határozat száma, dátuma)</th><th>Meg&shy;jegyzés</th>
      </tr></thead>`,
      sorok,
      zaro: (db) => `<div class="zaro">A leltárkönyv ${db} számozott lapot tartalmaz, átfűzve és hitelesítve. Kelt: ______________________
        ${alairas(["Lelkipásztor", "Preot"], ["Főgondnok / gondnok", "Curator"])}</div>`,
      lablec,
    }),
    true,
  );
}

/** A beszerzés napja plusz a használati évek: ekkorra amortizálódik teljesen. */
function evekkelKesobb(datum: string, evek: number): string {
  const d = new Date(`${datum.slice(0, 10)}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + evek);
  return d.toISOString().slice(0, 10);
}

/**
 * Alapeszköz nyilvántartási lapja (Fişa mijlocului fix, a leltár-munkafüzet „Fisa" lapja): tárgyanként egy A4-es álló lap,
 * balra a megnevezés és a tartozékok, jobbra a kategória, besorolási kód, dátumok, használati idő és amortizáció, alul az
 * értékváltozások táblája. A besorolási kód kézzel töltendő; a használati idő elhagyható (akkor üres vonal marad).
 */
export function alapeszkozLapok(gyulekezetNev: string, targyak: Targy[], hasznalatiEv: number | null) {
  const vonal = "_________";
  const lapok = targyak.map((t) => {
    const mozgasok = [
      { datum: t.beszerzesDatuma, irat: esc(t.beszerzesModja), muvelet: "Val. Initiala - Kezdeti érték", db: t.mennyisegSzoveg, be: t.beszerzesiErtek, ki: 0 },
      ...t.selejtezesek
        .filter((s) => !s.sztorno)
        .map((s) => ({ datum: s.hatarozatDatuma as string | null, irat: esc(s.hatarozatSzam), muvelet: "Scoatere din evidență - Selejtezés", db: s.mennyisegSzoveg, be: 0, ki: s.ertek })),
    ];
    let egyenleg = 0;
    const sorok = mozgasok.map((m) => {
      egyenleg = osszead([egyenleg, m.be, -m.ki]);
      return `<tr><td class="c">${t.leltariSzam}</td><td>${[m.datum ? datumPont(m.datum) : "", m.irat].filter(Boolean).join(" ")}</td><td>${m.muvelet}</td><td class="r">${esc(m.db)}</td>
        <td class="r">${m.be ? lej(m.be) : ""}</td><td class="r">${m.ki ? lej(m.ki) : ""}</td><td class="r">${lej(egyenleg)}</td></tr>`;
    });
    const ures = `<tr>${"<td></td>".repeat(7)}</tr>`.repeat(Math.max(0, 18 - sorok.length));
    const jobb = (ro: string, hu: string, ertek: string) => `<p style="margin:0 0 5mm">${ro}<br/>${hu}<br/><span class="kitolt">${ertek}</span></p>`;
    return `<div class="oldal">
      <p style="margin:0;font-size:9pt">Unitate / Egység: ${esc(gyulekezetNev)}</p>
      <table class="sima" style="margin:2mm 0 4mm"><tbody><tr>
        <td style="width:60%;padding-right:4mm">
          <p style="margin:0;font-size:12pt">Fişa mijlocului fix</p>
          <p style="margin:0 0 6mm;font-size:12pt">Alapeszköz nyilvántartási lapja</p>
          <p style="margin:0">Denumirea mijlocului fix şi caracteristicile tehnice<br/>Alapeszköz megnevezése, tulajdonságai</p>
          <p style="margin:2mm 0 10mm;font-size:14pt;min-height:18mm">${esc(t.megnevezes)}${t.leiras ? ` – ${esc(t.leiras)}` : ""}</p>
          <p style="margin:0">Accesorii / Tartozékok</p>
        </td>
        <td style="width:40%;font-size:8pt">
          ${jobb("Categoria:", "", csoportNev(t.csoport))}
          ${jobb("Codul de clasificare:", "", vonal)}
          ${jobb("Data darii in folosinta:", "Használat kezdete:", t.beszerzesDatuma ? datumPont(t.beszerzesDatuma) : vonal)}
          ${jobb("Data amortiz. complete:", "Teljes amortizáció időpontja:", hasznalatiEv && t.beszerzesDatuma ? datumPont(evekkelKesobb(t.beszerzesDatuma, hasznalatiEv)) : vonal)}
          ${jobb("Durata de serviciu normata:", "Használati idő:", hasznalatiEv ? String(hasznalatiEv) : vonal)}
          ${jobb("Norma de amortiz:", "Amortizációs kulcs:", hasznalatiEv ? `${(100 / hasznalatiEv).toLocaleString("hu-HU", { maximumFractionDigits: 2 })} %` : vonal)}
        </td>
      </tr></tbody></table>
      <table class="iv">
        <thead>
          <tr><th style="width:10%">Nr inventar</th><th style="width:18%">Documentul<br/>data felul nr</th><th style="width:28%">Operatii care privesc miscarea<br/>(crest.sau dim.) valorii mijlocului fix</th>
            <th style="width:5%">Buc.</th><th style="width:13%">Debit</th><th style="width:13%">Credit</th><th style="width:13%">Sold</th></tr>
          <tr><th>Leltári sz.</th><th>Irat</th><th>Értékváltozások</th><th>Db</th><th>Bevétel</th><th>Kiadás</th><th>Egyenleg</th></tr>
        </thead>
        <tbody>${sorok.join("")}${ures}</tbody>
      </table>
    </div>`;
  });
  nyomtatXls("Alapeszköz nyilvántartási lapok", lapok.join(""), "size: A4 portrait; margin: 14mm 13mm 11mm 18mm;");
}

/** Leltárszám-regiszter: a leltári számok időrendben (a szám a tárgyon is szerepel). */
export function leltarSzamRegiszter(gyulekezetNev: string, targyak: Targy[]) {
  const sorok = [...targyak]
    .sort((a, b) => a.leltariSzam - b.leltariSzam)
    .map(
      (t) => `<tr><td class="c">${t.leltariSzam}</td><td>${esc(t.megnevezes)}</td><td class="c">${CSOPORTOK.find((c) => c.id === t.csoport)?.nev}</td>
        <td class="c">${t.beszerzesDatuma ? datumRo(t.beszerzesDatuma) : ""}</td><td>${esc(t.hely)}</td><td class="c">${t.maradek <= 0 ? "selejtezve" : ""}</td></tr>`,
    );
  nyomtat(
    "Leltárszám-regiszter",
    lapozottOldalak({
      ...ALLO,
      fej: fej(gyulekezetNev, "LELTÁRSZÁM-REGISZTER", `<span class="ro">Registrul numerelor de inventar</span>`),
      thead: `<thead><tr>
        <th style="width:9%">Leltári szám<br/><span class="ro">Nr. inv.</span></th><th>Megnevezés<br/><span class="ro">Denumirea</span></th>
        <th style="width:17%">Tárgycsoport<br/><span class="ro">Grupa</span></th><th style="width:12%">Beszerzés<br/><span class="ro">Achiziție</span></th>
        <th style="width:18%">Hely<br/><span class="ro">Locul</span></th><th style="width:11%">Megjegyzés<br/><span class="ro">Obs.</span></th>
      </tr></thead>`,
      sorok: sorok.length ? sorok : ['<tr><td colspan="6">Nincs leltári tárgy.</td></tr>'],
      lablec,
    }),
    false,
  );
}

export interface LeltarivAdat {
  datum: string;
  osszeg: number;
  csoportok: {
    csoport: string;
    nev: string;
    nevRo: string;
    osszeg: number;
    sorok: { leltariSzam: number; megnevezes: string; leiras: string | null; mertekEgyseg: string; mennyiseg: string; egysegErtek: number; ertek: number; hely: string | null; faj: JelentesFaj }[];
  }[];
}

export type JelentesFaj = "FOLD" | "ALAPESZKOZ" | "CSEKELY" | "KONYV" | "KEGYSZER" | "KARPOTLASI" | "BIZOMANYI";

/** A Leltariv lap tárgycsoportjai, az Excel sorrendjében és feliratával. */
const IV_FAJOK: { faj: JelentesFaj; nev: string }[] = [
  { faj: "FOLD", nev: "Terenuri / Telkek, földek, erdők" },
  { faj: "ALAPESZKOZ", nev: "Mijloace fixe / Alapeszközök" },
  { faj: "CSEKELY", nev: "Obiecte de inventar / Csekély értékű leltári tárgyak" },
  { faj: "KEGYSZER", nev: "Obiecte de cult / Kegyszerek" },
  { faj: "KONYV", nev: "Cărți / Könyvek" },
  { faj: "KARPOTLASI", nev: "Titluri de proprietate, Acțiuni / Kárpótlási jegyek, részvények" },
  { faj: "BIZOMANYI", nev: "Consignație / Bizományi" },
];

const IV_SZELESSEG = [3, 33.2, 8.3, 7.1, 8.2, 8.2, 9.1, 8.2, 7.3, 7.4];
const ivCols = IV_SZELESSEG.map((w) => `<col style="width:${w}%"/>`).join("");

/**
 * Leltárív / Lista de inventariere (Leltariv lap, fekvő A4) a választott napon meglévő tárgyakról, tárgycsoportonként külön.
 * Minden lap alján az átvitel (az utolsón az összesen) és a leltározó bizottság sorai; a 2. laptól az áthozat.
 */
export function leltariv(gyulekezetNev: string, l: LeltarivAdat) {
  const mind = l.csoportok.flatMap((c) => c.sorok);
  const lap = { css: XLS_CSS, szelessegMm: 285, magassagMm: 188 };
  const nevek = "1__________________&nbsp; 2__________________&nbsp; 3__________________";
  const lablecIv = (oldal: number, oldalDb: number) =>
    `<table class="iv">${ivCols}<tbody><tr><td></td><td colspan="5"><b>${oldal < oldalDb ? "De reportat - Átvitel:" : "Total - Összesen:"}</b></td><td class="r"><b>__KI__</b></td><td class="r"><b>__KI__</b></td><td></td><td></td></tr></tbody></table>
    <table class="sima biz" style="margin-top:2mm"><tbody>
      <tr><td style="width:66%">Comisia de inventariere / Leltározó bizottság</td><td style="width:17%">Átadó*</td><td>Átvevő*</td></tr>
      <tr><td>Numele şi prenumele / Név &nbsp;&nbsp; ${nevek}</td><td>_________________</td><td>________________</td></tr>
      <tr><td>Semnătura / Aláírás &nbsp;&nbsp; ${nevek}</td><td>_________________</td><td>________________</td></tr>
      <tr><td colspan="2">* Átadás - átvétel esetén</td><td class="jobb">pg. ${oldal}</td></tr>
    </tbody></table>`;

  const reszek = IV_FAJOK.map(({ faj, nev }) => {
    const tetelek = mind.filter((s) => s.faj === faj).sort((a, b) => a.leltariSzam - b.leltariSzam);
    if (tetelek.length === 0) return "";
    const sorok = tetelek.map(
      (s, i) => `<tr data-v="${s.ertek}"><td class="r">${i + 1}</td><td>${esc(s.megnevezes)}${s.leiras ? ` ${esc(s.leiras)}` : ""}</td><td class="c">${s.leltariSzam}</td><td class="c">${esc(s.mertekEgyseg)}</td>
        <td class="r">${esc(s.mennyiseg)}</td><td class="r">${lej(s.egysegErtek)}</td><td class="r">${lej(s.ertek)}</td><td class="r">${lej(s.ertek)}</td><td></td><td></td></tr>`,
    );
    const html = lapozottOldalak({
      ...lap,
      fej: `<div class="nyit"><span>Erdélyi Református Egyházkerület</span><span>${nev}</span></div>
        <div class="nyit" style="align-items:center"><span class="nagy" style="width:34%">${esc(gyulekezetNev)}</span><span class="nagy kozep" style="flex:1">LISTA DE INVENTARIERE<br/>LELTÁRÍV</span><span class="jobb" style="width:34%;font-weight:bold">Data / Dátum: ${datumPont(l.datum)}</span></div>
        <div style="height:2mm"></div>`,
      thead: `<thead><tr>
        <th style="width:3%" rowspan="2">Nr crt.<br/>S.sz.</th><th style="width:33.2%" rowspan="2">Denumirea bunurilor inventariate<br/>Felleltározott tárgyak elnevezése</th><th style="width:8.3%" rowspan="2">Cod<br/>Leltári sz.</th>
        <th style="width:7.1%" rowspan="2">U.M.<br/>M.E.</th><th style="width:8.2%" rowspan="2">Cant<br/>Meny</th><th style="width:8.2%" rowspan="2">Pret u. contabil<br/>Könyvelési e.ár</th><th style="width:9.1%" rowspan="2">Val. contabilă<br/>Könyvelési ért.</th>
        <th style="width:8.2%" rowspan="2">Valoare de inventar<br/>Leltári érték</th><th style="width:14.7%" colspan="2">Deprecierea / Leérékelés</th></tr>
        <tr><th style="width:7.3%">Valoarea<br/>Érték</th><th style="width:7.4%">Motivul<br/>Magyarazat</th></tr>
        <!--SZ--><tr class="szamsor"><th></th><th>I.</th><th>II.</th><th>III.</th><th>IV.</th><th>V.</th><th>VI.</th><th>VII.</th><th></th><th></th></tr><!--/SZ--></thead>`,
      sorok,
      lablec: lablecIv,
    });
    // az átvitelt / áthozatot laponként a sorok értékéből számoljuk (a lapozó csak a kész lapokat adja vissza)
    let eddig = 0;
    return html
      .split('<div class="oldal lapozott"')
      .map((resz, n) => {
        if (n === 0) return resz;
        const athozat = eddig;
        eddig = osszead([eddig, ...[...resz.matchAll(/data-v="([-\d.]+)"/g)].map((m) => Number(m[1]))]);
        const kiirt = resz.replace(/__KI__/g, lej(eddig));
        if (n === 1) return kiirt;
        return kiirt.replace(
          /<!--SZ-->[\s\S]*?<!--\/SZ-->/,
          `<tr class="szamsor"><th></th><th colspan="5" style="text-align:left">Raport din pagina precedenta - Áthozat az előző oldalról</th><th>${lej(athozat)}</th><th>${lej(athozat)}</th><th></th><th></th></tr>`,
        );
      })
      .join('<div class="oldal lapozott"');
  });
  nyomtatXls(`Leltárív ${l.datum}`, reszek.join(""), "size: A4 landscape; margin: 13mm 6mm 9mm;");
}

/** Selejtezési jegyzőkönyv egy presbiteri határozathoz. */
export function selejtezesiJegyzokonyv(gyulekezetNev: string, h: Hatarozat) {
  const sorok = h.sorok.map(
    ({ targy: t, selejtezes: s }, i) => `<tr><td class="c">${i + 1}</td><td class="c">${t.leltariSzam}</td><td>${esc(t.megnevezes)}</td><td class="c">${esc(t.mertekEgyseg)}</td>
      <td class="r">${esc(s.mennyisegSzoveg)}</td><td class="r">${lej(t.egysegErtek)}</td><td class="r">${lej(s.ertek)}</td><td>${esc(s.ok)}</td></tr>`,
  );
  sorok.push(`<tr class="ossz"><td></td><td></td><td>Összesen / <span class="ro">Total</span></td><td></td><td></td><td></td><td class="r">${lej(h.ertek)}</td><td></td></tr>`);
  nyomtat(
    `Selejtezési jegyzőkönyv ${h.szam}`,
    lapozottOldalak({
      ...ALLO,
      fej: `${fej(gyulekezetNev, "SELEJTEZÉSI JEGYZŐKÖNYV<br/>PROCES-VERBAL DE CASARE", "")}
        <p class="szoveg">A presbitérium <b>${datumRo(h.datum)}</b> keltű, <b>${esc(h.szam)}</b> számú határozata alapján az alább felsorolt tárgyakat selejtezzük és a leltárból töröljük.<br/>
        <span class="ro">În baza hotărârii presbiteriului nr. ${esc(h.szam)} din ${datumRo(h.datum)}, bunurile de mai jos se casează și se scad din inventar.</span></p>`,
      thead: `<thead><tr>
        <th style="width:5%">S.sz.<br/><span class="ro">Nr.</span></th><th style="width:8%">Leltári sz.<br/><span class="ro">Nr. inv.</span></th><th>Megnevezés<br/><span class="ro">Denumirea</span></th>
        <th style="width:6%">M.E.<br/><span class="ro">U.M.</span></th><th style="width:8%">Mennyiség<br/><span class="ro">Cant.</span></th><th style="width:11%">Egységár<br/><span class="ro">Preț u.</span></th>
        <th style="width:11%">Érték<br/><span class="ro">Valoare</span></th><th style="width:19%">A selejtezés oka<br/><span class="ro">Motivul</span></th>
      </tr></thead>`,
      sorok,
      zaro: `<div class="zaro">Kelt / <span class="ro">Data</span>: ______________________
        ${alairas(["Lelkipásztor", "Preot"], ["Főgondnok / gondnok", "Curator"])}
        ${alairas(["Bizottsági tag", "Membru"], ["Bizottsági tag", "Membru"], ["Bizottsági tag", "Membru"])}
        <p style="margin-top:6mm">Egy példány az irattárba kerül (6/1. iratgyűjtő).</p></div>`,
      lablec,
    }),
    false,
  );
}

interface Mozgas4 {
  elozo: number;
  bevetel: number;
  kiadas: number;
  egyenleg: number;
}

export interface VagyonleltarAdat {
  ev: number;
  datum: string;
  sorok: { targycsoport: string; elozoEgyenleg: number; bevetel: number; kiadas: number; egyenleg: number }[];
  osszes: { targycsoport: string; elozoEgyenleg: number; bevetel: number; kiadas: number; egyenleg: number };
  jelentes: {
    egyhazkerulet: string;
    egyhazmegye: string;
    sorok: Record<JelentesFaj, Mozgas4>;
    penz: Mozgas4;
    szamlak: { tipus: string; nev: string; egyenleg: number }[];
    tartozas: { elozo: number; egyenleg: number };
    kinnlevoseg: { elozo: number; egyenleg: number };
  };
}

const NULLA: Mozgas4 = { elozo: 0, bevetel: 0, kiadas: 0, egyenleg: 0 };
const OSZLOPOK = ["elozo", "bevetel", "kiadas", "egyenleg"] as const;
const osszeg4 = (sorok: Mozgas4[]): Mozgas4 => ({
  elozo: osszead(sorok.map((s) => s.elozo)),
  bevetel: osszead(sorok.map((s) => s.bevetel)),
  kiadas: osszead(sorok.map((s) => s.kiadas)),
  egyenleg: osszead(sorok.map((s) => s.egyenleg)),
});

/** A jelentés anyagraktári sora (a szerver a csoportsorok utolsójaként adja). */
const raktarSor = (v: VagyonleltarAdat): Mozgas4 => {
  const r = v.sorok[v.sorok.length - 1];
  return r ? { elozo: r.elozoEgyenleg, bevetel: r.bevetel, kiadas: r.kiadas, egyenleg: r.egyenleg } : NULLA;
};

/** Vagyonleltári jelentés (Vagyonleltari_jel lap): egyetlen álló A4-es lap, az esperesi és a helyi aláírásokkal. */
export function vagyonleltarJelentes(gyulekezetNev: string, v: VagyonleltarAdat) {
  const j = v.jelentes;
  const leltari = [j.sorok.FOLD, j.sorok.ALAPESZKOZ, j.sorok.CSEKELY, j.sorok.KONYV, j.sorok.KEGYSZER, NULLA, raktarSor(v), j.sorok.KARPOTLASI, j.sorok.BIZOMANYI];
  const s11 = osszeg4(leltari);
  const s10 = j.sorok.BIZOMANYI;
  // 16. sor: 11 - 10 + 13 - 14 + 15 (a tartozás és a kinnlevőség csak az egyenlegekben szerepel)
  const s16: Mozgas4 = {
    elozo: osszead([s11.elozo, -s10.elozo, j.penz.elozo, -j.tartozas.elozo, j.kinnlevoseg.elozo]),
    bevetel: osszead([s11.bevetel, -s10.bevetel, j.penz.bevetel]),
    kiadas: osszead([s11.kiadas, -s10.kiadas, j.penz.kiadas]),
    egyenleg: osszead([s11.egyenleg, -s10.egyenleg, j.penz.egyenleg, -j.tartozas.egyenleg, j.kinnlevoseg.egyenleg]),
  };
  const leirasra = osszead([j.sorok.FOLD, j.sorok.ALAPESZKOZ, j.sorok.CSEKELY, j.sorok.KONYV, j.sorok.KEGYSZER, j.sorok.KARPOTLASI, j.sorok.BIZOMANYI].map((s) => s.kiadas));

  const sor = (n: number, nev: string, s: Mozgas4, osztaly = "") =>
    `<tr class="${osztaly}"><td class="r">${n}</td><td>${nev}</td>${OSZLOPOK.map((o) => `<td class="r">${lej(s[o])}</td>`).join("")}</tr>`;
  const xSor = (n: number, nev: string) => `<tr class="vastag"><td class="r">${n}</td><td class="c">${nev}</td>${'<td class="c">x</td>'.repeat(4)}</tr>`;
  const adossag = (n: number, nev: string, s: { elozo: number; egyenleg: number }) =>
    `<tr><td class="r">${n}</td><td>${nev}</td><td class="r">${lej(s.elozo)}</td><td class="c">x</td><td class="c">x</td><td class="r">${lej(s.egyenleg)}</td></tr>`;
  const vonal = "____________________";

  nyomtatXls(
    `Vagyonleltári jelentés ${v.ev}`,
    `<div class="oldal">
      <div class="nyit"><span class="nagy">${esc(j.egyhazkerulet)}</span><span style="font-size:8pt">Esperes aláírása</span></div>
      <div class="nyit"><span class="nagy">${esc(j.egyhazmegye)}</span><span style="font-size:8pt">PH</span></div>
      <p style="margin:1mm 0;font-size:9pt">Egyházmegyei iktatószám:_____________</p>
      <p class="nagy" style="margin:0">${esc(gyulekezetNev)}</p>
      <p style="margin:1mm 0;font-size:9pt">Egyházközségi iktatószám: _____________</p>
      <p class="nagy kozep" style="margin:3mm 0">Vagyonleltári jelentés a ${v.ev}. évről</p>
      <p style="margin:0">Alulírottak, a leltározó bizottság tagjai, tisztelettel jelentjük, hogy elvégeztük az egyházközség ingó és<br/>ingatlan javainak leltározását a ${datumSzoveg(v.datum)} állapot szerint.<br/>A leltározás eredménye a következő:</p>
      <table class="vj" style="table-layout:fixed;margin-top:1mm">
        <thead><tr><th style="width:5.2%">Sz.</th><th style="width:37.2%;text-align:left">Tárgycsoport</th><th style="width:14.4%">Előző évi<br/>egyenleg<br/>a.</th><th style="width:14.4%">Bejövetel<br/>/Bevétel<br/>b.</th><th style="width:14.4%">Törlés<br/>/Kiadás<br/>c.</th><th style="width:14.4%">Év végi<br/>egyenleg<br/>a+b-c</th></tr></thead>
        <tbody>
          ${xSor(1, "Leltári értékek")}
          ${sor(2, "Földek, telkek, erdők, temetők,<br/>udvarok, stb.", leltari[0])}
          ${sor(3, "Alapeszközök (épületek, szállítási<br/>eszközök, berendezési tárgyak, stb.)", leltari[1])}
          ${sor(4, "Csekély értékű leltári tárgyak", leltari[2])}
          ${sor(5, "Könyvek", leltari[3])}
          ${sor(6, "Kegyszerek", leltari[4])}
          ${sor(7, "Folyó beruházások", leltari[5])}
          ${sor(8, "Anyagraktári készletek", leltari[6])}
          ${sor(9, "Kárpótlási jegyek és részvények", leltari[7])}
          ${sor(10, "Más intézménytől használatba<br/>kapott tárgyak (bizományi)", leltari[8])}
          ${sor(11, "Lelt. ért. összesen (2 + . . . + 10)", s11, "vastag")}
          ${xSor(12, "Pénztári helyzet")}
          ${sor(13, "Készpénz és banki egyenleg", j.penz)}
          ${adossag(14, "Tartozások", j.tartozas)}
          ${adossag(15, "Kinnlevőségek", j.kinnlevoseg)}
          ${sor(16, "Összvagyon ( 11-10+13-14+15)", s16, "vastag")}
        </tbody>
      </table>
      <p style="margin:4mm 0 0">A leltározó bizottság megállapítja, hogy az egyházközség összes vagyona a ${datumSzoveg(v.datum)} állapot szerint: ${lej(s16.egyenleg)} lej (RON).<br/>A bizottság leírásra javasol ${lej(leirasra)} lei értékben javakat, a mellékelt leltárív szerint.</p>
      <p style="margin:3mm 0 1mm">Kelt: _____________________</p>
      <table class="sima" style="width:55%;margin-left:40%"><tbody>
        <tr><td colspan="3">Leltározó bizottsági tagok:</td></tr>
        <tr><td style="width:6%"></td><td style="width:52%">Név</td><td>Aláírás</td></tr>
        ${[1, 2, 3, 4].map((n) => `<tr><td>${n}</td><td>__________________</td><td>${vonal}</td></tr>`).join("")}
      </tbody></table>
      <p style="margin:3mm 0 8mm">Jelen jelentést tárgyalta és jóváhagyta a presbitérium a ___________ tartott gyűlésén ____ szám alatt.</p>
      <div class="nyit" style="padding:0 12mm 0 6mm"><span data-alair="lelkesz">Lelkipásztor</span><span>Gondnok</span><span data-pecset="">PH</span></div>
    </div>`,
    "size: A4 portrait; margin: 12mm 12mm 9mm 18mm;",
  );
}

/** Registru inventar (Reg_Inv lap): a leltározott elemek összesítője a pénztárral, bankszámlákkal, követelésekkel, adósságokkal. */
export function registruInventar(gyulekezetNev: string, v: VagyonleltarAdat) {
  const j = v.jelentes;
  const kassza = osszead(j.szamlak.filter((s) => s.tipus === "KASSZA").map((s) => s.egyenleg));
  const sorok: [string, number][] = [
    ["Mijloace fixe", j.sorok.ALAPESZKOZ.egyenleg],
    ["Terenuri si amplasamenturi", j.sorok.FOLD.egyenleg],
    ["Investii in curs", 0],
    ["Obiecte de inventar", j.sorok.CSEKELY.egyenleg],
    ["Cărţi", j.sorok.KONYV.egyenleg],
    ["Obiecte de cult", j.sorok.KEGYSZER.egyenleg],
    ["Acțiuni și titluri de proprietate", j.sorok.KARPOTLASI.egyenleg],
    ["Custodie", j.sorok.BIZOMANYI.egyenleg],
    ["Casa", kassza],
    ...j.szamlak.filter((s) => s.tipus !== "KASSZA").map((s): [string, number] => [`Banca cont: ${esc(s.nev)}`, s.egyenleg]),
    ["Creante", j.kinnlevoseg.egyenleg],
    ["Datorii", j.tartozas.egyenleg],
  ];
  const total = osszead(sorok.map(([nev, e]) => (nev === "Datorii" ? -e : e)));
  const nap = v.datum.slice(0, 10).split("-").reverse().join(".");
  nyomtatXls(
    `Registru inventar ${v.ev}`,
    `<div class="oldal">
      <p style="margin:0;font-size:12pt">Unitate: ${esc(gyulekezetNev)}</p>
      <p class="kozep" style="margin:6mm 0 1mm;font-size:14pt;font-weight:bold">REGISTRU INVENTAR</p>
      <p class="kozep nagy" style="margin:0 0 5mm">la data de:&nbsp; ${nap}</p>
      <table class="vj" style="table-layout:fixed">
        <thead><tr><th style="width:5%">Nr</th><th style="width:47%">Recapitulatia elementelor inventariate</th><th style="width:23%">Valoare contabilă</th><th style="width:25%">Valoare de inventar</th></tr></thead>
        <tbody>${sorok.map(([nev, e], i) => `<tr><td class="r">${i + 1}</td><td>${nev}</td><td class="r">${lej(e)}</td><td class="r">${lej(e)}</td></tr>`).join("")}
          <tr class="vastag"><td></td><td>Total: </td><td class="r">${lej(total)}</td><td class="r">${lej(total)}</td></tr></tbody>
      </table>
      <div class="nyit" style="margin-top:14mm;padding:0 14mm"><span data-alair="keszito">Intocmit:</span><span>Verificat</span></div>
    </div>`,
    "size: A4 portrait; margin: 19mm 18mm;",
  );
}

/** A leltárból törölt, illetve a leltárba felvett tárgyak listája egy időszakban (Torolt_felvett lap, fekvő A4). */
export function toroltFelvettLista(gyulekezetNev: string, targyak: Targy[], fajta: "torolt" | "felvett", tol: string, ig: string) {
  const benne = (d: string | null) => d !== null && d.slice(0, 10) >= tol && d.slice(0, 10) <= ig;
  const tetelek =
    fajta === "torolt"
      ? targyak.flatMap((t) =>
          t.selejtezesek
            .filter((s) => !s.sztorno && benne(s.hatarozatDatuma))
            .map((s) => ({ t, datum: s.hatarozatDatuma, mennyiseg: s.mennyisegSzoveg, ertek: s.ertek, irat: [s.ok, s.hatarozatSzam].filter(Boolean).join(" / ") })),
        )
      : targyak
          .filter((t) => benne(t.beszerzesDatuma))
          .map((t) => ({ t, datum: t.beszerzesDatuma!, mennyiseg: t.mennyisegSzoveg, ertek: t.beszerzesiErtek, irat: t.beszerzesModja ?? "" }));
  tetelek.sort((a, b) => a.datum.localeCompare(b.datum) || a.t.leltariSzam - b.t.leltariSzam);
  const sorok = tetelek.map(
    (x, i) => `<tr><td class="r">${i + 1}</td><td>${datumPont(x.datum)}</td><td>${esc(x.t.megnevezes)}${x.t.leiras ? ` ${esc(x.t.leiras)}` : ""}</td><td class="c">${x.t.leltariSzam}</td>
      <td class="c">${esc(x.t.mertekEgyseg)}</td><td class="r">${esc(x.mennyiseg)}</td><td class="r">${lej(x.t.egysegErtek)}</td><td class="r">${lej(x.ertek)}</td><td>${esc(x.irat)}</td></tr>`,
  );
  sorok.push(`<tr><td></td><td></td><td><b>Összesen</b></td><td></td><td></td><td></td><td></td><td class="r"><b>${lej(osszead(tetelek.map((x) => x.ertek)))}</b></td><td></td></tr>`);
  const vonalak = [1, 2, 3, 4].map((n) => `<td>${n} _______________________</td>`).join("");
  const zaro = `<div class="biz" style="margin-top:3mm">
    ${fajta === "torolt" ? "<p>A leltározó bizottság megállapítja, hogy a megnevezett vagyontárgyak használhatatlanok/elidegenítődtek és javasolja a presbitériumnak a leltárból való törlésüket.<br/>A használhatatlan vagyontárgyakat az egyházközség köteles megőrizni az egyházmegyei jóváhagyásig.</p>" : ""}
    <p style="margin:2mm 0 1mm">Leltározó bizottság:</p>
    <table class="sima biz"><tbody><tr><td style="width:8%">Név</td>${vonalak}</tr><tr><td>Aláírás</td>${vonalak}</tr></tbody></table>
    ${fajta === "torolt" ? "<p style=\"margin:3mm 0\">Tárgyalta és jóváhagyta a presbitérium a ____________________ tartott ülésén a ___________ jegyzőkönyvi szám alatt.</p>" : ""}
    <div class="nyit" style="margin-top:8mm;padding:0 30mm"><span data-alair="lelkesz" data-pecset>Lelkipásztor</span><span>Gondnok</span></div>
    ${fajta === "torolt" ? "<p style=\"margin:5mm 0 0;text-align:right\">Megerősítette az Esperesi Hivatal _______________ szám alatt.</p>" : ""}
  </div>`;
  const cim = fajta === "torolt" ? "LELTÁRBÓL TÖRÖLT TÁRGYAK, ESZKÖZÖK, TERÜLETEK LISTÁJA" : "LELTÁRBA FELVETT TÁRGYAK, ESZKÖZÖK, TERÜLETEK LISTÁJA";
  nyomtatXls(
    fajta === "torolt" ? "Leltárból törölt tárgyak" : "Leltárba felvett tárgyak",
    lapozottOldalak({
      css: XLS_CSS,
      szelessegMm: 280,
      magassagMm: 194,
      fej: `<p class="nagy" style="margin:0">${esc(gyulekezetNev)}</p>
        <p class="kozep" style="font-size:12pt;margin:1mm 0">${cim}</p>
        <p class="kozep" style="font-size:12pt;margin:0 0 3mm">${datumPont(tol)} - ${datumPont(ig)} közötti időszakban</p>`,
      thead: `<thead><tr>
        <th style="width:3.6%">S.sz.</th><th style="width:8.5%">Dátum</th><th style="width:27.6%">Felleltározott tárgyak elnevezése</th><th style="width:9.6%">Leltári sz.</th>
        <th style="width:8.2%">M.E.</th><th style="width:8.9%">Meny</th><th style="width:9.8%">Könyvelési e.ár</th><th style="width:9.8%">Könyvelési ért.</th><th style="width:14%">Indoklás / Igazoló irat</th></tr>
        <tr class="szamsor"><th>I.</th><th>II.</th><th>III.</th><th>IV.</th><th>V.</th><th>VI.</th><th>VII.</th><th>VIII.</th><th>IX.</th></tr></thead>`,
      sorok,
      zaro,
      lablec: (oldal) => `<div class="laplab-sor"><span></span><span>${oldal}. lap</span></div>`,
    }),
    "size: A4 landscape; margin: 9mm 7mm 7mm 10mm;",
  );
}

/**
 * Leltározási jegyzőkönyv az év végi leltározásról, a gyülekezet eddigi gyakorlata szerint: bizottság, a felelősök
 * nyilatkozata, az eredmény tárgycsoportonként, megállapítások, javaslatok; melléklet a selejtezendő / törölt tárgyakról.
 */
export function leltarozasiJegyzokonyv(
  gyulekezetNev: string,
  v: VagyonleltarAdat,
  o: { iktatoszam: string; tagok: string[]; megallapitas: string; targyak: Targy[] },
) {
  const j = v.jelentes;
  const ev = v.ev;
  const vonal = "_______________________";
  const nevek = o.tagok.map((t) => esc(t.trim()) || vonal);
  const csoportok: [string, Mozgas4][] = [
    ["Telkek, földek, erdők", j.sorok.FOLD],
    ["Alapeszközök", j.sorok.ALAPESZKOZ],
    ["Csekély értékű leltári tárgyak", j.sorok.CSEKELY],
    ["Könyvek", j.sorok.KONYV],
    ["Kegyszerek", j.sorok.KEGYSZER],
    ["Anyagraktári készletek", raktarSor(v)],
    ["Kárpótlási jegyek, részvények", j.sorok.KARPOTLASI],
    ["Használatba kapott tárgyak", j.sorok.BIZOMANYI],
  ];
  const sor = (nev: string, m: Mozgas4, cls = "") =>
    `<tr class="${cls}"><td>${nev}</td><td class="r">${lej(osszead([m.elozo, m.bevetel]))}</td><td class="r">${lej(m.kiadas)}</td><td class="r">${lej(m.egyenleg)}</td></tr>`;
  const vanMozgas = (m: Mozgas4) => m.elozo !== 0 || m.bevetel !== 0 || m.egyenleg !== 0;
  const torolt = o.targyak.flatMap((t) =>
    t.selejtezesek.filter((s) => !s.sztorno && s.hatarozatDatuma.startsWith(`${ev}-`)).map((s) => ({ t, s })),
  );
  // ha még nincs rögzített törlés, a javaslat üres sorokba kézzel írható
  const mellekletSorok = torolt.length
    ? torolt.map(({ t, s }) => `<tr><td class="c">${t.leltariSzam}</td><td>${esc(t.megnevezes)}</td><td>${esc(t.hely)}</td><td class="c">${esc(s.mennyisegSzoveg)}</td><td class="r">${lej(s.ertek)}</td><td>${esc(s.ok)}</td></tr>`)
    : Array.from({ length: 12 }, () => "<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td></tr>");
  const megallapitas = o.megallapitas.trim()
    ? `<p class="szoveg">${esc(o.megallapitas.trim()).replace(/\n/g, "<br/>")}</p>`
    : `<p class="szoveg">${"______________________________________________________________________________<br/>".repeat(3)}</p>`;
  const alairasok = `${alairas([`Bizottság elnöke<br/>${nevek[0]}`, ""], [`Bizottsági tag<br/>${nevek[1]}`, ""], [`Bizottsági tag<br/>${nevek[2]}`, ""])}
    <div style="margin-top:9mm">${alairas(["Lelkipásztor", ""], ["Gondnok", ""])}</div>`;

  nyomtat(
    `Leltározási jegyzőkönyv ${ev}`,
    `<div class="lap oldal">
      ${fej(gyulekezetNev, "JEGYZŐKÖNYV", `a ${ev}. évi leltározásról`)}
      <p class="alcim">${esc(j.egyhazmegye)} · ${esc(j.egyhazkerulet)}${o.iktatoszam.trim() ? `<br/>Iktatószám: ${esc(o.iktatoszam.trim())}` : "<br/>Iktatószám: __________"}</p>
      <p class="szoveg">Készült a(z) ${esc(gyulekezetNev)} ingó és ingatlan vagyonának év végi leltározásáról. A leltár állapotának napja: <b>${datumPont(v.datum)}</b></p>
      <p class="szoveg">Jogalap: a Romániai Református Egyház szervezetéről és kormányzásáról szóló törvény (Kánon) 56. § k) pontja; az Ügykörjegyzék 6/1. pontja.</p>
      <p class="szoveg">A leltározó bizottság: ${nevek.join(", ")}.</p>
      <p class="szoveg"><b>1. A felelősök nyilatkozata.</b> Kijelentjük, hogy az egyházközség kezelésünkben levő valamennyi vagyontárgya be van vezetve a leltárba. Nincs tudomásunk nyilvántartásba nem vett, más helyen tárolt vagy idegen tulajdonú tárgyról.</p>
      <p class="szoveg"><b>2. A leltározás módja.</b> A bizottság a leltári tárgyakat tényleges megszámlálással és szemrevételezéssel vette számba a leltárívek alapján, a leltárkönyvvel összevetve.</p>
      <p class="szoveg"><b>3. Az eredmény tárgycsoportonként (lej).</b></p>
      <table><thead><tr><th>Tárgycsoport</th><th style="width:19%">Nyilvántartás szerint</th><th style="width:19%">Törlés</th><th style="width:19%">Év végi egyenleg</th></tr></thead>
      <tbody>${csoportok.filter(([, m]) => vanMozgas(m)).map(([n, m]) => sor(n, m)).join("")}${sor("Összesen", osszeg4(csoportok.map(([, m]) => m)), "ossz")}</tbody></table>
      <p class="szoveg"><b>4. Megállapítások.</b></p>${megallapitas}
      <p class="szoveg"><b>5. A bizottság javaslatai a presbitériumnak.</b><br/>
        1. Hagyja jóvá a leltározás eredményét és a ${ev}. december 31-i vagyonleltárt.<br/>
        2. Engedélyezze a mellékletben felsorolt tárgyak selejtezését, illetve a leltárból való törlését.</p>
      <p class="szoveg">A jegyzőkönyv egy példánya a 6/1. iratgyűjtőbe kerül. Mellékletek: aláírt leltárívek; selejtezési jegyzék.</p>
      ${alairasok}
    </div>
    <div class="lap oldal">
      ${fej(gyulekezetNev, "MELLÉKLET A LELTÁROZÁSI JEGYZŐKÖNYVHÖZ", torolt.length ? `A ${ev}. évben törölt (selejtezett) tárgyak` : "Selejtezésre javasolt tárgyak")}
      <table><thead><tr><th style="width:9%">Leltári sz.</th><th>Megnevezés</th><th style="width:17%">Helyszín</th><th style="width:7%">db</th><th style="width:12%">Érték</th><th style="width:22%">Állapot, ok</th></tr></thead>
      <tbody>${mellekletSorok.join("")}</tbody></table>
      ${alairasok}
    </div>`,
    false,
  );
}
