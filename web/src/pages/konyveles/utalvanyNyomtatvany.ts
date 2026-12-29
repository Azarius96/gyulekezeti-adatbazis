import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { datumRo, esc } from "../../lib/gyulEv";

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

/** Az Excel „#,##0.00" formátuma: az ezres tagolás a négyjegyű számoknál is megjelenik. */
const lej = (v: number) => v.toLocaleString("hu-HU", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });

const CSS = `
  .lap { font: 10pt/1.3 Arial, Helvetica, sans-serif; }
  .oldal { display: flex; align-items: stretch; }
  .pelda { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  /* a két példány között pontozott vágóvonal (a hivatalos lap K oszlopa) */
  .pelda + .pelda { border-left: 1px dotted #000; margin-left: 5mm; padding-left: 5mm; }
  .egy .pelda { max-width: calc(50% - 5mm); }
  .keret { border: 1px solid #000; padding: 2mm 3mm; }
  .intezmeny { margin: 0 0 1mm; }
  h1 { font-size: 10pt; font-weight: bold; text-align: center; margin: 1mm 0; }
  .nr { text-align: right; font-weight: bold; margin-bottom: 2mm; }
  .sor { display: flex; gap: 4px; margin: 1.5mm 0; align-items: baseline; }
  .sor b { white-space: nowrap; font-weight: normal; }
  .ertek { flex: 1; min-width: 0; }
  .felirat { font-size: 8pt; display: flex; justify-content: space-around; }
  .szoveg { margin: 2mm 0 1mm; overflow-wrap: anywhere; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th { border: 1px solid #000; font-weight: normal; font-size: 9pt; padding: 0.5mm; text-align: center; vertical-align: top; }
  td { border: 1px solid #000; height: 14mm; }
  .alairasok { margin: 0 0 4mm; }
  .doboz { display: flex; border: 1px solid #000; margin: 0 0 1mm; }
  .doboz .bal { width: 17%; border-right: 1px solid #000; padding: 1mm; text-align: center; font-size: 9pt; }
  .doboz .jobb { flex: 1; min-width: 0; padding: 1mm 2mm; }
  .doboz .jobb > div { margin-bottom: 2.5mm; }
  .alair { display: flex; gap: 4px; justify-content: flex-start; margin-top: 3mm; align-items: baseline; }
  .alair b { font-weight: normal; width: 26mm; text-align: right; }
  .vonal { white-space: nowrap; overflow: hidden; }
  /* nagyon hosszú szövegeknél (név, tisztség, cél) kicsinyítés, hogy a két példány egy lapon maradjon */
  .sur { zoom: 0.85; }
  .sztorno { text-align: center; font-size: 16pt; font-weight: bold; color: #b00; transform: rotate(-8deg); margin: 3mm 0; }
`;

function pelda(gyulekezetNev: string, u: UtalvanyAdat): string {
  const kifizetes = u.tipus === "KIFIZETES";
  const osszegSzoveg = `${lej(u.osszeg)} lei`;
  const vonal = (txt: string | null, hossz = 24) => (txt && txt.trim() ? esc(txt) : "_".repeat(hossz));
  const okmany = kifizetes
    ? `Actul de identitate: ${esc(u.okmanyTipus) || "___"} Seria: ${esc(u.okmanySzeria) || "_____"} Nr: ${esc(u.okmanySzam) || "_______________"}`
    : "Actul de identitate: Seria: Nr:";
  const szaggatott = `<span class="vonal">- - - - - - - - - - - - - - - - - - - -</span>`;
  return `<div class="pelda">
    <div class="keret">
      <p class="intezmeny">${esc(gyulekezetNev)}</p>
      <h1>${esc(u.cim)}</h1>
      <div class="nr">${esc(u.nrDin)}</div>
      ${u.sztorno ? `<div class="sztorno">SZTORNÓ / ANULAT</div>` : ""}
      <div class="sor"><b>Numele şi prenumele:</b><span class="ertek">${vonal(u.nev, 23)}</span></div>
      <div class="sor"><b>Funcţia (calitatea):</b><span class="ertek">${vonal(u.tisztseg, 26)}</span></div>
      <div class="szoveg">Suma: ${osszegSzoveg} adică ${esc(u.osszegRoBetuvel)}</div>
      <div class="felirat"><span>(în cifre)</span><span>(în litere)</span></div>
      <div class="szoveg">Scopul încasării - plăţii: ${vonal(u.cel, 33)}</div>
    </div>
    <table class="alairasok">
      <colgroup><col style="width:12.5%"><col style="width:25.5%"><col style="width:30%"><col style="width:32%"></colgroup>
      <tr><th rowspan="2">Semnătura</th><th>Conducătorul<br/>unităţii</th><th>Viza de control<br/>financiar-preventiv</th><th>Compartimentul<br/>financiar-contabil</th></tr>
      <tr><td><div data-alair="lelkesz" data-pecset data-cellaban></div></td><td></td><td></td></tr>
    </table>
    <div class="doboz">
      <div class="bal">Se completează numai<br/>pentru plăţi</div>
      <div class="jobb">
        <div>DATE SUPLIMENTARE PRIVIND BENEFICIARUL SUMEI:</div>
        <div>${okmany}</div>
        <div class="sor"><b>Am primit suma de:</b><span class="ertek">${kifizetes ? osszegSzoveg : ""}</span></div>
        <div class="felirat"><span>(în cifre)</span></div>
        <div class="alair"><b>Data:</b><span>${kifizetes ? datumRo(u.datum) : "&nbsp;"}</span></div>
        <div class="alair"><b>Semnătura:</b>${szaggatott}</div>
      </div>
    </div>
    <div class="keret">
      <div>Casier,</div>
      <div class="sor"><b>${kifizetes ? "Plătit suma de:" : "Incasat suma de:"}</b><span class="ertek">${osszegSzoveg}</span></div>
      <div class="felirat"><span>(în cifre)</span></div>
      <div class="alair"><b>Data:</b><span>${datumRo(u.datum)}</span></div>
      <div class="alair"><b>Semnătura:</b>${szaggatott}</div>
    </div>
  </div>`;
}

/** `peldany`: 1 = egy példány (a lap bal fele), 2 = két példány egymás mellett (a hivatalos nyomtatási terület). */
export function utalvanyNyomtat(gyulekezetNev: string, u: UtalvanyAdat, peldany: 1 | 2 = 2) {
  nyomtatDokumentum({
    cim: `Dispoziţie ${u.tipus === "KIFIZETES" ? "plată" : "încasare"} ${u.sorszam}-${u.ev}`,
    css: CSS,
    torzs: `<div class="oldal ${peldany === 1 ? "egy" : ""} ${(u.nev ?? "").length + (u.tisztseg ?? "").length + (u.cel ?? "").length > 260 ? "sur" : ""}">${pelda(gyulekezetNev, u)}${peldany === 2 ? pelda(gyulekezetNev, u) : ""}</div>`,
    oldal: "size: A4 landscape; margin: 12mm 15mm;",
  });
}
