/**
 * LELKIPÁSZTORI MUNKANAPLÓ - tiszta összesítések.
 *
 * FIGYELEM: a hivatalos "Munkanapló_lelkészi jelentések.xlsx" nem állt rendelkezésre; a három rész (Istentisztelet, Katekézis,
 * Családlátogatás) és az éves összesítés elrendezése az egyházkerületi adminisztrációs szabályzat (14. Egyházi adminisztráció,
 * VI. Lelkipásztori munkanapló) alapján készült: "a munkanaplóba kerül minden lelkipásztori szolgálat ... a vendég, beszolgáló,
 * meghívott lelkipásztor is ... az alkalmakon való részvételt reálisan kell bevezetni ... az adatokat évenként (esetleg havonként
 * is) összesítjük és felhasználjuk az évi lelkészi jelentés összeállításánál". A hivatalos fájl megérkezésekor az oszlopok
 * egyeztethetők.
 */

/** Az istentiszteleti / igehirdetési alkalmak típusai (kulcs, felirat). */
export const ALKALMAK: { kulcs: string; felirat: string }[] = [
  { kulcs: "VASARNAPI", felirat: "Vasárnapi istentisztelet" },
  { kulcs: "UNNEPI", felirat: "Ünnepi istentisztelet" },
  { kulcs: "URVACSORA", felirat: "Úrvacsorai istentisztelet" },
  { kulcs: "BIBLIAORA", felirat: "Bibliaóra / hétközi alkalom" },
  { kulcs: "TEMETES", felirat: "Temetés" },
  { kulcs: "ESKUVO", felirat: "Esküvő" },
  { kulcs: "KERESZTELO", felirat: "Keresztelő" },
  { kulcs: "KONFIRMACIO", felirat: "Konfirmáció" },
  { kulcs: "GYERMEK_IFJUSAGI", felirat: "Gyermek- / ifjúsági alkalom" },
  { kulcs: "EGYEB", felirat: "Egyéb" },
];

export const ALKALOM_KULCSOK = new Set(ALKALMAK.map((a) => a.kulcs));
export const alkalomFelirat = (kulcs: string) => ALKALMAK.find((a) => a.kulcs === kulcs)?.felirat ?? kulcs;

export interface IstentisztseletSor {
  datum: string; // ÉÉÉÉ-HH-NN
  alkalom: string;
  resztvevok: number | null;
  urvacsorazok: number | null;
  adomanyBani: number | null;
}
export interface KatekezisSor {
  datum: string;
  csoport: string;
  jelenlevok: number | null;
}
export interface CsaladlatogatasSor {
  datum: string;
  csalad: string;
}

export interface IstentisztseletOsszesito {
  alkalmak: number;
  /** a részvételt megadó alkalmak száma (az átlaghoz) */
  letszamosAlkalmak: number;
  resztvevok: number;
  atlag: number | null;
  urvacsorazok: number;
  adomanyBani: number;
}

const ures = (): IstentisztseletOsszesito => ({ alkalmak: 0, letszamosAlkalmak: 0, resztvevok: 0, atlag: null, urvacsorazok: 0, adomanyBani: 0 });

function hozzaad(o: IstentisztseletOsszesito, s: IstentisztseletSor) {
  o.alkalmak += 1;
  if (s.resztvevok !== null) {
    o.letszamosAlkalmak += 1;
    o.resztvevok += s.resztvevok;
  }
  o.urvacsorazok += s.urvacsorazok ?? 0;
  o.adomanyBani += s.adomanyBani ?? 0;
}
function atlagol(o: IstentisztseletOsszesito) {
  o.atlag = o.letszamosAlkalmak > 0 ? Math.round((o.resztvevok / o.letszamosAlkalmak) * 10) / 10 : null;
}

export interface HaviSor {
  honap: number; // 1-12
  istentisztelet: IstentisztseletOsszesito;
  katekezisAlkalom: number;
  katekezisJelenlevok: number;
  csaladlatogatas: number;
}

