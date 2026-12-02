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
}

/** A postacímből az irányítószám (a régi, szöveges postacímeknél a kezdő számjegyek). */
export function iranyitoszam(g: GyulekezetCimAdatok): string {
  return g.postaiCim?.match(/^\s*(\d+)/)?.[1] ?? "";
}

export function telepulesNyelv(g: GyulekezetCimAdatok, nyelv: "hu" | "ro" | "en"): string {
  if (nyelv === "ro") return g.telepulesRo?.trim() || (g.romanCim ? g.romanCim.split(",")[0].trim() : "");
  return g.telepulesHu?.trim() || "";
}

/** Egy soros cím az adott nyelven: "utca szám, irányítószám település". Ha nincs bontott adat, null (a hívó a régi mezőkre eshet vissza). */
export function cimsor(g: GyulekezetCimAdatok, nyelv: "hu" | "ro" | "en"): string | null {
  const utca = (nyelv === "ro" ? g.cimRo : g.publicAddress)?.trim() ?? "";
  const telepules = telepulesNyelv(g, nyelv);
  const hely = `${iranyitoszam(g)} ${telepules}`.trim();
  const sor = [utca, hely].filter(Boolean).join(", ");
  return sor || null;
}
