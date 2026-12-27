import type { KilepesFajta } from "./kilepes";
export type SzerepKor = "ADMIN" | "PUSPOK" | "ESPERES" | "LELKESZ" | "DELEGALT";

export interface UserRoleEntry {
  id: string;
  szerepKor: SzerepKor;
  gyulekezetId: string | null;
  egyhazmegyeId: string | null;
  keruletId: string | null;
}

export interface CurrentUser {
  id: string;
  nev: string;
  email: string;
  roles: UserRoleEntry[];
  paymentValidUntil: string | null;
  /** "Lelkészértekezleti elnök" rang: szerkesztheti a lelkészek továbbképzéseit. */
  lelkeszertekezletiElnok?: boolean;
  /** Csak olvasó (teszt) fiók: semmit nem módosíthat. */
  csakOlvaso?: boolean;
}

export function isAdmin(user: CurrentUser | null): boolean {
  return !!user?.roles.some((r) => r.szerepKor === "ADMIN");
}

/** Napok száma a fizetési határidőig (negatív, ha már lejárt) - null, ha nincs beállítva határidő
 * vagy a felhasználó admin (rá sosem vonatkozik a korlátozás). */
export function paymentDaysLeft(user: CurrentUser | null): number | null {
  if (!user || isAdmin(user) || !user.paymentValidUntil) return null;
  const ms = new Date(user.paymentValidUntil).getTime() - Date.now();
  return Math.ceil(ms / (24 * 60 * 60 * 1000));
}

/**
 * "Csak statisztika" fiók (püspök, mellette más szerepkör nélkül) - ugyanaz a szabály, mint a
 * szerveren (server/src/auth/scope.ts isStatsOnly): csak összesített statisztikát lát, semmit
 * nem módosíthat, személyes adatokhoz nem fér hozzá.
 */
export function isStatsOnly(user: CurrentUser | null): boolean {
  if (!user) return false;
  const kinds = new Set(user.roles.map((r) => r.szerepKor));
  return kinds.has("PUSPOK") && !kinds.has("ADMIN") && !kinds.has("ESPERES") && !kinds.has("LELKESZ") && !kinds.has("DELEGALT");
}

/** A lelkészek továbbképzéseit rögzítheti/módosíthatja: a rendszergazda és a lelkészértekezleti elnök. */
export function canManageTovabbkepzes(user: CurrentUser | null): boolean {
  return isAdmin(user) || !!user?.lelkeszertekezletiElnok;
}

/** Van LELKESZ szerepköre (a saját továbbképzéseit láthatja). */
export function isLelkesz(user: CurrentUser | null): boolean {
  return !!user?.roles.some((r) => r.szerepKor === "LELKESZ");
}

export function ownGyulekezetIds(user: CurrentUser | null): string[] {
  if (!user) return [];
  return user.roles
    .filter((r) => (r.szerepKor === "LELKESZ" || r.szerepKor === "DELEGALT") && r.gyulekezetId)
    .map((r) => r.gyulekezetId as string);
}

export function pendingLelkeszRole(user: CurrentUser | null): UserRoleEntry | undefined {
  return user?.roles.find((r) => r.szerepKor === "LELKESZ" && !r.gyulekezetId);
}

/**
 * Ugyanaz a szabály, mint a szerveren (ld. server/src/auth/scope.ts canEditGyulekezet): esperes/
 * püspök szerepkör önmagában csak LÁTHATÓVÁ teszi a hozzá tartozó gyülekezeteket (statisztika,
 * áttekintés), szerkesztési jogot NEM ad - ahhoz LELKESZ/DELEGALT szerepkör kell ugyanarra a
 * gyülekezetre. Ez a UI-oldali tükörképe: ne jelenjenek meg szerkesztő gombok/űrlapok olyan
 * gyülekezetnél, amit a felhasználó csak esperesként/püspökként lát, ne a sajátjaként.
 */
export function canEditGyulekezet(user: CurrentUser | null, gyulekezetId: string | null | undefined): boolean {
  if (!gyulekezetId) return false;
  if (isAdmin(user)) return true;
  return ownGyulekezetIds(user).includes(gyulekezetId);
}

export interface PersonListItem {
  id: string;
  vezeteknev: string;
  leanykoriNev?: string | null;
  keresztnev: string;
  nem: "FERFI" | "NO";
  szuletesiDatum: string | null;
  elhunyt: boolean;
  gyulekezetId: string;
}

