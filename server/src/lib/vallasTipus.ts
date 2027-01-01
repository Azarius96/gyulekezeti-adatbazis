/**
 * Egyező / vegyes vallású család besorolása. Sorrend: (1) a lelkész kézi megadása; (2) rögzített vallások / más vallású házastárs;
 * (3) csak ha a gyülekezetnél be van kapcsolva: román hangzású nevek a családban (a nevek zöme magyar, de van román hangzású tag - tipikusan vegyes házasság); (4) egyező.
 * A névszabály csak javaslat-erejű következtetés: a háztartásnál bármikor felülírható (kézi érték), és a besorolás oka látható.
 */

export type VallasTipus = "EGYEZO" | "VEGYES";
export type VallasForras = "KEZI" | "VALLAS" | "NEV" | "ALAP";

export interface CsaladTag {
  vezeteknev: string;
  leanykoriNev?: string | null;
  keresztnev: string;
  vallas: string | null;
  marriagesA: { kulsoHazastarsVallasa: string | null; masVallasu: boolean }[];
  marriagesB: { kulsoHazastarsVallasa: string | null; masVallasu: boolean }[];
}

export interface VallasBesorolas {
  tipus: VallasTipus;
  forras: VallasForras;
  /** Emberi nyelvű magyarázat a besorolásról (a felületen tooltipben / a háztartás oldalán). */
  indok: string;
  /** A névszabály által román hangzásúnak ítélt nevek. */
  nevJelzok: string[];
}

const ekezetnelkuli = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const szavak = (s: string) => ekezetnelkuli(s).split(/[^a-z]+/).filter(Boolean);

/** Egyértelműen román keresztnevek (ékezet és kisbetű nélkül). A magyarban is gyakori alakok (pl. Krisztina, Mihály) szándékosan nincsenek itt. */
const RO_KERESZTNEV = new Set([
  "alexandrina", "ancuta", "andreea", "andrei", "aurica", "carmen", "catalin", "claudiu", "cristina", "crina", "daria", "denisa", "dragos",
  "elena", "eugenia", "gabriela", "ioan", "ioana", "lavinia", "ligia", "madalina", "marinela", "matei", "mihaela", "mihai", "nicoleta",
  "sergiu", "simona", "sorin", "sorina", "stefan", "stefania", "viorica",
]);

/** Román családnevek (a magyar környezetben is előforduló alakok: Pop, Mureșan, Rus ...). */
const RO_CSALADNEV = new Set([
  "abrudan", "albota", "balau", "bocica", "boitor", "comsa", "costea", "covaciu", "dragota", "herbian", "iuga", "medan", "mocodean", "moga",
  "mureasan", "muresan", "murse", "nadasan", "oncea", "pacurar", "podina", "pop", "popa", "rus", "sarbu", "topan", "vancia",
]);

export function romanHangzasuNev(t: Pick<CsaladTag, "vezeteknev" | "leanykoriNev" | "keresztnev">): boolean {
  const ker = szavak(t.keresztnev)[0];
  if (ker && RO_KERESZTNEV.has(ker)) return true;
  return [...szavak(t.vezeteknev), ...szavak(t.leanykoriNev ?? "")].some((x) => RO_CSALADNEV.has(x));
}

/** A vallás egységesített alakja: kis/nagybetű, ékezet és rövidítés (Ref, Református, református) nem számít különbségnek. */
export function vallasKulcs(v: string): string {
  const k = ekezetnelkuli(v).trim();
  return k.startsWith("ref") ? "reformatus" : k;
}

const FELEKEZETEK = new Map(
  ["református", "római katolikus", "katolikus", "görög katolikus", "örmény katolikus", "ortodox", "unitárius", "evangélikus", "baptista", "pünkösdista", "adventista", "Jehova tanúja"]
    .map((nev) => [ekezetnelkuli(nev), nev]),
);

/** A tárolandó alak: egy felekezet mindig ugyanúgy szerepeljen ("Ref" és "Református" is "református"); az ismeretlen szöveg marad, ahogy beírták. */
export function egysegesVallas(v: string | null | undefined): string | null {
  const t = v?.trim();
  if (!t) return null;
  const k = ekezetnelkuli(t).replace(/\.$/, "");
  if (k === "ref" || k === "reformatus") return "református";
  return FELEKEZETEK.get(k) ?? t;
}

export function csaladVallasBesorolas(manual: string | null | undefined, tagok: CsaladTag[], opciok: { nevekbol?: boolean } = {}): VallasBesorolas {
  if (manual === "EGYEZO" || manual === "VEGYES") {
    return { tipus: manual, forras: "KEZI", indok: `Kézzel megadva: ${manual === "VEGYES" ? "vegyes" : "egyező"} vallású`, nevJelzok: [] };
  }
  const vallasok = new Set<string>();
  let masVallasuHazastars = false;
  for (const t of tagok) {
    if (t.vallas?.trim()) vallasok.add(vallasKulcs(t.vallas));
    for (const m of [...t.marriagesA, ...t.marriagesB]) {
      if (m.kulsoHazastarsVallasa?.trim()) vallasok.add(vallasKulcs(m.kulsoHazastarsVallasa));
      if (m.masVallasu) masVallasuHazastars = true;
    }
  }
  if (masVallasuHazastars || vallasok.size > 1) {
    return { tipus: "VEGYES", forras: "VALLAS", indok: masVallasuHazastars ? "A házastárs más vallású" : "A tagok vallása különböző", nevJelzok: [] };
  }
  // A névszabály gyülekezetenként kapcsolható (ahol a román hangzású nevek megbízhatóan vegyes házasságot jeleznek).
  const jelek = opciok.nevekbol ? tagok.filter(romanHangzasuNev) : [];
  if (jelek.length > 0 && jelek.length < tagok.length) {
    const nevek = jelek.map((t) => `${t.vezeteknev} ${t.keresztnev}`.trim());
    return { tipus: "VEGYES", forras: "NEV", indok: `Román hangzású név a családban: ${nevek.join(", ")}`, nevJelzok: nevek };
  }
  return { tipus: "EGYEZO", forras: "ALAP", indok: "Nincs jele a vegyes vallásnak", nevJelzok: [] };
}
