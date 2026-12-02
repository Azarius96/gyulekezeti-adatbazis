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
export interface AjandekAllapot {
  igenyelt: boolean;
  fizetett: boolean;
  fizetettOsszeg: number | null;
}

export function gyerekSor(p: GyerekForras, ev: number, datum: Date, kap: boolean, allapot?: AjandekAllapot) {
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
    utca: a?.utca ?? "",
    hazszam: a?.hazszam ?? "",
    kap,
    igenyelt: allapot?.igenyelt ?? false,
    fizetett: allapot?.fizetett ?? false,
    fizetettOsszeg: allapot?.fizetettOsszeg ?? null,
  };
}

export type GyerekSor = ReturnType<typeof gyerekSor>;

/**
 * Háztartás szerinti sorrend, hogy a lista követhető legyen: utca ABC szerint (magyar rendezés), azon belül házszám szerint
 * (számként: a 2 a 10 előtt, a 12/A a 12/B előtt), végül név szerint, így az egy háztartásban élők egymás mellett vannak.
 * A cím nélküliek a lista végén következnek.
 */
export function haztartasSorrend(a: { utca: string; hazszam: string; nev: string }, b: { utca: string; hazszam: string; nev: string }): number {
  if (!a.utca !== !b.utca) return a.utca ? -1 : 1;
  const u = a.utca.localeCompare(b.utca, "hu");
  if (u !== 0) return u;
  const x = parseInt(a.hazszam, 10);
  const y = parseInt(b.hazszam, 10);
  if (!Number.isNaN(x) && !Number.isNaN(y) && x !== y) return x - y;
  return a.hazszam.localeCompare(b.hazszam, "hu", { numeric: true }) || a.nev.localeCompare(b.nev, "hu");
}

/**
 * A szűrő: az `ev`-et megelőző december 31-én `maxEletkor` évnél fiatalabb személyek. Alapból csak a még nem konfirmáltak;
 * `konfirmaltIs`: a már konfirmáltak is szerepelnek.
 */
export function szuroGyerekek(rows: GyerekSor[], opts: { maxEletkor: number; konfirmaltIs: boolean }): GyerekSor[] {
  return rows
    .filter((g) => g.kor !== null && g.kor >= 0 && g.kor < opts.maxEletkor)
    .filter((g) => opts.konfirmaltIs || !g.konfirmalt)
    .sort((a, b) => a.nev.localeCompare(b.nev, "hu"));
}

/**
 * Egy gyerek ajándék-állapotának módosítása. Szabályok: aki fizetett, az igényelt is; az igénylés visszavonása a fizetést is törli;
 * a fizetés bejelölésekor az összeg alapértelmezetten az alkalom önrésze (módosítható); pozitív összeg megadása fizetettnek számít.
 */
export function ajandekAllapotValtozas(
  regi: AjandekAllapot,
  valtozas: { igenyelt?: boolean; fizetett?: boolean; fizetettOsszeg?: number | null },
  onresz: number
): AjandekAllapot {
  let { igenyelt, fizetett, fizetettOsszeg } = regi;
  if (valtozas.igenyelt !== undefined) igenyelt = valtozas.igenyelt;
  if (valtozas.fizetett !== undefined) fizetett = valtozas.fizetett;
  if (valtozas.fizetettOsszeg !== undefined) {
    fizetettOsszeg = valtozas.fizetettOsszeg;
    if (fizetettOsszeg !== null && fizetettOsszeg > 0 && valtozas.fizetett === undefined) fizetett = true;
  }
  if (valtozas.igenyelt === false && valtozas.fizetett !== true) fizetett = false;
  if (fizetett) {
    igenyelt = true;
    if (fizetettOsszeg === null) fizetettOsszeg = onresz;
  } else {
    fizetettOsszeg = null;
  }
  return { igenyelt, fizetett, fizetettOsszeg };
}
