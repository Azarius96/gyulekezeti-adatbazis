import { CSOPORTOK, OSSZEGEK, SZAMADAS_SOROK, SOR_KOD_SZERINT, tetelIrany } from "../lib/szamadasTabla.js";

/**
 * A pénzügyi könyvelés számításai (kassza, bankszámlák, számadás, hibaellenőrzés).
 *
 * Minden összeg EGÉSZ SZÁM bani-ban (1 lej = 100 bani): lebegőpontos összeadás nem csúszhat el egy banival sem, mert a számadásnak
 * és a kasszakönyvnek filléres pontossággal kell egyeznie a banki kivonattal.
 *
 * A szabályok forrása az EREK könyvelési csomagja (Adatok_2027.xlsx) és az "Útmutató az Erdélyi Református Egyházkerület
 * számadásához"; a hibaüzenetek a csomag "Hibak" munkalapjának feleltethetők meg.
 */

export type Irany = "BEVETEL" | "KIADAS";

export interface Szamla {
  id: string;
  kod: string;
  tipus: "KASSZA" | "BANK";
  nev: string;
}

export interface Tetel {
  id: string;
  szamlaId: string;
  /** ÉÉÉÉ-HH-NN */
  datum: string;
  sor: number;
  irany: Irany;
  bani: number;
  tetelKod: string | null;
  partnerSzamlaId: string | null;
  parosId: string | null;
}

/** A kassza napi készpénz-plafonja (2023 novembere óta 50 000 lej): fölötte két munkanapon belül be kell fizetni a bankba. */
export const KASSZA_PLAFON_BANI = 50_000 * 100;

/** Decimal / szöveg / szám -> bani (kerekítve). */
export function baniba(ertek: unknown): number {
  if (ertek === null || ertek === undefined || ertek === "") return 0;
  const n = typeof ertek === "number" ? ertek : parseFloat(String(ertek).replace(",", "."));
  if (!Number.isFinite(n)) return 0;
  // A lebegőpontos szorzás hibája (pl. 1.005 * 100 = 100.49999999999999) miatt 15 értékes jegyre kerekítünk, és csak utána
  // egész baniba; a negatív értékek is szimmetrikusan kerekednek (félbani a nullától távolodva).
  const x = Number((Math.abs(n) * 100).toPrecision(15));
  const b = Math.round(x);
  return n < 0 ? -b : b;
}

