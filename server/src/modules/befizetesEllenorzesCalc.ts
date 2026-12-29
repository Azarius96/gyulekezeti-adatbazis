/**
 * KETTŐS KÖNYVELÉS ELLENI VÉDELEM - tiszta (adatbázis nélküli) szabályok.
 * A befizetési űrlapon beírt összeg mindig a könyvbe kerül (kivéve, ha a beírt nyugtaszámmal már benne van);
 * a Könyvelésben kézzel felvitt tételnél a `keziUgyanaz` jelzi a lehetséges kettőzést.
 */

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

const napKulonbseg = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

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

/** Az első név, a mellé írt cím nélkül ("Kis Pál (Fő utca 3)" -> "Kis Pál"). */
const elsoNev = (s: string | null) => (s ?? "").split(/[,;(–]/)[0];
const nevKulcs = (s: string | null) => nevSzavak(elsoNev(s)).sort().join(" ");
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
  return uj.irany === "BEVETEL" && m.befizetesbol && !!nev && nevEgyezik(uj.nev, elsoNev(m.nev)) && napKulonbseg(uj.datum, m.datum) <= 3;
}
