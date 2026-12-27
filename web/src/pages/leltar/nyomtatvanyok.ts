import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { LAPOZAS_CSS, lapozottOldalak } from "../../lib/nyomtatasLapozas";
import { datumRo, esc, lej } from "../../lib/gyulEv";
import { CSOPORTOK, csoportNev, type Hatarozat, type Targy } from "./common";

/**
 * A vagyonleltár nyomtatványai: leltárkönyv, leltárszám-regiszter, leltárív (Lista de inventariere), selejtezési jegyzőkönyv
 * és vagyonleltári jelentés. A lapokat a lapozó állítja össze, hogy minden lapon legyen oldalszám.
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

const ALLO = { css: CSS, szelessegMm: 186, magassagMm: 277 };
const FEKVO = { css: CSS, szelessegMm: 277, magassagMm: 190 };

const nyomtat = (cim: string, torzs: string, fekvo: boolean) =>
  nyomtatDokumentum({ cim, css: CSS, torzs, oldal: fekvo ? "size: A4 landscape; margin: 10mm;" : "size: A4 portrait; margin: 10mm 12mm;" });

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
 * Alapeszköz nyilvántartási lapja (Fişa mijlocului fix, a leltár-munkafüzet „Fisa" lapja): tárgyanként egy A4-es lap.
 * A besorolási kód és a tartozékok kézzel töltendők; a használati idő elhagyható (akkor üres vonal marad).
 */
export function alapeszkozLapok(gyulekezetNev: string, targyak: Targy[], hasznalatiEv: number | null) {
  const vonal = "______________________";
  const lapok = targyak.map((t) => {
    const mozgasok = [
      { datum: t.beszerzesDatuma, irat: esc(t.beszerzesModja), muvelet: '<span class="ro">Valoare inițială</span> – kezdeti érték', db: t.mennyisegSzoveg, be: t.beszerzesiErtek, ki: 0 },
      ...t.selejtezesek
        .filter((s) => !s.sztorno)
        .map((s) => ({ datum: s.hatarozatDatuma as string | null, irat: esc(s.hatarozatSzam), muvelet: '<span class="ro">Scoatere din evidență</span> – selejtezés', db: s.mennyisegSzoveg, be: 0, ki: s.ertek })),
    ];
    let egyenleg = 0;
    const sorok = mozgasok.map((m) => {
      egyenleg = osszead([egyenleg, m.be, -m.ki]);
      return `<tr><td class="c">${t.leltariSzam}</td><td class="c">${m.datum ? datumRo(m.datum) : ""}</td><td>${m.irat}</td><td>${m.muvelet}</td><td class="r">${esc(m.db)}</td>
        <td class="r">${m.be ? lej(m.be) : ""}</td><td class="r">${m.ki ? lej(m.ki) : ""}</td><td class="r">${lej(egyenleg)}</td></tr>`;
    });
    const ures = `<tr>${"<td></td>".repeat(8)}</tr>`.repeat(Math.max(0, 14 - sorok.length));
    const adat = (ro: string, hu: string, ertek: string) => `<tr><th>${ro}<br/><span class="ro">${hu}</span></th><td>${ertek}</td></tr>`;
    return `<div class="oldal">
      ${fej(gyulekezetNev, "FIȘA MIJLOCULUI FIX", "Alapeszköz nyilvántartási lapja")}
      <table class="fisa fisa-adat">
        ${adat("Nr. inventar", "Leltári szám", String(t.leltariSzam))}
        ${adat("Denumirea și caracteristicile", "Megnevezés, tulajdonságok", `${esc(t.megnevezes)}${t.leiras ? ` – ${esc(t.leiras)}` : ""}${t.megjegyzes ? `<br/>${esc(t.megjegyzes)}` : ""}`)}
        ${adat("Accesorii", "Tartozékok", "")}
        ${adat("Locul", "Helyszín / felelős", esc(t.hely))}
        ${adat("Categoria", "Kategória", csoportNev(t.csoport))}
        ${adat("Codul de clasificare", "Besorolási kód", vonal)}
        ${adat("Data dării în folosință", "Használat kezdete", t.beszerzesDatuma ? datumRo(t.beszerzesDatuma) : vonal)}
        ${adat("Durata de serviciu normată", "Használati idő", hasznalatiEv ? `${hasznalatiEv} év` : vonal)}
        ${adat("Data amortizării complete", "Teljes amortizáció időpontja", hasznalatiEv && t.beszerzesDatuma ? datumRo(evekkelKesobb(t.beszerzesDatuma, hasznalatiEv)) : vonal)}
        ${adat("Norma de amortizare", "Amortizációs kulcs (évi)", hasznalatiEv ? `${(100 / hasznalatiEv).toLocaleString("ro-RO", { maximumFractionDigits: 2 })} %` : vonal)}
      </table>
      <table class="fisa">
        <thead><tr><th style="width:9%">Leltári<br/>szám</th><th style="width:11%">Irat kelte</th><th style="width:14%">Irat fajtája,<br/>száma</th><th style="width:28%">Értékváltozás</th><th style="width:7%">Db</th>
          <th style="width:10%">Bevétel<br/><span class="ro">Debit</span></th><th style="width:10%">Kiadás<br/><span class="ro">Credit</span></th><th style="width:11%">Egyenleg<br/><span class="ro">Sold</span></th></tr></thead>
        <tbody>${sorok.join("")}${ures}</tbody>
      </table>
      ${alairas(["Lelkipásztor", "Preot"], ["Főgondnok / gondnok", "Curator"])}
    </div>`;
  });
  nyomtat("Alapeszköz nyilvántartási lapok", lapok.join(""), false);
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
    sorok: { leltariSzam: number; megnevezes: string; leiras: string | null; mertekEgyseg: string; mennyiseg: string; egysegErtek: number; ertek: number; hely: string | null }[];
  }[];
}