export interface EvesOsszesito {
  ev: number;
  istentisztelet: IstentisztseletOsszesito;
  tipusonkent: { kulcs: string; felirat: string; osszesito: IstentisztseletOsszesito }[];
  havonta: HaviSor[];
  katekezis: { alkalmak: number; jelenlevok: number; atlag: number | null; csoportok: { csoport: string; alkalmak: number; jelenlevok: number }[] };
  csaladlatogatas: { latogatasok: number; kulonbozoCsaladok: number };
}

const honapSzam = (datum: string) => Number(datum.slice(5, 7));

/** Az év összesítője: típusonként és havonként; csak a megadott évbe eső sorokat számolja. */
export function evesOsszesito(
  ev: number,
  istentiszteletek: IstentisztseletSor[],
  katekezisek: KatekezisSor[],
  csaladlatogatasok: CsaladlatogatasSor[],
): EvesOsszesito {
  const evben = (d: string) => d.startsWith(`${ev}-`);
  const ist = istentiszteletek.filter((s) => evben(s.datum));
  const kat = katekezisek.filter((s) => evben(s.datum));
  const csl = csaladlatogatasok.filter((s) => evben(s.datum));

  const osszes = ures();
  const tipusok = new Map<string, IstentisztseletOsszesito>();
  const havonta: HaviSor[] = Array.from({ length: 12 }, (_, i) => ({ honap: i + 1, istentisztelet: ures(), katekezisAlkalom: 0, katekezisJelenlevok: 0, csaladlatogatas: 0 }));
  for (const s of ist) {
    hozzaad(osszes, s);
    const t = tipusok.get(s.alkalom) ?? ures();
    hozzaad(t, s);
    tipusok.set(s.alkalom, t);
    hozzaad(havonta[honapSzam(s.datum) - 1].istentisztelet, s);
  }
  atlagol(osszes);
  for (const t of tipusok.values()) atlagol(t);
  for (const h of havonta) atlagol(h.istentisztelet);

  const csoportok = new Map<string, { alkalmak: number; jelenlevok: number }>();
  let katJelen = 0;
  let katLetszamos = 0;
  for (const s of kat) {
    const h = havonta[honapSzam(s.datum) - 1];
    h.katekezisAlkalom += 1;
    h.katekezisJelenlevok += s.jelenlevok ?? 0;
    katJelen += s.jelenlevok ?? 0;
    if (s.jelenlevok !== null) katLetszamos += 1;
    const k = csoportok.get(s.csoport) ?? { alkalmak: 0, jelenlevok: 0 };
    k.alkalmak += 1;
    k.jelenlevok += s.jelenlevok ?? 0;
    csoportok.set(s.csoport, k);
  }
  for (const s of csl) havonta[honapSzam(s.datum) - 1].csaladlatogatas += 1;

  // a típusok a felsorolás sorrendjében, az ismeretlen (régi) kulcsok a végén
  const kulcsok = [...ALKALMAK.map((a) => a.kulcs), ...[...tipusok.keys()].filter((k) => !ALKALOM_KULCSOK.has(k))];
  return {
    ev,
    istentisztelet: osszes,
    tipusonkent: kulcsok.filter((k) => tipusok.has(k)).map((k) => ({ kulcs: k, felirat: alkalomFelirat(k), osszesito: tipusok.get(k)! })),
    havonta,
    katekezis: {
      alkalmak: kat.length,
      jelenlevok: katJelen,
      atlag: katLetszamos > 0 ? Math.round((katJelen / katLetszamos) * 10) / 10 : null,
      csoportok: [...csoportok.entries()].sort((a, b) => a[0].localeCompare(b[0], "hu")).map(([csoport, v]) => ({ csoport, ...v })),
    },
    csaladlatogatas: {
      latogatasok: csl.length,
      kulonbozoCsaladok: new Set(csl.map((s) => s.csalad.trim().toLowerCase())).size,
    },
  };
}
