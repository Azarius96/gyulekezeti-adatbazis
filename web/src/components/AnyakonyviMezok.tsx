import { useState, type ReactNode } from "react";
import { DateInput } from "./DateInput";
import { Csoport, type CsoportFajta } from "./Csoport";

/**
 * A papír anyakönyvek (keresztelési, konfirmációs, házassági, halotti) bejegyzéseinek mezői.
 * Egy helyen vannak definiálva, így ugyanazok a mezők jelennek meg az új személy felvételekor, a szerkesztésnél
 * és az adatlap olvasó nézetében, ugyanazokba a csoportokba rendezve.
 */
export interface MezoDef {
  kulcs: string;
  /** Teljes felirat (pl. "Apa foglalkozása"). */
  felirat: string;
  /** A csoporton belüli rövid felirat (pl. "Foglalkozása" az "Apa" keretben). */
  rovid?: string;
  /** Az azonos csoport mezői egy keretbe kerülnek; csoport nélkül teljes szélességű, önálló mező. */
  csoport?: { cim: string; fajta?: CsoportFajta };
  tipus?: "szoveg" | "datum" | "szam" | "hosszu";
  /** Régi, összevont mező: csak akkor jelenik meg, ha van benne adat, és a helyébe lépő mezők mind üresek. */
  regi?: string[];
  placeholder?: string;
}

const APA = { cim: "Apa", fajta: "apa" } as const;
const ANYA = { cim: "Anya", fajta: "anya" } as const;
const HAZASTARS = { cim: "Házastárs", fajta: "hazastars" } as const;
const BEJEGYZES = { cim: "Anyakönyvi bejegyzés" };

/** Az apa és az anya azonos felépítésű mezői. A szülők foglalkozását csak a keresztelési anyakönyv kéri. */
const szulok = ({ vallas = false, foglalkozas = false }): MezoDef[] =>
  ([[APA, "szuloApa", "Apa"], [ANYA, "szuloAnya", "Anya"]] as const).flatMap(([csoport, elotag, ki]) => [
    { kulcs: `${elotag}Nev`, felirat: `${ki} neve`, rovid: "Neve", csoport },
    ...(vallas ? [{ kulcs: `${elotag}Vallasa`, felirat: `${ki} vallása`, rovid: "Vallása", csoport }] : []),
    ...(foglalkozas ? [{ kulcs: `${elotag}Foglalkozasa`, felirat: `${ki} foglalkozása`, rovid: "Foglalkozása", csoport }] : []),
  ]);

const SZULOK_LAKHELYE: MezoDef = { kulcs: "szulokLakhelye", felirat: "Szülők lakhelye (cím)", rovid: "Lakhelyük (cím)", csoport: { cim: "Mindkét szülő" } };

/**
 * A szülők mezői az űrlapokon. Egy embernek egy apja és egy anyja van, ezért a szerkesztő egyszer kéri be őket,
 * és a keresztelési és a konfirmációs bejegyzés is innen kapja (foglalkozás és lakhely csak a keresztelésnél).
 */
export const SZULO_MEZOK: MezoDef[] = [...szulok({ vallas: true, foglalkozas: true }), SZULOK_LAKHELYE];
const SZULO_KULCSOK = new Set(SZULO_MEZOK.map((d) => d.kulcs));
/** Egy anyakönyvi bejegyzés saját mezői, a szülők nélkül. */
export const szulokNelkul = (defs: MezoDef[]) => defs.filter((d) => !SZULO_KULCSOK.has(d.kulcs));

/** A szülők közös értékei: mezőnként a keresztelési bejegyzésből, ha ott üres, a következő rekordból. */
export function szulokBol(defs: MezoDef[], ...rekordok: (Record<string, unknown> | null | undefined)[]): Ertekek {
  const sorban = rekordok.map((r) => ertekekBol(defs, r));
  return Object.fromEntries(defs.map((d) => [d.kulcs, sorban.map((e) => e[d.kulcs]).find(Boolean) ?? ""]));
}

/**
 * Egy bejegyzés mentendő értékei a közös szülő-mezőkkel. Meglévő bejegyzésnél csak a most módosított szülő-adat
 * íródik át (a rögzített anyakönyvi írásmód magától nem változik), új bejegyzés mindet megkapja.
 */
export function szulokkal(bejegyzes: Ertekek, szulokErt: Ertekek, kezdo: Ertekek, vanRekord: boolean): Ertekek {
  return { ...bejegyzes, ...Object.fromEntries(Object.entries(szulokErt).filter(([k, v]) => !vanRekord || v !== kezdo[k])) };
}

