/**
 * Az átvezetések (kassza <-> bank, bank <-> bank) költségvetési tételszáma ("Költségv. sz.") a könyvekben.
 *
 * Forrás: az EREK könyvelési csomag Hibak munkalapja (C198:E1137) és a Sugo.pdf 8-9. oldala. Az átvezetést kétszer kell
 * könyvelni (kiadás az egyik, bevétel a másik számlán); mindkét oldal saját "30x.xx" (bevételi oldal) illetve "40x.xx"
 * (kiadási oldal) szimbólumot kap, a számadásba nem számít bele:
 *  - 300.nn  Ridicare numerar: a kassza kapja a készpénzt az nn. (A=1 ... T=20) bankszámláról
 *  - 30k.01  Depunere numerar din casă: a k. bankszámla kapja a készpénzletétet a kasszából
 *  - 30k.mm  Transfer între conturi: a k. bankszámla kapja az átutalást egy másik bankszámláról (mm = 2 + a forrásszámla
 *            sorszáma a k.-tól különböző számlák között)
 *  - 400.nn  Depunere numerar din casă: a kassza az nn. bankszámlára befizet (kiadás a kasszán)
 *  - 40k.01  Ridicare numerar: a k. bankszámláról készpénzfelvétel a kasszába (kiadás a bankon)
 *  - 40k.mm  Transfer între conturi: a k. bankszámláról átutalás egy másik bankszámlára (mm = 2 + a célszámla sorszáma)
 * A kód így a két számla betűjeléből egyértelműen levezethető (nincs külön tárolása).
 */

export type AtvIrany = "BEVETEL" | "KIADAS";

/** A bankszámlák betűjele (a kassza "K"). */
export const BANK_BETUK = "ABCDEFGHIJKLMNOPQRST";
export const KASSZA_KOD = "K";

export interface AtvezetesKodSor {
  kod: string;
  irany: AtvIrany;
  /** a pénz forrása (a kassza "K", egyébként a bank betűjele) */
  honnan: string;
  /** a pénz célja */
  hova: string;
}

const ketjegyu = (n: number) => String(n).padStart(2, "0");

/**
 * Az átvezetés egyik oldalának tételszáma. `honnan` a pénz forrása, `hova` a célja (kassza: "K", bank: A-T); `irany` azt
 * mondja meg, melyik oldalt kell jelölni (BEVETEL: a `hova` számlán lévő sor, KIADAS: a `honnan` számlán lévő sor).
 * Érvénytelen betűjelre (vagy azonos két számlára) null.
 */
export function atvezetesKod(irany: AtvIrany, honnan: string, hova: string): string | null {
  if (honnan === hova) return null;
  const ervenyes = (k: string) => k === KASSZA_KOD || (k.length === 1 && BANK_BETUK.includes(k));
  if (!ervenyes(honnan) || !ervenyes(hova)) return null;
  const sorszam = (k: string) => BANK_BETUK.indexOf(k) + 1;
  // A "saját" számla: ahol a sor szerepel; a "másik": a partner
  const sajat = irany === "BEVETEL" ? hova : honnan;
  const masik = irany === "BEVETEL" ? honnan : hova;
  const alap = irany === "BEVETEL" ? 300 : 400;
  if (sajat === KASSZA_KOD) return `${alap}.${ketjegyu(sorszam(masik))}`;
  const k = sorszam(sajat);
  if (masik === KASSZA_KOD) return `${alap + k}.01`;
  const masikak = BANK_BETUK.split("").filter((b) => b !== sajat);
  return `${alap + k}.${ketjegyu(2 + masikak.indexOf(masik))}`;
}

/** Az összes használható átvezetési tételszám (a kassza és a 19 bankszámla között: 2 x 20 x 19 = 760 sor) - ezt kapja a felület is a /api/konyveles/tabla végponton. */
export const ATVEZETES_KODOK: AtvezetesKodSor[] = (() => {
  // A kassza kódja "K": ilyen betűjelű bankszámla nem létezik (a számlák egyedi kulcsa a gyülekezeten belüli betűjel), ezért a
  // hivatalos tábla 11. bankszámlájának (K) soraira nincs szükség - a számozásban viszont a helye megmarad.
  const mind = [KASSZA_KOD, ...BANK_BETUK.split("").filter((b) => b !== KASSZA_KOD)];
  const lista: AtvezetesKodSor[] = [];
  for (const honnan of mind) {
    for (const hova of mind) {
      if (honnan === hova) continue;
      // bank -> bank és kassza <-> bank: mindkét oldal
      for (const irany of ["BEVETEL", "KIADAS"] as AtvIrany[]) {
        const kod = atvezetesKod(irany, honnan, hova);
        if (kod) lista.push({ kod, irany, honnan, hova });
      }
    }
  }
  return lista;
})();

/** Az átvezetési szimbólum román és magyar neve (a hivatalos Hibak lap szövege szerint). */
export function atvezetesNev(irany: AtvIrany, honnan: string, hova: string): { ro: string; hu: string } {
  if (irany === "BEVETEL") {
    if (hova === KASSZA_KOD) return { ro: "Ridicare numerar", hu: `Készpénzfelvétel a(z) ${honnan} számláról` };
    if (honnan === KASSZA_KOD) return { ro: "Depunere numerar din casă", hu: `Készpénzletétel a kasszából - ${hova}` };
    return { ro: "Transfer între conturi", hu: `Átutalva a(z) ${honnan} számláról - ${hova}` };
  }
  if (honnan === KASSZA_KOD) return { ro: "Depunere numerar din casă", hu: `Készpénzletétel a(z) ${hova} számlára` };
  if (hova === KASSZA_KOD) return { ro: "Ridicare numerar", hu: `Készpénzfelvétel a kasszába - ${honnan}` };
  return { ro: "Transfer între conturi", hu: `Átutalva a(z) ${hova} számlára - ${honnan}` };
}
