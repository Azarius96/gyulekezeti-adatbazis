import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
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
  /** Nem tárolt, a családi kapcsolatokból / a keresztelési bejegyzésből következő érték: csak megjelenik, az űrlap nem szerkeszti és nem menti. */
  levezetett?: boolean;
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

const SZULO_NEV_KULCS: Record<string, "apa" | "anya"> = { szuloApaNev: "apa", szuloAnyaNev: "anya" };

const SZULOK_LAKHELYE: MezoDef = { kulcs: "szulokLakhelye", felirat: "Szülők lakhelye (cím)", rovid: "Lakhelyük (cím)", csoport: { cim: "Mindkét szülő" } };

const levezetett = (defs: MezoDef[]): MezoDef[] => defs.map((d) => ({ ...d, levezetett: true }));
/**
 * A szülők neve NEM az anyakönyvi bejegyzésben tárolódik: egy embernek egy apja és egy anyja van, ők a családi kapcsolatokból
 * (Család) következnek. A bejegyzések olvasó nézetében megjelennek, az űrlapokon a Család résznél szerkeszthetők.
 */
const SZULOK_NEVEI = levezetett(szulok({}));

/** A szülők közös értékei (az igazolás előtöltéséhez): mezőnként az első rekordból, amelyikben van érték. */
export function szulokBol(defs: MezoDef[], ...rekordok: (Record<string, unknown> | null | undefined)[]): Ertekek {
  const sorban = rekordok.map((r) => ertekekBol(defs, r));
  return Object.fromEntries(defs.map((d) => [d.kulcs, sorban.map((e) => e[d.kulcs]).find(Boolean) ?? ""]));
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
  ...SZULOK_NEVEI,
  // a szülők foglalkozása az apa / anya keretében, a neve alatt (a keresztelési anyakönyv kéri)
  // (a szülő saját személyi adatából jön - ott szerkeszthető; nem tároljuk újra a bejegyzésben)
  ...levezetett(szulok({ foglalkozas: true }).filter((d) => d.kulcs.endsWith("Foglalkozasa"))),
  SZULOK_LAKHELYE,
  { kulcs: "keresztszulok", felirat: "Keresztszülők (neve, lakhelye, foglalkozása)", rovid: "Nevük, lakhelyük, foglalkozásuk", csoport: { cim: "Keresztszülők" }, tipus: "hosszu" },
];

/**
 * A személy adatlapján látszó és szerkeszthető mezők: minden anyakönyvi adat a fő részen van, mindig az anyakönyvi szám és
 * az év elöl, utána az ideje és a helye, végül a többi. A szülők neve és foglalkozása az Apa / Anya sorban látszik
 * (a családi kapcsolatokból), ezért itt nem szerepel.
 */
export const KERESZTELES_ALAP: MezoDef[] = [
  { kulcs: "anyakonyviSzam", felirat: "Keresztelés anyakönyvi száma", rovid: "Anyakönyvi szám", csoport: KERESZTELES },
  { kulcs: "anyakonyviEv", felirat: "Anyakönyv éve", rovid: "Év", csoport: KERESZTELES, tipus: "szam" },
  { kulcs: "lapszam", felirat: "Lapszám", csoport: KERESZTELES },
  { kulcs: "allamiAnyakonyviSzam", felirat: "Állami anyakönyvi szám", csoport: KERESZTELES },
  { kulcs: "csaladkonyviSzam", felirat: "Családkönyvi szám", csoport: KERESZTELES },
  { kulcs: "datuma", felirat: "Keresztelés ideje", rovid: "Ideje", csoport: KERESZTELES, tipus: "datum" },
  { kulcs: "helye", felirat: "Keresztelés helye", rovid: "Helye", csoport: KERESZTELES },
  { kulcs: "lelkeszNeve", felirat: "Keresztelő lelkész", csoport: KERESZTELES },
  { kulcs: "torvenyes", felirat: "Törvényes / törvénytelen", csoport: KERESZTELES },
  { kulcs: "szulokLakhelye", felirat: "Szülők lakhelye (cím)", csoport: KERESZTELES },
  { kulcs: "keresztszulok", felirat: "Keresztszülők (neve, lakhelye, foglalkozása)", csoport: KERESZTELES, tipus: "hosszu" },
];