/** A szülők egyetlen blokkja a személy űrlapjain; jelez, ha dátum híján valami nem mentődne. */
export function SzuloMezok({
  ertekek,
  kezdo,
  onChange,
  keresztelesDatum,
  konfirmacioDatum,
}: {
  ertekek: Ertekek;
  kezdo: Ertekek;
  onChange: (kovetkezo: Ertekek) => void;
  keresztelesDatum: string;
  konfirmacioDatum: string;
}) {
  const modositott = SZULO_MEZOK.filter((d) => (ertekek[d.kulcs] ?? "") !== (kezdo[d.kulcs] ?? ""));
  const csakKeresztelesbe = modositott.some((d) => !KONFIRMACIO_MEZOK.some((k) => k.kulcs === d.kulcs));
  const figyelmeztetes =
    keresztelesDatum || modositott.length === 0
      ? null
      : !konfirmacioDatum
        ? "A szülők adatai a keresztelési vagy konfirmációs bejegyzéssel mentődnek: add meg valamelyik dátumát."
        : csakKeresztelesbe
          ? "A szülők foglalkozása és lakhelye a keresztelési bejegyzés része: a keresztelés dátuma nélkül nem mentődik."
          : null;
  return (
    <>
      {figyelmeztetes && (
        <p role="alert" style={{ margin: 0, color: "var(--color-accent)", fontWeight: 600 }}>
          {figyelmeztetes}
        </p>
      )}
      <MezoLista defs={SZULO_MEZOK} ertekek={ertekek} onChange={onChange} />
    </>
  );
}

const KERESZTELES = { cim: "Keresztelés" };
export const KERESZTELES_MEZOK: MezoDef[] = [
  { kulcs: "datuma", felirat: "Keresztelés ideje", rovid: "Ideje", csoport: KERESZTELES, tipus: "datum" },
  { kulcs: "helye", felirat: "Keresztelés helye", rovid: "Helye", csoport: KERESZTELES },
  { kulcs: "lelkeszNeve", felirat: "Keresztelő lelkész", csoport: KERESZTELES },
  { kulcs: "torvenyes", felirat: "Törvényes / törvénytelen", csoport: KERESZTELES },
  { kulcs: "anyakonyviSzam", felirat: "Anyakönyvi sorszám", rovid: "Sorszám", csoport: BEJEGYZES },
  { kulcs: "anyakonyviEv", felirat: "Anyakönyv éve", csoport: BEJEGYZES, tipus: "szam" },
  { kulcs: "lapszam", felirat: "Lapszám", csoport: BEJEGYZES },
  { kulcs: "allamiAnyakonyviSzam", felirat: "Állami anyakönyvi szám", csoport: BEJEGYZES },
  { kulcs: "csaladkonyviSzam", felirat: "Családkönyvi szám", csoport: BEJEGYZES },
  ...SZULO_MEZOK,
  { kulcs: "keresztszulok", felirat: "Keresztszülők (neve, lakhelye, foglalkozása)", rovid: "Nevük, lakhelyük, foglalkozásuk", csoport: { cim: "Keresztszülők" }, tipus: "hosszu" },
  { kulcs: "jegyzet", felirat: "Jegyzet", tipus: "hosszu" },
];

const KONFIRMALAS = { cim: "Konfirmálás" };
const KONFIRMALT = { cim: "A konfirmált adatai" };
export const KONFIRMACIO_MEZOK: MezoDef[] = [
  { kulcs: "datuma", felirat: "Konfirmálás ideje", rovid: "Ideje", csoport: KONFIRMALAS, tipus: "datum" },
  { kulcs: "helye", felirat: "Konfirmálás helye", rovid: "Helye", csoport: KONFIRMALAS },
  { kulcs: "lelkeszNeve", felirat: "Konfirmáló lelkész", csoport: KONFIRMALAS },
  { kulcs: "anyakonyviSzam", felirat: "Folyószám", csoport: BEJEGYZES },
  { kulcs: "lapszam", felirat: "Lapszám", csoport: BEJEGYZES },
  ...szulok({ vallas: true }),
  { kulcs: "keresztelesHelyeIdeje", felirat: "Keresztelés helye és ideje (ahogy az anyakönyvben áll)", rovid: "Keresztelés helye és ideje", csoport: KONFIRMALT },
  { kulcs: "iskolaiVegzettseg", felirat: "Iskolai végzettség", csoport: KONFIRMALT },
  { kulcs: "lakcim", felirat: "Lakcíme", csoport: KONFIRMALT },
  { kulcs: "jegyzet", felirat: "Jegyzet", tipus: "hosszu" },
];

