/**
 * A hivatalos pénzügyi és nyomtatvány-munkafüzetek kitöltése. Csak a BEVITELI cellákba írunk (ahová az Excelben a
 * felhasználó is írna), minden számítást a munkafüzet saját képletei végeznek el megnyitáskor.
 */
import type { ElszamolasAdat, IktatoAdat, Jelentes, KonyvelesAdat, GyulekezetAdat, RaktarAdat, SzamlaAdat, TetelAdat, UtalvanyAdat } from "./adatTipusok.js";
import { sablon } from "./sablonok.js";
import { Munkafuzet, oszlopBetu, oszlopSzam, type Lap } from "./xlsx.js";

const BANKOK = "ABCDEF";
/** meddig vannak képletek a sablon lapjain, és meddig szerkeszthető */
export const KAPACITAS: Record<string, { kepletVege: number; vege: number }> = {
  Kassza: { kepletVege: 1000, vege: 4000 },
  A: { kepletVege: 500, vege: 1000 },
  B: { kepletVege: 500, vege: 1000 },
  C: { kepletVege: 500, vege: 1000 },
  D: { kepletVege: 200, vege: 1000 },
  E: { kepletVege: 200, vege: 1000 },
  F: { kepletVege: 200, vege: 1000 },
};

const kerek = (n: number) => Math.round(n * 100) / 100;
const huDatum = (iso: string | null) => (iso ? `${iso.replace(/-/g, ".")}.` : "");
/** A csak számjegyekből álló irat- vagy nyugtaszám számként kerül be (ahogy kézzel beírva is szám lenne). */
function irSzamVagySzoveg(lap: Lap, ref: string, s: string | null) {
  if (s && /^[1-9]\d{0,14}$/.test(s)) lap.irSzam(ref, Number(s));
  else lap.irSzoveg(ref, s);
}
const egyszerusit = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");

/** A számadás lap tételkódjai és sorszámai a sablonból: kód -> { sor (Excel-sor), név }, sorszám -> Excel-sor. */
export function szamadasSorTerkep(mf: Munkafuzet) {
  const lap = mf.lap("Szamadas");
  const kod = new Map<string, { excelSor: number; nev: string }>();
  const sorszam = new Map<number, number>();
  for (let r = 100; r <= 240; r++) {
    const d = lap.olvas(`D${r}`);
    if (d.tipus === "szam" && !sorszam.has(d.ertek)) sorszam.set(d.ertek, r);
    const e = lap.olvas(`E${r}`);
    if (e.tipus === "szam" && !Number.isInteger(e.ertek)) kod.set(e.ertek.toFixed(2), { excelSor: r, nev: lap.szoveg(`C${r}`) });
  }
  return { kod, sorszam };
}

/** Az átvezetés lenyílóbeli neve (a "Hibak" lap listáiból), a könyvelt számla szemszögéből. */
export function atvezetesExcelNev(mf: Munkafuzet, sajat: string, partner: string, irany: "BEVETEL" | "KIADAS"): string {
  const lap = mf.lap("Hibak");
  const betuk = "ABCDEFGHIJKLMNOPQRST";
  if (sajat === "K") {
    const oszlop = irany === "BEVETEL" ? "Z" : "AZ";
    return lap.szoveg(`${oszlop}${101 + betuk.indexOf(partner)}`);
  }
  const oszlop = oszlopBetu(oszlopSzam(irany === "BEVETEL" ? "AA" : "BA") + betuk.indexOf(sajat));
  const sor = partner === "K" ? 101 : 102 + betuk.replace(sajat, "").indexOf(partner);
  return lap.szoveg(`${oszlop}${sor}`);
}