const KONFIRMALAS = { cim: "Konfirmálás" };
export const KONFIRMACIO_ALAP: MezoDef[] = [
  { kulcs: "anyakonyviSzam", felirat: "Konfirmáció anyakönyvi száma", rovid: "Anyakönyvi szám", csoport: KONFIRMALAS },
  { kulcs: "lapszam", felirat: "Lapszám", csoport: KONFIRMALAS },
  { kulcs: "datuma", felirat: "Konfirmálás ideje", rovid: "Ideje", csoport: KONFIRMALAS, tipus: "datum" },
  { kulcs: "helye", felirat: "Konfirmálás helye", rovid: "Helye", csoport: KONFIRMALAS },
  { kulcs: "lelkeszNeve", felirat: "Konfirmáló lelkész", csoport: KONFIRMALAS },
  { kulcs: "iskolaiVegzettseg", felirat: "Iskolai végzettség", csoport: KONFIRMALAS },
  { kulcs: "lakcim", felirat: "Lakcíme", csoport: KONFIRMALAS },
];

const ELHALALOZAS = { cim: "Elhalálozás" };
const TEMETES = { cim: "Temetés" };
/**
 * Az elhalálozás és a temetés. Az "elhunytDatuma" a személy saját adata (nem a temetési rekordé), a "datuma" a temetés napja,
 * a "halottiAnyakonyviSzam" az állami halotti anyakönyvi szám - a temetési rekordhoz tartoznak.
 */
export const HALOTTI_ALAP: MezoDef[] = [
  { kulcs: "sorszam", felirat: "Halotti anyakönyvi sorszám", rovid: "Anyakönyvi szám", csoport: ELHALALOZAS },
  { kulcs: "lapszam", felirat: "Lapszám", csoport: ELHALALOZAS },
  { kulcs: "csaladkonyviSzam", felirat: "Családkönyvi szám", csoport: ELHALALOZAS },
  { kulcs: "elhunytDatuma", felirat: "Elhalálozás ideje", rovid: "Ideje", csoport: ELHALALOZAS, tipus: "datum" },
  { kulcs: "halalOka", felirat: "A halál oka", csoport: ELHALALOZAS },
  { kulcs: "lakhely", felirat: "Lakása", csoport: ELHALALOZAS },
  { kulcs: "lelkeszNeve", felirat: "Eltemető lelkész", csoport: ELHALALOZAS },
  { kulcs: "hazastarsNeve", felirat: "Házastárs neve", csoport: ELHALALOZAS },
  { kulcs: "hazastarsFoglalkozasa", felirat: "Házastárs foglalkozása", csoport: ELHALALOZAS },
  {
    kulcs: "szuloHazastarsNeve",
    felirat: "Szülők, házastárs (a régi bejegyzés egy mezőben)",
    csoport: ELHALALOZAS,
    tipus: "hosszu",
    regi: ["szuloApaNev", "szuloAnyaNev", "hazastarsNeve", "hazastarsFoglalkozasa"],
  },
  { kulcs: "datuma", felirat: "Temetés ideje", rovid: "Ideje", csoport: TEMETES, tipus: "datum" },
  { kulcs: "halottiAnyakonyviSzam", felirat: "Állami halotti anyakönyvi szám", csoport: TEMETES },
];

