/**
 * KETTŐS KÖNYVELÉS ELLENI VÉDELEM - tiszta (adatbázis nélküli) szabályok.
 * Elv: a befizetés a személynél mindig rögzül (semmi nem akadályozza a felhasználót); a könyvelésbe viszont csak akkor kerül,
 * ha biztosan nincs még benne. Kétes esetben nem könyvelünk, hanem egy kattintásos kérdés marad.
 */
import type { NyugtaTetelTipus } from "./nyugtaCalc.js";

export interface Ellenorzes {
  /** FEDEZETT: biztosan szerepel már a könyvben. ELLENORZENDO: lehet, hogy szerepel - a felhasználó dönt. */
  allapot: "FEDEZETT" | "ELLENORZENDO";
  /** A fedező (vagy gyanús) könyvelési sor; null, ha nem a könyvben találtuk. */
  fedezoId: string | null;
  ok: string;
}

/** A név szavai ékezet és nagybetű nélkül: "Kovács-Nagy Éva" -> ["kovacs", "nagy", "eva"]. A "dr", "id", "ifj", "özv" nem számít. */
export function nevSzavak(s: string | null | undefined): string[] {
  return (s ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((x) => x.length > 1 && !["dr", "id", "ifj", "ozv", "es", "csalad"].includes(x));
}

/** A könyvbeli név (pl. "Nagy Béla, Fő utca 12") tartalmazza-e a személy vezeték- és legalább egy keresztnevét. */
export function nevEgyezik(konyvNev: string | null | undefined, szemely: string): boolean {
  const sor = new Set(nevSzavak(konyvNev));
  const [vezetek, ...kereszt] = nevSzavak(szemely);
  if (!vezetek || !sor.has(vezetek)) return false;
  return kereszt.length === 0 || kereszt.some((k) => sor.has(k));
}

export interface KonyvSor {
  id: string;
  /** "2026-03-12" */
  datum: string;
  nev: string | null;
  iratszam: string | null;
  osszegBani: number;
  /** Az összegből még semmilyen befizetéshez nem kapcsolt rész. */
  maradekBani: number;
}

export interface Vizsgalando {
  tipus: NyugtaTetelTipus;
  bani: number;
  datum: string;
  ma: string;
  ev: number | null;
  nev: string;
  /** A háztartás többi tagja (a könyvben gyakran a családfő neve áll). */
  rokonok: string[];
  konyvSorok: KonyvSor[];
  /** A személynél már rögzített ugyanilyen befizetés napja (ha van). */
  korabbi: string | null;
  /** A könyvelés első éve a gyülekezetben (null: még üres a könyv). */
  elsoEv: number | null;
}

const lej = (bani: number) => (bani / 100).toLocaleString("hu-HU");
const napKulonbseg = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
const sorLeiras = (s: KonyvSor) => `${s.iratszam ? `${s.iratszam}. szám, ` : ""}${s.datum}, ${lej(s.osszegBani)} lej${s.nev ? `, ${s.nev.split(",")[0]}` : ""}`;

/** A járulék / tartozás egész évre, a többi (ismétlődő) befizetés csak a közeli napokra vethető össze a könyvvel. */
const KOZELI_NAPOK = 14;

export function ellenorzes(v: Vizsgalando): Ellenorzes | null {
  const eves = v.tipus === "JARULEK" || v.tipus === "NYITO";
  const sorok = v.konyvSorok
    .filter((s) => s.maradekBani > 0 && (eves || napKulonbseg(s.datum, v.datum) <= KOZELI_NAPOK))
    .sort((a, b) => napKulonbseg(a.datum, v.datum) - napKulonbseg(b.datum, v.datum));

  const pontos = sorok.find((s) => s.maradekBani === v.bani && nevEgyezik(s.nev, v.nev));
  if (pontos) {
    // az adomány jogosan ismétlődhet, ezért ott kérdezünk
    return { allapot: v.tipus === "ADOMANY" ? "ELLENORZENDO" : "FEDEZETT", fedezoId: pontos.id, ok: `Már szerepel a könyvben: ${sorLeiras(pontos)}` };
  }
  if (v.korabbi) return { allapot: "ELLENORZENDO", fedezoId: null, ok: `Ugyanez már rögzítve van ennél a személynél (${v.korabbi})` };
  if (eves) {
    const reszben = sorok.find((s) => s.maradekBani > v.bani && nevEgyezik(s.nev, v.nev));
    if (reszben) return { allapot: "ELLENORZENDO", fedezoId: reszben.id, ok: `Lehet, hogy egy nagyobb tétel része: ${sorLeiras(reszben)}` };
    const rokon = sorok.find((s) => s.maradekBani === v.bani && v.rokonok.some((r) => nevEgyezik(s.nev, r)));
    if (rokon) return { allapot: "ELLENORZENDO", fedezoId: rokon.id, ok: `Lehet, hogy a családtag neve alatt már be van írva: ${sorLeiras(rokon)}` };
  }
  if (v.tipus === "JARULEK" && v.ev !== null && v.elsoEv !== null && v.ev < v.elsoEv) {
    return { allapot: "ELLENORZENDO", fedezoId: null, ok: `${v.ev}. évi járulék: a könyvelés ${v.elsoEv}-től indul. Csak akkor könyveld, ha a pénz most érkezett` };
  }
  if (v.datum < v.ma) return { allapot: "ELLENORZENDO", fedezoId: null, ok: `Korábbi dátumú befizetés (${v.datum}): könyveld, ha még nincs a könyvben` };
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Fordított irány: a Könyvelésben kézzel felvitt tétel
// ---------------------------------------------------------------------------------------------------------------------

export interface KeziTetel {
  irany: "BEVETEL" | "KIADAS";
  datum: string;
  nev: string | null;
  /** null, ha a számot a program osztja (vagy nincs szám). */
  iratszam: string | null;
  iratTipus: string | null;
}

export interface MeglevoTetel {
  datum: string;
  nev: string | null;
  iratszam: string | null;
  iratTipus: string | null;
  /** Igaz: a személynél rögzített befizetésből keletkezett. */
  befizetesbol: boolean;
}

const nevKulcs = (s: string | null) => nevSzavak((s ?? "").split(",")[0]).sort().join(" ");
const tipusKulcs = (s: string | null) => {
  const t = (s ?? "").trim().toLowerCase();
  return t === "nyugta" ? "ch" : t;
};

/** Ugyanaz-e a két tétel? A hívó csak azonos gyülekezet, irány, költségvetési tétel és összeg sorait adja át. */
export function keziUgyanaz(uj: KeziTetel, m: MeglevoTetel): boolean {
  const nev = nevKulcs(uj.nev);
  const mNev = nevKulcs(m.nev);
  const nevAzonos = nev !== "" && nev === mNev;
  if (uj.iratszam && m.iratszam) {
    if (uj.iratszam !== m.iratszam) return false; // két külön (kézzel megadott) bizonylat
    return tipusKulcs(uj.iratTipus) === tipusKulcs(m.iratTipus) && (uj.datum === m.datum || nevAzonos || !nev || !mNev);
  }
  if (nevAzonos && uj.datum === m.datum) return true;
  return uj.irany === "BEVETEL" && m.befizetesbol && !!nev && nevEgyezik(uj.nev, (m.nev ?? "").split(",")[0]) && napKulonbseg(uj.datum, m.datum) <= 3;
}
