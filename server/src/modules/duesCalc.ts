import { prisma } from "../lib/prisma.js";
import { ageAtPrevYearEnd } from "../lib/age.js";

/**
 * EGYHÁZFENNTARTÓI JÁRULÉK - ÉVENKÉNTI SZÁMÍTÁS
 * ================================================
 * Ez a modul számolja ki, hogy egy adott személynek mennyi egyházfenntartót kellett/kell
 * fizetnie egy adott évben, és hogy ez hogyan viszonyul a ténylegesen befizetett összeghez.
 *
 * Alapelvek, amikre minden számítás épül:
 *
 * 1. MINDEN ÉV A SAJÁT (AKKOR ÉRVÉNYES) DÍJSZABÁSÁVAL SZÁMOLÓDIK.
 *    A `ChurchDuesConfig` sorok "generációkba" (korsáv-készletekbe) rendeződnek az
 *    `ervenyesEttolEv` mező alapján. Egy adott évre mindig a legfrissebb olyan generáció
 *    számít, amelynek ervenyesEttolEv értéke még nem későbbi annál az évnél. Enélkül egy
 *    díjemelés visszamenőleg is a régebbi éveket terhelné (pl. ha 2026-tól emelkedik a díj,
 *    egy 2025-re már teljes egészében befizető személy tévesen tartozónak tűnne).
 *
 * 2. HA EGY ÉVRE NINCS ISMERT DÍJSZABÁS, AZT ŐSZINTÉN "NEM ISMERT"-KÉNT KEZELJÜK - nem
 *    becsüljük meg egy másik év díjszabásából, és nem tekintjük automatikusan mentesnek
 *    vagy fizetendőnek sem. A `DuesResult.ismertDijszabas` mező jelzi ezt kifelé.
 *
 * 3. A KOR MINDEN ÉVRE (a múltbeli, a folyó és a jövőbeli évekre is, az akkor érvényes díjszabással) AZ ADOTT ÉVET MEGELŐZŐ ÉV DECEMBER 31-ÉN SZÁMÍT: a kedvezmény (vagy mentesség) csak attól az évtől jár, amelyet megelőző
 *    december 31-ig a személy már betöltötte a kedvezményes kort. Aki az évben (akár január 1-jén) tölti be, arra az évre még
 *    nem kedvezményezett - a következő évtől az. Így a "ma látott" díj mindig
 *    megegyezik azzal, amit egy később lezajló elszámolás adna.
 *
 * 4. ÁTFEDŐ KORSÁVOK ESETÉN A KEDVEZŐBB (ALACSONYABB ÖSSZEGŰ) SÁV ÉRVÉNYES.
 *    Ha pl. egy "0-21" és egy "21-75" sáv is létezik ugyanabban a generációban, a 21 éves
 *    személy mindkettőbe beleesik - ilyenkor sosem fizethet a magasabb összeget.
 *
 * 5. A "KORÁBBI (NYITÓ) TARTOZÁS" (Person.nyitoTartozas) egy, a rendszer bevezetése előttről
 *    áthozott, évhez nem köthető hátralék (pl. papír-nyilvántartásból). Ez teljesen független
 *    az évenkénti számítástól, sosem szabad összekeverni vele.
 *
 * 6. GYÜLEKEZETI HÁTRALÉK-SZABÁLY (Gyulekezet.hatralekAktualisDijon): ahol be van kapcsolva, minden elmaradt év a
 *    FOLYÓ évi díjjal számít (a jogosultságot is a folyó évi korsávok döntik el), legfeljebb `hatralekMaxEv` évre
 *    visszamenőleg, a személy `hatralekKezdete` évétől (ennek híján a rögzítése évétől). Egy már befizetett év akkor
 *    rendezett, ha a befizetés elérte a befizetés évében érvényes díjat - későbbi díjemelés nem nyitja meg újra.
 *
 * 7. ÉVENKÉNTI STÁTUSZ (DuesEvStatusz): MENTES vagy RENDEZVE évre nincs sem esedékesség, sem tartozás.
 */

