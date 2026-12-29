import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { LAPOZAS_CSS, lapozottOldalak } from "../../lib/nyomtatasLapozas";
import { HONAPOK } from "../konyveles/common";
import { beadvanySzoveg, datumRovid, irattariJel, type Iratgyujto, type IktatoTetel, type Ugykor } from "./common";

/**
 * Az iktató nyomtatványai az Iktato.xlsx lapjai szerint (az Excel a mérvadó: oszlopok, sorrend, feliratok, lábléc, margók):
 * Nyomtathato_iktato (IKTATOTT IRATOK), Irattari_leltar (iratgyűjtőnként) és Ugykorjegyzek_2024tol. Az iktatópecsét és a kimenő
 * irat fejléce nincs az Excelben: ezek az egyházkerületi iratkezelési rend (14. Egyházi adminisztráció, VII. pont) mintái.
 */

const esc = (s: string | null | undefined) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const CSS = `
  .lap { font: 11pt/1.2 "Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif; }
  .gy { font-size: 14pt; font-weight: bold; text-align: center; margin: 0; }
  .cim { font-size: 11pt; text-align: center; margin: 2px 0 0; }
  .ev { font-size: 12pt; font-weight: bold; text-align: center; margin: 2px 0 14pt; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th { border: 1px solid #000; padding: 2px 3px; font-weight: normal; font-size: 10pt; text-align: left; vertical-align: middle; }
  td { padding: 2px 3px; vertical-align: top; font-size: 11pt; border: 1px solid #bfbfbf; }
  th.c { text-align: center; }
  td.c { text-align: center; white-space: nowrap; }
  td.j { text-align: right; }
  .sztorno td { text-decoration: line-through; color: #555; }
  .ro { display: block; font-size: 8px; color: #444; }
  .fejjobb { text-align: right; font-size: 11pt; margin: 0 0 4px; }
  .ugy { font: 11pt/1.2 "Times New Roman", serif; }
  .ugy td, .ugy th { border-color: #000; font-size: 11pt; vertical-align: top; }
  .ugy th { font-weight: bold; }
  .ugy .ugycim { font-size: 11pt; font-weight: bold; text-align: center; margin: 0 0 10mm; }
  .ugy p { margin: 3px 0; }
  .lezaras { margin-top: 28px; font-size: 12px; }
  .alairas { display: flex; justify-content: space-around; margin-top: 40px; text-align: center; }
  .alairas div { width: 34%; border-top: 1px solid #000; padding-top: 3px; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  .pecset { border: 1.5px solid #000; width: 82mm; padding: 3mm 4mm; font-size: 12px; line-height: 1.55; font-family: "Times New Roman", serif; break-inside: avoid; }
  .pecset .fej { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #000; margin-bottom: 2mm; padding-bottom: 1mm; font-size: 10px; }
  .pecset .fej strong { font-size: 14px; letter-spacing: 1px; }
  .pecset .sor { display: flex; gap: 4px; }
  .pecset .sor b { white-space: nowrap; }
  .pecset .vonal { flex: 1; border-bottom: 1px dotted #000; min-height: 14px; }
  .pecset small { font-size: 8px; color: #444; font-weight: normal; }
  .jobbra { display: flex; justify-content: flex-end; }
  .racs { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm 6mm; }
  .kimeno { font-family: "Times New Roman", serif; font-size: 12px; line-height: 1.7; max-width: 130mm; }
  .kimeno .fejlec { text-align: center; font-weight: bold; font-size: 14px; border-bottom: 1px solid #000; padding-bottom: 3px; margin-bottom: 6px; }
  ${LAPOZAS_CSS}
`;

const A4_ALLO = "size: A4 portrait; margin: 12mm 10mm;";
// az Excel lapbeállításai (margók) lapfajtánként
const A4_IKTATO = "size: A4 portrait; margin: 19mm 6.35mm 8mm;";
const A4_LELTAR = "size: A4 portrait; margin: 15mm 8mm 8mm 18mm;";
const A4_UGYKOR = "size: A4 portrait; margin: 12mm 6mm 14mm 14mm;";

