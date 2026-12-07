import type { BurialData, CemeteryData, ParcellaData, SirhelyData } from "../components/AddBurialForm";
import { szemelyNev } from "./nev";

/** A temető-oldal adatfeldolgozása: a parcella/sírhely fából kereshető, rendezhető listák. */

/** Ennyi hónapon belül lejáró sírhelymegváltásokat jelezzük előre, hogy legyen idő
 * a megújításról dönteni vagy - lejárat után - a sírhelyet a szabályzat szerint kezelni. */
export const LEJARAT_ELORE_JELZES_HONAP = 12;

export interface MegjegyzesResz {
  kulcs: string | null;
  ertek: string;
}

export interface Sir {
  sirhely: SirhelyData;
  parcella: ParcellaData;
  cemetery: CemeteryData;
  /** A legkésőbbi megváltás lejárata (egy megújított sírhely nem számít lejártnak). */
  lejarat: string | null;
  allapot: "lejart" | "hamarosan" | "ervenyes" | null;
  reszek: MegjegyzesResz[];
  gondozo: string | null;
  keresoszoveg: string;
}

export interface Nyugvo {
  burial: BurialData;
  nev: string;
  cemetery: CemeteryData;
  sir: Sir | null;
  keresoszoveg: string;
}

export const ekezetNelkul = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** "Méret: 2 · Gondozó: …" alakú megjegyzés címkézett részekre bontva. */
export function megjegyzesReszek(megjegyzes: string | null | undefined): MegjegyzesResz[] {
  if (!megjegyzes) return [];
  return megjegyzes.split(" · ").map((resz) => {
    const i = resz.indexOf(": ");
    return i > 0 && i <= 50 ? { kulcs: resz.slice(0, i), ertek: resz.slice(i + 2) } : { kulcs: null, ertek: resz };
  });
}

export function eletevek(p: { szulEv?: number | null; halEv?: number | null }): string {
  if (p.szulEv && p.halEv) return `${p.szulEv}–${p.halEv}`;
  if (p.halEv) return `† ${p.halEv}`;
  if (p.szulEv) return `sz. ${p.szulEv}`;
  return "";
}

const ROMAI: Record<string, number> = { I: 1, V: 5, X: 10, L: 50 };
function romaiSzam(s: string): number {
  return [...s].reduce((ossz, c, i) => ossz + (ROMAI[c] < (ROMAI[s[i + 1]] ?? 0) ? -ROMAI[c] : ROMAI[c]), 0);
}

/** Parcellák sorrendje: I, II … IX, utána az előtagosak (EK I, EK II …), végül a többi név. */
export function parcellaSorrend(a: { jelzes: string }, b: { jelzes: string }): number {
  const kulcs = (jelzes: string): [number, string, number] => {
    const m = jelzes.match(/^(?:(.+?) )?([IVXL]+)$/);
    return m ? [m[1] ? 1 : 0, m[1] ?? "", romaiSzam(m[2])] : [2, jelzes, 0];
  };
  const [ak, bk] = [kulcs(a.jelzes), kulcs(b.jelzes)];
  return ak[0] - bk[0] || ak[1].localeCompare(bk[1], "hu", { numeric: true }) || ak[2] - bk[2];
}

/** Sírhelyek számsorrendben, a szám nélküliek a végén. */
export function sirSorrend(a: { jelzes: string }, b: { jelzes: string }): number {
  const szamos = (s: string) => (/^\d/.test(s) ? 0 : 1);
  return szamos(a.jelzes) - szamos(b.jelzes) || a.jelzes.localeCompare(b.jelzes, "hu", { numeric: true });
}

/** Parcellákra osztott-e a temető (az üres jelzésű parcella a parcella nélküli sírhelyeké). */
export const parcellazott = (c: CemeteryData) => c.parcellak.some((p) => p.jelzes !== "");

export function temetesSzam(c: CemeteryData): number {
  return (c.burials?.length ?? 0) + c.parcellak.reduce((s, p) => s + p.sirhelyek.reduce((n, sh) => n + sh.burials.length, 0), 0);
}

export const sirhelySzam = (c: CemeteryData) => c.parcellak.reduce((s, p) => s + p.sirhelyek.length, 0);

/** A temetők sorrendje: a parcellákra osztottak, utánuk a parcella nélküliek, végül a sírhely nélküli lista. */
export function temetoSorrend(a: CemeteryData, b: CemeteryData): number {
  const rang = (c: CemeteryData) => (parcellazott(c) ? 0 : sirhelySzam(c) > 0 ? 1 : 2);
  return rang(a) - rang(b) || temetesSzam(b) - temetesSzam(a) || a.nev.localeCompare(b.nev, "hu");
}

export function parcellaNev(jelzes: string): string {
  if (!jelzes) return "Parcella nélkül";
  return /^([IVXL]+|\d+)$/.test(jelzes) ? `${jelzes}. parcella` : jelzes;
}