export interface FamilyPersonRef {
  id: string;
  vezeteknev: string;
  leanykoriNev?: string | null;
  keresztnev: string;
  nem?: "FERFI" | "NO";
  szuletesiDatum?: string | null;
  elhunyt?: boolean;
  elhunytDatuma?: string | null;
}

export interface FamilyOverview {
  /** A szülő neve, ha nincs az adatbázisban (csak az az ág, amelyiknél nincs összekapcsolt szülő). */
  kulsoSzulok?: { apa: string | null; anya: string | null };
  szulok: (FamilyPersonRef & { linkId: string; foglalkozas?: string | null })[];
  /** A szülők szülei (számított); `ag`: apai vagy anyai. */
  nagyszulok: (FamilyPersonRef & { ag?: "apai" | "anyai" })[];
  gyermekek: (FamilyPersonRef & { linkId: string })[];
  /** A gyermekek gyermekei (számított); `szuloje`: melyik gyermekén keresztül. */
  unokak: (FamilyPersonRef & { szuloje?: string })[];
  hazastarsak: (FamilyPersonRef & { datuma: string | null; helye: string | null; anyakonyviSzam?: string | null; tanuk?: string | null; lelkeszNeve?: string | null; kulso: boolean; marriageId: string; vege: string | null; haztartasbol?: boolean; masVallasu?: boolean })[];
  testverek: FamilyPersonRef[];
}

export type CsaladiAllapot = "NOTLEN_HAJADON" | "HAZAS" | "OZVEGY" | "ELVALT";

/** A családi állapot megjelenített neve (a háztartásban és a személy adatlapján is ugyanez a lista). */
export const CSALADI_ALLAPOT_NEVEK: Record<CsaladiAllapot, string> = {
  NOTLEN_HAJADON: "Nőtlen / hajadon",
  HAZAS: "Házas",
  OZVEGY: "Özvegy",
  ELVALT: "Elvált",
};

export interface DuesResult {
  /** Volt-e egyáltalán rögzített díjszabás erre az évre ennél a gyülekezetnél. */
  ismertDijszabas: boolean;
  esedekesOsszeg: number | null;
  mentes: boolean;
  kedvezmenyes: boolean;
  korsav: { korhatarTol: number; korhatarIg: number } | null;
  /** Erre az évre egyénileg felmentve (nem a korsáv miatt mentes). */
  felmentve?: boolean;
}

/** A kedvezményes díjat fizetők színe (indigó-lila): elkülönül a részben fizetettek narancsától és a mentesek zöldjétől. */
export const KEDVEZMENY_FG = "#4a249c";
export const KEDVEZMENY_BG = "rgba(104, 66, 194, 0.12)";

/** Mentesség = zöld, kedvezmény = indigó, egyébként nincs kiemelés. */
export function duesColor(d: DuesResult): { bg: string; fg: string } | null {
  if (d.mentes) return { bg: "rgba(52, 199, 89, 0.16)", fg: "var(--color-success)" };
  if (d.kedvezmenyes) return { bg: KEDVEZMENY_BG, fg: KEDVEZMENY_FG };
  return null;
}

export type FizetesSzin = "baj" | "reszben" | "kedvezmeny" | "rendben";

/**
 * A befizetés színkódja, mindenhol ugyanaz: piros = nem fizetett (idén vagy korábbról), narancs = részben fizetett,
 * lila = kedvezményes és rendezett, zöld = befizetett vagy mentes. null: nincs mit fizetnie (elhunyt, nincs díja).
 */
export function memberHighlight(t: {
  egyhazfenntarto: DuesResult;
  tobbEveElmaradt: boolean;
  reszbenFizetett: boolean;
  fizetveIdenre: boolean;
  elhunyt?: boolean;
}): { szin: FizetesSzin; bg: string; fg: string; el: string } | null {
  const d = t.egyhazfenntarto;
  const szin: FizetesSzin | null = t.elhunyt
    ? null
    : t.tobbEveElmaradt
      ? "baj"
      : t.reszbenFizetett
        ? "reszben"
        : d.mentes || d.felmentve
          ? "rendben"
          : t.fizetveIdenre
            ? d.kedvezmenyes
              ? "kedvezmeny"
              : "rendben"
            : (d.esedekesOsszeg ?? 0) > 0
              ? "baj"
              : null;
  return szin && { szin, bg: `var(--fiz-${szin}-bg)`, fg: `var(--fiz-${szin}-fg)`, el: `var(--fiz-${szin}-el)` };
}