/** Leltárív / Lista de inventariere a választott napon (a korábban selejtezett tárgyak nélkül). */
export function leltariv(gyulekezetNev: string, l: LeltarivAdat) {
  const sorok: string[] = [];
  let sz = 0;
  for (const c of l.csoportok) {
    if (c.sorok.length === 0) continue;
    sorok.push(`<tr class="csop" data-egyutt><td colspan="8">${esc(c.nev)} / <span class="ro">${esc(c.nevRo)}</span></td></tr>`);
    for (const s of c.sorok) {
      sorok.push(`<tr><td class="c">${++sz}</td><td>${esc(s.megnevezes)}${s.leiras ? ` – ${esc(s.leiras)}` : ""}</td><td class="c">${s.leltariSzam}</td><td class="c">${esc(s.mertekEgyseg)}</td>
        <td class="r">${esc(s.mennyiseg)}</td><td class="r">${lej(s.egysegErtek)}</td><td class="r">${lej(s.ertek)}</td><td>${esc(s.hely)}</td></tr>`);
    }
    sorok.push(`<tr class="ossz"><td></td><td colspan="5">Összesen / <span class="ro">Total</span> – ${esc(c.nev)}</td><td class="r">${lej(c.osszeg)}</td><td></td></tr>`);
  }
  sorok.push(`<tr class="ossz"><td></td><td colspan="5">MINDÖSSZESEN / <span class="ro">TOTAL GENERAL</span></td><td class="r">${lej(l.osszeg)}</td><td></td></tr>`);
  nyomtat(
    `Leltárív ${l.datum}`,
    lapozottOldalak({
      ...ALLO,
      fej: fej(gyulekezetNev, "LISTA DE INVENTARIERE<br/>LELTÁRÍV", `${datumRo(l.datum)} állapot szerint / <span class="ro">la data de ${datumRo(l.datum)}</span>`),
      thead: `<thead><tr>
        <th style="width:6%">Nr crt.<br/>S.sz.</th><th>Denumirea bunurilor inventariate<br/>Felleltározott tárgyak elnevezése</th><th style="width:8%">Cod<br/>Leltári sz.</th>
        <th style="width:6%">U.M.<br/>M.E.</th><th style="width:8%">Cant.<br/>Meny.</th><th style="width:11%">Preț u.<br/>Egységár</th><th style="width:12%">Valoare<br/>Érték</th><th style="width:13%">Observații<br/>Hely, megj.</th>
      </tr></thead>`,
      sorok,
      zaro: `<div class="zaro"><b>Comisia de inventariere / Leltározó bizottság</b>
        ${alairas(["1. bizottsági tag", "Membru"], ["2. bizottsági tag", "Membru"], ["3. bizottsági tag", "Membru"])}
        ${alairas(["Lelkipásztor", "Preot"], ["Főgondnok / gondnok", "Curator"])}</div>`,
      lablec,
    }),
    false,
  );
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

export interface VagyonleltarAdat {
  ev: number;
  datum: string;
  sorok: { targycsoport: string; elozoEgyenleg: number; bevetel: number; kiadas: number; egyenleg: number }[];
  osszes: { targycsoport: string; elozoEgyenleg: number; bevetel: number; kiadas: number; egyenleg: number };
}

export function vagyonleltarJelentes(gyulekezetNev: string, v: VagyonleltarAdat) {
  const sor = (s: VagyonleltarAdat["osszes"], osztaly = "") =>
    `<tr class="${osztaly}"><td>${esc(s.targycsoport)}</td><td class="r">${lej(s.elozoEgyenleg)}</td><td class="r">${lej(s.bevetel)}</td><td class="r">${lej(s.kiadas)}</td><td class="r">${lej(s.egyenleg)}</td></tr>`;
  nyomtat(
    `Vagyonleltári jelentés ${v.ev}`,
    lapozottOldalak({
      ...FEKVO,
      fej: fej(gyulekezetNev, "VAGYONLELTÁRI JELENTÉS", `${v.ev}. év, ${datumRo(v.datum)} állapot szerint (lej)`),
      thead: `<thead><tr><th>Tárgycsoport</th><th style="width:17%">Előző évi<br/>egyenleg<br/>a.</th><th style="width:17%">Bejövetel<br/>/Bevétel<br/>b.</th>
        <th style="width:17%">Kiadás<br/>/Törlés<br/>c.</th><th style="width:17%">Egyenleg<br/>a+b-c</th></tr></thead>`,
      sorok: [...v.sorok.map((s) => sor(s)), sor(v.osszes, "ossz")],
      zaro: `<div class="zaro">${alairas(["Lelkipásztor", "Preot"], ["Főgondnok / gondnok", "Curator"], ["Ellenőrizte", "Verificat"])}</div>`,
      lablec,
    }),
    true,
  );
}