// az Irattári leltár lapja az Excelben Times New Roman betűs, a fejsor felülre igazított
const LELTAR_CSS = `${CSS}
  .lap { font-family: "Times New Roman", serif; }
  th { vertical-align: top; }
`;

function nyomtat(cim: string, torzs: string, oldal = A4_ALLO, css = CSS) {
  nyomtatDokumentum({ cim, css, torzs, oldal });
}

/** A lapozott nyomtatványok nyomtatható területe (A4 mínusz a fenti margók). */
const LAP_IKTATO = { css: CSS, szelessegMm: 197, magassagMm: 269 };
const LAP_LELTAR = { css: LELTAR_CSS, szelessegMm: 184, magassagMm: 273 };

/** Lábléc az Excel szerint: balra „Készítette:”, jobbra az oldalszám. */
const lablec = (oldalFelirat: string) => (oldal: number) =>
  `<div class="laplab-sor"><span>Készítette: <span data-alair="keszito" data-vonalban></span></span><span>${oldal}. ${oldalFelirat}</span></div>`;

/** 2023. május 3. (a pecséten a hosszú dátum, ahogy a mintában). */
const datumHosszu = (iso: string) => {
  const [e, h, n] = iso.split("-");
  return `${e}. ${HONAPOK[Number(h) - 1]} ${Number(n)}.`;
};

// ---------------------------------------------------------------------------------------------------------------------
// Nyomtatható iktató (IKTATOTT IRATOK)
// ---------------------------------------------------------------------------------------------------------------------