export function adatokKitoltes(gy: GyulekezetAdat, ev: number, k: KonyvelesAdat, j: Jelentes): Buffer {
  const mf = Munkafuzet.megnyit(sablon("adatok"));
  const fajl = `Adatok_${ev}.xlsx`;
  const terkep = szamadasSorTerkep(mf);
  const figyel = (s: string) => j.figyelmeztetesek.push(`${fajl}: ${s}`);

  mf.lap("Hibak").irSzam("A1", ev);

  // ---------- kassza és bankszámlák ----------
  const kodSzerint = new Map(k.szamlak.map((s) => [s.id, s.kod]));
  const lapNev = (s: SzamlaAdat) => (s.kod === "K" ? "Kassza" : BANKOK.includes(s.kod) ? s.kod : null);
  for (const szamla of k.szamlak) {
    const tetelek = k.tetelek.filter((t) => t.szamlaId === szamla.id);
    const nev = lapNev(szamla);
    if (!nev) {
      if (tetelek.length > 0 || szamla.kezdo !== 0) {
        figyel(`a(z) "${szamla.kod}" bankszámlának nincs lapja a munkafüzetben (csak A–F van), a ${tetelek.length} tétele a mellékelt CSV-be került; a nyitóegyenlege: ${szamla.kezdo.toFixed(2)} lej.`);
        j.kimaradt.push({ fajl: `${fajl} - ${szamla.kod} szamla`, sorok: tetelek.map((t) => ({ ...t, szamlaId: szamla.kod, partnerSzamlaId: t.partnerSzamlaId ? kodSzerint.get(t.partnerSzamlaId) : null })) });
      }
      continue;
    }
    const lap = mf.lap(nev);
    lap.irSzam("H6", kerek(szamla.kezdo));
    if (szamla.kod !== "K") {
      lap.irSzoveg("D3", [szamla.bankNev || szamla.nev, szamla.iban, szamla.valuta !== "RON" ? szamla.valuta : ""].filter(Boolean).join(" · "));
      if (szamla.valuta !== "RON") figyel(`a(z) ${szamla.kod} számla valutája ${szamla.valuta}; a munkafüzet minden összeget lejnek tekint.`);
    }
    const { kepletVege, vege } = KAPACITAS[nev];
    let r = 7;
    const tul: TetelAdat[] = [];
    for (const t of tetelek) {
      if (r > vege) {
        tul.push(t);
        continue;
      }
      if (r > kepletVege) {
        for (const o of nev === "Kassza" ? ["B", "C", "M", "N"] : ["C", "M", "N"]) lap.kepletFolytat(`${o}${kepletVege}`, `${o}${r}`);
      }
      lap.irDatum(`D${r}`, t.datum);
      irSzamVagySzoveg(lap, `E${r}`, t.iratszam);
      lap.irSzoveg(`F${r}`, t.iratTipus);
      lap.irSzoveg(`G${r}`, t.nev);
      let oldal = t.irany;
      let osszeg = t.osszeg;
      let tetelNev = "";
      if (t.tetelKod === null && t.partnerSzamlaId) {
        const partner = kodSzerint.get(t.partnerSzamlaId);
        tetelNev = partner ? atvezetesExcelNev(mf, szamla.kod, partner, t.irany) : "";
        if (!tetelNev) figyel(`${nev}!${r}. sor (${t.datum}): az átvezetés neve nem állapítható meg.`);
      } else if (t.tetelKod) {
        const sor = terkep.kod.get(t.tetelKod);
        if (!sor) {
          figyel(`${nev}!${r}. sor (${t.datum}): a(z) ${t.tetelKod} tételkód nincs a számadás lapon, a tétel kategória nélkül került be.`);
        } else {
          tetelNev = sor.nev;
          const kodIrany = t.tetelKod.startsWith("1") ? "BEVETEL" : "KIADAS";
          if (kodIrany !== t.irany) {
            // fordított irányú tétel (visszatérítés): a tétel saját oldalán, negatív összeggel - az egyenleg és a számadás azonos
            oldal = kodIrany;
            osszeg = -t.osszeg;
          }
        }
      } else {
        figyel(`${nev}!${r}. sor (${t.datum}): a tételnek nincs költségvetési tétele.`);
      }
      lap.irSzam(`${oldal === "BEVETEL" ? "H" : "J"}${r}`, kerek(osszeg));
      lap.irSzoveg(`${oldal === "BEVETEL" ? "I" : "K"}${r}`, tetelNev);
      lap.irSzoveg(`L${r}`, t.megjegyzes);
      // a "Magyarázat" oszlop képlet (a tétel román neve); csak a kézzel megadott magyarázat írja felül
      if (t.magyarazat) lap.irSzoveg(`M${r}`, t.magyarazat);
      r++;
    }
    if (tetelek.length > kepletVege - 6) {
      figyel(`a(z) "${nev}" lapon ${tetelek.length} tétel van, a sablon képletei és a Kimutatások csak az első ${kepletVege - 6} tételt kezelik (a többi be van írva, az egyenlegekbe beleszámít).`);
    }
    if (tul.length > 0) {
      figyel(`a(z) "${nev}" lapra ${tul.length} tétel nem fért fel, ezek a mellékelt CSV-ben vannak - az Excel egyenlegei nélkülük számolnak!`);
      j.kimaradt.push({ fajl: `${fajl} - ${nev} lap`, sorok: tul as unknown as Record<string, unknown>[] });
    }
  }

  // ---------- költségvetés ----------
  const sz = mf.lap("Szamadas");
  for (const s of k.koltsegvetes) {
    if (s.osszeg === 0) continue;
    const excelSor = s.tetelKod === "S2" ? terkep.sorszam.get(2) : s.tetelKod === "S3" ? terkep.sorszam.get(3) : terkep.kod.get(s.tetelKod)?.excelSor;
    if (!excelSor || s.verzio < 0 || s.verzio > 3) {
      figyel(`a költségvetés ${s.tetelKod} tétele (${s.verzio}. változat, ${s.osszeg} lej) nem vihető át.`);
      continue;
    }
    sz.irSzam(`${"JKLM"[s.verzio]}${excelSor}`, kerek(s.osszeg));
  }
  for (const s of k.kezi) {
    const excelSor = terkep.sorszam.get(s.sor);
    if (excelSor && s.osszeg !== 0) sz.irSzam(`G${excelSor}`, kerek(s.osszeg));
  }

  const kv = mf.lap("Koltsegvetes");
  if (gy.egyhazmegyeRovid) {
    let talalt = "";
    for (let r = 1; r <= 24 && !talalt; r++) if (egyszerusit(kv.szoveg(`X${r}`)) === egyszerusit(gy.egyhazmegyeRovid)) talalt = kv.szoveg(`X${r}`);
    if (talalt) kv.irSzoveg("B78", talalt);
    else figyel(`a(z) "${gy.egyhazmegyeRovid}" egyházmegye nincs a Költségvetés lap lenyílójában - a B78 cellát kézzel kell kiválasztani.`);
  }
  kv.irSzoveg("B79", gy.rovid);
  const verzio = Math.max(0, ...k.koltsegvetes.filter((s) => s.osszeg !== 0).map((s) => s.verzio), ...k.jovahagyasok.filter((a) => /^KV[1-3]$/.test(a.tipus)).map((a) => Number(a.tipus[2])));
  if (verzio >= 1 && verzio <= 3) kv.irSzoveg("B80", kv.szoveg(`AF${verzio + 1}`));
  for (const a of k.jovahagyasok) {
    if (/^KV[0-3]$/.test(a.tipus)) {
      const r = 83 + Number(a.tipus[2]);
      kv.irSzoveg(`C${r}`, huDatum(a.gyulesDatuma));
      kv.irSzoveg(`D${r}`, a.hatarozatSzam);
      kv.irSzoveg(`G${r}`, a.iktatoszam);
    } else if (a.tipus === "SZAMADAS") {
      sz.irSzoveg("C82", huDatum(a.gyulesDatuma));
      sz.irSzoveg("D82", a.hatarozatSzam);
      sz.irSzoveg("G82", a.iktatoszam);
    }
  }
  if (gy.lelkeszNev) kv.irSzoveg("I84", gy.lelkeszNev);
  if (gy.gondnokNev) {
    kv.irSzoveg("I85", gy.fogondnok ? "Főgondnok" : "Gondnok");
    kv.irSzoveg("I86", gy.gondnokNev);
  }
  return mf.ment();
}

