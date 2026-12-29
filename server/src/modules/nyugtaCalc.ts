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
      const nevek = [...new Set(lista.map((t) => t.nev).filter(Boolean))];
      // minden befizető a címével; az egy címen lakók egy cím alatt: "Kis Pál, Kis Éva – Fő utca 3; Nagy Béla – Alsó 5"
      const cimSzerint = new Map<string, string[]>();
      for (const t of lista) {
        if (!t.nev) continue;
        const cim = t.cim?.trim() ?? "";
        const ottLakok = cimSzerint.get(cim) ?? [];
        if (!ottLakok.includes(t.nev)) cimSzerint.set(cim, [...ottLakok, t.nev]);
      }
      const nevCimmel = [...cimSzerint].map(([cim, ott]) => (cim ? `${ott.join(", ")} – ${cim}` : ott.join(", "))).join("; ");
      // befizetőnként és megnevezésenként összevonva, az évekkel felsorolva
      const reszek = new Map<string, { nev: string; cim: string; evek: Set<number> }>();
      for (const t of lista) {
        const cim = megnevezes(t.tipus, t.leiras);
        const k = `${t.nev}|${cim}`;
        const r = reszek.get(k) ?? { nev: t.nev, cim, evek: new Set<number>() };
        if (t.tipus === "JARULEK" && t.ev !== null) r.evek.add(t.ev);
        reszek.set(k, r);
      }
      const megjegyzes = [...reszek.values()]
        .map((r) => `${nevek.length > 1 && r.nev ? `${r.nev} – ` : ""}${r.cim}${r.evek.size ? ` ${[...r.evek].sort((a, b) => a - b).join(", ")}` : ""}`)
        .join("; ");
      return { tetelKod, datum, bani: lista.reduce((s, t) => s + t.bani, 0), nev: rovidit(nevCimmel, 2000), megjegyzes: rovidit(megjegyzes, 2000) };
    });
}
