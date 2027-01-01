/** A háztartások listájának kliensoldali szűrői és rendezései (a már betöltött listán, azonnal). Tiszta függvények, kézzel is tesztelhetők. */

export const HONAPOK = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];

export interface SzuroBeallitas {
  /** csak a kiskorú (18 év alatti) személyek / csak a 18 éves és idősebbek */
  kisk: "" | "van" | "nincs";
  /** csak a 70 éves vagy idősebb személyek */
  idos: "" | "van";
  /** a személy családi állapota */
  csall: string;
  /** a személy vallása (pontos egyezés) */
  vallas: string;
  /** csak azok a személyek, akiknek hiányzik a születési dátuma */
  hiany: "" | "van";
  /** csak a vegyes / csak az egyező vallású családok (a háztartás szintű besorolás szerint) */
  csv: "" | "VEGYES" | "EGYEZO";
  neme: "" | "FERFI" | "NO";
  /** utca (háztartás szintű), az `utcaKulcs` alakjában */
  utca: string;
  /** a személy idei járulékának állása; a "nem" minden még rendezetlent jelent */
  jarulek: "" | JarulekAllapot;
  konf: "" | "igen" | "nem";
  /** élő tisztség(ek), vesszővel (pl. "PRESBITER,POTPRESBITER") */
  tiszt: string;
  /** születési hónap, "01"–"12" */
  honap: string;
}

export type JarulekAllapot = "rendben" | "nem" | "kedvezmeny" | "reszben" | "tartozas";

export const URES_SZURO: SzuroBeallitas = { kisk: "", idos: "", csall: "", vallas: "", hiany: "", csv: "", neme: "", utca: "", jarulek: "", konf: "", tiszt: "", honap: "" };

export interface SzuroTag {
  vezeteknev: string;
  keresztnev: string;
  szuletesiDatum: string | null;
  elhunyt: boolean;
  csaladiAllapot?: string | null;
  vallas?: string | null;
  nem?: string;
  confirmation?: unknown;
  positions?: { tisztseg: string }[];
}
export interface SzuroHaztartas<T extends SzuroTag = SzuroTag> {
  nev: string | null;
  vallasTipus: string;
  address: { telepules: string; utca: string; hazszam: string };
  tagok: T[];
}

export const utcaKulcs = (a: { telepules: string; utca: string }) => `${a.telepules}|${a.utca}`;

/** Egy SZEMÉLY megfelel-e a (személy szintű) szűrőknek. */
export function szemelyMegfelel<T extends SzuroTag>(t: T, s: SzuroBeallitas, kor: (t: T) => number | null, jarulek: (t: T) => JarulekAllapot | null): boolean {
  const k = kor(t);
  if (s.kisk === "van" && !(k !== null && k < 18)) return false;
  if (s.kisk === "nincs" && !(k !== null && k >= 18)) return false;
  if (s.idos === "van" && !(k !== null && k >= 70)) return false;
  if (s.csall && t.csaladiAllapot !== s.csall) return false;
  if (s.vallas && (t.vallas ?? "").trim().toLowerCase() !== s.vallas.trim().toLowerCase()) return false;
  if (s.hiany === "van" && t.szuletesiDatum) return false;
  if (s.neme && t.nem !== s.neme) return false;
  if (s.jarulek === "nem") {
    const j = jarulek(t);
    if (j === null || j === "rendben") return false;
  } else if (s.jarulek && jarulek(t) !== s.jarulek) return false;
  if (s.konf && Boolean(t.confirmation) !== (s.konf === "igen")) return false;
  if (s.tiszt && !t.positions?.some((p) => s.tiszt.split(",").includes(p.tisztseg))) return false;
  if (s.honap && t.szuletesiDatum?.slice(5, 7) !== s.honap) return false;
  return true;
}

export const aktivSzemelySzuro = (s: SzuroBeallitas) => !!(s.kisk || s.idos || s.csall || s.vallas || s.hiany || s.neme || s.jarulek || s.konf || s.tiszt || s.honap);

function cimSorrend<T extends SzuroTag>(a: SzuroHaztartas<T>, b: SzuroHaztartas<T>): number {
  const u = a.address.utca.localeCompare(b.address.utca, "hu");
  if (u !== 0) return u;
  const x = parseInt(a.address.hazszam, 10);
  const y = parseInt(b.address.hazszam, 10);
  if (!Number.isNaN(x) && !Number.isNaN(y) && x !== y) return x - y;
  return a.address.hazszam.localeCompare(b.address.hazszam, "hu");
}

/** A szűrők alkalmazása; a sorrend a cím szerinti (a személyek rendezése a táblázat dolga). */
export function szur<T extends SzuroTag, H extends SzuroHaztartas<T>>(lista: H[], s: SzuroBeallitas, kor: (t: T) => number | null, jarulek: (t: T) => JarulekAllapot | null): H[] {
  // Személy szintű szűrés: a háztartásnál csak a megfelelő SZEMÉLYEK maradnak; akinek senkije sem felel meg, kimarad.
  const csaladSzurt = lista.filter((h) => (!s.csv || h.vallasTipus === s.csv) && (!s.utca || utcaKulcs(h.address) === s.utca));
  const szurt: H[] = aktivSzemelySzuro(s)
    ? csaladSzurt.map((h) => ({ ...h, tagok: h.tagok.filter((t) => !t.elhunyt && szemelyMegfelel(t, s, kor, jarulek)) })).filter((h) => h.tagok.length > 0)
    : csaladSzurt;
  return [...szurt].sort(cimSorrend);
}