export function kimutatasokKitoltes(ev: number): Buffer {
  const mf = Munkafuzet.megnyit(sablon("kimutatasok"));
  const resz = mf.lap("Resz_szamadas");
  resz.irDatum("F1", `${ev}-01-01`);
  resz.irDatum("F2", `${ev}-12-31`);
  // a hivatkozott munkafüzet neve az évszámot követi
  for (const nev of mf.reszNevek()) {
    if (/^xl\/externalLinks\/_rels\/.*\.rels$/.test(nev)) mf.reszIr(nev, mf.resz(nev)!.replace(/Target="Adatok_\d{4}\.xlsx"/g, `Target="Adatok_${ev}.xlsx"`));
  }
  return mf.ment();
}

export const IKTATO_VEGE = 5000;

export function iktatoKitoltes(gy: GyulekezetAdat, ev: number, tetelek: IktatoAdat[], kulcsNev: Map<string, string> | null, j: Jelentes): Buffer {
  const mf = Munkafuzet.megnyit(sablon("iktato"));
  const lap = mf.lap("Iktato");
  // az iratgyűjtő kulcsa -> a lenyíló neve (AD: név, AE: kulcs)
  const nevek = new Map<string, string>(kulcsNev ?? []);
  for (let r = 1; r <= 13; r++) nevek.set(lap.szoveg(`AE${r}`), lap.szoveg(`AD${r}`));
  const valasz = lap.szoveg("AI1");

  // a sablon kapacitásán felül a legrégebbi évek maradnak ki (teljes évek, hogy a számozás egész maradjon)
  let sorok = [...tetelek].sort((a, b) => a.ev - b.ev || a.sor - b.sor);
  const fer = IKTATO_VEGE - 2;
  while (sorok.length > fer && sorok[0].ev < ev) {
    const elsoEv = sorok[0].ev;
    j.figyelmeztetesek.push(`Iktato.xlsx: a ${elsoEv}. évi bejegyzések nem fértek el a sablonban, a mellékelt CSV-ben vannak.`);
    j.kimaradt.push({ fajl: `Iktato.xlsx - ${elsoEv}`, sorok: sorok.filter((t) => t.ev === elsoEv) as unknown as Record<string, unknown>[] });
    sorok = sorok.filter((t) => t.ev !== elsoEv);
  }
  if (sorok.length > fer) {
    j.figyelmeztetesek.push(`Iktato.xlsx: ${sorok.length - fer} bejegyzés nem fért el, a mellékelt CSV-ben vannak.`);
    j.kimaradt.push({ fajl: "Iktato.xlsx", sorok: sorok.slice(fer) as unknown as Record<string, unknown>[] });
    sorok = sorok.slice(0, fer);
  }

  lap.irSzoveg("F1", gy.nev);
  lap.irDatum("Z1", `${sorok[0]?.ev ?? ev}-01-01`);
  let elozo: IktatoAdat | null = null;
  let elozoSzam = 0;
  sorok.forEach((t, i) => {
    const r = 3 + i;
    // a helyi iktatószámot a sablon képlete adja; ha az adatbázisban más szerepel, az érték felülírja a képletet
    const kepletSzam: number = !elozo || elozo.ev !== t.ev ? 1 : t.valaszE ? elozoSzam : elozoSzam + 1;
    if (t.szam !== kepletSzam) lap.irSzam(`D${r}`, t.szam);
    lap.irDatum(`F${r}`, t.datum);
    irSzamVagySzoveg(lap, `G${r}`, t.kuldoIktatoszam);
    if (t.kuldoKelte) lap.irDatum(`H${r}`, t.kuldoKelte);
    else if (t.kuldoIktatoszam) lap.urit(`H${r}`);
    lap.irSzoveg(`I${r}`, t.cim);
    lap.irSzoveg(`J${r}`, t.targy);
    if (t.iratgyujto) {
      const nev = nevek.get(t.iratgyujto);
      if (nev) lap.irSzoveg(`K${r}`, nev);
      else j.figyelmeztetesek.push(`Iktato.xlsx ${r}. sor: ismeretlen iratgyűjtő (${t.iratgyujto}).`);
    }
    lap.irSzam(`L${r}`, t.lapok);
    if (t.valaszE) lap.irSzoveg(`M${r}`, valasz);
    lap.irSzoveg(
      `N${r}`,
      [
        t.sztorno ? `SZTORNÓ${t.sztornoOk ? `: ${t.sztornoOk}` : ""}` : "",
        t.megjegyzes ?? "",
        t.mellekletekSzama ? `mellékletek: ${t.mellekletekSzama}` : "",
        t.elintezesDatuma ? `elintézve: ${huDatum(t.elintezesDatuma)}` : "",
      ]
        .filter(Boolean)
        .join("; "),
    );
    lap.irSzoveg(`O${r}`, t.hivatkozas);
    elozo = t;
    elozoSzam = t.szam;
  });
  mf.lap("Irattari_leltar").irSzam("G1", ev);
  mf.lap("Nyomtathato_iktato").irSzam("F1", ev);
  return mf.ment();
}

