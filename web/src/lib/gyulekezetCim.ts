import { megyeSzoveg } from "./megyek";

/** A gyülekezet kétnyelvű adatai a hivatalos fejlécekhez (levélfejléc, nyomtatott listák). */
export interface GyulekezetCimAdatok {
  nev: string;
  nevRo?: string | null;
  telepulesHu?: string | null;
  telepulesRo?: string | null;
  cimRo?: string | null;
  publicAddress?: string | null;
  postaiCim?: string | null;
  romanCim?: string | null;
  megyeKod?: string | null;
}

/** A postacímből az irányítószám (a régi, szöveges postacímeknél a kezdő számjegyek). */
export function iranyitoszam(g: GyulekezetCimAdatok): string {
  return g.postaiCim?.match(/^\s*(\d+)/)?.[1] ?? "";
}

export function telepulesNyelv(g: GyulekezetCimAdatok, nyelv: "hu" | "ro" | "en"): string {
  if (nyelv === "ro") return g.telepulesRo?.trim() || (g.romanCim ? g.romanCim.split(",")[0].trim() : "");
  return g.telepulesHu?.trim() || "";
}

/** A cím két sora az adott nyelven: [utca, "irányítószám település, megye (rövidítés)"]. Az üres sorok kimaradnak. */
export function cimSorok(g: GyulekezetCimAdatok, nyelv: "hu" | "ro" | "en"): string[] {
  const utca = (nyelv === "ro" ? g.cimRo : g.publicAddress)?.trim() ?? "";
  const hely = [`${iranyitoszam(g)} ${telepulesNyelv(g, nyelv)}`.trim(), megyeSzoveg(g.megyeKod, nyelv)].filter(Boolean).join(", ");
  return [utca, hely].filter(Boolean);
}

/** Egy soros cím az adott nyelven: "utca szám, irányítószám település, megye (rövidítés)". Ha nincs bontott adat, null (a hívó a régi mezőkre eshet vissza). */
export function cimsor(g: GyulekezetCimAdatok, nyelv: "hu" | "ro" | "en"): string | null {
  return cimSorok(g, nyelv).join(", ") || null;
}

/** Egy háztartás címe a listákban: a gyülekezet saját települése nem ismétlődik minden sorban, csak az ettől
 * eltérő (pl. a szórványban élőknél) látszik. A saját település a beállított magyar név, ennek hiányában a
 * gyülekezet neve. */
export function lakcimSzoveg(
  a: { telepules: string; utca: string; hazszam: string; emeletAjto?: string | null; iranyitoszam?: string | null },
  g: { nev: string; telepulesHu?: string | null } | undefined
): string {
  const utca = [`${a.utca} ${a.hazszam}`.trim(), a.emeletAjto].filter(Boolean).join(", ");
  const sajat = g ? g.telepulesHu?.trim() || g.nev : null;
  if (utca && a.telepules.trim() === sajat) return utca;
  // utcanevek nélküli falunál az utca helyén a falu neve áll - nem írjuk ki kétszer
  if (a.utca.trim() === a.telepules.trim()) return `${a.iranyitoszam ?? ""} ${utca}`.trim();
  return [`${a.iranyitoszam ?? ""} ${a.telepules}`.trim(), utca].filter(Boolean).join(", ");
}
