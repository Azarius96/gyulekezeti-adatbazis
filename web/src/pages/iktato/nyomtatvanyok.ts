import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { LAPOZAS_CSS, lapozottOldalak } from "../../lib/nyomtatasLapozas";
import { HONAPOK } from "../konyveles/common";
import { beadvanySzoveg, datumRovid, irattariJel, type Iratgyujto, type IktatoTetel, type Ugykor } from "./common";

/**
 * Az iktató nyomtatványai az Iktato.xlsx lapjai és az egyházkerületi iratkezelési rend (14. Egyházi adminisztráció, VII. pont)
 * szerint: Nyomtatható iktató (IKTATOTT IRATOK), Irattári leltár (iratgyűjtőnként), Iktatópecsét (érkezett irat) és a kimenő
 * irat fejléce. A feliratok magyarul és románul is szerepelnek.
 */

const esc = (s: string | null | undefined) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const CSS = `
  .lap { font: 11px/1.3 "Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif; }
  .gy { font-size: 15px; font-weight: bold; text-align: center; margin: 0; }
  .cim { font-size: 12px; text-align: center; margin: 2px 0 0; }
  .ev { font-size: 13px; font-weight: bold; text-align: center; margin: 2px 0 10px; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th { border: 1px solid #000; padding: 2px 4px; font-weight: normal; font-size: 10px; text-align: left; }
  td { padding: 2px 4px; vertical-align: top; font-size: 11px; border-bottom: 1px solid #ddd; }
  td.c, th.c { text-align: center; white-space: nowrap; }
  td.sz { font-weight: bold; text-align: right; white-space: nowrap; }
  .ro { display: block; font-size: 8px; color: #444; }
  .sztorno td { text-decoration: line-through; color: #555; }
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
  .jobbfelirat { text-align: right; font-size: 11px; font-style: italic; margin: 0; }
  ${LAPOZAS_CSS}
`;

const A4_ALLO = "size: A4 portrait; margin: 12mm 10mm;";

function nyomtat(cim: string, torzs: string) {
  nyomtatDokumentum({ cim, css: CSS, torzs, oldal: A4_ALLO });
}

/** A4 álló, a fenti margókkal nyomtatható terület. */
const LAP = { css: CSS, szelessegMm: 190, magassagMm: 273 };

/** A lapok lábléce (az Excel nyomtatványai szerint): „Készítette:” és az oldalszám. */
const lablec = (oldal: number) =>
  `<div class="laplab-sor"><span>Készítette: <span data-alair="keszito" data-vonalban>______________________</span> <span class="ro" style="display:inline">/ Întocmit de</span></span><span>${oldal}. oldal</span></div>`;

