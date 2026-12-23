/**
 * A hivatalos „Munkanapló_lelkészi jelentések” munkafüzet kitöltése: a három naplólap minden bejegyzése (folyamatosan,
 * több éven át) és az Adatlap évoszlopai. Ami az Excelben képlet, az képlet marad (az Excel az irányadó) - azt csak a
 * kézzel megadott érték írja felül.
 */
import type { Jelentes } from "./adatTipusok.js";
import { sablon } from "./sablonok.js";
import { Munkafuzet, oszlopBetu, type Lap } from "./xlsx.js";

export interface NaploAdat {
  /** minden év, a kiválasztott év végéig */
  szolgalatok: {
    datum: string; jelleg: string; napszak: string | null; ferfi: number | null; no: number | null; bibliaolvasas: string | null;
    alapige: string | null; enekek: (string | null)[]; szolgalt: string | null; persely: number | null; megjegyzes: string | null;
  }[];
  katekezisek: { datum: string; jelleg: string; reszt: number | null; tananyag: string | null; persely: number | null; tartotta: string | null; megjegyzes: string | null }[];
  latogatasok: { datum: string; jelleg: string; csalad: string; cim: string | null; jelenVolt: string | null; jegyzet: string | null }[];
  /** évenként az Adatlap mezői: kulcs -> érték és forrás */
  adatlapok: { ev: number; mezok: Record<string, { ertek: string | number | null; forras: string | null; excel?: number }> }[];
}

/** Az Adatlap beviteli / képletes sorai a jelentés mezőinek sorrendjében (a "gondnokCim" a B5 cella). */
const SOR_TARTOMANYOK: [number, number][] = [
  [2, 10], [12, 49], [51, 91], [93, 120], [123, 128], [130, 137], [139, 147], [149, 154], [156, 156], [158, 158],
  [160, 172], [174, 185], [187, 195], [197, 209], [211, 212], [214, 215],
];
export const ADATLAP_SOROK: number[] = SOR_TARTOMANYOK.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i));

export function adatlapHelyek(kulcsok: readonly string[]): Map<string, number> {
  const tobbi = kulcsok.filter((k) => k !== "gondnokCim");
  if (tobbi.length !== ADATLAP_SOROK.length) throw new Error(`Az Adatlap mezőinek száma megváltozott (${tobbi.length} / ${ADATLAP_SOROK.length})`);
  return new Map(tobbi.map((k, i) => [k, ADATLAP_SOROK[i]]));
}

const szamVagySzoveg = (lap: Lap, ref: string, s: string | null) => {
  if (s && /^[1-9]\d{0,14}$/.test(s)) lap.irSzam(ref, Number(s));
  else lap.irSzoveg(ref, s);
};
const szamHaVan = (lap: Lap, ref: string, n: number | null) => {
  if (n !== null) lap.irSzam(ref, n);
};