export interface DuesBand {
  korhatarTol: number;
  korhatarIg: number;
  osszeg: unknown; // Prisma Decimal
}

export interface DuesResult {
  /** Volt-e egyáltalán rögzített díjszabás erre az évre ennél a gyülekezetnél. */
  ismertDijszabas: boolean;
  /** null, ha a díjszabás nem ismert erre az évre. */
  esedekesOsszeg: number | null;
  mentes: boolean;
  kedvezmenyes: boolean;
  korsav: { korhatarTol: number; korhatarIg: number } | null;
  /** Erre az évre egyénileg felmentve (DuesEvStatusz MENTES), nem a korsáv miatt mentes. */
  felmentve?: boolean;
}

const UNKNOWN_DUES: DuesResult = {
  ismertDijszabas: false,
  esedekesOsszeg: null,
  mentes: false,
  kedvezmenyes: false,
  korsav: null,
};

// ---------- Korsáv-készlet lekérdezése ----------

/**
 * Egy gyülekezet adott évben ténylegesen érvényes korsáv-készlete: a legfrissebb generáció
 * (legnagyobb ervenyesEttolEv), amely még nem későbbi, mint a kérdéses év. Üres tömb, ha
 * erre az évre (vagy korábbra) még sosem lett díjszabás rögzítve.
 */
export async function getDuesBandsForYear(gyulekezetId: string, year: number): Promise<DuesBand[]> {
  const all = await prisma.churchDuesConfig.findMany({
    where: { gyulekezetId, ervenyesEttolEv: { lte: year } },
    orderBy: { ervenyesEttolEv: "desc" },
  });
  if (all.length === 0) return [];
  const latestGeneration = all[0].ervenyesEttolEv;
  return all.filter((c) => c.ervenyesEttolEv === latestGeneration);
}

/** Hány évre visszamenőleg (a folyó évvel együtt: évek száma = ennyi + 1) számítjuk a személy-/háztartásnézet tartozását. */
export const TARTOZAS_VISSZAMENO_EVEK = 2;

export interface HatralekSzabaly {
  aktualisDijon: boolean;
  /** Legfeljebb ennyi év (a folyó évvel együtt) - csak `aktualisDijon` esetén. */
  maxEv: number;
}

export interface DuesContext {
  /** Egy adott évben érvényes korsáv-készlet (a legfrissebb, az évnél nem későbbi generáció). */
  bandsFor: (year: number) => DuesBand[];
  szabaly: HatralekSzabaly;
}

export const ALAP_SZABALY: HatralekSzabaly = { aktualisDijon: false, maxEv: 10 };

/** Korsáv-lekérdező egy gyülekezet összes (nem törölt) díjszabás-sorából. */
export function bandsLookup(configs: (DuesBand & { ervenyesEttolEv: number })[]): (year: number) => DuesBand[] {
  return (year) => {
    const ervenyes = configs.filter((c) => c.ervenyesEttolEv <= year);
    if (ervenyes.length === 0) return [];
    const generacio = Math.max(...ervenyes.map((c) => c.ervenyesEttolEv));
    return ervenyes.filter((c) => c.ervenyesEttolEv === generacio);
  };
}

/** Egy gyülekezet díjszámításához szükséges minden: korsávok és hátralék-szabály. */
export async function loadDuesContext(gyulekezetId: string): Promise<DuesContext> {
  const [configs, gy] = await Promise.all([
    prisma.churchDuesConfig.findMany({ where: { gyulekezetId } }),
    prisma.gyulekezet.findUnique({ where: { id: gyulekezetId }, select: { hatralekAktualisDijon: true, hatralekMaxEv: true } }),
  ]);
  return {
    bandsFor: bandsLookup(configs),
    szabaly: gy ? { aktualisDijon: gy.hatralekAktualisDijon, maxEv: gy.hatralekMaxEv } : ALAP_SZABALY,
  };
}