/** 2023. május 3. (a pecséten a hosszú dátum, ahogy a mintában). */
const datumSzamos = (iso: string) => iso.replace(/-/g, ".");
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
        <td class="sz">${szamSzoveg}</td>
        <td class="c">${datumRovid(t.datum)}</td>
        <td class="c">${esc(beadvanySzoveg(t))}</td>
        <td>${esc(t.cim)}${t.irany === "KULDOTT" ? ' <span class="ro">kimenő / expediat</span>' : ""}</td>
        <td>${targy}${t.megjegyzes ? ` <em>(${esc(t.megjegyzes)})</em>` : ""}${t.hivatkozas ? ` <em>– lásd: ${esc(t.hivatkozas)}</em>` : ""}</td>
        <td class="c">${t.mellekletekSzama ?? ""}</td>
        <td class="c">${t.elintezesDatuma ? datumSzamos(t.elintezesDatuma) : ""}</td>
        <td class="c">${esc(irattariJel(t))}</td>
      </tr>`;
    });
  nyomtat(
    `Iktató ${ev}`,
    lapozottOldalak({
      ...LAP,
      fej: `<p class="gy">${esc(gyulekezetNev)}</p>
        <p class="cim">IKTATOTT IRATOK <span class="ro" style="display:inline"> / DOCUMENTE ÎNREGISTRATE</span></p>
        <p class="ev">${ev}</p>`,
      thead: `<thead><tr>
          <th class="c" style="width:6%">Ikt.<br/>sz.<span class="ro">Nr. înreg.</span></th>
          <th class="c" style="width:8%">Dátum<span class="ro">Data</span></th>
          <th class="c" style="width:12%">Beadvány<br/>száma és kelte<span class="ro">Nr. și data adresei</span></th>
          <th style="width:19%">Cím<span class="ro">Expeditor / destinatar</span></th>
          <th>Tárgykivonat<span class="ro">Rezumat</span></th>
          <th class="c" style="width:7%">Mell.<span class="ro">Anexe</span></th>
          <th class="c" style="width:10%">Elintézés<span class="ro">Data soluț.</span></th>
          <th class="c" style="width:8%">Irattári<br/>jele<span class="ro">Indicativ</span></th>
        </tr></thead>`,
      sorok: tbody.length ? tbody : ['<tr><td colspan="8" style="padding:12px">Nincs iktatott irat.</td></tr>'],
      zaro: lezaro
        ? `<div class="lezaras">Lezárva ${ev}. december 31-én. <span class="ro" style="display:inline">/ Încheiat la 31 decembrie ${ev}.</span>
            <div class="alairas"><div data-alair="lelkesz" data-pecset>Lelkipásztor<span class="ro">Preot</span></div><div>Főgondnok (gondnok)<span class="ro">Curator</span></div></div></div>`
        : undefined,
      lablec,
    }),
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Irattári leltár (iratgyűjtőnként)
// ---------------------------------------------------------------------------------------------------------------------

function leltarOldal(gyulekezetNev: string, ev: number, gy: Iratgyujto, tetelek: IktatoTetel[]): string {
  const sorok = tetelek.filter((t) => t.iratgyujto === gy.kulcs).sort((a, b) => (a.gyujtoSorszam ?? 0) - (b.gyujtoSorszam ?? 0));
  const tbody = sorok.map(
    (t) => `<tr class="${t.sztorno ? "sztorno" : ""}">
        <td class="c">${t.gyujtoSorszam ?? ""}</td>
        <td class="c">${t.szam}</td>
        <td class="c">${t.datum.replace(/-/g, "/")}</td>
        <td>${esc(t.cim)}</td>
        <td>${t.sztorno ? `SZTORNÓ – ${esc(t.sztornoOk)}` : esc(t.targy)}</td>
        <td class="c">${t.mellekletekSzama ?? ""}</td>
        <td class="c">${esc(t.lapTartomany)}</td>
      </tr>`,
  );
  return lapozottOldalak({
    ...LAP,
    fej: `<p class="jobbfelirat">Levéltári leltár</p>
      <p class="gy" style="font-family:'Times New Roman',serif;font-size:14px">${esc(gyulekezetNev)}</p>
      <p class="cim" style="font-family:'Times New Roman',serif">${esc(gy.nev)}</p>
      <p class="ev" style="font-family:'Times New Roman',serif">${esc(gy.szam)} - ${ev}. számú iratgyűjtő <span class="ro" style="display:inline">/ IRATTÁRI LELTÁR – INVENTAR ARHIVĂ</span></p>`,
    thead: `<thead><tr>
        <th class="c" style="width:6%">S.<br/>sz.<span class="ro">Nr. crt.</span></th>
        <th class="c" style="width:7%">Ikt.<br/>sz.<span class="ro">Nr. înreg.</span></th>
        <th class="c" style="width:12%">Dátum<span class="ro">Data</span></th>
        <th style="width:24%">Küldő /<br/>Címzett<span class="ro">Expeditor / destinatar</span></th>
        <th>Tárgy<span class="ro">Obiect</span></th>
        <th class="c" style="width:7%">Mell.<span class="ro">Anexe</span></th>
        <th class="c" style="width:9%">Lap<br/>szám<span class="ro">Nr. file</span></th>
      </tr></thead>`,
    sorok: tbody.length ? tbody : ['<tr><td colspan="7" style="padding:12px">Ebbe az iratgyűjtőbe ebben az évben nem került irat.</td></tr>'],
    lablec,
  });
}

/** Egy iratgyűjtő (vagy az összes, amelyben van irat) irattári leltára az évre. */
export function irattariLeltar(gyulekezetNev: string, ev: number, tetelek: IktatoTetel[], gyujtok: Iratgyujto[], kulcs: string | "mind") {
  const lista = kulcs === "mind" ? gyujtok.filter((g) => tetelek.some((t) => t.iratgyujto === g.kulcs)) : gyujtok.filter((g) => g.kulcs === kulcs);
  if (lista.length === 0) return false;
  nyomtat(`Irattári leltár ${ev}`, lista.map((g) => leltarOldal(gyulekezetNev, ev, g, tetelek)).join(""));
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

/** A hivatalos ügykörjegyzék: B. szálas iratok (megőrzési idővel: É.Á. / F.Á.), majd az A. kötetes anyag. */
export function ugykorjegyzek(gyulekezetNev: string, ugykorok: Ugykor[]) {
  const szakasz = (szint: "B" | "A", cim: string) => {
    const sorok = ugykorok.filter((u) => u.szint === szint);
    if (sorok.length === 0) return "";
    return `<div class="oldal">
      <p class="gy">${esc(gyulekezetNev)}</p>
      <p class="ev">${esc(cim)}</p>
      <table><thead><tr><th class="c" style="width:48px">Szám</th><th>Ügykör megnevezése</th><th class="c" style="width:44px">É.Á.</th><th class="c" style="width:44px">F.Á.</th></tr></thead>
      <tbody>${sorok.map((u) => `<tr><td class="sz">${esc(u.szam)}</td><td>${esc(u.nev)}</td><td class="c">${u.megorzes === "EA" ? "x" : ""}</td><td class="c">${u.megorzes === "FA" ? "x" : ""}</td></tr>`).join("")}</tbody></table>
      ${szint === "B" ? `<p style="font-size:9px;margin-top:8px">É.Á. = évente állandó (évente lezárjuk) · F.Á. = folyamatosan állandó</p>` : ""}
    </div>`;
  };
  nyomtat(
    "Egyházközségi ügykörjegyzék 2024-től",
    szakasz("B", "Egyházközségi ügykörjegyzék 2024-től - B. szálas iratok") + szakasz("A", "Egyházközségi ügykörjegyzék 2024-től - A. kötetes anyag"),
  );
}
