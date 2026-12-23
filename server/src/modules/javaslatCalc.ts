/**
 * A gyors adatfelvitel javaslatai: a korábbi tételekből levezetve, új tábla nélkül. Tiszta függvények (adatbázis nélkül
 * tesztelhetők).
 */

/** Összehasonlító kulcs: ékezet, kis-/nagybetű és felesleges szóköz nélkül. */
export const javaslatKulcs = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const ures = (v: unknown) => v === null || v === undefined || v === "";

/**
 * Kulcsonként egy javaslat. A sorok a LEGÚJABBTÓL a legrégebbi felé rendezve jönnek: az érték a legutóbbi soré, az üresen
 * hagyott mezőit a korábbiakból pótoljuk; `db` az előfordulások száma. Üres kulcsú sor kimarad. A sorrend a legutóbbi
 * használat szerinti.
 */
export function csoportositUtolso<T extends object>(sorok: readonly T[], kulcs: (s: T) => string): (T & { db: number })[] {
  const terkep = new Map<string, T & { db: number }>();
  for (const s of sorok) {
    const k = kulcs(s);
    if (!k) continue;
    const van = terkep.get(k);
    if (!van) {
      terkep.set(k, { ...s, db: 1 });
      continue;
    }
    van.db++;
    const cel = van as Record<string, unknown>;
    for (const [mezo, ertek] of Object.entries(s)) if (ures(cel[mezo]) && !ures(ertek)) cel[mezo] = ertek;
  }
  return [...terkep.values()];
}

/** Egyedi, nem üres szövegek (ékezet- és kisbetű-függetlenül), az első előfordulás írásmódjával, a sorrendet megtartva. */
export function egyediSzovegek(szovegek: readonly (string | null | undefined)[], legfeljebb = 2000): string[] {
  const latott = new Set<string>();
  const ki: string[] = [];
  for (const s of szovegek) {
    const k = javaslatKulcs(s);
    if (!k || latott.has(k)) continue;
    latott.add(k);
    ki.push(s!.trim());
    if (ki.length >= legfeljebb) break;
  }
  return ki;
}

/** Keresztnevenként a jellemző nem (a többség szerint); egyenlőségnél nincs javaslat. */
export function keresztnevNemek(szemelyek: readonly { keresztnev: string; nem: "FERFI" | "NO" }[]): { nev: string; nem: "FERFI" | "NO" | null }[] {
  const terkep = new Map<string, { nev: string; ferfi: number; no: number }>();
  for (const p of szemelyek) {
    const k = javaslatKulcs(p.keresztnev);
    if (!k) continue;
    const e = terkep.get(k) ?? { nev: p.keresztnev.trim(), ferfi: 0, no: 0 };
    if (p.nem === "FERFI") e.ferfi++;
    else e.no++;
    terkep.set(k, e);
  }
  return [...terkep.values()]
    .sort((a, b) => b.ferfi + b.no - (a.ferfi + a.no) || a.nev.localeCompare(b.nev, "hu"))
    .map((e) => ({ nev: e.nev, nem: e.ferfi === e.no ? null : e.ferfi > e.no ? "FERFI" : "NO" }));
}