export function nyomtathatoIktato(gyulekezetNev: string, ev: number, tetelek: IktatoTetel[], lezaro: boolean) {
  const sorok = [...tetelek].sort((a, b) => a.sor - b.sor);
  let elozoSzam = -1;
  const tbody = sorok
    .map((t) => {
      // az iktatószám csak a csoport első sorában áll (a válasz sor üres számmal folytatja)
      const szamSzoveg = t.szam !== elozoSzam ? String(t.szam) : "";
      elozoSzam = t.szam;
      const targy = t.sztorno ? `SZTORNÓ – ${esc(t.sztornoOk)}` : esc(t.targy);
      return `<tr class="${t.sztorno ? "sztorno" : ""}">
        <td class="j">${szamSzoveg}</td>
        <td>${datumRovid(t.datum)}</td>
        <td>${esc(beadvanySzoveg(t))}</td>
        <td>${esc(t.cim)}</td>
        <td>${targy}</td>
        <td class="j">${esc(irattariJel(t))}</td>
      </tr>`;
    });
  nyomtat(
    `Iktató ${ev}`,
    lapozottOldalak({
      ...LAP_IKTATO,
      fej: `<p class="gy">${esc(gyulekezetNev)}</p>
        <p class="cim">IKTATOTT IRATOK</p>
        <p class="ev">${ev}</p>`,
      // oszlopszélességek az Excel arányában (A 5, B 9,3, C 13,3, D 27,4, E 41,4, F 8,1)
      thead: `<thead><tr>
          <th style="width:4.8%">Ikt.<br/>sz.</th>
          <th style="width:8.9%">Dátum</th>
          <th style="width:12.7%">Beadvány<br/>száma és kelte</th>
          <th style="width:26.2%">Cím</th>
          <th style="width:39.6%">Tárgykivonat</th>
          <th class="c" style="width:7.8%">Irattári<br/>jele</th>
        </tr></thead>`,
      sorok: tbody.length ? tbody : ['<tr><td colspan="6" style="padding:12px">Nincs iktatott irat.</td></tr>'],
      zaro: lezaro
        ? `<div class="lezaras">Lezárva ${ev}. december 31-én.
            <div class="alairas"><div data-alair="lelkesz" data-pecset>Lelkipásztor</div><div>Főgondnok (gondnok)</div></div></div>`
        : undefined,
      lablec: lablec("oldal"),
    }),
    A4_IKTATO,
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Irattári leltár (iratgyűjtőnként)
// ---------------------------------------------------------------------------------------------------------------------

function leltarOldal(gyulekezetNev: string, ev: number, gy: Iratgyujto, tetelek: IktatoTetel[]): string {
  const sorok = tetelek.filter((t) => t.iratgyujto === gy.kulcs).sort((a, b) => (a.gyujtoSorszam ?? 0) - (b.gyujtoSorszam ?? 0));
  const tbody = sorok.map(
    (t) => `<tr class="${t.sztorno ? "sztorno" : ""}">
        <td class="j">${t.gyujtoSorszam ?? ""}</td>
        <td class="j">${t.szam}</td>
        <td>${datumRovid(t.datum)}</td>
        <td>${esc(t.cim)}</td>
        <td>${t.sztorno ? `SZTORNÓ – ${esc(t.sztornoOk)}` : esc(t.targy)}</td>
        <td class="j">${esc(t.lapTartomany)}</td>
      </tr>`,
  );
  return lapozottOldalak({
    ...LAP_LELTAR,
    fej: `<p class="fejjobb">Levéltári leltár</p>
      <p class="gy" style="font-size:12pt">${esc(gyulekezetNev)}</p>
      <p class="cim">${esc(gy.nev)}</p>
      <p class="ev" style="font-size:11pt">${esc(gy.szam)} - ${ev}. számú iratgyűjtő</p>`,
    // oszlopszélességek az Excel arányában (A 4,3, B 4,3, C 9,7, D 23,7, E 42,7, F 6,9)
    thead: `<thead><tr>
        <th style="width:4.7%">S.<br/>sz.</th>
        <th style="width:4.7%">Ikt.<br/>sz.</th>
        <th style="width:10.6%">Dátum</th>
        <th style="width:25.9%">Küldő<br/>Címzett</th>
        <th style="width:46.6%">Tárgy</th>
        <th style="width:7.5%">Lap<br/>szám</th>
      </tr></thead>`,
    sorok: tbody.length ? tbody : ['<tr><td colspan="6" style="padding:12px">Ebbe az iratgyűjtőbe ebben az évben nem került irat.</td></tr>'],
    lablec: lablec("Oldal"),
  });
}

/** Egy iratgyűjtő (vagy az összes, amelyben van irat) irattári leltára az évre. */
export function irattariLeltar(gyulekezetNev: string, ev: number, tetelek: IktatoTetel[], gyujtok: Iratgyujto[], kulcs: string | "mind") {
  const lista = kulcs === "mind" ? gyujtok.filter((g) => tetelek.some((t) => t.iratgyujto === g.kulcs)) : gyujtok.filter((g) => g.kulcs === kulcs);
  if (lista.length === 0) return false;
  nyomtat(`Irattári leltár ${ev}`, lista.map((g) => leltarOldal(gyulekezetNev, ev, g, tetelek)).join(""), A4_LELTAR, LELTAR_CSS);
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// Iktatópecsét és a kimenő irat fejléce
// ---------------------------------------------------------------------------------------------------------------------

function pecsetDoboz(gyulekezetNev: string, t: IktatoTetel | null): string {
  const mezo = (felirat: string, ro: string, ertek: string) =>
    `<div class="sor"><b>${felirat}<small> / ${ro}</small>:</b><span class="vonal">${ertek}</span></div>`;
  const gyujto = t && t.iratgyujtoSzam && t.gyujtoSorszam !== null ? `${esc(t.iratgyujtoSzam)}. Sorsz. ${t.gyujtoSorszam}` : "";
  return `<div class="pecset">
    <div class="fej"><span>${esc(gyulekezetNev)}</span><strong>Iktatva</strong></div>
    ${mezo("Szám", "Nr.", esc(t?.kuldoIktatoszam))}
    ${mezo("Tárgy", "Obiect", esc(t?.targy))}
    ${mezo("Kelt", "Data", t?.kuldoKelte ? datumHosszu(t.kuldoKelte) : "")}
    ${mezo("Ikt. sz.", "Nr. înreg.", t ? `${t.szam}/${t.ev}` : "")}
    ${mezo("I.gy.", "Dosar", gyujto)}
    ${mezo("Mellékletek", "Anexe", t?.mellekletekSzama != null ? String(t.mellekletekSzama) : "")}
    ${mezo("Elintézve", "Soluționat", t?.elintezesDatuma ? datumHosszu(t.elintezesDatuma) : "")}
  </div>`;
}

/** Érkezett iratra: iktatópecsét (a jobb felső sarokba kerül); kimenő iratra: a másolat fejléce (a rend mintái szerint). */
export function iktatoPecset(gyulekezetNev: string, t: IktatoTetel) {
  if (t.irany === "ERKEZETT") {
    nyomtat(`Iktatópecsét ${t.szam}-${t.ev}`, `<div class="jobbra">${pecsetDoboz(gyulekezetNev, t)}</div>`);
    return;
  }
  const gyujto = t.iratgyujtoSzam && t.gyujtoSorszam !== null ? `${esc(t.iratgyujtoSzam)}/${t.gyujtoSorszam}` : "";
  nyomtat(
    `Kimenő irat ${t.szam}-${t.ev}`,
    `<div class="kimeno">
      <div class="fejlec">${esc(gyulekezetNev)}<br/>Lelkipásztori Hivatala <span style="float:right;font-weight:normal;font-size:11px">Másolat</span></div>
      <div>Cím: ${esc(t.cim)}</div>
      <div>I. gy.: ${gyujto || "………"}</div>
      <div>Szám: ${t.szam}/${t.ev}.</div>
      <div>Tárgy: ${esc(t.targy)}</div>
      ${t.hivatkozas ? `<div>Lásd: ${esc(t.hivatkozas)}</div>` : ""}
    </div>`,
  );
}

/** Üres iktatópecsét-ív: kézi kitöltéshez (nyomtatás papírra vagy címkére). */
export function uresPecsetIv(gyulekezetNev: string) {
  nyomtat("Iktatópecsét (üres)", `<div class="racs">${Array.from({ length: 10 }, () => pecsetDoboz(gyulekezetNev, null)).join("")}</div>`);
}


// ---------------------------------------------------------------------------------------------------------------------
// Egyházközségi ügykörjegyzék 2024-től (Ugykorjegyzek_2024tol lap)
// ---------------------------------------------------------------------------------------------------------------------

/** A hivatalos ügykörjegyzék az Excel lapja szerint: B. szálas iratok (megőrzési idővel), majd az A. kötetes anyag. */
export function ugykorjegyzek(ugykorok: Ugykor[]) {
  const szakasz = (szint: "B" | "A", cim: string) => {
    const sorok = ugykorok.filter((u) => u.szint === szint);
    if (sorok.length === 0) return "";
    // az Excelben a főszám és az alszám (pl. „6/1.”) külön oszlopban áll
    const tbody = sorok
      .map((u) => {
        const al = u.szam.includes("/");
        const pont = szint === "A" ? "." : "";
        const megorzes = u.megorzes === "EA" ? "É.Á." : u.megorzes === "FA" ? "F.Á." : "";
        return `<tr><td>${al ? "" : esc(u.szam) + pont}</td><td>${al ? esc(u.szam) + "." : ""}</td><td>${esc(u.nev)}</td><td>${megorzes}</td></tr>`;
      })
      .join("");
    return `<div class="oldal ugy">
      <p class="ugycim">${esc(cim)}</p>
      <table><thead><tr><th colspan="2" style="width:13.6%">Szám</th><th style="width:79.6%">Ügykör megnevezése</th><th style="width:6.8%"></th></tr></thead>
      <tbody>${tbody}</tbody></table>
      ${
        szint === "B"
          ? `<div style="margin-top:12px"><p><strong>Megjegyzés:</strong></p>
        <p><strong>F.Á. – folyamatosan állandó (folyamatosan vezetjük, amíg az irattartó megtelik)</strong></p>
        <p><strong>É.Á. – évente állandó (évente lezárjuk az iratmennyiségtől függetlenül)</strong></p></div>`
          : ""
      }
    </div>`;
  };
  nyomtat(
    "Egyházközségi ügykörjegyzék 2024-től",
    szakasz("B", "Egyházközségi ügykörjegyzék 2024-től - B. szálas iratok") + szakasz("A", "Egyházközségi ügykörjegyzék 2024-től - A. kötetes anyag"),
    A4_UGYKOR,
  );
}
