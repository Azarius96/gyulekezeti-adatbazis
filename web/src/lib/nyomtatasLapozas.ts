import { NYOMTATAS_ALAP_CSS } from "./nyomtatas";

/**
 * Hosszú táblázat A4-es lapokra bontása a sorok TÉNYLEGES magasságának mérésével: a böngészők (főleg a Safari) nem tudnak
 * oldalszámot nyomtatni a saját lapozásukhoz, ezért a lapokat mi állítjuk össze. Minden lapon ott a fejléc, a táblázat
 * fejsora és a lábléc (pl. „Készítette:” és az oldalszám); a `zaro` (lezárás, aláírások) az utolsó lapra kerül.
 */
export interface LapozasBeallitas {
  /** A dokumentum stílusa (ugyanaz, amit a nyomtatDokumentum kap). */
  css: string;
  /** A lap nyomtatható területe milliméterben (A4 mínusz margók). */
  szelessegMm: number;
  magassagMm: number;
  /** A lap tetején ismétlődő rész. */
  fej: string;
  /** A táblázat <thead>…</thead> része; az oszlopszélességeket itt kell megadni (a táblázat rögzített elrendezésű). */
  thead: string;
  /** A sorok, egyenként egy <tr>…</tr>. A `data-egyutt` jelű sor (pl. csoportcím) nem maradhat a lap alján a következő sor nélkül. */
  sorok: string[];
  /** A lezárás az utolsó lapra; függvényként megkapja a lapok számát (pl. „számozott lapok száma”). */
  zaro?: string | ((oldalDb: number) => string);
  lablec: (oldal: number, oldalDb: number) => string;
}

/** A lapozáshoz szükséges stílus: a dokumentum CSS-éhez kell fűzni. */
export const LAPOZAS_CSS = `
  .lapozott { display: flex; flex-direction: column; box-sizing: border-box; break-inside: avoid; }
  .lapozott table { table-layout: fixed; width: 100%; }
  .lapozott td, .lapozott th { overflow-wrap: anywhere; }
  .lapresz { display: flow-root; }
  .laplab { margin-top: auto; }
  .laplab-sor { display: flex; justify-content: space-between; align-items: flex-end; padding-top: 4mm; font-size: 11px; }
`;

const tabla = (thead: string, sorok: string) => `<table>${thead}<tbody>${sorok}</tbody></table>`;

/** A lapok HTML-je (egymás utáni `.oldal` elemek). */
export function lapozottOldalak(b: LapozasBeallitas): string {
  const zaroSzoveg = (db: number) => (typeof b.zaro === "function" ? b.zaro(db) : (b.zaro ?? ""));
  const gazda = document.createElement("div");
  gazda.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden;";
  const arnyek = gazda.attachShadow({ mode: "open" });
  arnyek.innerHTML = `<style>${NYOMTATAS_ALAP_CSS} ${b.css}</style><div class="lap" lang="hu" style="width:${b.szelessegMm}mm">
    <div style="height:100mm" data-r="mm"></div>
    <div class="oldal lapozott" style="height:auto">
      <div class="lapresz" data-r="fej">${b.fej}</div>
      ${tabla(b.thead, b.sorok.join(""))}
      <div class="lapresz" data-r="zaro">${zaroSzoveg(99)}</div>
      <div class="lapresz" data-r="lab">${b.lablec(99, 99)}</div>
    </div></div>`;
  document.body.appendChild(gazda);
  const magas = (e: Element | null) => (e ? e.getBoundingClientRect().height : 0);
  const resz = (nev: string) => magas(arnyek.querySelector(`[data-r="${nev}"]`));
  const px = resz("mm") / 100;
  // csak a lapozott táblázat saját sorai: egy cellán belül is lehet (kis) táblázat
  const sorMagas = Array.from(arnyek.querySelectorAll(".oldal > table > tbody > tr"), magas);
  const fejsor = magas(arnyek.querySelector(".oldal > table > thead"));
  const zaro = resz("zaro");
  // 4 mm tartalék: a képernyőn mért és a nyomtatott betűméret között kis eltérés lehet
  const hely = (b.magassagMm - 4) * px - resz("fej") - fejsor - resz("lab");
  gazda.remove();

  const lapok: number[][] = [[]];
  let foglalt = 0;
  sorMagas.forEach((m, i) => {
    const kell = m + (b.sorok[i].includes("data-egyutt") ? (sorMagas[i + 1] ?? 0) : 0);
    if (lapok[lapok.length - 1].length > 0 && foglalt + kell > hely) {
      lapok.push([]);
      foglalt = 0;
    }
    lapok[lapok.length - 1].push(i);
    foglalt += m;
  });
  // a lezárás az utolsó lapon; ha nem fér el, az utolsó sorral együtt új lapra kerül (az aláírás ne álljon magában)
  if (zaro > 0 && foglalt + zaro > hely) {
    const utolso = lapok[lapok.length - 1];
    lapok.push(utolso.length > 1 ? [utolso.pop()!] : []);
  }

  return lapok
    .map(
      // min-height: az egy lapnál is magasabb sor (nagyon hosszú szöveg) átfolyik a következő lapra, nem íródik a láblécre
      (idk, n) => `<div class="oldal lapozott" style="min-height:${b.magassagMm - 2}mm">
        <div class="lapresz">${b.fej}</div>
        ${idk.length ? tabla(b.thead, idk.map((i) => b.sorok[i]).join("")) : ""}
        ${n === lapok.length - 1 && b.zaro ? `<div class="lapresz">${zaroSzoveg(lapok.length)}</div>` : ""}
        <div class="lapresz laplab">${b.lablec(n + 1, lapok.length)}</div>
      </div>`,
    )
    .join("");
}
