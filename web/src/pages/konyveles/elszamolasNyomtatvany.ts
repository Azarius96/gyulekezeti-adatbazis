import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { datumRo, esc, lej } from "../../lib/gyulEv";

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

const CSS = `
  .lap { font: 11px/1.3 "Times New Roman", serif; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  .egyseg { text-align: center; font-weight: bold; font-size: 13px; border-bottom: 1px solid #000; padding-bottom: 1px; }
  .kicsi { font-size: 9px; color: #333; }
  .kozep { text-align: center; }
  h1 { font-size: 17px; text-align: center; margin: 3mm 0 0; letter-spacing: 1px; }
  h2 { font-size: 15px; text-align: center; margin: 0 0 2mm; letter-spacing: 1px; }
  .adatok { display: flex; gap: 8mm; margin: 3mm 0 4mm; }
  .adatok > div { flex: 1; }
  .adatok .kv { display: flex; justify-content: space-between; gap: 6px; border-bottom: 1px dotted #666; padding: 1mm 0; }
  .adatok .kv b { font-weight: bold; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #000; padding: 0.8mm 1.5mm; vertical-align: middle; box-sizing: border-box; }
  th { text-align: center; font-size: 9.5px; font-weight: bold; background: #f2f2f2; }
  td { height: 6.2mm; font-size: 10.5px; }
  td.r { text-align: right; white-space: nowrap; }
  td.c { text-align: center; }
  tr.ossz td { font-weight: bold; background: #f2f2f2; }
  .alairas { display: flex; justify-content: space-between; margin-top: 8mm; }
  .alairas div { width: 46%; }
  .atvetel { margin-top: 10mm; font-size: 11.5px; line-height: 1.8; }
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
    const sorHtml = (s: ElszamolasTetelAdat | null, sz: number) => `<tr>
      <td class="c">${s ? sz : ""}</td>
      <td class="c">${s ? esc(s.iratSzam) : ""}</td>
      <td class="c">${s ? esc(s.irat) : ""}</td>
      <td class="c">${s?.iratDatum ? datumRo(s.iratDatum) : ""}</td>
      <td>${s ? esc(s.kiallito) : ""}</td>
      <td>${s ? esc(s.magyarazat) : ""}</td>
      <td class="r">${s ? lej(s.osszeg) : ""}</td>
    </tr>`;
    const kiegeszito = (felirat: string, ertek: number) => `<tr class="ossz"><td colspan="6" style="text-align:right">${felirat}</td><td class="r">${lej(ertek)}</td></tr>`;
    const sorokHtml = [
      ...(athozat === null ? [] : [kiegeszito("Áthozat az előző lapról / Report de la pagina anterioară", athozat)]),
      ...sorok.map((t, k) => sorHtml(t, elozoDb + k + 1)),
      // a hivatalos lap 20 soros: a hiányzó sorok üresen maradnak (a sok sort kitöltő, hosszú szövegű sorok a helyükön)
      ...Array.from({ length: Math.max(0, Math.floor((LAP_SOR * 6.2 - sorok.reduce((o, t) => o + sorMagassag(t), 0)) / 6.2 + 1e-9)) }, () => sorHtml(null, 0)),
      utolso ? kiegeszito("Total - Összesen", eddig) : kiegeszito("Átvitel a következő lapra / Report pe pagina următoare", eddig),
    ].join("");
    lapok.push(`<div class="oldal">
      <div class="egyseg">${esc(gyulekezetNev)}</div>
      <div class="kicsi kozep">Unitate - Egység</div>
      <h1>DECONT DE CHELTUIELI</h1>
      <h2>ELSZÁMOLÁS</h2>
      <div class="kozep" style="font-size:13px;font-weight:bold">${nrDatum}</div>
      <div class="kicsi kozep">(nr./data - sz./dátum)${db > 1 ? ` · ${i + 1}/${db}. oldal` : ""}</div>
      ${e.sztorno ? `<div class="sztorno">SZTORNÓ / ANULAT${e.sztornoOk ? ` – ${esc(e.sztornoOk)}` : ""}</div>` : ""}
      <div class="adatok">
        <div>
          <div class="kicsi">Nume - Név</div>
          <div class="kv"><b>${esc(e.nev)}</b></div>
          <div class="kv"><span>${esc(e.jelleg)}&nbsp;</span></div>
        </div>
        <div>
          <div class="kv"><span>Avans primit (RON) - kapott előleg:</span><b>${lej(e.elolegOsszeg)}</b></div>
          <div class="kv"><span>Total cheltuieli (RON) - összköltség:</span><b>${lej(e.osszkoltseg)}</b></div>
          <div class="kv"><span>${kif ? "Diferența (de plată) - Különbözet, kifizetni:" : "Diferența (de incasare) - Különbözet, visszafizetni:"}</span><b>${lej(e.kulonbozet)}</b></div>
        </div>
      </div>
      <table>
        <thead><tr>
          <th style="width:6%">Nr.<br/>Sz.</th>
          <th style="width:10%">Act nr<br/>Irat sz.</th>
          <th style="width:9%">Act<br/>Irat</th>
          <th style="width:13%">Data<br/>Dátum</th>
          <th style="width:19%">Emitent<br/>Kiállító cég</th>
          <th>Explicația - Magyarázat</th>
          <th style="width:13%">Suma - Összeg<br/>(RON)</th>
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
                  ? `Diferența de plată <b>${lej(e.kulonbozet)}</b> lei am primit azi<br/><b>${lej(e.kulonbozet)}</b> lej, mint az elszámolás különbözetét, a mai nap megkaptam ______________________ <span style="float:right">${datumRo(e.datum)}</span>`
                  : `Diferența de <b>${lej(e.kulonbozet)}</b> lei s-a incasat cu chit nr din data<br/><b>${lej(e.kulonbozet)}</b> lej, mint az elszámolás különbözetét, visszafizettem (nyugtaszám, dátum) ______________________`
              }
            </div>`
          : ""
      }
    </div>`);
  }
  nyomtatDokumentum({ cim: `Elszámolás ${e.sorszam}-${e.ev}`, css: CSS, torzs: lapok.join(""), oldal: "size: A4 portrait; margin: 12mm 12mm;" });
}
