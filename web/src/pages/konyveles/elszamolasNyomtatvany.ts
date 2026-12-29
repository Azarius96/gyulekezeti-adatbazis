import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { datumRo, esc } from "../../lib/gyulEv";

/**
 * Az elszámolás (Decont de cheltuieli / Elszámolás) nyomtatványa az Elszamolas_2027.xlsx "Elszamolas" lapja szerint (A4 álló):
 * fejléc, kapott előleg / összköltség / különbözet, a tételek táblázata (egy lapra 20 sor), aláírások és az átvételi /
 * visszafizetési szöveg. Több mint 20 tételnél a lapok áthozat / átvitel sorokkal folytatódnak (az Excel itt új elszámolást kér).
 */

export interface ElszamolasTetelAdat {
  id: string;
  sor: number;
  iratSzam: string | null;
  irat: string | null;
  iratDatum: string | null;
  kiallito: string | null;
  magyarazat: string | null;
  osszeg: number;
}
export interface ElszamolasAdat {
  id: string;
  ev: number;
  sorszam: number;
  datum: string;
  nev: string;
  jelleg: string | null;
  elolegOsszeg: number;
  megjegyzes: string | null;
  sztorno: boolean;
  sztornoOk: string | null;
  tetelek: ElszamolasTetelAdat[];
  osszkoltseg: number;
  kulonbozet: number;
  irany: "KIFIZETNI" | "VISSZAFIZETNI";
}

const LAP_SOR = 20;

/** Az Excel „#,##0.00" formátuma: az ezres tagolás a négyjegyű számoknál is megjelenik. */
const lej = (v: number) => v.toLocaleString("hu-HU", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });

const CSS = `
  .lap { font: 10pt/1.25 Arial, Helvetica, sans-serif; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  .egyseg { text-align: center; font-weight: bold; font-size: 12pt; }
  .kicsi { font-size: 9pt; }
  .kozep { text-align: center; }
  h1, h2 { font-size: 12pt; font-weight: bold; text-align: center; margin: 1.5mm 0 0; }
  .adatok { display: grid; grid-template-columns: 40% 46% 14%; row-gap: 1.2mm; margin: 3mm 0 5mm; align-items: baseline; }
  .adatok .f { font-size: 9pt; text-align: right; padding-right: 2mm; }
  .adatok .o { text-align: right; font-size: 11pt; }
  .adatok .n { font-weight: bold; font-size: 11pt; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #000; padding: 0.8mm 1mm; vertical-align: middle; box-sizing: border-box; overflow-wrap: anywhere; }
  th { text-align: center; font-size: 9pt; font-weight: normal; }
  td { height: 6.2mm; font-size: 10pt; }
  td.r { text-align: right; white-space: nowrap; }
  td.c { text-align: center; }
  /* mint az Excelben: az üres sorok keret nélküliek */
  tr.ures td { border: 0; }
  .alairas { display: flex; justify-content: space-between; margin-top: 8mm; font-size: 9pt; line-height: 1.8; }
  .alairas div { width: 46%; }
  .atvetel { margin-top: 12mm; font-size: 9pt; line-height: 1.8; }
  .sztorno { text-align: center; font-size: 20px; font-weight: bold; color: #b00; transform: rotate(-6deg); margin: 2mm; }
`;

/** Egy tétel sorának magassága mm-ben (a hosszú magyarázat / kiállító több sorba tör; mérés alapján ~3 mm egy szövegsor, legalább 6,2 mm). */
const sorMagassag = (t: ElszamolasTetelAdat) => Math.max(6.2, 1.6 + 3.0 * Math.max(1, Math.ceil((t.magyarazat ?? "").length / 30), Math.ceil((t.kiallito ?? "").length / 20)));
/** A táblázat sorainak legnagyobb összmagassága lapanként (mm): a lap a fejléccel, az áthozat / átvitel soraival és az aláírásokkal együtt még elfér az A4-en. */
const LAP_MAGASSAG = 150;

/** A tételek lapokra osztása: legfeljebb 20 tétel és legfeljebb LAP_MAGASSAG mm lapanként; mindig van legalább egy lap. */
function lapokraOszt(tetelek: ElszamolasTetelAdat[]): ElszamolasTetelAdat[][] {
  const lapok: ElszamolasTetelAdat[][] = [[]];
  let magassag = 0;
  for (const t of tetelek) {
    const mostani = lapok[lapok.length - 1];
    if (mostani.length > 0 && (mostani.length >= LAP_SOR || magassag + sorMagassag(t) > LAP_MAGASSAG)) {
      lapok.push([]);
      magassag = 0;
    }
    lapok[lapok.length - 1].push(t);
    magassag += sorMagassag(t);
  }
  return lapok;
}