const KONFIRMALT = { cim: "A konfirmált adatai" };
export const KONFIRMACIO_MEZOK: MezoDef[] = [
  { kulcs: "datuma", felirat: "Konfirmálás ideje", rovid: "Ideje", csoport: KONFIRMALAS, tipus: "datum" },
  { kulcs: "helye", felirat: "Konfirmálás helye", rovid: "Helye", csoport: KONFIRMALAS },
  { kulcs: "lelkeszNeve", felirat: "Konfirmáló lelkész", csoport: KONFIRMALAS },
  { kulcs: "anyakonyviSzam", felirat: "Folyószám", csoport: BEJEGYZES },
  { kulcs: "lapszam", felirat: "Lapszám", csoport: BEJEGYZES },
  ...SZULOK_NEVEI,
  // a keresztelési bejegyzésből következik (nem tároljuk újra)
  { kulcs: "keresztelesHelyeIdeje", felirat: "Keresztelés helye és ideje", rovid: "Keresztelés helye és ideje", csoport: KONFIRMALT, levezetett: true },
  { kulcs: "iskolaiVegzettseg", felirat: "Iskolai végzettség", csoport: KONFIRMALT },
  { kulcs: "lakcim", felirat: "Lakcíme", csoport: KONFIRMALT },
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
  ...SZULOK_NEVEI,
  { kulcs: "hazastarsNeve", felirat: "Házastárs neve", rovid: "Neve", csoport: HAZASTARS },
  { kulcs: "hazastarsFoglalkozasa", felirat: "Házastárs foglalkozása", rovid: "Foglalkozása", csoport: HAZASTARS },
  {
    kulcs: "szuloHazastarsNeve",
    felirat: "Szülők, házastárs (a régi bejegyzés egy mezőben)",
    tipus: "hosszu",
    regi: ["szuloApaNev", "szuloAnyaNev", "hazastarsNeve", "hazastarsFoglalkozasa"],
  },
];

/**
 * A hivatalos igazolás szülői (a temetésnél házastársi) mezői: egyszeri, szerkeszthető értékek az igazoláson. Előtöltésük a
 * nyilvántartásból történik (szulokBol), de az igazolás szövegén ott módosíthatók - nem kerülnek vissza az adatbázisba.
 */
export const IGAZOLAS_SZEMELY_MEZOK = {
  kereszteles: szulok({ vallas: true, foglalkozas: true }),
  konfirmacio: szulok({ vallas: true }),
  temetes: [...szulok({}), ...HALOTTI_MEZOK.filter((d) => d.csoport?.fajta === "hazastars")],
};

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
    if (d.levezetett) continue;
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
  const szerkesztheto = defs.filter((d) => !d.levezetett);
  const hianyzoDatum = datumKell && !ertekek.datuma && szerkesztheto.some((d) => (ertekek[d.kulcs] ?? "").trim() !== "");

  return (
    <>
      {hianyzoDatum && (
        <p role="alert" style={{ margin: 0, color: "var(--color-accent)", fontWeight: 600 }}>
          Add meg a dátumot is: dátum nélkül ez a rész nem mentődik.
        </p>
      )}
      <Elrendezes
        defs={szerkesztheto.filter((d) => !d.regi || regiek.has(d.kulcs))}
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
  szulokId,
}: {
  defs: MezoDef[];
  rekord: Record<string, unknown> | null | undefined;
  csoportos?: boolean;
  /** A szülők azonosítója: ha meg van adva, a szülő neve kattintható (az adatlapjára visz). */
  szulokId?: { apa?: string | null; anya?: string | null };
}) {
  if (!rekord) return null;
  const kitoltott = defs.filter((d) => kitoltve(rekord[d.kulcs]) && lathato(d, rekord));
  if (kitoltott.length === 0) return null;
  const sor = (d: MezoDef) => (
    <div key={d.kulcs} className={d.tipus === "hosszu" ? "field-teljes" : undefined}>
      <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>{(csoportos && d.rovid) || d.felirat}: </span>
      <strong style={{ fontWeight: 600 }}>
        {d.tipus === "datum" ? (
          fmtDatum(rekord[d.kulcs])
        ) : SZULO_NEV_KULCS[d.kulcs] && szulokId?.[SZULO_NEV_KULCS[d.kulcs]] ? (
          <Link to={`/szemelyek/${szulokId[SZULO_NEV_KULCS[d.kulcs]]}`}>{String(rekord[d.kulcs])}</Link>
        ) : (
          String(rekord[d.kulcs])
        )}
      </strong>
    </div>
  );
  if (csoportos) return <Elrendezes defs={kitoltott} mezo={sor} />;
  return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "6px 24px" }}>{kitoltott.map(sor)}</div>;
}
