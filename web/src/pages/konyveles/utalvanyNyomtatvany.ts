import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { datumRo, esc, lej } from "../../lib/gyulEv";

/**
 * A kifizetési utalvány / bevételi elismervény (Dispoziţie de plată / încasare către casierie) nyomtatványa a
 * Dispozitie de plata_2027.xlsx "DP" lapja szerint (A4 fekvő, két egyforma példány egymás mellett; a hivatalos nyomtatvány
 * románul készül). Az összeg betűvel a szerverről jön (osszegRoBetuvel).
 */

export interface UtalvanyAdat {
  id: string;
  ev: number;
  tipus: "KIFIZETES" | "BEVETELEZES";
  sorszam: number;
  datum: string;
  nev: string | null;
  tisztseg: string | null;
  osszeg: number;
  cel: string | null;
  okmanyTipus: string | null;
  okmanySzeria: string | null;
  okmanySzam: string | null;
  megjegyzes: string | null;
  sztorno: boolean;
  sztornoOk: string | null;
  cim: string;
  nrDin: string;
  osszegRoBetuvel: string;
}

const CSS = `
  .lap { font: 11px/1.35 "Times New Roman", serif; }
  .oldal { display: flex; gap: 8mm; align-items: stretch; }
  .pelda { flex: 1; border: 1px solid #000; padding: 4mm 5mm; display: flex; flex-direction: column; }
  .egy .pelda { max-width: calc(50% - 4mm); }
  .intezmeny { font-weight: bold; font-size: 12px; margin: 0 0 2mm; }
  h1 { font-size: 15px; text-align: center; margin: 2mm 0 1mm; text-transform: none; }
  .nr { text-align: center; font-size: 12px; margin-bottom: 3mm; }
  .sor { display: flex; gap: 4px; margin: 1.2mm 0; align-items: baseline; }
  .sor b { white-space: nowrap; font-weight: normal; }
  .ertek { flex: 1; border-bottom: 1px dotted #000; min-height: 13px; font-weight: bold; }
  .osszeg { margin: 2mm 0; }
  .osszeg .szoveg { font-size: 12px; }
  .felirat { font-size: 8.5px; color: #333; text-align: center; margin-top: -1px; display: flex; justify-content: space-around; }
  table { width: 100%; border-collapse: collapse; margin: 3mm 0; }
  th { border: 1px solid #000; font-weight: normal; font-size: 9.5px; padding: 1mm; text-align: center; height: 15mm; vertical-align: top; }
  .doboz { border: 1px solid #000; padding: 2mm 3mm; margin: 2mm 0; }
  .doboz .fej { display: flex; gap: 6px; font-size: 9px; border-bottom: 1px solid #000; padding-bottom: 1mm; margin-bottom: 1.5mm; }
  .doboz .fej span:first-child { width: 28mm; }
  .doboz .fej b { font-weight: bold; }
  .alair { display: flex; gap: 4px; margin-top: 2mm; align-items: baseline; }
  .alair .vonal { flex: 1; letter-spacing: 1px; }
  .casier { margin-top: auto; padding-top: 2mm; }
  /* nagyon hosszú szövegeknél (név, tisztség, cél) kicsinyítés, hogy a két példány egy lapon maradjon */
  .sur { zoom: 0.8; }
  .sztorno { text-align: center; font-size: 16px; font-weight: bold; color: #b00; transform: rotate(-8deg); margin: 4mm 0; }
`;

function pelda(gyulekezetNev: string, u: UtalvanyAdat): string {
  const kifizetes = u.tipus === "KIFIZETES";
  const osszegSzoveg = `${lej(u.osszeg)} lei`;
  const vonal = (txt: string | null, hossz = 24) => (txt && txt.trim() ? esc(txt) : "_".repeat(hossz));
  const okmany = kifizetes
    ? `Actul de identitate: ${esc(u.okmanyTipus) || "___"} Seria: ${esc(u.okmanySzeria) || "_____"} Nr: ${esc(u.okmanySzam) || "_______________"}`
    : "Actul de identitate: Seria: Nr:";
  return `<div class="pelda">
    <p class="intezmeny">${esc(gyulekezetNev)}</p>
    <h1>${esc(u.cim)}</h1>
    <div class="nr">${esc(u.nrDin)}</div>
    ${u.sztorno ? `<div class="sztorno">SZTORNÓ / ANULAT</div>` : ""}
    <div class="sor"><b>Numele şi prenumele:</b><span class="ertek">${vonal(u.nev, 28)}</span></div>
    <div class="sor"><b>Funcţia (calitatea):</b><span class="ertek">${vonal(u.tisztseg, 26)}</span></div>
    <div class="osszeg">
      <div class="sor"><b>Suma:</b><span class="ertek">${osszegSzoveg}</span><b>adică</b></div>
      <div class="sor"><span class="ertek szoveg">${esc(u.osszegRoBetuvel)}</span></div>
      <div class="felirat"><span>(în cifre)</span><span>(în litere)</span></div>
    </div>
    <div class="sor"><b>Scopul încasării - plăţii:</b><span class="ertek">${vonal(u.cel, 30)}</span></div>
    <table>
      <tr>
        <th>Semnătura</th>
        <th>Conducătorul<br/>unităţii<div data-alair="lelkesz" data-pecset data-cellaban></div></th>
        <th>Viza de control<br/>financiar-preventiv</th>
        <th>Compartimentul<br/>financiar-contabil</th>
      </tr>
    </table>
    <div class="doboz">
      <div class="fej"><span>Se completează numai pentru plăţi</span><b>DATE SUPLIMENTARE PRIVIND BENEFICIARUL SUMEI:</b></div>
      <div>${okmany}</div>
      <div class="sor"><b>Am primit suma de:</b><span class="ertek">${kifizetes ? osszegSzoveg : ""}</span></div>
      <div class="felirat"><span>(în cifre)</span></div>
      <div class="alair"><b>Data:</b><span>${kifizetes ? datumRo(u.datum) : "&nbsp;"}</span></div>
      <div class="alair"><b>Semnătura:</b><span class="vonal">- - - - - - - - - - - - - - - - - - - -</span></div>
    </div>
    <div class="casier">
      <div class="sor"><b>Casier,</b><b>${kifizetes ? "Plătit suma de:" : "Incasat suma de:"}</b><span class="ertek">${osszegSzoveg}</span></div>
      <div class="felirat"><span>(în cifre)</span></div>
      <div class="alair"><b>Data:</b><span>${datumRo(u.datum)}</span></div>
      <div class="alair"><b>Semnătura:</b><span class="vonal">- - - - - - - - - - - - - - - - - - - -</span></div>
    </div>
  </div>`;
}

/** `peldany`: 1 = egy példány (a lap bal fele), 2 = két példány egymás mellett (a hivatalos nyomtatási terület). */
export function utalvanyNyomtat(gyulekezetNev: string, u: UtalvanyAdat, peldany: 1 | 2 = 2) {
  nyomtatDokumentum({
    cim: `Dispoziţie ${u.tipus === "KIFIZETES" ? "plată" : "încasare"} ${u.sorszam}-${u.ev}`,
    css: CSS,
    torzs: `<div class="oldal ${peldany === 1 ? "egy" : ""} ${(u.nev ?? "").length + (u.tisztseg ?? "").length + (u.cel ?? "").length > 260 ? "sur" : ""}">${pelda(gyulekezetNev, u)}${peldany === 2 ? pelda(gyulekezetNev, u) : ""}</div>`,
    oldal: "size: A4 landscape; margin: 10mm;",
  });
}
