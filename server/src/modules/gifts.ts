import { ageAtPrevYearEnd } from "../lib/age.js";

/** "YYYY-MM-DD" -> helyi naptári nap (az ageOn a viszonyítási napot helyi naptári napként várja). */
export function localDay(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** A tárolt (UTC-éjfélként mentett) naptári nap "YYYY-MM-DD" alakban. */
export function dayString(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export interface GyerekForras {
  id: string;
  vezeteknev: string;
  leanykoriNev: string | null;
  keresztnev: string;
  nem: string | null;
  szuletesiDatum: Date | null;
  confirmation: { datuma: Date } | null;
  householdMemberships: { household: { address: { utca: string; hazszam: string } } }[];
}

/**
 * Egy gyerek sora. A KOR mindig az `ev`-et megelőző év december 31-én számít (ugyanaz a szabály, mint az egyházfenntartói
 * kedvezményeknél, sosem az alkalom napjához igazodik); a konfirmáltság állapota a `datum` napján értendő.
 */
export function gyerekSor(p: GyerekForras, ev: number, datum: Date, kap: boolean) {
  const a = p.householdMemberships[0]?.household.address;
  // konfirmált az adott napon: a konfirmáció dátuma legkésőbb a megadott nap
  const konfirmalt = !!p.confirmation && dayString(p.confirmation.datuma) <= dayString(new Date(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate())));
  return {
    id: p.id,
    nev: `${p.vezeteknev} ${p.keresztnev}${p.leanykoriNev ? ` (${p.leanykoriNev})` : ""}`,
    nem: p.nem,
    szuletesiDatum: p.szuletesiDatum,
    kor: p.szuletesiDatum ? ageAtPrevYearEnd(p.szuletesiDatum, ev) : null,
    konfirmalt,
    konfirmaciosDatum: p.confirmation?.datuma ?? null,
    cim: a ? `${a.utca} ${a.hazszam}` : "",
    kap,
  };
}

export type GyerekSor = ReturnType<typeof gyerekSor>;

/**
 * A szűrő: a `ref` napon `maxEletkor` évnél fiatalabb személyek. A konfirmáltság csak akkor szűr, ha pontosan az egyik
 * pipa be van jelölve (csakNem = "nem konfirmált", csakIgen = "konfirmált"); mindkettő vagy egyik sem -> nincs szűrés.
 */
export function szuroGyerekek(rows: GyerekSor[], opts: { maxEletkor: number; nemKonfirmalt: boolean; konfirmalt: boolean }): GyerekSor[] {
  const csakNem = opts.nemKonfirmalt && !opts.konfirmalt;
  const csakIgen = opts.konfirmalt && !opts.nemKonfirmalt;
  return rows
    .filter((g) => g.kor !== null && g.kor >= 0 && g.kor < opts.maxEletkor)
    .filter((g) => (csakNem ? !g.konfirmalt : csakIgen ? g.konfirmalt : true))
    .sort((a, b) => a.nev.localeCompare(b.nev, "hu"));
}