/** A sírhely rövid helymegjelölése: "III/45", parcella nélkül "45. sír". */
export function sirHelye(sir: Sir): string {
  const { jelzes } = sir.sirhely;
  if (sir.parcella.jelzes) return `${sir.parcella.jelzes}/${jelzes}`;
  return /^\d+$/.test(jelzes) ? `${jelzes}. sír` : jelzes;
}

/** "III/45", "Epreskert III/5", "EK III/5" vagy "új/12" alakú keresés: a megadott sírhely(ek). Ha a szöveg
 * nem ilyen alakú, null. A parcella előtti szavak a temető nevére illeszkednek. */
export function helyKereses(szoveg: string, sirok: Sir[]): Sir[] | null {
  const m = ekezetNelkul(szoveg).trim().match(/^(.+?)\s*\/\s*(.+)$/);
  if (!m) return null;
  const elotte = m[1].split(/\s+/);
  return sirok.filter((s) => {
    if (ekezetNelkul(s.sirhely.jelzes) !== m[2]) return false;
    const szavak = [...elotte];
    if (s.parcella.jelzes && szavak.pop() !== ekezetNelkul(s.parcella.jelzes)) return false;
    const temeto = ekezetNelkul(s.cemetery.nev);
    return szavak.every((sz) => temeto.includes(sz === "ek" ? "epreskert" : sz));
  });
}

/** A sírkövön olvasható családnevek; temetés híján a megjegyzésben ismert nevek vezetékneve. */
export function sirFeliratai(sir: Sir): { nevek: string[]; ismertTemetes: boolean } {
  if (sir.sirhely.burials.length > 0) {
    return { nevek: [...new Set(sir.sirhely.burials.map((b) => b.person.vezeteknev))], ismertTemetes: true };
  }
  const nevek = sir.reszek
    .filter((r) => r.kulcs === "A névjegyzékben halálozási adat nélkül" || r.kulcs === "Élő egyháztag helye")
    .flatMap((r) => r.ertek.split(/[,;]/))
    .map((n) => n.trim().split(" ").find((szo) => !NEM_CSALADNEV.has(ekezetNelkul(szo))) ?? "")
    .filter((n) => n.length > 1 && !n.includes("("))
    .map((n) => (n === n.toLocaleUpperCase("hu") ? n[0] + n.slice(1).toLocaleLowerCase("hu") : n));
  return { nevek: [...new Set(nevek)], ismertTemetes: false };
}

/** A megjegyzésbeli nevek elején álló, illetve név helyett írt szavak. */
const NEM_CSALADNEV = new Set(["familia", "csalad", "ifj.", "id.", "ozv.", "dr.", "kiolvashatatlan", "regi", "valami"]);

export function temetoAdatok(cemeteries: CemeteryData[], most = new Date()): { sirok: Sir[]; nyugvok: Nyugvo[] } {
  const hatar = new Date(most);
  hatar.setMonth(hatar.getMonth() + LEJARAT_ELORE_JELZES_HONAP);

  const sirok: Sir[] = [];
  const nyugvok: Nyugvo[] = [];
  const felvesz = (burial: BurialData, cemetery: CemeteryData, sir: Sir | null) => {
    const nev = szemelyNev(burial.person);
    nyugvok.push({ burial, nev, cemetery, sir, keresoszoveg: ekezetNelkul(nev) });
  };

  for (const cemetery of cemeteries) {
    for (const parcella of [...cemetery.parcellak].sort(parcellaSorrend)) {
      for (const sirhely of [...parcella.sirhelyek].sort(sirSorrend)) {
        const lejarat = sirhely.purchases.map((p) => p.lejarat).sort().at(-1) ?? null;
        const reszek = megjegyzesReszek(sirhely.megjegyzes);
        const megvaltok = sirhely.purchases.map((p) => p.megvaltoNeve);
        const sir: Sir = {
          sirhely,
          parcella,
          cemetery,
          lejarat,
          allapot: !lejarat ? null : new Date(lejarat) < most ? "lejart" : new Date(lejarat) <= hatar ? "hamarosan" : "ervenyes",
          reszek,
          gondozo: reszek.find((r) => r.kulcs === "Gondozó")?.ertek ?? megvaltok.find((n) => n !== "Ismeretlen") ?? null,
          keresoszoveg: ekezetNelkul([sirhely.jelzes, sirhely.megjegyzes ?? "", ...megvaltok].join(" ")),
        };
        sirok.push(sir);
        for (const burial of sirhely.burials) felvesz(burial, cemetery, sir);
      }
    }
    for (const burial of cemetery.burials ?? []) felvesz(burial, cemetery, null);
  }
  nyugvok.sort((a, b) => a.nev.localeCompare(b.nev, "hu"));
  return { sirok, nyugvok };
}