export const UTALVANY_VEGE = 500;

export function utalvanyKitoltes(gy: GyulekezetAdat, ev: number, utalvanyok: UtalvanyAdat[], j: Jelentes): Buffer {
  const mf = Munkafuzet.megnyit(sablon("utalvany"));
  const fajl = `Dispozitie de plata_${ev}.xlsx`;
  const lap = mf.lap("Adatok");
  lap.irSzoveg("C2", gy.roRovid);
  lap.irDatum("M1", `${ev}-01-01`);
  lap.irDatum("M2", `${ev}-12-31`);
  // a sorszámot a lap a típusonkénti sorrendből képzi: típuson belül sorszám szerint, a két típus dátum szerint összefésülve
  const ki = utalvanyok.filter((u) => u.tipus === "KIFIZETES").sort((a, b) => a.sorszam - b.sorszam);
  const be = utalvanyok.filter((u) => u.tipus === "BEVETELEZES").sort((a, b) => a.sorszam - b.sorszam);
  for (const [nev, lista] of [["kifizetési", ki], ["bevételezési", be]] as const) {
    if (lista.some((u, i) => u.sorszam !== i + 1)) j.figyelmeztetesek.push(`${fajl}: a ${nev} utalványok sorszáma nem folyamatos; a munkafüzet 1-től számozza őket.`);
  }
  const sorok: UtalvanyAdat[] = [];
  let a = 0;
  let b = 0;
  while (a < ki.length || b < be.length) sorok.push(b >= be.length || (a < ki.length && ki[a].datum <= be[b].datum) ? ki[a++] : be[b++]);
  const fer = UTALVANY_VEGE - 3;
  if (sorok.length > fer) {
    j.figyelmeztetesek.push(`${fajl}: ${sorok.length - fer} utalvány nem fért el, a mellékelt CSV-ben vannak.`);
    j.kimaradt.push({ fajl, sorok: sorok.slice(fer) as unknown as Record<string, unknown>[] });
  }
  sorok.slice(0, fer).forEach((u, i) => {
    const r = 4 + i;
    lap.irSzoveg(`C${r}`, u.tipus === "KIFIZETES" ? lap.szoveg("O1") : lap.szoveg("O2"));
    lap.irSzoveg(`D${r}`, u.nev);
    lap.irSzoveg(`E${r}`, u.tisztseg);
    lap.irSzam(`F${r}`, kerek(u.osszeg));
    lap.irSzoveg(`G${r}`, [u.sztorno ? "SZTORNÓ" : "", u.cel ?? ""].filter(Boolean).join(" – "));
    lap.irDatum(`H${r}`, u.datum);
    lap.irSzoveg(`I${r}`, u.okmanyTipus);
    lap.irSzoveg(`J${r}`, u.okmanySzeria);
    irSzamVagySzoveg(lap, `K${r}`, u.okmanySzam);
  });
  if (sorok.some((u) => u.sztorno)) j.figyelmeztetesek.push(`${fajl}: a sztornózott utalványok a sorszámozás miatt benne maradtak, a céljuk elején "SZTORNÓ" áll.`);
  return mf.ment();
}

