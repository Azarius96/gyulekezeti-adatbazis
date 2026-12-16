/**
 * Az egyházközségi tisztségek megbízatásának ideje (RRE törvénytár, Egyházközségi törvény 42. §): a presbiter
 * szolgálati ideje 6 év, a főgondnokot, gondnokot és a pótpresbitereket 3 évre választják. A nőszövetségi
 * tagságra nincs törvényi időtartam. (A szerveren ugyanez: server/src/modules/tisztseg.ts.)
 */
export const TISZTSEG_EV: Record<string, number | null> = {
  PRESBITER: 6,
  POTPRESBITER: 3,
  GONDNOK: 3,
  FOGONDNOK: 3,
  NOSZOVETSEGI_TAG: null,
  NOSZOVETSEGI_ELNOK: null,
};

export const TORVENY_HIVATKOZAS = "RRE törvénytár, egyházközségi törvény 42. §";

const nap = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { y, m, d };
};
const ketjegyu = (n: number) => String(n).padStart(2, "0");

/** "éééé-hh-nn" + n év; február 29-ből nem szökőévben február 28. */
export function evHozzaad(iso: string, ev: number): string {
  const { y, m, d } = nap(iso);
  const utolso = new Date(Date.UTC(y + ev, m, 0)).getUTCDate();
  return `${y + ev}-${ketjegyu(m)}-${ketjegyu(Math.min(d, utolso))}`;
}

/** A törvény szerinti lejárat ("éééé-hh-nn"), vagy null, ha a tisztségnek nincs törvényi időtartama. */
export function torvenyesLejarat(tisztseg: string, kezdeteIso: string): string | null {
  const ev = TISZTSEG_EV[tisztseg];
  return ev && kezdeteIso ? evHozzaad(kezdeteIso, ev) : null;
}

/** A megbízatás lejárata: a rögzített, ennek hiányában a törvényi (`torvenyes`: igaz). */
export function lejarat(pos: { tisztseg: string; kezdete: string; mandatumVege?: string | null }): { datum: string | null; torvenyes: boolean } {
  if (pos.mandatumVege) return { datum: pos.mandatumVege.slice(0, 10), torvenyes: false };
  const t = torvenyesLejarat(pos.tisztseg, pos.kezdete.slice(0, 10));
  return { datum: t, torvenyes: t !== null };
}

/** "2026. 12. 12." */
export function datumSzoveg(iso: string): string {
  const { y, m, d } = nap(iso);
  return `${y}. ${ketjegyu(m)}. ${ketjegyu(d)}.`;
}

/** A mai nap "éééé-hh-nn" alakban (helyi idő szerint). */
export function maIso(): string {
  const n = new Date();
  return `${n.getFullYear()}-${ketjegyu(n.getMonth() + 1)}-${ketjegyu(n.getDate())}`;
}