/** A temetési (halotti) anyakönyv mezői - a halál és a temetés ideje a temetés-rögzítő űrlap saját mezői. */
const ELHUNYT = { cim: "Az elhunyt és a temetés" };
export const HALOTTI_MEZOK: MezoDef[] = [
  { kulcs: "sorszam", felirat: "Halotti anyakönyvi sorszám", rovid: "Sorszám", csoport: BEJEGYZES },
  { kulcs: "lapszam", felirat: "Lapszám", csoport: BEJEGYZES },
  { kulcs: "csaladkonyviSzam", felirat: "Családkönyvi szám", csoport: BEJEGYZES },
  { kulcs: "halalOka", felirat: "A halál oka", csoport: ELHUNYT },
  { kulcs: "lakhely", felirat: "Lakása", csoport: ELHUNYT },
  { kulcs: "lelkeszNeve", felirat: "Eltemető lelkész", csoport: ELHUNYT },
  ...szulok({}),
  { kulcs: "hazastarsNeve", felirat: "Házastárs neve", rovid: "Neve", csoport: HAZASTARS },
  { kulcs: "hazastarsFoglalkozasa", felirat: "Házastárs foglalkozása", rovid: "Foglalkozása", csoport: HAZASTARS },
  {
    kulcs: "szuloHazastarsNeve",
    felirat: "Szülők, házastárs (a régi bejegyzés egy mezőben)",
    tipus: "hosszu",
    regi: ["szuloApaNev", "szuloAnyaNev", "hazastarsNeve", "hazastarsFoglalkozasa"],
  },
  { kulcs: "jegyzet", felirat: "Jegyzet", tipus: "hosszu" },
];

const kitoltve = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";

/** Megjelenik-e a mező az adott értékek mellett (a már szétbontott régi szöveg nem látszik még egyszer). */
const lathato = (d: MezoDef, ertekek: Record<string, unknown>) => !d.regi || (kitoltve(ertekek[d.kulcs]) && !d.regi.some((k) => kitoltve(ertekek[k])));

/**
 * A mezők csoportokra bontva, az első előfordulás sorrendjében. Az egymást követő személy-csoportok (apa, anya,
 * házastárs) egy sorba kerülnek, egymás mellé.
 */
function tombok(defs: MezoDef[]) {
  const csoportok: { csoport?: MezoDef["csoport"]; mezok: MezoDef[] }[] = [];
  for (const d of defs) {
    const meglevo = d.csoport && csoportok.find((c) => c.csoport?.cim === d.csoport!.cim);
    if (meglevo) meglevo.mezok.push(d);
    else csoportok.push({ csoport: d.csoport, mezok: [d] });
  }
  const sorok: (typeof csoportok)[] = [];
  for (const c of csoportok) {
    const elozo = sorok.at(-1);
    if (c.csoport?.fajta && elozo?.[0].csoport?.fajta) elozo.push(c);
    else sorok.push([c]);
  }
  return sorok;
}

function Elrendezes({ defs, mezo }: { defs: MezoDef[]; mezo: (d: MezoDef) => ReactNode }) {
  return (
    <div className="anyakonyv-mezok">
      {tombok(defs).map((sor) => {
        const dobozok = sor.map(({ csoport, mezok }) =>
          csoport ? (
            <Csoport key={csoport.cim} cim={csoport.cim} fajta={csoport.fajta}>
              {mezok.map(mezo)}
            </Csoport>
          ) : (
            mezo(mezok[0])
          )
        );
        return sor[0].csoport?.fajta ? (
          <div key={sor[0].csoport.cim} className="szulok-sora">
            {dobozok}
          </div>
        ) : (
          dobozok
        );
      })}
    </div>
  );
}

export type Ertekek = Record<string, string>;

export function uresErtekek(defs: MezoDef[]): Ertekek {
  return Object.fromEntries(defs.map((d) => [d.kulcs, ""]));
}

/** Egy meglévő rekordból (az API válaszából) űrlapértékek: a dátumok "éééé-hh-nn", a hiányzó mezők üresek. */
export function ertekekBol(defs: MezoDef[], rekord: Record<string, unknown> | null | undefined): Ertekek {
  const out: Ertekek = {};
  for (const d of defs) {
    const v = rekord?.[d.kulcs];
    out[d.kulcs] = v === null || v === undefined ? "" : d.tipus === "datum" ? String(v).slice(0, 10) : String(v);
  }
  return out;
}

