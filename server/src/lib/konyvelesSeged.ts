/**
 * A könyvelés kisebb, tisztán számító segédfüggvényei (a nyomtatványok és a felület használja őket a szerver végpontjain
 * keresztül): kiadási sorszám, joker-szűrő, devizaátváltás és év végi átértékelés, költségvetés-módosítás oszlopai.
 * Minden összeg bani-ban (egész szám), a devizaösszeg a deviza század egységében (pl. cent).
 */

// ---------------------------------------------------------------------------------------------------------------------
// Kiadási sorszám ("Kiad. sz.")
// ---------------------------------------------------------------------------------------------------------------------

export interface KiadSzamTetel {
  id: string;
  szamlaId: string;
  datum: string;
  sor: number;
  irany: "BEVETEL" | "KIADAS";
  tetelKod: string | null;
  partnerSzamlaId: string | null;
}

/**
 * Az évi kiadási sorszám számlánként: a számla kiadásai (átvezetés nélkül) időrendben (dátum, majd a felvitel sorrendje)
 * 1-től számozva - a Kimutatasok_2027.xlsx "Kiadasi_kiseroiv" lapjának Cs!BU/BV oszlopai (RANK a dátum szerinti sorrendben).
 * A bevételek és az átvezetések nem kapnak sorszámot. Az utólag pótolt (visszadátumozott) kiadás beékelődik a sorba, a
 * későbbiek sorszáma ennek megfelelően eggyel nő.
 */
export function kiadasSzamok(tetelek: KiadSzamTetel[]): Map<string, number> {
  const szamlankent = new Map<string, KiadSzamTetel[]>();
  for (const t of tetelek) {
    if (t.irany !== "KIADAS" || t.tetelKod === null) continue;
    const l = szamlankent.get(t.szamlaId) ?? [];
    l.push(t);
    szamlankent.set(t.szamlaId, l);
  }
  const ki = new Map<string, number>();
  for (const lista of szamlankent.values()) {
    lista.sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : a.sor - b.sor));
    lista.forEach((t, i) => ki.set(t.id, i + 1));
  }
  return ki;
}

// ---------------------------------------------------------------------------------------------------------------------
// Joker-szűrő (Csoportnapló)
// ---------------------------------------------------------------------------------------------------------------------

const specialis = /[.*?+^${}()|[\]\\]/g;

/**
 * A csoportnapló szövegszűrője: az Excel SEARCH függvényének megfelelően kis- és nagybetűre érzéketlen, a szöveg BÁRMELY
 * részére illeszkedik, a "?" egy tetszőleges karaktert, a "*" tetszőleges (akár üres) karaktersort jelent, a "~" a következő
 * jokert szó szerint veszi. Üres minta mindenre illik.
 */
export function jokerRegex(minta: string): RegExp {
  let forras = "";
  for (let i = 0; i < minta.length; i++) {
    const c = minta[i];
    if (c === "~" && i + 1 < minta.length && (minta[i + 1] === "?" || minta[i + 1] === "*" || minta[i + 1] === "~")) {
      forras += minta[++i].replace(specialis, "\\$&");
    } else if (c === "?") forras += "[\\s\\S]";
    else if (c === "*") forras += "[\\s\\S]*";
    else forras += c.replace(specialis, "\\$&");
  }
  return new RegExp(forras, "i");
}

export function jokerEgyezik(minta: string, szoveg: string): boolean {
  if (minta === "") return true;
  return jokerRegex(minta).test(szoveg);
}

// ---------------------------------------------------------------------------------------------------------------------
// Deviza
// ---------------------------------------------------------------------------------------------------------------------

/** Az árfolyam (legfeljebb 6 tizedesjeg) egész "mikro" egységben; érvénytelen vagy nem pozitív értékre null. */
export function arfolyamMikro(arfolyam: number): number | null {
  if (!Number.isFinite(arfolyam) || arfolyam <= 0 || arfolyam > 1_000_000) return null;
  const m = Math.round(Number((arfolyam * 1_000_000).toPrecision(15)));
  return m > 0 ? m : null;
}