/** Valódi naptári nap-e (ÉÉÉÉ-HH-NN): a 2027-02-30 és a 2027-13-01 nem az, a JS Date a 02-30-at némán március 2-ra írná át. */
export function ervenyesNap(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** A könyvelési év, amelyet a felület kezel (a tételek dátuma ebbe essen). */
export const MIN_EV = 2000;
export const MAX_EV = 2100;
export function ervenyesKonyvelesiNap(s: string): boolean {
  if (!ervenyesNap(s)) return false;
  const ev = Number(s.slice(0, 4));
  return ev >= MIN_EV && ev <= MAX_EV;
}

/** bani -> Prisma-barát tizedes szöveg ("123.45"). */
export function lejSzoveg(bani: number): string {
  const neg = bani < 0;
  const abs = Math.abs(bani);
  return `${neg ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

const elojeles = (t: Tetel) => (t.irany === "BEVETEL" ? t.bani : -t.bani);

export const atvezetes = (t: Tetel) => t.tetelKod === null && t.partnerSzamlaId !== null;

/** Egy számla egyenlege a megadott nap ELŐTT (kizárólag `elott` esetén) vagy a nap végén (`ig`). */
export function szamlaEgyenleg(kezdo: number, tetelek: Tetel[], szamlaId: string, opciok: { elott?: string; ig?: string } = {}): number {
  let osszeg = kezdo;
  for (const t of tetelek) {
    if (t.szamlaId !== szamlaId) continue;
    if (opciok.elott !== undefined && !(t.datum < opciok.elott)) continue;
    if (opciok.ig !== undefined && !(t.datum <= opciok.ig)) continue;
    osszeg += elojeles(t);
  }
  return osszeg;
}

export interface SzamadasSorEredmeny {
  sor: number;
  /** Végrehajtás (Executie / Számadás) */
  vegrehajtas: number;
  /** Költségvetési előirányzat összesen (a kezdő és a módosítások összege) */
  prevederi: number;
  /** [kezdő, 1., 2., 3. módosítás] */
  verziok: [number, number, number, number];
  /** Költségvetés követése: bevételnél végrehajtás − előirányzat, kiadásnál előirányzat − végrehajtás */
  elteres: number;
}

export interface SzamadasBemenet {
  szamlak: Szamla[];
  /** számlaId -> az év eleji (nyitó) egyenleg bani-ban */
  kezdo: Record<string, number>;
  tetelek: Tetel[];
  /** verzió (0-3) -> tételkód (vagy "S2"/"S3" a nyitó pénzmaradványnál) -> bani */
  koltsegvetes: Record<number, Record<string, number>>;
  /** sor -> bani (117-127. és 129-133. sor) */
  kezi: Record<number, number>;
  /** a számadási időszak: tol <= datum <= ig (ÉÉÉÉ-HH-NN). Egész évre: január 1. - december 31. */
  tol: string;
  ig: string;
}

export interface SzamadasEredmeny {
  sorok: Record<number, SzamadasSorEredmeny>;
  /** a kassza és a bankszámlák egyenlege az időszak végén (114., 115. sor) */
  kassza: number;
  bank: number;
  /** számlánként az időszak végi egyenleg */
  zaroEgyenleg: Record<string, number>;
  /** a 113. sor (számadási egyenleg) és a tényleges pénzállomány különbsége; 0, ha minden tétel kapott költségvetési tételt */
  egyenlegKulonbseg: number;
}

const BEVETELI_SOROK_TARTOMANY = (sor: number) => sor >= 1 && sor <= 52;

/** A számadás összes sora (1-134.) a hivatalos tábla képletei szerint. */
export function szamadasSzamit(be: SzamadasBemenet): SzamadasEredmeny {
  const vegr: Record<number, number> = {};
  const verz: Record<number, [number, number, number, number]> = {};
  const uresVerz = (): [number, number, number, number] => [0, 0, 0, 0];

  // 1) tételek szerinti végrehajtás az időszakban (az átvezetés nem számít bele)
  const kodOsszeg: Record<string, number> = {};
  for (const t of be.tetelek) {
    if (t.datum < be.tol || t.datum > be.ig) continue;
    if (atvezetes(t) || t.tetelKod === null) continue;
    const sor = SOR_KOD_SZERINT.get(t.tetelKod);
    if (!sor) continue;
    // helyes irányú könyvelés: bevétel az 1xx, kiadás a 2xx tételeken; a fordított irányú tétel (pl. visszatérítés) levonódik
    const iranyHelyes = tetelIrany(t.tetelKod) === t.irany;
    kodOsszeg[t.tetelKod] = (kodOsszeg[t.tetelKod] ?? 0) + (iranyHelyes ? t.bani : -t.bani);
  }
  for (const s of SZAMADAS_SOROK) {
    if (s.tipus === "tetel") {
      vegr[s.sor] = kodOsszeg[s.kod] ?? 0;
      verz[s.sor] = uresVerz();
      for (let v = 0; v < 4; v++) verz[s.sor][v] = be.koltsegvetes[v]?.[s.kod] ?? 0;
    }
  }

  // 2) nyitó- és záróegyenlegek
  const szamlaZaro: Record<string, number> = {};
  let nyitoKassza = 0;
  let nyitoBank = 0;
  let zaroKassza = 0;
  let zaroBank = 0;
  for (const sz of be.szamlak) {
    const kezdo = be.kezdo[sz.id] ?? 0;
    const nyito = szamlaEgyenleg(kezdo, be.tetelek, sz.id, { elott: be.tol });
    const zaro = szamlaEgyenleg(kezdo, be.tetelek, sz.id, { ig: be.ig });
    szamlaZaro[sz.id] = zaro;
    if (sz.tipus === "KASSZA") {
      nyitoKassza += nyito;
      zaroKassza += zaro;
    } else {
      nyitoBank += nyito;
      zaroBank += zaro;
    }
  }
  vegr[2] = nyitoKassza;
  vegr[3] = nyitoBank;
  vegr[114] = zaroKassza;
  vegr[115] = zaroBank;
  verz[2] = [be.koltsegvetes[0]?.["S2"] ?? 0, be.koltsegvetes[1]?.["S2"] ?? 0, be.koltsegvetes[2]?.["S2"] ?? 0, be.koltsegvetes[3]?.["S2"] ?? 0];
  verz[3] = [be.koltsegvetes[0]?.["S3"] ?? 0, be.koltsegvetes[1]?.["S3"] ?? 0, be.koltsegvetes[2]?.["S3"] ?? 0, be.koltsegvetes[3]?.["S3"] ?? 0];
  verz[114] = uresVerz();
  verz[115] = uresVerz();

  // kézzel beírt tartozás / kintlevőség sorok
  for (const s of SZAMADAS_SOROK) {
    if (s.tipus === "kezi") {
      vegr[s.sor] = be.kezi[s.sor] ?? 0;
      verz[s.sor] = uresVerz();
    }
  }

  const osszegez = (sorok: number[]) => {
    let v = 0;
    const k: [number, number, number, number] = [0, 0, 0, 0];
    for (const x of sorok) {
      v += vegr[x] ?? 0;
      for (let i = 0; i < 4; i++) k[i] += verz[x]?.[i] ?? 0;
    }
    return { v, k };
  };
  const rogzit = (sor: number, v: number, k: [number, number, number, number]) => {
    vegr[sor] = v;
    verz[sor] = k;
  };

  // 3) csoportok és összegző sorok - a hivatalos sorrendben, hogy minden sor a már kiszámolt sorokra támaszkodjon
  const csoportSor = (sor: number) => {
    const [a, b] = CSOPORTOK[sor];
    const lista: number[] = [];
    for (let i = a; i <= b; i++) lista.push(i);
    const { v, k } = osszegez(lista);
    rogzit(sor, v, k);
  };
  const osszegSor = (sor: number) => {
    const { v, k } = osszegez(OSSZEGEK[sor]);
    rogzit(sor, v, k);
  };

  for (const g of [4, 13, 20, 30]) csoportSor(g);
  osszegSor(36);
  csoportSor(37);
  osszegSor(41);
  csoportSor(42);
  csoportSor(49);
  osszegSor(52);
  for (const g of [53, 73, 82, 90]) csoportSor(g);
  osszegSor(95);
  csoportSor(96);
  osszegSor(99);
  csoportSor(102);
  csoportSor(109);
  osszegSor(112);
  osszegSor(1);

  // többlet / hiány (100., 101. sor): minden oszlopban külön
  const t41 = { v: vegr[41], k: verz[41] };
  const t99 = { v: vegr[99], k: verz[99] };
  rogzit(100, Math.max(t41.v - t99.v, 0), t41.k.map((x, i) => Math.max(x - t99.k[i], 0)) as [number, number, number, number]);
  rogzit(101, Math.max(t99.v - t41.v, 0), t41.k.map((x, i) => Math.max(t99.k[i] - x, 0)) as [number, number, number, number]);

  // 113. sor: év végi pénztári és banki egyenleg (1 + 52 - 112)
  rogzit(
    113,
    vegr[1] + vegr[52] - vegr[112],
    [0, 1, 2, 3].map((i) => verz[1][i] + verz[52][i] - verz[112][i]) as [number, number, number, number],
  );
  // 116. és 128. sor: a kézi tartozások / kintlevőségek összege
  csoportSor(116);
  csoportSor(128);
  // 134. sor: záróegyenleg (113 - 116 + 128)
  rogzit(134, vegr[113] - vegr[116] + vegr[128], [0, 0, 0, 0]);

  const sorok: Record<number, SzamadasSorEredmeny> = {};
  for (const s of SZAMADAS_SOROK) {
    const k = verz[s.sor] ?? uresVerz();
    const prev = k[0] + k[1] + k[2] + k[3];
    const v = vegr[s.sor] ?? 0;
    const kiadasi = s.sor >= 53 && s.sor <= 112 && s.sor !== 100 && s.sor !== 101;
    sorok[s.sor] = {
      sor: s.sor,
      vegrehajtas: v,
      prevederi: prev,
      verziok: k,
      elteres: kiadasi ? prev - v : v - prev,
    };
  }

  return {
    sorok,
    kassza: zaroKassza,
    bank: zaroBank,
    zaroEgyenleg: szamlaZaro,
    egyenlegKulonbseg: vegr[113] - (zaroKassza + zaroBank),
  };
}

export type HibaSzint = "hiba" | "figyelmeztetes";

export interface Hiba {
  szint: HibaSzint;
  kod: string;
  uzenet: string;
  tetelId?: string;
  szamlaId?: string;
  datum?: string;
}

/** A "Hibak" munkalap ellenőrzései. `ev` az ellenőrzött könyvelési év, `kezdo` a számlák nyitóegyenlege. */
export function hibakKeres(be: { szamlak: Szamla[]; kezdo: Record<string, number>; tetelek: Tetel[]; ev: number }): Hiba[] {
  const hibak: Hiba[] = [];
  const szamlaNev = new Map(be.szamlak.map((s) => [s.id, `${s.kod} – ${s.nev}`]));
  const lej = (b: number) => (b / 100).toLocaleString("hu-HU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // 1) tételkód nélküli, rossz irányú vagy ismeretlen kódú tétel; az átvezetés párja
  const parok = new Map<string, Tetel[]>();
  for (const t of be.tetelek) {
    if (t.parosId) {
      const l = parok.get(t.parosId) ?? [];
      l.push(t);
      parok.set(t.parosId, l);
    }
    if (atvezetes(t)) continue;
    if (!t.tetelKod) {
      // 0 összegű, tétel nélküli sor: érvénytelenített (ANULAT) bizonylat - az Excel is így tartja nyilván, nem hiba
      if (t.bani === 0) continue;
      hibak.push({ szint: "hiba", kod: "NINCS_TETEL", uzenet: `${t.datum}: nincs költségvetési tétel (${szamlaNev.get(t.szamlaId) ?? "?"}, ${lej(t.bani)} lej)`, tetelId: t.id, szamlaId: t.szamlaId, datum: t.datum });
      continue;
    }
    if (!SOR_KOD_SZERINT.has(t.tetelKod)) {
      hibak.push({ szint: "hiba", kod: "ISMERETLEN_TETEL", uzenet: `${t.datum}: ismeretlen költségvetési tétel (${t.tetelKod})`, tetelId: t.id, szamlaId: t.szamlaId, datum: t.datum });
      continue;
    }
    if (tetelIrany(t.tetelKod) !== t.irany) {
      hibak.push({
        szint: "figyelmeztetes",
        kod: "IRANY",
        uzenet: `${t.datum}: a ${t.tetelKod} tétel ${t.irany === "BEVETEL" ? "kiadási" : "bevételi"} tétel, de ${t.irany === "BEVETEL" ? "bevételként" : "kiadásként"} van könyvelve (a számadásban levonásként szerepel)`,
        tetelId: t.id,
        szamlaId: t.szamlaId,
        datum: t.datum,
      });
    }
  }

  // 2) átvezetések: minden kassza-bank / bank-bank mozgást kétszer kell könyvelni (kiadás + bevétel), azonos összeggel
  for (const t of be.tetelek) {
    if (!atvezetes(t)) continue;
    if (!t.parosId) {
      hibak.push({ szint: "hiba", kod: "ATVEZETES_PAROS", uzenet: `${t.datum}: ${szamlaNev.get(t.szamlaId)} → ${szamlaNev.get(t.partnerSzamlaId!)}: az átvezetésnek nincs párja`, tetelId: t.id, szamlaId: t.szamlaId, datum: t.datum });
    }
  }
  for (const [parosId, lista] of parok) {
    const atv = lista.filter(atvezetes);
    if (atv.length === 0) continue;
    const ki = atv.find((t) => t.irany === "KIADAS");
    const be2 = atv.find((t) => t.irany === "BEVETEL");
    if (atv.length !== 2 || !ki || !be2) {
      const t = atv[0];
      hibak.push({ szint: "hiba", kod: "ATVEZETES_HIANYOS", uzenet: `${t.datum}: a(z) ${szamlaNev.get(t.szamlaId)} számlát érintő átvezetés egyik oldala hiányzik – ${parosId.slice(0, 6)}`, tetelId: t.id, szamlaId: t.szamlaId, datum: t.datum });
      continue;
    }
    if (ki.bani !== be2.bani) {
      hibak.push({
        szint: "hiba",
        kod: "ATVEZETES_OSSZEG",
        uzenet: `${ki.datum}: átvezetés ${szamlaNev.get(ki.szamlaId)} → ${szamlaNev.get(be2.szamlaId)}: a kiadás ${lej(ki.bani)} lej, a bevétel ${lej(be2.bani)} lej`,
        tetelId: ki.id,
        szamlaId: ki.szamlaId,
        datum: ki.datum,
      });
    }
    if (ki.partnerSzamlaId !== be2.szamlaId || be2.partnerSzamlaId !== ki.szamlaId) {
      hibak.push({ szint: "hiba", kod: "ATVEZETES_SZAMLA", uzenet: `${ki.datum}: az átvezetés két oldala nem ugyanazt a két számlát érinti`, tetelId: ki.id, szamlaId: ki.szamlaId, datum: ki.datum });
    }
  }

  // 3) negatív egyenleg és kasszaplafon naponként
  for (const sz of be.szamlak) {
    const napok = [...new Set(be.tetelek.filter((t) => t.szamlaId === sz.id).map((t) => t.datum))].sort();
    let futo = be.kezdo[sz.id] ?? 0;
    const tetelNap = new Map<string, Tetel[]>();
    for (const t of be.tetelek) if (t.szamlaId === sz.id) tetelNap.set(t.datum, [...(tetelNap.get(t.datum) ?? []), t]);
    let negJelezve = false;
    for (const nap of napok) {
      for (const t of tetelNap.get(nap)!.sort((a, b) => a.sor - b.sor)) {
        futo += elojeles(t);
        if (futo < 0 && !negJelezve) {
          hibak.push({
            szint: "hiba",
            kod: "NEGATIV_EGYENLEG",
            uzenet: `${nap}: a(z) ${szamlaNev.get(sz.id)} egyenlege negatív lett (${lej(futo)} lej)${sz.tipus === "KASSZA" ? " – a kasszából csak annyit lehet kifizetni, amennyi benne van" : ""}`,
            tetelId: t.id,
            szamlaId: sz.id,
            datum: nap,
          });
          negJelezve = true;
        }
      }
      if (futo >= 0) negJelezve = false;
      if (sz.tipus === "KASSZA" && futo > KASSZA_PLAFON_BANI) {
        hibak.push({
          szint: "figyelmeztetes",
          kod: "KASSZAPLAFON",
          uzenet: `${nap}: a készpénzegyenleg (${lej(futo)} lej) meghaladja az 50 000 lejes kasszaplafont – két munkanapon belül be kell fizetni a bankba`,
          szamlaId: sz.id,
          datum: nap,
        });
      }
    }
  }

  // 4) a számadási egyenleg és a tényleges pénzállomány egyezése (a kassza és a bankszámlák összege)
  const kezdo = be.kezdo;
  const sz = szamadasSzamit({
    szamlak: be.szamlak,
    kezdo,
    tetelek: be.tetelek,
    koltsegvetes: {},
    kezi: {},
    tol: `${be.ev}-01-01`,
    ig: `${be.ev}-12-31`,
  });
  if (sz.egyenlegKulonbseg !== 0) {
    hibak.push({
      szint: "hiba",
      kod: "SZAMADAS_EGYENLEG",
      uzenet: `A számadási egyenleg ${lej(Math.abs(sz.egyenlegKulonbseg))} lejjel ${sz.egyenlegKulonbseg > 0 ? "nagyobb" : "kisebb"}, mint a kassza és a bankszámlák együttes egyenlege (valamelyik tételnek hiányzik a költségvetési tétele)`,
    });
  }

  return hibak;
}
