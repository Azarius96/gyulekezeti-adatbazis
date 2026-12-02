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

/** A folyó és az azt megelőző TARTOZAS_VISSZAMENO_EVEK év korsáv-készlete évenként (a computeMemberDuesInfo-hoz). */
export async function loadDuesBandsByYear(gyulekezetId: string): Promise<Map<number, DuesBand[]>> {
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: TARTOZAS_VISSZAMENO_EVEK + 1 }, (_, i) => currentYear - TARTOZAS_VISSZAMENO_EVEK + i);
  const entries = await Promise.all(years.map(async (y) => [y, await getDuesBandsForYear(gyulekezetId, y)] as const));
  return new Map(entries);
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

// ---------- Több éve elmaradt-e valaki ----------

/**
 * Több éve elmaradt-e a személy az egyházfenntartóval. Igaz, ha:
 *   - van korábbi (nyitó) tartozása a rendszer bevezetése előttről, VAGY
 *   - a folyó évre is fizetendő összeggel tartozik, A TAVALYI ÉVRE IS fizetendő lett volna
 *     (ismert díjszabás szerint), ÉS a tavalyi évre egyáltalán nincs befizetése rögzítve.
 *
 * A tavalyi év ellenőrzése kulcsfontosságú: enélkül egy olyan személy, aki tavaly még a
 * mentességi korhatár alatt volt (pl. 21 éves), de idén már átlépte azt (22 éves), tévesen
 * "elmaradónak" tűnne a tavalyi évre - pedig akkor még nem is kellett fizetnie. Ugyanígy,
 * ha a tavalyi évre nincs ismert díjszabás, nem állítható biztosan, hogy tartozott - ezért
 * ilyenkor sem jelöljük elmaradónak.
 */
export function isMultiYearOverdue(params: {
  elhunyt: boolean;
  nyitoTartozas: number;
  currentDues: DuesResult;
  prevYearDues: DuesResult;
  hasPrevYearPayment: boolean;
}): boolean {
  if (params.elhunyt) return false;
  if (params.nyitoTartozas > 0.01) return true;
  if (!params.currentDues.esedekesOsszeg || params.currentDues.esedekesOsszeg <= 0) return false;
  if (!params.prevYearDues.ismertDijszabas || !params.prevYearDues.esedekesOsszeg || params.prevYearDues.esedekesOsszeg <= 0) {
    return false;
  }
  return !params.hasPrevYearPayment;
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
 * esedékes összeget, hogy fizetett-e már idén, és hogy több éve elmaradt-e. A hívónak
 * a folyó évi ÉS a tavalyi év korsáv-készletét is át kell adnia (ezek gyakran ugyanaz,
 * de díjemelés esetén eltérhetnek).
 */
export function computeMemberDuesInfo(
  person: {
    szuletesiDatum: Date | null;
    elhunyt: boolean;
    /** Kiköltözött tag: nincs esedékes díja és tartozása (mint az elhunytnak). */
    elkoltozott?: boolean;
    nyitoTartozas: unknown;
    duesPayments: { ev: number; osszeg?: unknown }[];
  },
  bandsByYear: Map<number, DuesBand[]>
): MemberDuesInfo {
  const currentYear = new Date().getFullYear();
  const { dues: egyhazfenntarto, becsult: egyhazfenntartoBecsult } = resolveDuesForYearOrEstimate(
    person.szuletesiDatum,
    currentYear,
    bandsByYear.get(currentYear) ?? []
  );
  const { dues: prevYearDues } = resolveDuesForYearOrEstimate(
    person.szuletesiDatum,
    currentYear - 1,
    bandsByYear.get(currentYear - 1) ?? []
  );
  const idenFizetett =
    Math.round(person.duesPayments.filter((p) => p.ev === currentYear).reduce((sum, p) => sum + Number(p.osszeg ?? 0), 0) * 100) / 100;
  const idenEsedekes = egyhazfenntarto.esedekesOsszeg ?? 0;
  const idenHianyzo = idenEsedekes > 0 ? Math.max(0, Math.round((idenEsedekes - idenFizetett) * 100) / 100) : 0;
  const reszbenFizetett = idenEsedekes > 0 && idenFizetett > 0.01 && idenHianyzo > 0.01;
  // Csak akkor "fizetve", ha tényleg a teljes összeg befizetésre került; ha nincs ismert esedékes összeg, bármely idei befizetés számít.
  const fizetveIdenre = idenEsedekes > 0 ? idenHianyzo <= 0.01 && idenFizetett > 0.01 : idenFizetett > 0.01;
  const hasPrevYearPayment = person.duesPayments.some((p) => p.ev === currentYear - 1);

  const tartozasEvek: MemberDuesInfo["tartozasEvek"] = [];
  const inactive = person.elhunyt || !!person.elkoltozott;
  if (!inactive) {
    for (let ev = currentYear - TARTOZAS_VISSZAMENO_EVEK; ev <= currentYear; ev++) {
      const { dues, becsult } = resolveDuesForYearOrEstimate(person.szuletesiDatum, ev, bandsByYear.get(ev) ?? []);
      if (!dues.ismertDijszabas || !dues.esedekesOsszeg || dues.esedekesOsszeg <= 0) continue;
      const paid = person.duesPayments.filter((p) => p.ev === ev).reduce((sum, p) => sum + Number(p.osszeg ?? 0), 0);
      const hianyzo = Math.round((dues.esedekesOsszeg - paid) * 100) / 100;
      if (hianyzo > 0.01) tartozasEvek.push({ ev, hianyzo, becsult });
    }
  }

  // Egy korábbi (nem folyó) évre hiányzó összeg is "elmaradás" - akkor is, ha a tavalyi évre volt valami befizetés.
  const tobbEveElmaradt =
    tartozasEvek.some((e) => e.ev < currentYear) ||
    isMultiYearOverdue({
    elhunyt: inactive,
    nyitoTartozas: Number(person.nyitoTartozas),
    currentDues: egyhazfenntarto,
    prevYearDues,
    hasPrevYearPayment,
  });

  const tartozasOsszeg = inactive
    ? 0
    : Math.round((Number(person.nyitoTartozas) + tartozasEvek.reduce((sum, e) => sum + e.hianyzo, 0)) * 100) / 100;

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