/** "Részben fizetett: 100 / 220 lej (hátralék: 120 lej)" - az idei részfizetés szövege. */
export function reszfizetesSzoveg(fizetett: number, esedekes: number | null, hianyzo: number): string {
  return `részben fizetett: ${fizetett} / ${esedekes ?? "?"} lej (hátralék: ${hianyzo} lej)`;
}

/** Egy temetés helye szövegesen - parcellázott temetőben "Temető, parcella/sírhely", parcella nélküli (üres
 * jelzésű parcella) temetőben "Temető, N. sírhely", sírhely nélkül csak a temető neve. */
export function burialHelye(b: { sirhely: { jelzes: string; parcella: { jelzes: string; cemetery: { nev: string } } } | null; cemetery?: { nev: string } | null }): {
  temeto: string;
  szoveg: string;
} {
  if (b.sirhely) {
    const temeto = b.sirhely.parcella.cemetery.nev;
    const { parcella, jelzes } = b.sirhely;
    const hely = parcella.jelzes ? `${parcella.jelzes}/${jelzes}` : /^\d+$/.test(jelzes) ? `${jelzes}. sírhely` : jelzes;
    return { temeto, szoveg: `${temeto}, ${hely}` };
  }
  const temeto = b.cemetery?.nev ?? "";
  return { temeto, szoveg: temeto };
}

export interface TartozasEv {
  ev: number;
  hianyzo: number;
  becsult: boolean;
}

/** A tartozás szöveges bontása évenként, pl. "250 lej (korábbi: 50, 2025: 100, 2026: 100)" - hogy látszódjon, MELYIK évre tartozik. */
export function tartozasSzoveg(osszeg: number, evek: TartozasEv[] | undefined): string {
  const reszek = tartozasReszek(osszeg, evek);
  return reszek.length > 0 ? `${osszeg} lej (${reszek.join(", ")})` : `${osszeg} lej`;
}

/** A tartozás évek szerinti tételei; a nyitó (korábbi) tartozás az összeg és az évek különbsége. */
export function tartozasReszek(osszeg: number, evek: TartozasEv[] | undefined): string[] {
  const lista = evek ?? [];
  const nyito = Math.round((osszeg - lista.reduce((sum, e) => sum + e.hianyzo, 0)) * 100) / 100;
  // Az egymást követő, azonos hiányú évek egy tételbe vonva ("2017–2026: 220/év")
  const szakaszok: { tol: number; ig: number; hianyzo: number }[] = [];
  for (const e of [...lista].sort((a, b) => a.ev - b.ev)) {
    const utolso = szakaszok[szakaszok.length - 1];
    if (utolso && utolso.ig === e.ev - 1 && utolso.hianyzo === e.hianyzo) utolso.ig = e.ev;
    else szakaszok.push({ tol: e.ev, ig: e.ev, hianyzo: e.hianyzo });
  }
  const evReszek = szakaszok.flatMap((sz) =>
    sz.ig - sz.tol >= 2
      ? [`${sz.tol}–${sz.ig}: ${sz.hianyzo}/év`]
      : Array.from({ length: sz.ig - sz.tol + 1 }, (_, i) => `${sz.tol + i}: ${sz.hianyzo}`)
  );
  return [...(nyito > 0.01 ? [`korábbi: ${nyito}`] : []), ...evReszek];
}

