/**
 * Az egyházközségi tisztségek megbízatásának ideje (RRE törvénytár, Egyházközségi törvény 42. §):
 * a presbiterek szolgálati ideje 6 év (felük 3 évenként kilép); a főgondnokot, gondnokot és a pótpresbitereket 3 évre
 * választják. A nőszövetségi tagságra nincs törvényi időtartam.
 */
export const TISZTSEG_EV: Record<string, number | null> = {
  PRESBITER: 6,
  POTPRESBITER: 3,
  GONDNOK: 3,
  FOGONDNOK: 3,
  NOSZOVETSEGI_TAG: null,
  NOSZOVETSEGI_ELNOK: null,
};

/** Dátum + n év (UTC); február 29-ből nem szökőévben február 28 lesz. */
export function evHozzaad(datum: Date, ev: number): Date {
  const [y, m, d] = [datum.getUTCFullYear() + ev, datum.getUTCMonth(), datum.getUTCDate()];
  const nap = Date.UTC(y, m, d);
  return new Date(new Date(nap).getUTCMonth() === m ? nap : Date.UTC(y, m + 1, 0));
}

/** A törvény szerinti lejárat: a kezdet + a tisztség ciklusa; null, ha nincs törvényi időtartam. */
export function torvenyesLejarat(tisztseg: string, kezdete: Date): Date | null {
  const ev = TISZTSEG_EV[tisztseg];
  return ev ? evHozzaad(kezdete, ev) : null;
}