export function elszamolasNyomtat(gyulekezetNev: string, e: ElszamolasAdat) {
  const tetelek = [...e.tetelek].sort((a, b) => a.sor - b.sor);
  const lapokTetel = lapokraOszt(tetelek);
  const db = lapokTetel.length;
  const [ev, ho, nap] = e.datum.split("-");
  const nrDatum = `${e.sorszam}/${ev}.${ho}.${nap}.`;
  const kif = e.irany === "KIFIZETNI";
  const lapok: string[] = [];
  let eddig = 0;
  for (let i = 0; i < db; i++) {
    const sorok = lapokTetel[i];
    const elozoDb = lapokTetel.slice(0, i).reduce((o, l) => o + l.length, 0);
    const athozat = i === 0 ? null : eddig;
    eddig = Math.round((eddig + sorok.reduce((o, s) => o + s.osszeg, 0)) * 100) / 100;
    const utolso = i === db - 1;
    const sorHtml = (s: ElszamolasTetelAdat | null, sz: number) => `<tr${s ? "" : ' class="ures"'}>
      <td class="c">${s ? sz : ""}</td>
      <td class="c">${s ? esc(s.iratSzam) : ""}</td>
      <td class="c">${s ? esc(s.irat) : ""}</td>
      <td class="c">${s?.iratDatum ? datumRo(s.iratDatum) : ""}</td>
      <td>${s ? esc(s.kiallito) : ""}</td>
      <td>${s ? esc(s.magyarazat) : ""}</td>
      <td class="r">${s ? lej(s.osszeg) : ""}</td>
    </tr>`;
    const kiegeszito = (felirat: string, ertek: number) => `<tr><td></td><td></td><td></td><td></td><td></td><td>${felirat}</td><td class="r">${lej(ertek)}</td></tr>`;
    const sorokHtml = [
      ...(athozat === null ? [] : [kiegeszito("Áthozat az előző lapról / Report de la pagina anterioară", athozat)]),
      ...sorok.map((t, k) => sorHtml(t, elozoDb + k + 1)),
      // a hivatalos lapon az összesítő az utolsó tétel alatti sorban áll
      utolso ? kiegeszito("Total - Összesen", eddig) : kiegeszito("Átvitel a következő lapra / Report pe pagina următoare", eddig),
      // a 20 soros táblázat hiányzó sorai üresen (keret nélkül) maradnak, hogy az aláírások a helyükön legyenek
      ...Array.from({ length: Math.max(0, Math.floor((LAP_SOR * 6.2 - sorok.reduce((o, t) => o + sorMagassag(t), 0)) / 6.2 + 1e-9)) }, () => sorHtml(null, 0)),
    ].join("");
    lapok.push(`<div class="oldal">
      <div class="egyseg">${esc(gyulekezetNev)}</div>
      <div class="kicsi">Unitate - Egység</div>
      <h1>DECONT DE CHELTUIELI</h1>
      <h2>ELSZÁMOLÁS</h2>
      <div class="kozep" style="font-size:12pt;font-weight:bold">${nrDatum}</div>
      <div class="kicsi kozep">(nr./data - sz./dátum)${db > 1 ? ` · ${i + 1}/${db}. oldal` : ""}</div>
      ${e.sztorno ? `<div class="sztorno">SZTORNÓ / ANULAT${e.sztornoOk ? ` – ${esc(e.sztornoOk)}` : ""}</div>` : ""}
      <div class="adatok">
        <span class="kicsi">Nume - Név</span><span class="f">Avans primit (RON) - kapott előleg:</span><span class="o">${lej(e.elolegOsszeg)}</span>
        <span class="n">${esc(e.nev)}</span><span class="f">Total cheltuieli (RON) - összköltség:</span><span class="o">${lej(e.osszkoltseg)}</span>
        <span>${esc(e.jelleg)}</span><span class="f">${kif ? "Diferența (de plată) - Különbözet, kifizetni:" : "Diferența (de incasare) - Különbözet, visszafizetni:"}</span><span class="o">${lej(e.kulonbozet)}</span>
      </div>
      <table>
        <colgroup><col style="width:4%"><col style="width:16%"><col style="width:11%"><col style="width:12%"><col style="width:17.5%"><col style="width:25.5%"><col style="width:14%"></colgroup>
        <thead><tr>
          <th>Nr.<br/>Sz.</th>
          <th>Act nr<br/>Irat sz.</th>
          <th>Act<br/>Irat</th>
          <th>Data<br/>Dátum</th>
          <th>Emitent<br/>Kiállító cég</th>
          <th>Explicația - Magyarázat</th>
          <th>Suma - Összeg<br/>(RON)</th>
        </tr></thead>
        <tbody>${sorokHtml}</tbody>
      </table>
      ${
        utolso
          ? `<div class="alairas">
              <div>Decontat de (semnatura)<br/>Elszámolta (aláírás) _________________________</div>
              <div>Aprobat<br/>Jóváhagyta <span data-alair="lelkesz" data-pecset data-vonalban>______________________________</span></div>
            </div>
            <div class="atvetel">
              ${
                kif
                  ? `Diferența de plată <b>${lej(e.kulonbozet)}</b> lei am primit azi<br/><b>${lej(e.kulonbozet)}</b> leit, mint az elszámolás különbözetét, a mai nap megkaptam ______________________ <span style="float:right">${datumRo(e.datum)}</span>`
                  : `Diferența de <b>${lej(e.kulonbozet)}</b> lei s-a incasat cu chit nr din data<br/><b>${lej(e.kulonbozet)}</b> leit, mint az elszámolás különbözetét, visszafizettem (nyugtaszám, dátum) ______________________`
              }
            </div>`
          : ""
      }
    </div>`);
  }
  nyomtatDokumentum({ cim: `Elszámolás ${e.sorszam}-${e.ev}`, css: CSS, torzs: lapok.join(""), oldal: "size: A4 portrait; margin: 14mm 10mm 14mm 16mm;" });
}