/** A tartozás-számítás első éve egy adott szabály mellett. */
export function tartozasElsoEv(szabaly: HatralekSzabaly, currentYear = new Date().getFullYear()): number {
  return currentYear - (szabaly.aktualisDijon ? Math.max(1, szabaly.maxEv) - 1 : TARTOZAS_VISSZAMENO_EVEK);
}

/** A díjszámításhoz szükséges személy-adatok. */
export interface DijSzemely {
  szuletesiDatum: Date | null;
  hatralekKezdete?: number | null;
  createdAt?: Date | null;
  duesPayments: { ev: number; osszeg?: unknown; fizetesDatuma?: Date | null }[];
  duesEvStatuszok?: { ev: number; tipus: string }[];
}

/** A fenti adatok Prisma-lekérdezése (minden tartozás-számító útvonal ezt használja). */
export const DIJ_SZEMELY_SELECT = {
  szuletesiDatum: true,
  hatralekKezdete: true,
  createdAt: true,
  duesPayments: { where: { deletedAt: null }, select: { ev: true, osszeg: true, fizetesDatuma: true } },
  duesEvStatuszok: { select: { ev: true, tipus: true } },
} as const;

export interface EvAllapot {
  allapot: "nem_esedekes" | "rendezett" | "hianyzik";
  esedekesOsszeg: number;
  fizetve: number;
  hianyzo: number;
  becsult: boolean;
}

const kerek = (n: number) => Math.round(n * 100) / 100;

/**
 * Egy személy egy évének állapota - EGYETLEN közös forrás a tartozók listájának, a háztartás-/személynézetnek,
 * a befizetés-rögzítőnek, a választói névjegyzéknek és a jelentéseknek.
 */
export function evAllapot(person: DijSzemely, ev: number, ctx: DuesContext, currentYear = new Date().getFullYear()): EvAllapot {
  const fizetesek = person.duesPayments.filter((p) => p.ev === ev);
  const fizetve = kerek(fizetesek.reduce((sum, p) => sum + Number(p.osszeg ?? 0), 0));
  const nincs: EvAllapot = { allapot: "nem_esedekes", esedekesOsszeg: 0, fizetve, hianyzo: 0, becsult: false };
  const statusz = person.duesEvStatuszok?.find((s) => s.ev === ev);
  if (statusz) return statusz.tipus === "MENTES" ? nincs : { ...nincs, allapot: "rendezett" };

  const folyoDijon = ctx.szabaly.aktualisDijon && ev <= currentYear;
  const { dues, becsult } = resolveDuesForYearOrEstimate(person.szuletesiDatum, ev, ctx.bandsFor(folyoDijon ? currentYear : ev));
  if (!dues.ismertDijszabas || !dues.esedekesOsszeg || dues.esedekesOsszeg <= 0) return nincs;

  let esedekes = dues.esedekesOsszeg;
  if (folyoDijon) {
    const kezdet = person.hatralekKezdete ?? person.createdAt?.getFullYear() ?? currentYear;
    // befizetést az ablakon kívüli évre is elfogadunk, de hátralékot ott nem számolunk
    if (ev < tartozasElsoEv(ctx.szabaly, currentYear) || (ev < kezdet && ev < currentYear)) return nincs;
    const folyo = resolveDuesForYearOrEstimate(person.szuletesiDatum, currentYear, ctx.bandsFor(currentYear)).dues.esedekesOsszeg;
    if (folyo && folyo > 0) esedekes = folyo;
    if (fizetve > 0.01) {
      // a befizetés évében érvényes díj elérése lezárja az évet
      const befizetesEve = Math.max(ev, ...fizetesek.map((p) => p.fizetesDatuma?.getFullYear() ?? ev));
      const akkori = resolveDuesForYearOrEstimate(person.szuletesiDatum, befizetesEve, ctx.bandsFor(befizetesEve)).dues.esedekesOsszeg;
      if (fizetve + 0.01 >= (akkori && akkori > 0 ? akkori : esedekes)) return { allapot: "rendezett", esedekesOsszeg: esedekes, fizetve, hianyzo: 0, becsult };
    }
  }
  const hianyzo = kerek(esedekes - fizetve);
  return hianyzo > 0.01
    ? { allapot: "hianyzik", esedekesOsszeg: esedekes, fizetve, hianyzo, becsult }
    : { allapot: "rendezett", esedekesOsszeg: esedekes, fizetve, hianyzo: 0, becsult };
}