export interface PersonDetail extends PersonListItem {
  szuletesiHely: string | null;
  vallas: string | null;
  csaladiAllapot: CsaladiAllapot | null;
  megjegyzes: string | null;
  nyitoTartozas: string;
  hatralekKezdete?: number | null;
  duesEvStatuszok: { id: string; ev: number; tipus: "MENTES" | "RENDEZVE"; megjegyzes: string | null }[];
  gyulekezet?: { hatralekAktualisDijon: boolean; hatralekMaxEv: number };
  /** Kiköltözött tag: kimarad a statisztikából és a tartozók közül, a Kiköltözöttek listában szerepel. */
  elkoltozott?: boolean;
  /** A keresztelés anyakönyvi bejegyzése - az összes (papír anyakönyvi) mezővel, ld. components/AnyakonyviMezok.tsx */
  baptism: ({ datuma: string; helye: string | null; lelkeszNeve: string | null } & Record<string, unknown>) | null;
  confirmation: ({ datuma: string; helye: string | null; lelkeszNeve: string | null } & Record<string, unknown>) | null;
  foglalkozas?: string | null;
  telefon?: string | null;
  positions: { id: string; tisztseg: string; kezdete: string; mandatumVege?: string | null; vege: string | null }[];
  duesPayments: { id: string; ev: number; osszeg: string; megjegyzes: string | null; createdAt: string; updatedAt: string; nyugta?: { szam: string | null; bank: boolean; kimaradt: boolean } | null }[];
  donations: { id: string; ev: number; osszeg: string; celja: string | null; createdAt: string; updatedAt: string; nyugta?: { szam: string | null; bank: boolean; kimaradt: boolean } | null }[];
  /** A korábbi (nyitó) tartozás rögzített törlesztései. */
  nyitoBefizetesek?: { id: string; osszeg: number; datum: string; nyugta: { szam: string | null; bank: boolean; kimaradt: boolean } | null }[];
  egyhazfenntarto: DuesResult;
  /** Igaz, ha nincs rögzített születési dátum, ezért az általános (sztenderd) díjszabás szerinti összeg szerepel. */
  egyhazfenntartoBecsult: boolean;
  /** Igaz, ha az idei díj teljes egészében ki van fizetve. */
  fizetveIdenre: boolean;
  /** Az idén eddig befizetett egyházfenntartó összesen (részfizetések összeadva). */
  idenFizetett: number;
  reszbenFizetett: boolean;
  idenHianyzo: number;
  tobbEveElmaradt: boolean;
  tartozasOsszeg: number;
  tartozasEvek: TartozasEv[];
  householdMemberships: {
    id: string;
    szerep: string;
    vege: string | null;
    household: {
      id: string;
      nev: string | null;
      address: { telepules: string; utca: string; hazszam: string; emeletAjto?: string | null };
      /** Aktív tagok száma a háztartásban. */
      _count?: { members: number };
    };
  }[];
  csalad: FamilyOverview;
  elhunytDatuma: string | null;
  burial: {
    id: string;
    datuma: string | null;
    halottiAnyakonyviSzam: string | null;
    /** A halotti anyakönyv (papír) sorszáma és a halál oka. */
    sorszam?: string | null;
    halalOka?: string | null;
    sirhely: { jelzes: string; parcella: { jelzes: string; cemetery: { nev: string } } } | null;
    cemetery?: { nev: string } | null;
  } | null;
  movingHistory: {
    id: string;
    regiCim: string;
    ujCim: string;
    fajta: KilepesFajta;
    celEgyhaz: string | null;
    indoklas: string | null;
    status: "FUGGOBEN" | "ELFOGADVA" | "ELUTASITVA" | "ISMERETLEN_CELBA";
    kezdemenyezve: string;
    elbiralva: string | null;
    forrasGyulekezet: { nev: string } | null;
    celGyulekezet: { nev: string } | null;
  }[];
}

export interface Gyulekezet {
  id: string;
  nev: string;
  telepulesHu?: string | null;
  egyhazmegyeId?: string;
  egyhazmegye?: { id: string; nev: string };
  /** Hátralék-szabály: az elmaradt évek a folyó évi díjjal, legfeljebb ennyi évre. */
  hatralekAktualisDijon?: boolean;
  hatralekMaxEv?: number;
}

export interface DashboardStats {
  osszlétszám: number;
  elhunytakIdenre: number;
  /** Az idén elköltözött, átiratkozott vagy kiiratkozott (a gyülekezetből kikerült) tagok száma. */
  elkoltoztekIdenre: number;
  ferfiak: number;
  nok: number;
  konfirmaloKoruak: number;
  fiatalkoruak: number;
  presbiterek: number;
  gondnokok: number;
  noszovetseg: number;
  korEloszlas: { label: string; count: number }[];
  legutobbiAktivitas: { id: string; personId: string; nev: string; leiras: string; idopont: string }[];
}

/** A háztartásbeli szerep megjelenített neve: a családfő és a házastárs egyaránt szülő - apa vagy anya (a nem szerint), a többi gyerek / egyéb. */
export function szerepNev(szerep: string, nem?: "FERFI" | "NO" | null): string {
  if (szerep === "CSALADFO" || szerep === "HAZASTARS") return nem === "FERFI" ? "apa" : nem === "NO" ? "anya" : "szülő";
  if (szerep === "GYERMEK") return "gyerek";
  if (szerep === "EGYEB") return "egyéb";
  return szerep;
}
