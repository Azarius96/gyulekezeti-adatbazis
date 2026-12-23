/**
 * NYUGTATÖMBÖK - tiszta (adatbázis nélküli) szabályok. Egy tömb 50 lapos. A sorszámtartomány az anyagraktár bevételezési és
 * kiadási sorának megjegyzésében áll (mint az Anyagraktarkonyv.xlsx "Megjegyzés" oszlopában), pl. "96351-96850".
 */

export const TOMB_LAP = 50;
/** Ennyi (vagy kevesebb) raktáron lévő tömbnél szólunk, hogy vásárolni kell. */
export const TOMB_FIGYELMEZTETES = 1;

export interface Tartomany { tol: number; ig: number }

const egyszerusit = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function nyugtatombCikk(nev: string): boolean {
  return /nyugtat|nyugta tomb|chitant/.test(egyszerusit(nev));
}

/** "96351-96850", "96351 – 96850" -> { tol, ig }; minden más: null. */
export function tartomany(szoveg: string | null | undefined): Tartomany | null {
  const m = /(?<!\d)(\d{3,9})\s*[-–—]\s*(\d{3,9})(?!\d)/.exec(szoveg ?? "");
  if (!m) return null;
  const tol = Number(m[1]);
  const ig = Number(m[2]);
  return ig >= tol && ig - tol < 100_000 ? { tol, ig } : null;
}

/** A tartomány 50 lapos tömbökre bontva (a csonka utolsó darab is megmarad). */
export function tombokre({ tol, ig }: Tartomany): Tartomany[] {
  const ki: Tartomany[] = [];
  for (let e = tol; e <= ig; e += TOMB_LAP) ki.push({ tol: e, ig: Math.min(e + TOMB_LAP - 1, ig) });
  return ki;
}

export const atfed = (a: Tartomany, b: Tartomany) => a.tol <= b.ig && b.tol <= a.ig;

/** A tartomány hossza a tömbök számával egyezzen (vagy null, ha rendben). */
export function tartomanyHiba(t: Tartomany, tombDb: number): string | null {
  const lap = t.ig - t.tol + 1;
  if (lap === tombDb * TOMB_LAP) return null;
  return `A ${t.tol}–${t.ig} tartomány ${lap} lap, de ${String(tombDb).replace(".", ",")} tömb az ${tombDb * TOMB_LAP} lap. Helyesen: ${t.tol}-${t.tol + Math.round(tombDb * TOMB_LAP) - 1}`;
}

/** A kiadás partnere ("Búzásbocsárdi Ref Egyh") erre a gyülekezetre utal-e? Az első szó töve alapján. */
export function partnerEgyezik(partner: string | null | undefined, gyulekezetNev: string): boolean {
  const to = egyszerusit(gyulekezetNev).split(/[^a-z0-9]+/).filter(Boolean)[0]?.replace(/[ia]$/, "");
  if (!to || to.length < 4) return false;
  return egyszerusit(partner ?? "").split(/[^a-z0-9]+/).some((szo) => szo.startsWith(to));
}

export interface TombMozgas {
  gyulekezetId: string;
  cikkId: string;
  irany: "BEVETEL" | "KIADAS";
  datum: string;
  partner: string | null;
  tartomany: Tartomany;
}

/** LEZARVA: nem telt be, de ugyanaz a gyülekezet azóta egy később kiadott tömbre váltott (pl. évkezdéskor). */
export type TombAllapot = "RAKTARON" | "KIADVA" | "HASZNALATBAN" | "BETELT" | "LEZARVA";

export interface Tomb extends Tartomany {
  /** a raktár gyülekezete, ahonnan a tömb származik */
  raktarId: string;
  cikkId: string;
  vetel: { datum: string; partner: string | null } | null;
  kiadas: { datum: string; partner: string | null } | null;
  hasznalt: number;
  utolsoSzam: number | null;
  allapot: TombAllapot;
}

/**
 * A bevételezések és kiadások tartományaiból a tömbök listája. `hasznaltak(tomb)` adja a tartományba eső, könyvekben
 * szereplő nyugtaszámokat.
 */
