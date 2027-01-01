import { CSALADI_ALLAPOT_NEVEK, type CsaladiAllapot } from "../lib/types";
import { HONAPOK } from "../lib/haztartasSzuro";

const PRESBITEREK = "PRESBITER,POTPRESBITER";

/** Az egy kattintással be- és kikapcsolható szűrők; a `szerver` ugyanennek a szűrőnek a főoldali linkekben használt neve. */
const GYORS: { cimke: string; kulcs: string; ertek: string; szerver?: string }[] = [
  { cimke: "Nem fizetett", kulcs: "jarulek", ertek: "nem" },
  { cimke: "Tartozás", kulcs: "jarulek", ertek: "tartozas" },
  { cimke: "Gyerekek", kulcs: "kisk", ertek: "van" },
  { cimke: "70 év felett", kulcs: "idos", ertek: "van" },
  { cimke: "Férfiak", kulcs: "neme", ertek: "FERFI", szerver: "nem" },
  { cimke: "Nők", kulcs: "neme", ertek: "NO", szerver: "nem" },
  { cimke: "Presbiterek", kulcs: "tiszt", ertek: PRESBITEREK, szerver: "tisztseg" },
];

/** A ritkábban kellő szűrők, egyetlen listában. Az utcák és a vallások az adatokból jönnek. */
const JARULEK: [string, string][] = [
  ["jarulek=rendben", "Fizetett vagy mentes"],
  ["jarulek=reszben", "Részben fizetett"],
  ["jarulek=kedvezmeny", "Kedvezményes, még nem fizetett"],
];
const TISZTSEGEK: [string, string][] = [
  ["tiszt=GONDNOK,FOGONDNOK", "Gondnokok"],
  ["tiszt=NOSZOVETSEGI_TAG,NOSZOVETSEGI_ELNOK", "Nőszövetség"],
];
const EGYEB: [string, string][] = [
  ["kisk=nincs", "Felnőttek"],
  ["konf=igen", "Konfirmáltak"],
  ["konf=nem", "Nem konfirmáltak"],
  ["csv=VEGYES", "Vegyes vallású családok"],
  ["csv=EGYEZO", "Egyező vallású családok"],
  ["hiany=van", "Nincs születési dátuma"],
];

/** Minden kulcs, ami szűrő (a rendezés és a korhatár nem). */
export const SZURO_KULCSOK = ["jarulek", "kisk", "idos", "neme", "tiszt", "utca", "honap", "vallas", "csall", "konf", "csv", "hiany", "nem", "tisztseg", "konfirmalt", "elhunyt"];

interface Props {
  params: URLSearchParams;
  setParams: (p: URLSearchParams) => void;
  utcak: { kulcs: string; cimke: string }[];
  vallasok: string[];
}

export function HaztartasSzurok({ params, setParams, utcak, vallasok }: Props) {
  function modosit(valtozas: Record<string, string>) {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(valtozas)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p);
  }
  const aktiv = (g: (typeof GYORS)[number]) => params.get(g.kulcs) === g.ertek || (!!g.szerver && params.get(g.szerver) === g.ertek);

  const cimke = (kulcs: string, v: string): string => {
    const listabol = [...JARULEK, ...TISZTSEGEK, ...EGYEB].find(([k]) => k === `${kulcs}=${v}`)?.[1];
    if (listabol) return listabol;
    if (kulcs === "utca") return `Utca: ${v.split("|")[1] || v.split("|")[0]}`;
    if (kulcs === "honap") return `Született: ${HONAPOK[Number(v) - 1] ?? v}`;
    if (kulcs === "vallas") return `Vallás: ${v}`;
    if (kulcs === "csall") return CSALADI_ALLAPOT_NEVEK[v as CsaladiAllapot] ?? v;
    if (kulcs === "tisztseg") return TISZTSEGEK.find(([k]) => k === `tiszt=${v}`)?.[1] ?? "Tisztség";
    if (kulcs === "konfirmalt") return "Konfirmáltak";
    return "Elhunytak";
  };

  // a gyorsgombbal nem látszó, bekapcsolt szűrők külön, levehető gombként
  const tobbi = SZURO_KULCSOK.flatMap((k) => {
    const v = params.get(k);
    // az "élő tagok" az alapállapot, nem szűrő, amit mutatni kellene
    if (!v || (k === "elhunyt" && v !== "true")) return [];
    return GYORS.some((g) => (g.kulcs === k || g.szerver === k) && g.ertek === v) ? [] : [{ k, v }];
  });
  const vanAktiv = tobbi.length > 0 || GYORS.some(aktiv) || params.has("korTol") || params.has("korIg");

  const csoport = (nev: string, opciok: [string, string][]) =>
    opciok.length > 0 && (
      <optgroup label={nev}>
        {opciok.map(([ertek, szoveg]) => (
          <option key={ertek} value={ertek}>{szoveg}</option>
        ))}
      </optgroup>
    );

  return (
    <div className="haz-szurok" role="group" aria-label="Szűrők">
      {GYORS.map((g) => (
        <button
          key={g.cimke}
          type="button"
          className="haz-chip"
          aria-pressed={aktiv(g)}
          onClick={() => modosit({ [g.kulcs]: aktiv(g) ? "" : g.ertek, ...(g.szerver ? { [g.szerver]: "" } : {}) })}
        >
          {g.cimke}
        </button>
      ))}
      {tobbi.map(({ k, v }) => (
        <button key={k} type="button" className="haz-chip" aria-pressed="true" title="A szűrő levétele" onClick={() => modosit({ [k]: "" })}>
          {cimke(k, v)} <span aria-hidden="true">×</span>
        </button>
      ))}
      <select
        className="haz-chip haz-chip--lista"
        aria-label="További szűrők"
        value=""
        onChange={(e) => {
          const i = e.target.value.indexOf("=");
          const kulcs = e.target.value.slice(0, i);
          // a főoldali linkből jött, azonos jelentésű szűrőt az új választás váltja
          const parja: Record<string, string> = { tiszt: "tisztseg", konf: "konfirmalt" };
          modosit({ [kulcs]: e.target.value.slice(i + 1), ...(parja[kulcs] ? { [parja[kulcs]]: "" } : {}) });
        }}
      >
        <option value="">További szűrők</option>
        {csoport("Utca", utcak.map((u) => [`utca=${u.kulcs}`, u.cimke]))}
        {csoport("Születési hónap", HONAPOK.map((h, i) => [`honap=${String(i + 1).padStart(2, "0")}`, h]))}
        {csoport("Járulék", JARULEK)}
        {csoport("Tisztség", TISZTSEGEK)}
        {csoport("Vallás", vallasok.map((v) => [`vallas=${v}`, v]))}
        {csoport("Családi állapot", Object.entries(CSALADI_ALLAPOT_NEVEK).map(([k, v]) => [`csall=${k}`, v]))}
        {csoport("Egyéb", EGYEB)}
      </select>
      {vanAktiv && (
        <button
          type="button"
          className="haz-torles"
          onClick={() => modosit(Object.fromEntries([...SZURO_KULCSOK, "korTol", "korIg"].map((k) => [k, ""])))}
        >
          Szűrők törlése
        </button>
      )}
    </div>
  );
}
