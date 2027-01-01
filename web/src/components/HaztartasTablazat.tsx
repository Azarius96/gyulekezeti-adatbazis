import { Link } from "react-router-dom";
import { age as calcAge } from "../lib/age";
import { datumSzoveg } from "../lib/tisztseg";
import { szemelyNev } from "../lib/nev";
import { CSALADI_ALLAPOT_NEVEK, type CsaladiAllapot } from "../lib/types";
import { JARULEK_NEVEK, utcaKulcs, type JarulekAllapot, type SzuroBeallitas, type SzuroTag } from "../lib/haztartasSzuro";

type Tag = SzuroTag & { id: string; nem?: string; csaladiAllapot?: CsaladiAllapot | null };
type Haz = { id: string; address: { telepules: string; utca: string; hazszam: string; emeletAjto: string | null } };

export const HONAPOK = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];

type Oszlop = "nev" | "kor" | "szul" | "nem" | "cim" | "vallas" | "csall" | "jarulek";

const OSZLOPOK: { id: Oszlop; cim: string }[] = [
  { id: "nev", cim: "Név" },
  { id: "kor", cim: "Kor" },
  { id: "szul", cim: "Született" },
  { id: "nem", cim: "Nem" },
  { id: "cim", cim: "Utca, házszám" },
  { id: "vallas", cim: "Vallás" },
  { id: "csall", cim: "Családi állapot" },
  { id: "jarulek", cim: "Idei járulék" },
];

const ROVID: Record<JarulekAllapot, string> = { rendben: "Rendben", nem: "Nem fizetett", kedvezmeny: "Kedvezményes", reszben: "Részben", tartozas: "Tartozás" };
const SZIN: Record<JarulekAllapot, string> = { rendben: "rendben", nem: "baj", kedvezmeny: "kedvezmeny", reszben: "reszben", tartozas: "baj" };

interface Props<T extends Tag, H extends Haz> {
  sorok: { t: T; h: H }[];
  /** "oszlop:asc" / "oszlop:desc"; üres = cím szerinti alapsorrend */
  rendezes: string;
  setRendezes: (v: string) => void;
  szuro: SzuroBeallitas;
  setSzuro: (kulcs: keyof SzuroBeallitas, ertek: string) => void;
  utcak: { kulcs: string; cimke: string }[];
  vallasok: string[];
  jarulek: (t: T) => JarulekAllapot | null;
}