export function tombok(mozgasok: TombMozgas[], hasznaltak: (t: { tol: number; ig: number; raktarId: string; kiadasPartner: string | null }) => number[]): Tomb[] {
  const map = new Map<string, Omit<Tomb, "hasznalt" | "utolsoSzam" | "allapot">>();
  const rendezett = [...mozgasok].sort((a, b) => (a.irany === b.irany ? a.datum.localeCompare(b.datum) : a.irany === "BEVETEL" ? -1 : 1));
  for (const m of rendezett) {
    for (const t of tombokre(m.tartomany)) {
      const kulcs = `${m.gyulekezetId}|${t.tol}`;
      const van = map.get(kulcs) ?? { ...t, raktarId: m.gyulekezetId, cikkId: m.cikkId, vetel: null, kiadas: null };
      if (m.irany === "BEVETEL") van.vetel ??= { datum: m.datum, partner: m.partner };
      else van.kiadas ??= { datum: m.datum, partner: m.partner };
      map.set(kulcs, van);
    }
  }
  const lista = [...map.values()]
    .map((t): Tomb => {
      const szamok = [...new Set(hasznaltak({ tol: t.tol, ig: t.ig, raktarId: t.raktarId, kiadasPartner: t.kiadas?.partner ?? null }))].filter((n) => n >= t.tol && n <= t.ig);
      const utolso = szamok.length ? Math.max(...szamok) : null;
      const allapot: TombAllapot = utolso === t.ig || szamok.length >= t.ig - t.tol + 1 ? "BETELT" : utolso !== null ? "HASZNALATBAN" : t.kiadas ? "KIADVA" : "RAKTARON";
      return { ...t, hasznalt: szamok.length, utolsoSzam: utolso, allapot };
    });
  // egy gyülekezet egyszerre csak egy tömbből ír: ha egy később kiadott tömbje már használatban van, a régebbi lezárult
  const ugyanaze = (t: Tomb, u: Tomb) => {
    const [a, b] = [t.kiadas?.partner, u.kiadas?.partner];
    return a && b ? partnerEgyezik(b, a) : !a && !b && t.raktarId === u.raktarId;
  };
  const mikor = (t: Tomb) => t.kiadas?.datum ?? t.vetel?.datum ?? "";
  for (const t of lista) {
    if (t.allapot !== "HASZNALATBAN") continue;
    const kesobbi = lista.some((u) => u !== t && u.hasznalt > 0 && ugyanaze(t, u) && (mikor(u) > mikor(t) || (mikor(u) === mikor(t) && u.tol > t.tol)));
    if (kesobbi) t.allapot = "LEZARVA";
  }
  return lista.sort((a, b) => (a.vetel?.datum ?? a.kiadas?.datum ?? "").localeCompare(b.vetel?.datum ?? b.kiadas?.datum ?? "") || a.tol - b.tol);
}

/** Ha a következő szám egy megvett tömb UTOLSÓ lapja utáni, de egyik tömbbe sem esik, a soron következő új tömb eleje. */
export function tombhozIgazit(
  szam: string,
  lista: Tomb[],
  gyulekezet: { id: string; nev: string },
): { szam: string; ugras: { elozo: number; tomb: Tomb } | null } {
  const marad = { szam, ugras: null };
  if (!/^\d{1,9}$/.test(szam)) return marad;
  const n = Number(szam);
  if (lista.some((t) => n >= t.tol && n <= t.ig)) return marad;
  if (!lista.some((t) => t.ig === n - 1)) return marad;
  // előbb a gyülekezetnek már kiadott, még érintetlen tömb, utána a saját raktárban lévő legrégebbi
  const uj =
    lista.find((t) => t.allapot === "KIADVA" && partnerEgyezik(t.kiadas?.partner, gyulekezet.nev)) ??
    lista.find((t) => t.allapot === "RAKTARON" && t.raktarId === gyulekezet.id);
  if (!uj) return marad;
  return { szam: String(uj.tol).padStart(szam.length, "0"), ugras: { elozo: n - 1, tomb: uj } };
}