/** A gyülekezet ma (a folyó évben) érvényes korsáv-készlete. */
export function getCurrentDuesBands(gyulekezetId: string): Promise<DuesBand[]> {
  return getDuesBandsForYear(gyulekezetId, new Date().getFullYear());
}

// ---------- Egy korra/évre vonatkozó díj kiszámítása ----------

/**
 * Egy adott életkorra eső díj egy már betöltött korsáv-készletből.
 * `bands` üres tömbje "nincs ismert díjszabás"-t jelent (ismertDijszabas: false).
 * Ha a kor egyetlen sávba sem esik bele (pl. a beállított sávok nem fedik le a teljes
 * skálát), az mentességnek számít - a lelkész által megadott sávok hézagja tudatos döntés.
 */
export function resolveDuesForAge(age: number, bands: DuesBand[]): DuesResult {
  if (bands.length === 0) return UNKNOWN_DUES;

  const matches = bands.filter((b) => age >= b.korhatarTol && age <= b.korhatarIg);
  if (matches.length === 0) {
    return { ismertDijszabas: true, esedekesOsszeg: 0, mentes: true, kedvezmenyes: false, korsav: null };
  }

  const cheapest = matches.reduce((best, b) => (Number(b.osszeg) < Number(best.osszeg) ? b : best));
  const osszeg = Number(cheapest.osszeg);
  const maxOsszeg = bands.reduce((max, b) => Math.max(max, Number(b.osszeg)), 0);

  return {
    ismertDijszabas: true,
    esedekesOsszeg: osszeg,
    mentes: osszeg === 0,
    kedvezmenyes: osszeg > 0 && osszeg < maxOsszeg,
    korsav: { korhatarTol: cheapest.korhatarTol, korhatarIg: cheapest.korhatarIg },
  };
}

/** Egy személy díja egy adott évre, a személy előző év december 31-i életkora alapján: aki az előző év végéig még nem töltötte be a kedvezményes kort (pl. a 70-et), az a teljes díjat fizeti. Minden évre ugyanígy, a jövőbeli évekre is. */
export function resolveDuesForYear(szuletesiDatum: Date | null, year: number, bands: DuesBand[]): DuesResult {
  if (!szuletesiDatum) return UNKNOWN_DUES;
  return resolveDuesForAge(ageAtPrevYearEnd(szuletesiDatum, year), bands);
}

/**
 * Ugyanaz, mint `resolveDuesForYear`, de ha a születési dátum nem ismert (pl. egy régi,
 * papíralapú nyilvántartásból átvett taglistánál, ahol soha nem volt rögzítve), a pontos
 * korsáv helyett a sztenderd (legmagasabb) összeget vesszük irányadónak - hogy a hiányzó
 * születési dátum SOHA ne jelentse azt, hogy valaki elvileg sosem tűnhet fel tartozóként.
 * A `becsult: true` jelzi, hogy ez nem a tényleges korsáv szerinti, hanem egy becsült összeg -
 * a felületnek ezt mindig jeleznie kell, hogy a lelkész tudja: érdemes pótolni a születési
 * dátumot a pontos számításhoz.
 */