/** Excel-szerű személylista: oszlopfejre kattintva növekvő / csökkenő sorrend, a fej alatt oszloponkénti szűrő. */
export function HaztartasTablazat<T extends Tag, H extends Haz>({ sorok, rendezes, setRendezes, szuro, setSzuro, utcak, vallasok, jarulek }: Props<T, H>) {
  const [oszlop, irany] = rendezes.split(":") as [Oszlop | "", "asc" | "desc" | undefined];

  // az üres értékek (pl. hiányzó születési dátum) mindkét irányban a lista végére kerülnek
  const ertek = ({ t, h }: { t: T; h: H }): string | number | null => {
    if (oszlop === "nev") return szemelyNev(t);
    // kor szerint növekvő = a legfiatalabb elöl
    if (oszlop === "kor") return t.szuletesiDatum ? -Date.parse(t.szuletesiDatum) : null;
    if (oszlop === "szul") return t.szuletesiDatum ? Date.parse(t.szuletesiDatum) : null;
    if (oszlop === "nem") return t.nem ?? null;
    if (oszlop === "cim") return `${h.address.utca} ${h.address.hazszam}`.trim() || null;
    if (oszlop === "vallas") return t.vallas?.trim() || null;
    if (oszlop === "csall") return t.csaladiAllapot ? CSALADI_ALLAPOT_NEVEK[t.csaladiAllapot] : null;
    const j = jarulek(t);
    return j ? ROVID[j] : null;
  };
  const rendezett = !oszlop
    ? sorok
    : [...sorok].sort((a, b) => {
        const x = ertek(a);
        const y = ertek(b);
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "hu", { numeric: true });
        return (irany === "desc" ? -c : c) || szemelyNev(a.t).localeCompare(szemelyNev(b.t), "hu");
      });

  function szuroMezo(id: Oszlop) {
    const valaszto = (kulcs: keyof SzuroBeallitas, cimke: string, opciok: [string, string][]) => (
      <select aria-label={`Szűrés: ${cimke}`} value={szuro[kulcs]} onChange={(e) => setSzuro(kulcs, e.target.value)}>
        <option value="">Mind</option>
        {opciok.map(([v, s]) => (
          <option key={v} value={v}>{s}</option>
        ))}
      </select>
    );
    if (id === "szul") return valaszto("honap", "születési hónap", HONAPOK.map((h, i) => [String(i + 1).padStart(2, "0"), h]));
    if (id === "nem") return valaszto("neme", "nem", [["FERFI", "Férfi"], ["NO", "Nő"]]);
    if (id === "cim") return valaszto("utca", "utca", utcak.map((u) => [u.kulcs, u.cimke]));
    if (id === "vallas") return valaszto("vallas", "vallás", vallasok.map((v) => [v, v]));
    if (id === "csall") return valaszto("csall", "családi állapot", Object.entries(CSALADI_ALLAPOT_NEVEK));
    if (id === "jarulek") return valaszto("jarulek", "idei járulék", Object.entries(JARULEK_NEVEK));
    return null;
  }

  return (
    <div className="card ht-keret">
      <table className="ht">
        <thead>
          <tr>
            {OSZLOPOK.map((o) => (
              <th key={o.id} aria-sort={oszlop === o.id ? (irany === "desc" ? "descending" : "ascending") : "none"}>
                <button
                  type="button"
                  className="ht-rendez"
                  title={oszlop === o.id && irany !== "desc" ? "Csökkenő sorrend" : "Növekvő sorrend"}
                  onClick={() => setRendezes(`${o.id}:${oszlop === o.id && irany !== "desc" ? "desc" : "asc"}`)}
                >
                  {o.cim} <span aria-hidden="true">{oszlop === o.id ? (irany === "desc" ? "▼" : "▲") : "↕"}</span>
                </button>
              </th>
            ))}
          </tr>
          <tr className="ht-szurok">
            {OSZLOPOK.map((o) => (
              <th key={o.id}>{szuroMezo(o.id)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rendezett.map(({ t, h }) => {
            const j = t.elhunyt ? null : jarulek(t);
            const kor = calcAge(t.szuletesiDatum);
            return (
              <tr key={t.id}>
                <td><Link to={`/szemelyek/${t.id}`}>{szemelyNev(t)}</Link></td>
                <td className="ht-szam">{kor ?? "–"}</td>
                <td>{t.szuletesiDatum ? datumSzoveg(t.szuletesiDatum) : "–"}</td>
                <td>{t.nem === "FERFI" ? "férfi" : t.nem === "NO" ? "nő" : "–"}</td>
                <td><Link to={`/haztartasok/${h.id}`}>{[`${h.address.utca} ${h.address.hazszam}`.trim(), h.address.emeletAjto].filter(Boolean).join(", ") || h.address.telepules}</Link></td>
                <td>{t.vallas ?? "–"}</td>
                <td>{t.csaladiAllapot ? CSALADI_ALLAPOT_NEVEK[t.csaladiAllapot] : "–"}</td>
                <td>{j ? <span className={`haz-allapot haz-allapot--${SZIN[j]}`}>{ROVID[j]}</span> : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rendezett.length === 0 && <p style={{ padding: "12px 16px", margin: 0 }}>Nincs találat. A fejléc szűrőit „Mind” értékre állítva a teljes lista visszajön.</p>}
    </div>
  );
}

/** A listában ténylegesen előforduló utcák, ábécében. */
export function utcaLista(haztartasok: { address: { telepules: string; utca: string } }[]): { kulcs: string; cimke: string }[] {
  const map = new Map<string, { telepules: string; utca: string }>();
  for (const h of haztartasok) map.set(utcaKulcs(h.address), h.address);
  const tobb = new Set([...map.values()].map((a) => a.telepules)).size > 1;
  return [...map]
    .map(([kulcs, a]) => ({ kulcs, cimke: a.utca ? (tobb && a.utca !== a.telepules ? `${a.utca} · ${a.telepules}` : a.utca) : a.telepules || "Cím nélkül" }))
    .sort((a, b) => a.cimke.localeCompare(b.cimke, "hu"));
}
