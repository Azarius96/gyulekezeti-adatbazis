/**
 * A nyugtaszámozás és a befizetések könyvelésének tiszta (adatbázis nélküli) szabályai.
 */

export type NyugtaTetelTipus = "JARULEK" | "ADOMANY" | "AJANDEK" | "SIRHELY" | "NYITO";

/** A befizetés fajtája -> a számadás tételkódja (a korábbi tartozás törlesztése is egyházfenntartói járulék). */
export const TIPUS_KOD: Record<NyugtaTetelTipus, string> = {
  JARULEK: "101.01",
  NYITO: "101.01",
  ADOMANY: "101.04",
  SIRHELY: "101.06",
  AJANDEK: "102.01",
};

export const NYUGTASZAM_HIBA = "A nyugtaszám legfeljebb 30 karakter, és számjegyre kell végződnie (pl. 105, 000123 vagy A-0099)";

/** Érvényes nyugtaszám: számjegyre végződik (előtag és vezető nullák megengedettek). */
export function ervenyesNyugtaszam(s: string): boolean {
  return s.length >= 1 && s.length <= 30 && s === s.trim() && /\d$/.test(s) && !s.includes("\u0000");
}

/** A következő szám: a záró számjegyeket növeli eggyel, a szélesség (vezető nullák) megmarad: "A-0099" -> "A-0100". */
export function kovetkezoSzam(s: string): string {
  const m = /^(.*?)(\d+)$/s.exec(s);
  if (!m) throw new Error(NYUGTASZAM_HIBA);
  const [, elotag, szamjegyek] = m;
  return elotag + (BigInt(szamjegyek) + 1n).toString().padStart(szamjegyek.length, "0");
}

const napFormazo = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit" });

/** Az időpont naptári napja romániai idő szerint ("2026-12-22"). */
export function bukarestiNap(d: Date): string {
  return napFormazo.format(d);
}

export interface KonyvelendoTetel {
  tipus: NyugtaTetelTipus;
  bani: number;
  datum: string;
  ev: number | null;
  nev: string;
  leiras: string | null;
  /** A befizető lakcíme - a könyvben a neve mellett áll. */
  cim?: string | null;
}

export interface NyugtaSor {
  tetelKod: string;
  datum: string;
  bani: number;
  nev: string;
  megjegyzes: string;
}

const rovidit = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

function megnevezes(tipus: NyugtaTetelTipus, leiras: string | null): string {
  switch (tipus) {
    case "JARULEK":
      return "egyházfenntartói járulék";
    case "NYITO":
      return "korábbi tartozás törlesztése";
    case "ADOMANY":
      return leiras ? `adomány: ${leiras}` : "adomány";
    case "AJANDEK":
      return leiras ? `ajándék önrész: ${leiras}` : "ajándék önrész";
    case "SIRHELY":
      return "sírhelymegváltás";
  }
}

/** "Kis Pál", "Kis Éva" -> "Kis Pál, Éva". Az előtagos nevek (özv., id., ifj., dr.) teljesen maradnak. */
function csaladNevek(nevek: string[]): string {
  const csaladok = new Map<string, string[]>();
  for (const nev of nevek) {
    const [elso, ...tobbi] = nev.trim().split(/\s+/);
    const kozos = tobbi.length > 0 && !/^(özv|ozv|id|ifj|dr)\.?$/i.test(elso);
    const kulcs = kozos ? elso : nev;
    const eddig = csaladok.get(kulcs);
    csaladok.set(kulcs, eddig ? [...eddig, kozos ? tobbi.join(" ") : nev] : [nev]);
  }
  return [...csaladok.values()].map((c) => c.join(", ")).join(", ");
}

/** Egy nyugta befizetéseiből a könyvelési sorok: tételkódonként és naponként egy sor, összeadott összeggel. */
export function nyugtaSorok(tetelek: KonyvelendoTetel[]): NyugtaSor[] {
  const csoportok = new Map<string, KonyvelendoTetel[]>();
  for (const t of tetelek) {
    const kulcs = `${TIPUS_KOD[t.tipus]}|${t.datum}`;
    csoportok.set(kulcs, [...(csoportok.get(kulcs) ?? []), t]);
  }
  return [...csoportok.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([kulcs, lista]) => {
      const [tetelKod, datum] = kulcs.split("|");
      // minden befizető a címével; az egy címen lakók egy cím alatt, a közös vezetéknév egyszer: "Kis Pál, Éva (Fő utca 3); Nagy Béla (Alsó 5)"
      const cimSzerint = new Map<string, string[]>();
      for (const t of lista) {
        if (!t.nev) continue;
        const cim = t.cim?.trim() ?? "";
        const ottLakok = cimSzerint.get(cim) ?? [];
        if (!ottLakok.includes(t.nev)) cimSzerint.set(cim, [...ottLakok, t.nev]);
      }
      const nevCimmel = [...cimSzerint].map(([cim, ott]) => (cim ? `${csaladNevek(ott)} (${cim})` : csaladNevek(ott))).join("; ");
      // a megnevezés nevek nélkül (azok a névnél állnak), fajtánként egyszer, az évekkel
      const reszek = new Map<string, Set<number>>();
      for (const t of lista) {
        const m = megnevezes(t.tipus, t.leiras);
        const evek = reszek.get(m) ?? new Set<number>();
        if (t.tipus === "JARULEK" && t.ev !== null) evek.add(t.ev);
        reszek.set(m, evek);
      }
      const megjegyzes = [...reszek].map(([m, evek]) => (evek.size ? `${m} ${[...evek].sort((a, b) => a - b).join(", ")}` : m)).join("; ");
      return { tetelKod, datum, bani: lista.reduce((s, t) => s + t.bani, 0), nev: rovidit(nevCimmel, 2000), megjegyzes: rovidit(megjegyzes, 2000) };
    });
}