export function naploKitoltes(ev: number, adat: NaploAdat, mezoKulcsok: readonly string[], datumMezok: ReadonlySet<string>, fajl: string, j: Jelentes): Buffer {
  const mf = Munkafuzet.megnyit(sablon("munkanaplo"));
  const datumok = [...adat.szolgalatok, ...adat.katekezisek, ...adat.latogatasok].map((s) => Number(s.datum.slice(0, 4)));
  const adatlapEvek = adat.adatlapok.map((a) => a.ev);
  // a munkafüzet 10 évoszlopot tart
  const elsoEv = Math.max(Math.min(ev, ...datumok, ...adatlapEvek), ev - 9);

  const naplo = <T extends { datum: string }>(lapNev: string, sorok: T[], vege: number, ir: (lap: Lap, r: number, s: T) => void) => {
    const lap = mf.lap(lapNev);
    const lista = sorok.filter((s) => Number(s.datum.slice(0, 4)) >= elsoEv).sort((a, b) => a.datum.localeCompare(b.datum));
    const fer = vege - 3;
    if (lista.length > fer) {
      j.figyelmeztetesek.push(`${fajl}: a(z) ${lapNev} lapra ${lista.length - fer} sor nem fért el, a mellékelt CSV-ben vannak.`);
      j.kimaradt.push({ fajl: `${fajl} - ${lapNev}`, sorok: lista.slice(fer) as unknown as Record<string, unknown>[] });
    }
    lista.slice(0, fer).forEach((s, i) => {
      lap.irDatum(`E${4 + i}`, s.datum);
      ir(lap, 4 + i, s);
    });
  };

  naplo("Szolgalati_alkalmak", adat.szolgalatok, 8000, (lap, r, s) => {
    lap.irSzoveg(`F${r}`, s.jelleg);
    lap.irSzoveg(`G${r}`, s.napszak);
    szamHaVan(lap, `H${r}`, s.ferfi);
    szamHaVan(lap, `I${r}`, s.no);
    lap.irSzoveg(`J${r}`, s.bibliaolvasas);
    lap.irSzoveg(`K${r}`, s.alapige);
    s.enekek.forEach((e, i) => szamVagySzoveg(lap, `${"LMNOPQ"[i]}${r}`, e));
    lap.irSzoveg(`R${r}`, s.szolgalt);
    szamHaVan(lap, `S${r}`, s.persely);
    lap.irSzoveg(`T${r}`, s.megjegyzes);
  });
  naplo("Katekezis", adat.katekezisek, 5000, (lap, r, s) => {
    lap.irSzoveg(`F${r}`, s.jelleg);
    szamHaVan(lap, `G${r}`, s.reszt);
    lap.irSzoveg(`H${r}`, s.tananyag);
    szamHaVan(lap, `I${r}`, s.persely);
    lap.irSzoveg(`J${r}`, s.tartotta);
    lap.irSzoveg(`K${r}`, s.megjegyzes);
  });
  naplo("Csaladlatogatas", adat.latogatasok, 6000, (lap, r, s) => {
    lap.irSzoveg(`F${r}`, s.jelleg);
    lap.irSzoveg(`G${r}`, s.csalad);
    lap.irSzoveg(`H${r}`, s.cim);
    lap.irSzoveg(`I${r}`, s.jelenVolt);
    lap.irSzoveg(`J${r}`, s.jegyzet);
  });

  const lap = mf.lap("Adatlap");
  const helyek = adatlapHelyek(mezoKulcsok);
  lap.irSzam("C1", elsoEv);
  let elteres = 0;
  for (const a of adat.adatlapok) {
    if (a.ev < elsoEv || a.ev > ev) continue;
    const oszlop = oszlopBetu(3 + a.ev - elsoEv);
    for (const [kulcs, sor] of helyek) {
      const m = a.mezok[kulcs];
      if (!m || m.ertek === null || m.ertek === "") continue;
      const ref = `${oszlop}${sor}`;
      if (lap.olvas(ref).tipus === "keplet" && m.forras !== "kezi") {
        if (a.ev === ev && m.excel !== undefined && m.excel !== m.ertek) elteres++;
        continue;
      }
      if (datumMezok.has(kulcs) && /^\d{4}-\d{2}-\d{2}/.test(String(m.ertek))) lap.irDatum(ref, String(m.ertek));
      else if (typeof m.ertek === "number") lap.irSzam(ref, m.ertek);
      else lap.irSzoveg(ref, m.ertek);
    }
  }
  const cim = adat.adatlapok.find((a) => a.ev === ev)?.mezok.gondnokCim?.ertek;
  if (cim) lap.irSzoveg("B5", String(cim));
  if (elteres) j.figyelmeztetesek.push(`${fajl}: ${elteres} mezőben az alkalmazás értéke eltér a munkafüzet képletétől; a letöltött fájlban a képlet (az Excel) az irányadó.`);
  mf.lap("Jelentes").irSzam("A1", ev);
  mf.lap("Nyomtathato_munkanaplo").irSzam("K1", ev);
  return mf.ment();
}
