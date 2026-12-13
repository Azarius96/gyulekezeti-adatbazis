/** A gyülekezetből való kilépés fajtái: elköltözés (a lakcím változik), átiratkozás (másik egyházhoz/gyülekezethez, a lakcím maradhat), kiiratkozás. */
export type KilepesFajta = "ELKOLTOZES" | "ATIRATKOZAS" | "KIIRATKOZAS";

export const KILEPES_FELIRAT: Record<KilepesFajta, string> = {
  ELKOLTOZES: "Elköltözött",
  ATIRATKOZAS: "Átiratkozott",
  KIIRATKOZAS: "Kiiratkozott",
};

export const KILEPES_MAGYARAZAT: Record<KilepesFajta, string> = {
  ELKOLTOZES: "elköltözött - a lakcíme megváltozott (új cím és/vagy másik gyülekezet megadható)",
  ATIRATKOZAS: "átiratkozott másik egyházhoz / gyülekezethez - a lakcíme maradhat",
  KIIRATKOZAS: "kiiratkozott az egyházból - nincs megadva másik egyház",
};

/** A kilépés összefoglalója egy sorban (adatlap, lista): fajta, hová, mikor. */
export function kilepesCelja(m: { fajta?: KilepesFajta; celEgyhaz?: string | null; ujCim?: string | null; celGyulekezet?: { nev: string } | null }): string {
  const hely = m.celGyulekezet?.nev || m.celEgyhaz?.trim() || "";
  // az új cím / megjegyzett hely átiratkozásnál, kiiratkozásnál is látszik, ha van (pl. régi bejegyzésből)
  const cim = m.ujCim && m.ujCim !== "ismeretlen" ? m.ujCim : "";
  return [hely, cim].filter(Boolean).join(" · ");
}
