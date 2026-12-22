import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { datumRo, esc, lej } from "../../lib/gyulEv";
import { HONAPOK, alkalomFelirat, type Csaladlatogatas, type Istentisztelet, type Katekezis, type Osszesito } from "./common";

/**
 * A lelkipásztori munkanapló nyomtatványai. FIGYELEM: a hivatalos "Munkanapló_lelkészi jelentések.xlsx" nem állt rendelkezésre,
 * az elrendezés az egyházkerületi adminisztrációs szabályzat (14. Egyházi adminisztráció, VI. pont) alapján készült, és a
 * hivatalos fájllal egyeztethető.
 */

const CSS = `
  .lap { font: 11px/1.3 "Times New Roman", serif; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  h1 { font-size: 16px; text-align: center; margin: 1mm 0 2mm; letter-spacing: .5px; }
  h2 { font-size: 12px; margin: 5mm 0 1.5mm; }
  .egyseg { font-weight: bold; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #000; padding: 1.1mm 1.5mm; vertical-align: top; }
  th { font-weight: bold; text-align: center; font-size: 9.5px; background: #f2f2f2; }
  td.r { text-align: right; white-space: nowrap; }
  td { font-size: 10px; }
  td.c { text-align: center; white-space: nowrap; }
  tr.ossz td { font-weight: bold; background: #f2f2f2; }
  .kicsi { font-size: 9px; color: #333; }
  .alairas { display: flex; justify-content: space-between; margin-top: 14mm; }
  .alairas div { width: 40%; border-top: 1px solid #000; padding-top: 1mm; text-align: center; }
  .fejsor { display: flex; justify-content: space-between; align-items: baseline; }
`;

const SOR_LAPONKENT = 22;
/** Az istentiszteleti tábla 12 oszlopos, a sorok gyakran több sorba törnek: kevesebb sor fér egy fekvő A4-es lapra. */
const IST_SOR_LAPONKENT = 16;
const lapoz = <T,>(sorok: T[], n: number): T[][] => (sorok.length === 0 ? [[]] : Array.from({ length: Math.ceil(sorok.length / n) }, (_, i) => sorok.slice(i * n, (i + 1) * n)));
const szam = (n: number | null) => (n === null ? "" : String(n));
const nyomtat = (cim: string, torzs: string, fekvo: boolean) =>
  nyomtatDokumentum({ cim, css: CSS, torzs, oldal: fekvo ? "size: A4 landscape; margin: 10mm;" : "size: A4 portrait; margin: 12mm;" });

function oldalak<T>(gyul: string, cim: string, ev: number, sorok: T[], fejlec: string, sor: (s: T, i: number) => string, oszlopSzam: number, lapMeret = SOR_LAPONKENT) {
  const lapok = lapoz(sorok, lapMeret);
  return lapok
    .map(
      (lap, li) => `<div class="oldal">
        <div class="fejsor"><span class="egyseg">${esc(gyul)}</span><span class="kicsi">${ev}. év · ${li + 1}/${lapok.length}. lap</span></div>
        <h1>${esc(cim)}</h1>
        <table><thead>${fejlec}</thead><tbody>${lap.map((s, i) => sor(s, li * lapMeret + i)).join("") || `<tr><td colspan="${oszlopSzam}" style="padding:6mm;text-align:center">Nincs bejegyzés.</td></tr>`}</tbody></table>
        ${li === lapok.length - 1 ? `<div class="alairas"><div>Lelkipásztor</div><div>Ellenőrizte</div></div>` : ""}
      </div>`,
    )
    .join("");
}

export function istentisztseletNyomtat(gyul: string, ev: number, sorok: Istentisztelet[]) {
  const fej = `<tr><th>S.sz</th><th>Dátum</th><th>Idő</th><th>Alkalom</th><th>Szolgáló</th><th>Hely</th><th>Igehely</th><th>Téma</th><th>Résztvevők</th><th>Úrvacsorázók</th><th>Perselypénz / adomány (lej)</th><th>Megjegyzés</th></tr>`;
  nyomtat(
    `Munkanapló – Istentisztelet ${ev}`,
    oldalak(gyul, "LELKIPÁSZTORI MUNKANAPLÓ – I. ISTENTISZTELET", ev, sorok, fej, (s, i) =>
      `<tr><td class="c">${i + 1}</td><td class="c">${datumRo(s.datum)}</td><td class="c">${esc(s.ido)}</td><td>${esc(alkalomFelirat(s.alkalom))}</td><td>${esc(s.szolgalo)}</td><td>${esc(s.hely)}</td><td>${esc(s.igehely)}</td><td>${esc(s.tema)}</td><td class="r">${szam(s.resztvevok)}</td><td class="r">${szam(s.urvacsorazok)}</td><td class="r">${s.adomany === null ? "" : lej(s.adomany)}</td><td>${esc(s.megjegyzes)}</td></tr>`, 12, IST_SOR_LAPONKENT),
    true,
  );
}

export function katekezisNyomtat(gyul: string, ev: number, sorok: Katekezis[]) {
  const fej = `<tr><th>S.sz</th><th>Dátum</th><th>Csoport / osztály</th><th>Szolgáló</th><th>Téma</th><th>Jelenlévők</th><th>Megjegyzés</th></tr>`;
  nyomtat(
    `Munkanapló – Katekézis ${ev}`,
    oldalak(gyul, "LELKIPÁSZTORI MUNKANAPLÓ – II. KATEKÉZIS", ev, sorok, fej, (s, i) =>
      `<tr><td class="c">${i + 1}</td><td class="c">${datumRo(s.datum)}</td><td>${esc(s.csoport)}</td><td>${esc(s.szolgalo)}</td><td>${esc(s.tema)}</td><td class="r">${szam(s.jelenlevok)}</td><td>${esc(s.megjegyzes)}</td></tr>`, 7),
    true,
  );
}