export function resolveDuesForYearOrEstimate(
  szuletesiDatum: Date | null,
  year: number,
  bands: DuesBand[]
): { dues: DuesResult; becsult: boolean } {
  if (szuletesiDatum) {
    return { dues: resolveDuesForYear(szuletesiDatum, year, bands), becsult: false };
  }
  const standard = bands.reduce((max, b) => Math.max(max, Number(b.osszeg)), 0);
  if (standard <= 0) return { dues: UNKNOWN_DUES, becsult: false };
  return {
    dues: { ismertDijszabas: true, esedekesOsszeg: standard, mentes: false, kedvezmenyes: false, korsav: null },
    becsult: true,
  };
}

// ---------- Díj-besorolás és statisztika (EGYETLEN közös forrás) ----------

export interface DijBesorolas {
  /** Életkor az adott évet megelőző év december 31-én (null, ha nincs születési dátum). */
  kor: number | null;
  dues: DuesResult;
  becsult: boolean;
}

/**
 * Egy személy díj-besorolása egy évre. A befizetések/tartozások ÉS a statisztikák (mentes / kedvezményes / fizetendő létszám,
 * esedékes összeg, kor szerinti megoszlás) mind ebből számolnak, hogy a számok sosem térhessenek el egymástól.
 */
export function szemelyDijBesorolas(szuletesiDatum: Date | null, ev: number, bands: DuesBand[]): DijBesorolas {
  const { dues, becsult } = resolveDuesForYearOrEstimate(szuletesiDatum, ev, bands);
  return { kor: szuletesiDatum ? ageAtPrevYearEnd(szuletesiDatum, ev) : null, dues, becsult };
}

export interface DijStatisztika {
  /** Mentes személyek (ismert díjszabásnál). */
  mentes: number;
  /** Fizetendő személyek (nem mentesek) összesen, a kedvezményesekkel együtt. */
  fizetendo: number;
  /** Ebből a kedvezményes díjat fizetők. */
  kedvezmenyes: number;
  /** A fizetendő személyek összes esedékes díja (lej). */
  esedekesOsszeg: number;
}

/** Egy besorolás kategóriája: "mentes", "kedvezmenyes", "teljes" - vagy null, ha nincs ismert díjszabás / nincs esedékes összeg. */
export function dijKategoria(b: DijBesorolas): "mentes" | "kedvezmenyes" | "teljes" | null {
  if (!b.dues.ismertDijszabas) return null; // erre az évre nincs (visszamenőleg) ismert vagy becsülhető díjszabás
  if (b.dues.mentes) return "mentes";
  if (!b.dues.esedekesOsszeg || b.dues.esedekesOsszeg <= 0) return null;
  return b.dues.kedvezmenyes ? "kedvezmenyes" : "teljes";
}

export function dijStatisztika(besorolasok: DijBesorolas[]): DijStatisztika {
  const st: DijStatisztika = { mentes: 0, fizetendo: 0, kedvezmenyes: 0, esedekesOsszeg: 0 };
  for (const b of besorolasok) {
    const k = dijKategoria(b);
    if (k === "mentes") st.mentes++;
    else if (k) {
      st.fizetendo++;
      st.esedekesOsszeg += b.dues.esedekesOsszeg ?? 0;
      if (k === "kedvezmenyes") st.kedvezmenyes++;
    }
  }
  return st;
}

// ---------- Egy tag teljes "díj-infója" egyben (háztartás/személy nézetekhez) ----------

export interface MemberDuesInfo {
  egyhazfenntarto: DuesResult;
  egyhazfenntartoBecsult: boolean;
  /** Igaz, ha az idei díj TELJES egészében ki van fizetve (ismert esedékes összegnél); ismeretlen/mentes esetben ha van idei befizetés. */
  fizetveIdenre: boolean;
  /** Az idén eddig befizetett egyházfenntartó összesen (a részfizetések összeadva). */
  idenFizetett: number;
  /** Igaz, ha idén már fizetett, de még nem a teljes esedékes összeget. */
  reszbenFizetett: boolean;
  /** Az idei hátralék (esedékes - befizetett), ha van esedékes összeg; egyébként 0. */
  idenHianyzo: number;
  tobbEveElmaradt: boolean;
  /** A nyitó (korábbi) tartozás + a tavalyi és a folyó évből hiányzó összeg lejben - ugyanaz a szám,
   * amit a Pénzügyek / Tartozók lista alapértelmezett (tavalyi-idei) időszaka mutat. */
  tartozasOsszeg: number;
  /** A tartozás évenkénti bontása (csak a ténylegesen hiányzó évek, növekvő sorrendben). A nyitó tartozás ebben nincs benne. */
  tartozasEvek: { ev: number; hianyzo: number; becsult: boolean }[];
}