export const ELSZAMOLAS_VEGE = 1500;

export function elszamolasKitoltes(gy: GyulekezetAdat, ev: number, lista: ElszamolasAdat[], j: Jelentes): Buffer {
  const mf = Munkafuzet.megnyit(sablon("elszamolas"));
  const fajl = `Elszamolas_${ev}.xlsx`;
  const lap = mf.lap("Adatok");
  lap.irSzam("R1", ev);
  mf.lap("Elszamolas").irSzoveg("C4", gy.nev);
  let r = 9;
  let elozoSzam = 0;
  for (const e of [...lista].sort((a, b) => a.sorszam - b.sorszam)) {
    const tetelek = e.tetelek.length ? e.tetelek : [{ iratSzam: null, irat: null, iratDatum: null, kiallito: null, magyarazat: null, osszeg: 0 }];
    if (r + tetelek.length - 1 > ELSZAMOLAS_VEGE) {
      j.figyelmeztetesek.push(`${fajl}: a(z) ${e.sorszam}. elszámolás nem fért el, a mellékelt CSV-ben van.`);
      j.kimaradt.push({ fajl, sorok: tetelek.map((t) => ({ sorszam: e.sorszam, datum: e.datum, nev: e.nev, ...t })) });
      continue;
    }
    if (tetelek.length > 20) j.figyelmeztetesek.push(`${fajl}: a(z) ${e.sorszam}. elszámolásnak ${tetelek.length} tétele van, a nyomtatott lapra csak 20 fér.`);
    // a sorszámot képlet adja; ha az adatbázisban kimaradt szám van, az érték felülírja
    if (e.sorszam !== elozoSzam + 1) lap.irSzam(`B${r}`, e.sorszam);
    elozoSzam = e.sorszam;
    lap.irSzoveg(`D${r}`, e.nev);
    lap.irDatum(`E${r}`, e.datum);
    lap.irSzoveg(`F${r}`, [e.sztorno ? "SZTORNÓ" : "", e.jelleg ?? ""].filter(Boolean).join(" – "));
    if (e.elolegOsszeg !== 0) lap.irSzam(`G${r}`, kerek(e.elolegOsszeg));
    for (const t of tetelek) {
      irSzamVagySzoveg(lap, `H${r}`, t.iratSzam);
      lap.irSzoveg(`I${r}`, t.irat);
      lap.irDatum(`J${r}`, t.iratDatum);
      lap.irSzoveg(`K${r}`, t.kiallito);
      lap.irSzoveg(`L${r}`, t.magyarazat);
      lap.irSzam(`M${r}`, kerek(t.osszeg));
      r++;
    }
  }
  return mf.ment();
}