export function csaladlatogatasNyomtat(gyul: string, ev: number, sorok: Csaladlatogatas[]) {
  const fej = `<tr><th>S.sz</th><th>Dátum</th><th>Család / személy</th><th>Cím</th><th>Látogató</th><th>A látogatás célja</th><th>Megjegyzés</th></tr>`;
  nyomtat(
    `Munkanapló – Családlátogatás ${ev}`,
    oldalak(gyul, "LELKIPÁSZTORI MUNKANAPLÓ – III. CSALÁDLÁTOGATÁS", ev, sorok, fej, (s, i) =>
      `<tr><td class="c">${i + 1}</td><td class="c">${datumRo(s.datum)}</td><td>${esc(s.csalad)}</td><td>${esc(s.cim)}</td><td>${esc(s.szolgalo)}</td><td>${esc(s.cel)}</td><td>${esc(s.megjegyzes)}</td></tr>`, 7),
    true,
  );
}

/** Éves lelkészi jelentés: az év összesítése típusonként és havonként (a munkanapló három részéből). */
export function evesJelentesNyomtat(gyul: string, o: Osszesito) {
  const ist = o.istentisztelet;
  const sorIst = (felirat: string, s: Osszesito["istentisztelet"], ossz = false) =>
    `<tr class="${ossz ? "ossz" : ""}"><td>${esc(felirat)}</td><td class="r">${s.alkalmak}</td><td class="r">${s.resztvevok}</td><td class="r">${s.atlag === null ? "" : String(s.atlag).replace(".", ",")}</td><td class="r">${s.urvacsorazok}</td><td class="r">${lej(s.adomanyBani / 100)}</td></tr>`;
  nyomtat(
    `Éves lelkészi jelentés ${o.ev}`,
    `<div class="oldal">
      <div class="egyseg">${esc(gyul)}</div>
      <h1>ÉVES LELKÉSZI JELENTÉS – A MUNKANAPLÓ ÖSSZESÍTÉSE, ${o.ev}</h1>
      <h2>I. Istentisztelet – alkalmak típusonként</h2>
      <table><thead><tr><th>Alkalom</th><th style="width:11%">Alkalmak száma</th><th style="width:11%">Résztvevők összesen</th><th style="width:11%">Átlag / alkalom</th><th style="width:11%">Úrvacsorázók</th><th style="width:15%">Perselypénz / adomány (lej)</th></tr></thead>
        <tbody>${o.tipusonkent.filter((t) => t.osszesito.alkalmak > 0).map((t) => sorIst(t.felirat, t.osszesito)).join("") || '<tr><td colspan="6" style="text-align:center;padding:4mm">Nincs bejegyzés.</td></tr>'}${sorIst("Összesen", ist, true)}</tbody></table>
      <h2>II. Katekézis – csoportonként</h2>
      <table><thead><tr><th>Csoport / osztály</th><th style="width:15%">Alkalmak száma</th><th style="width:15%">Jelenlévők összesen</th></tr></thead>
        <tbody>${o.katekezis.csoportok.map((c) => `<tr><td>${esc(c.csoport)}</td><td class="r">${c.alkalmak}</td><td class="r">${c.jelenlevok}</td></tr>`).join("") || '<tr><td colspan="3" style="text-align:center;padding:4mm">Nincs bejegyzés.</td></tr>'}
        <tr class="ossz"><td>Összesen</td><td class="r">${o.katekezis.alkalmak}</td><td class="r">${o.katekezis.jelenlevok}</td></tr></tbody></table>
      <h2>III. Családlátogatás</h2>
      <table><tbody><tr><td>Látogatások száma</td><td class="r" style="width:15%">${o.csaladlatogatas.latogatasok}</td></tr><tr><td>Ebből különböző család / személy</td><td class="r">${o.csaladlatogatas.kulonbozoCsaladok}</td></tr></tbody></table>
      <h2>Havi bontás</h2>
      <table><thead><tr><th>Hónap</th><th>Istentiszteleti alkalom</th><th>Résztvevők</th><th>Úrvacsorázók</th><th>Perselypénz / adomány</th><th>Katekézis alkalom</th><th>Katekézis jelenlévők</th><th>Családlátogatás</th></tr></thead>
        <tbody>${o.havonta.map((h) => `<tr><td>${HONAPOK[h.honap - 1]}</td><td class="r">${h.istentisztelet.alkalmak}</td><td class="r">${h.istentisztelet.resztvevok}</td><td class="r">${h.istentisztelet.urvacsorazok}</td><td class="r">${lej(h.istentisztelet.adomanyBani / 100)}</td><td class="r">${h.katekezisAlkalom}</td><td class="r">${h.katekezisJelenlevok}</td><td class="r">${h.csaladlatogatas}</td></tr>`).join("")}</tbody></table>
      <div class="alairas"><div>Lelkipásztor</div><div>Presbitérium elnöke</div></div>
      <p class="kicsi">A bejegyzések a lelkipásztori munkanaplóból készültek (az egyházkerületi adminisztrációs szabályzat szerinti felépítésben).</p>
    </div>`,
    false,
  );
}