/** Az űrlapértékekből API-törzs: üres szöveg = null (törlés), a számok számmá alakítva. */
export function torzsBol(defs: MezoDef[], ertekek: Ertekek): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const d of defs) {
    const v = (ertekek[d.kulcs] ?? "").trim();
    out[d.kulcs] = v === "" ? null : d.tipus === "szam" ? Number(v) : v;
  }
  return out;
}

/** Beviteli mezők egy mezőlistához - ugyanaz minden anyakönyvtípusnál. */
export function MezoLista({
  defs,
  ertekek,
  onChange,
  datumKell = false,
}: {
  defs: MezoDef[];
  ertekek: Ertekek;
  onChange: (kovetkezo: Ertekek) => void;
  /** A bejegyzés csak dátummal menthető: figyelmeztet, ha más ki van töltve, de a dátum nincs. */
  datumKell?: boolean;
}) {
  // A régi mező láthatósága a megnyitáskori állapottól függ, hogy törlés közben ne tűnjön el a kurzor alól.
  const [regiek] = useState(() => new Set(defs.filter((d) => d.regi && lathato(d, ertekek)).map((d) => d.kulcs)));
  const beallit = (kulcs: string, v: string) => onChange({ ...ertekek, [kulcs]: v });
  const hianyzoDatum = datumKell && !ertekek.datuma && defs.some((d) => (ertekek[d.kulcs] ?? "").trim() !== "");

  return (
    <>
      {hianyzoDatum && (
        <p role="alert" style={{ margin: 0, color: "var(--color-accent)", fontWeight: 600 }}>
          Add meg a dátumot is: dátum nélkül ez a rész nem mentődik.
        </p>
      )}
      <Elrendezes
        defs={defs.filter((d) => !d.regi || regiek.has(d.kulcs))}
        mezo={(d) => (
          <div key={d.kulcs} className={`field${d.tipus === "hosszu" ? " field-teljes" : ""}`}>
            <label title={d.felirat}>{d.rovid ?? d.felirat}</label>
            {d.tipus === "datum" ? (
              <DateInput aria-label={d.felirat} value={ertekek[d.kulcs] ?? ""} onChange={(e) => beallit(d.kulcs, e.target.value)} />
            ) : d.tipus === "hosszu" ? (
              <textarea aria-label={d.felirat} rows={2} value={ertekek[d.kulcs] ?? ""} onChange={(e) => beallit(d.kulcs, e.target.value)} placeholder={d.placeholder} />
            ) : (
              <input
                aria-label={d.felirat}
                type={d.tipus === "szam" ? "number" : "text"}
                value={ertekek[d.kulcs] ?? ""}
                onChange={(e) => beallit(d.kulcs, e.target.value)}
                placeholder={d.placeholder}
              />
            )}
          </div>
        )}
      />
    </>
  );
}

function fmtDatum(v: unknown): string {
  const s = String(v).slice(0, 10);
  const [y, m, d] = s.split("-");
  return y && m && d ? `${y}. ${m}. ${d}.` : s;
}

/**
 * Olvasó nézet: a rekord kitöltött mezői (üres mezőt nem mutat). A személy adatlapján egyszerű lista,
 * `csoportos` módban (anyakönyvek keresése) az űrlappal azonos keretekben, külön az apa és az anya.
 */
export function AnyakonyviReszletek({
  defs,
  rekord,
  csoportos = false,
}: {
  defs: MezoDef[];
  rekord: Record<string, unknown> | null | undefined;
  csoportos?: boolean;
}) {
  if (!rekord) return null;
  const kitoltott = defs.filter((d) => kitoltve(rekord[d.kulcs]) && lathato(d, rekord));
  if (kitoltott.length === 0) return null;
  const sor = (d: MezoDef) => (
    <div key={d.kulcs} className={d.tipus === "hosszu" ? "field-teljes" : undefined}>
      <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>{(csoportos && d.rovid) || d.felirat}: </span>
      <strong style={{ fontWeight: 600 }}>{d.tipus === "datum" ? fmtDatum(rekord[d.kulcs]) : String(rekord[d.kulcs])}</strong>
    </div>
  );
  if (csoportos) return <Elrendezes defs={kitoltott} mezo={sor} />;
  return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "6px 24px" }}>{kitoltott.map(sor)}</div>;
}