/**
 * A devizaösszeg lejre átszámítva (bani, kerekítve): devizaBani (a deviza század egysége, pl. cent) × árfolyam. Egész számokkal
 * (BigInt) számol, hogy a félbani-határ ne csússzon el lebegőpontos hiba miatt.
 */
export function devizaLejBani(devizaBani: number, arfolyam: number): number | null {
  const m = arfolyamMikro(arfolyam);
  if (m === null || !Number.isFinite(devizaBani)) return null;
  const elojel = devizaBani < 0 ? -1n : 1n;
  const szorzat = BigInt(Math.abs(Math.round(devizaBani))) * BigInt(m); // bani * 1e6
  const kerekitett = (szorzat + 500_000n) / 1_000_000n; // félbani felfelé (a nullától távolodva)
  return Number(elojel * kerekitett);
}

export interface AtertekelesEredmeny {
  /** A devizaegyenleg értéke lejben az év végi árfolyamon (bani). */
  ertekBani: number;
  /** Érték − a könyvben lévő lej egyenleg (bani): pozitív árfolyamnyereség, negatív árfolyamveszteség. */
  kulonbsegBani: number;
  irany: "BEVETEL" | "KIADAS" | null;
  /** 103.04 (nyereség) vagy 203.03 (veszteség); nincs különbség: null */
  tetelKod: "103.04" | "203.03" | null;
  /** A tétel összege (bani, pozitív). */
  osszegBani: number;
}

/**
 * Év végi átértékelés (Sugo.pdf 9-10. o.): a devizaszámla devizaegyenlegét december 31-i árfolyamon lejre számítjuk át; a
 * könyvben lévő lej egyenleggel való különbözet árfolyamnyereség (103.04 bevétel) vagy árfolyamveszteség (203.03 kiadás).
 */
export function atertekeles(devizaEgyenlegBani: number, arfolyam: number, konyvLejEgyenlegBani: number): AtertekelesEredmeny | null {
  const ertek = devizaLejBani(devizaEgyenlegBani, arfolyam);
  if (ertek === null) return null;
  const kul = ertek - konyvLejEgyenlegBani;
  if (kul === 0) return { ertekBani: ertek, kulonbsegBani: 0, irany: null, tetelKod: null, osszegBani: 0 };
  return kul > 0
    ? { ertekBani: ertek, kulonbsegBani: kul, irany: "BEVETEL", tetelKod: "103.04", osszegBani: kul }
    : { ertekBani: ertek, kulonbsegBani: kul, irany: "KIADAS", tetelKod: "203.03", osszegBani: -kul };
}

// ---------------------------------------------------------------------------------------------------------------------
// Költségvetés-módosítás oszlopai
// ---------------------------------------------------------------------------------------------------------------------

export interface ModositasOszlopok {
  /** F: Prevederi / Előző költségvetés = a kezdő költségvetés + a korábbi módosítások */
  elozo: Record<string, number>;
  /** G: Modificare prevederi / Költségvetés módosítás = ez a módosítás */
  modositas: Record<string, number>;
  /** H: Prevederi final / Végleges költségvetés = F + G */
  vegleges: Record<string, number>;
}

/**
 * A `verzio`. (1-3.) költségvetés-módosítás három oszlopa tételenként (bani): a Koltsegvetes lap F, G, H oszlopa. A `verziok`
 * a 0 (kezdő) és az 1-3. módosítás tételkód -> összeg táblája.
 */
export function modositasOszlopok(verziok: Record<number, Record<string, number>>, verzio: number): ModositasOszlopok {
  const elozo: Record<string, number> = {};
  const modositas: Record<string, number> = {};
  const vegleges: Record<string, number> = {};
  const kodok = new Set<string>();
  for (let v = 0; v <= verzio; v++) for (const k of Object.keys(verziok[v] ?? {})) kodok.add(k);
  for (const k of kodok) {
    let e = 0;
    for (let v = 0; v < verzio; v++) e += verziok[v]?.[k] ?? 0;
    const m = verziok[verzio]?.[k] ?? 0; // a kezdő költségvetésnél (0) a teljes összeg maga a "módosítás"
    elozo[k] = e;
    modositas[k] = m;
    vegleges[k] = e + m;
  }
  return { elozo, modositas, vegleges };
}