export function anyagraktarKitoltes(gy: GyulekezetAdat, ev: number, raktar: RaktarAdat, j: Jelentes): Buffer {
  const mf = Munkafuzet.megnyit(sablon("anyagraktar"));
  const fajl = "Anyagraktarkonyv.xlsx";
  const keszlet = mf.lap("Keszlet");
  const elsoEv = Math.min(ev, ...raktar.bizonylatok.map((b) => b.ev));
  keszlet.irSzam("L1", elsoEv);
  keszlet.irSzoveg("G3", gy.nev);
  const sorA = new Map<string, number>();
  raktar.cikkek.forEach((c, i) => {
    const r = 5 + i;
    if (r > 200) return;
    sorA.set(c.id, r);
    keszlet.irSzoveg(`E${r}`, c.nev);
    keszlet.irSzoveg(`F${r}`, c.megjegyzes);
    keszlet.irSzam(`G${r}`, kerek(c.egysegar));
    keszlet.irSzoveg(`H${r}`, c.mertekEgyseg);
  });
  if (raktar.cikkek.length > 196) {
    j.figyelmeztetesek.push(`${fajl}: ${raktar.cikkek.length - 196} cikk nem fért a készletlapra, a mellékelt CSV-ben vannak (mozgásaikkal együtt).`);
    j.kimaradt.push({ fajl: `${fajl} - cikkek`, sorok: raktar.cikkek.slice(196) as unknown as Record<string, unknown>[] });
  }

  const irany = (i: "BEVETEL" | "KIADAS", lapNev: string, elso: number, utolso: number) => {
    const lap = mf.lap(lapNev);
    let r = elso;
    const kimaradt: Record<string, unknown>[] = [];
    const bizonylatok = raktar.bizonylatok.filter((b) => b.irany === i).sort((a, b) => a.ev - b.ev || a.sorszam - b.sorszam);
    let elozoEv = 0;
    let elozoSzam = 0;
    for (const b of bizonylatok) {
      const sorok = b.sorok.filter((s) => sorA.has(s.cikkId));
      for (const s of b.sorok) if (!sorA.has(s.cikkId)) kimaradt.push({ ev: b.ev, sorszam: b.sorszam, datum: b.datum, partner: b.partner, ...s });
      if (sorok.length === 0) continue;
      if (b.sorszam !== (b.ev === elozoEv ? elozoSzam + 1 : 1)) j.figyelmeztetesek.push(`${fajl}: a ${b.ev}/${b.sorszam} ${i === "BEVETEL" ? "bevételezési bizonylat" : "kiadási utalvány"} száma a munkafüzetben eltérhet (a sablon folyamatosan számoz).`);
      elozoEv = b.ev;
      elozoSzam = b.sorszam;
      if (i === "KIADAS" && sorok.length > 10) j.figyelmeztetesek.push(`${fajl}: a ${b.ev}/${b.sorszam} kiadási utalványnak 10-nél több sora van; a sablon ezt két utalványnak számozza.`);
      sorok.forEach((s, n) => {
        if (r > utolso) {
          kimaradt.push({ ev: b.ev, sorszam: b.sorszam, datum: b.datum, partner: b.partner, ...s });
          return;
        }
        // a bizonylat dátuma és partnere csak az első soron szerepel: ebből képzi a sablon a bizonylatszámot
        if (n === 0) {
          lap.irDatum(`E${r}`, b.datum);
          lap.irSzoveg(`F${r}`, b.partner);
        }
        lap.irKeplet(`G${r}`, `Keszlet!$C$${sorA.get(s.cikkId)}`);
        lap.irSzoveg(`H${r}`, [b.sztorno && n === 0 ? "SZTORNÓ" : "", s.megjegyzes ?? (n === 0 ? b.megjegyzes : null) ?? ""].filter(Boolean).join(" – "));
        lap.irSzam(`I${r}`, b.sztorno ? 0 : s.mennyiseg);
        r++;
      });
    }
    if (kimaradt.length) {
      j.figyelmeztetesek.push(`${fajl}: ${kimaradt.length} ${i === "BEVETEL" ? "bevételi" : "kiadási"} sor nem fért el, a mellékelt CSV-ben vannak - a készlet az Excelben nélkülük számol!`);
      j.kimaradt.push({ fajl: `${fajl} - ${lapNev}`, sorok: kimaradt });
    }
  };
  irany("BEVETEL", "Bevetel", 6, 205);
  irany("KIADAS", "Kiadas", 1006, 2000);
  return mf.ment();
}
