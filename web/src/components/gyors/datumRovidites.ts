/**
 * Gyors dátumbevitel. Az `alap` (ISO) adja a hiányzó évet / hónapot:
 *   "5" -> az alap hónapjának 5. napja · "12.5" vagy "1205" -> december 5. · "26.12.5", "2026.12.5", "20261205" -> teljes.
 * Érvénytelen vagy hiányos beírásra null.
 */
export function datumRovidites(szoveg: string, alap: string): string | null {
  const t = szoveg.trim().replace(/[.\-/\s]+$/, "");
  if (!t) return null;
  const r = t.split(/[.\-/\s]+/);
  if (r.some((x) => !/^\d+$/.test(x))) return null;
  const [ae, ah] = alap.split("-");
  let e = ae;
  let h = ah;
  let n: string;
  if (r.length === 1) {
    const p = r[0];
    if (p.length <= 2) n = p;
    else if (p.length === 4) [h, n] = [p.slice(0, 2), p.slice(2)];
    else if (p.length === 8) [e, h, n] = [p.slice(0, 4), p.slice(4, 6), p.slice(6)];
    else return null;
  } else if (r.length === 2) {
    [h, n] = r;
  } else if (r.length === 3) {
    [e, h, n] = r;
    if (e.length === 2) e = `20${e}`;
  } else return null;
  if (e.length !== 4 || h.length > 2 || n.length > 2 || h.length < 1 || n.length < 1) return null;
  const [y, m, d] = [Number(e), Number(h), Number(n)];
  const datum = new Date(Date.UTC(y, m - 1, d));
  if (datum.getUTCFullYear() !== y || datum.getUTCMonth() !== m - 1 || datum.getUTCDate() !== d) return null;
  return datum.toISOString().slice(0, 10);
}

/** ISO dátum +/- napok. */
export function napLeptetes(iso: string, nap: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + nap);
  return d.toISOString().slice(0, 10);
}