/**
 * Egyben számolja ki egy tag megjelenítéshez szükséges összes díj-infóját: a folyó évi
 * esedékes összeget, hogy fizetett-e már idén, és hogy több éve elmaradt-e.
 */
export function computeMemberDuesInfo(
  person: DijSzemely & {
    elhunyt: boolean;
    /** Kiköltözött tag: nincs esedékes díja és tartozása (mint az elhunytnak). */
    elkoltozott?: boolean;
    nyitoTartozas: unknown;
  },
  ctx: DuesContext
): MemberDuesInfo {
  const currentYear = new Date().getFullYear();
  const idenStatusz = person.duesEvStatuszok?.find((s) => s.ev === currentYear)?.tipus;
  const alap = resolveDuesForYearOrEstimate(person.szuletesiDatum, currentYear, ctx.bandsFor(currentYear));
  const egyhazfenntartoBecsult = alap.becsult;
  const egyhazfenntarto: DuesResult =
    idenStatusz === "MENTES" ? { ismertDijszabas: true, esedekesOsszeg: 0, mentes: true, kedvezmenyes: false, korsav: null, felmentve: true } : alap.dues;

  const idenFizetett = kerek(person.duesPayments.filter((p) => p.ev === currentYear).reduce((sum, p) => sum + Number(p.osszeg ?? 0), 0));
  const idenEsedekes = egyhazfenntarto.esedekesOsszeg ?? 0;
  const idenRendezett = idenStatusz === "RENDEZVE";
  const idenHianyzo = idenEsedekes > 0 && !idenRendezett ? Math.max(0, kerek(idenEsedekes - idenFizetett)) : 0;
  const reszbenFizetett = idenEsedekes > 0 && idenFizetett > 0.01 && idenHianyzo > 0.01;
  // Csak akkor "fizetve", ha tényleg a teljes összeg befizetésre került; ha nincs ismert esedékes összeg, bármely idei befizetés számít.
  const fizetveIdenre = idenRendezett || (idenEsedekes > 0 ? idenHianyzo <= 0.01 && idenFizetett > 0.01 : idenFizetett > 0.01);

  const tartozasEvek: MemberDuesInfo["tartozasEvek"] = [];
  const inactive = person.elhunyt || !!person.elkoltozott;
  if (!inactive) {
    for (let ev = tartozasElsoEv(ctx.szabaly, currentYear); ev <= currentYear; ev++) {
      const a = evAllapot(person, ev, ctx, currentYear);
      if (a.allapot === "hianyzik") tartozasEvek.push({ ev, hianyzo: a.hianyzo, becsult: a.becsult });
    }
  }

  // Egy korábbi (nem folyó) évre hiányzó összeg vagy a rendszer előtti (nyitó) tartozás számít "elmaradásnak".
  const tobbEveElmaradt = !inactive && (Number(person.nyitoTartozas) > 0.01 || tartozasEvek.some((e) => e.ev < currentYear));

  const tartozasOsszeg = inactive
    ? 0
    : kerek(Number(person.nyitoTartozas) + tartozasEvek.reduce((sum, e) => sum + e.hianyzo, 0));

  return {
    egyhazfenntarto,
    egyhazfenntartoBecsult,
    fizetveIdenre,
    idenFizetett,
    reszbenFizetett,
    idenHianyzo,
    tobbEveElmaradt,
    tartozasOsszeg,
    tartozasEvek,
  };
}
