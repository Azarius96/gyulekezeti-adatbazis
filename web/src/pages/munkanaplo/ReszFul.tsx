import { useEffect, useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, lej, szamBol } from "../../lib/gyulEv";
import { egeszBol } from "./common";
import { IkonGomb, SzakaszFej, TablaKartya, UresSor, UrlapFej, UrlapLab, Uzenet } from "../../components/ui/Modul";
import { IconNotebook, IconPencil, IconPrinter, IconTrash } from "../../components/icons";

export type MezoTipus = "szoveg" | "datum" | "egesz" | "lej" | "valaszto";
export interface Mezo {
  kulcs: string;
  cimke: string;
  tipus: MezoTipus;
  kotelezo?: boolean;
  szeles?: number; // px (a mező szélessége); nélküle rugalmas
  lehetosegek?: { kulcs: string; felirat: string }[];
  /** táblázatban megjelenő érték (alapból a nyers érték) */
  megjelenit?: (ertek: any) => string;
  ujraKiterit?: boolean; // az új sor felvétele után is megmarad az értéke (pl. dátum, szolgáló)
}

type Sor = { id: string; [k: string]: any };
const MA = () => new Date().toISOString().slice(0, 10);

/**
 * A munkanapló egy részének (istentisztelet / katekézis / családlátogatás) általános szerkesztője: új bejegyzés felvitele,
 * módosítás, puha törlés (papírkosár) és nyomtatás. A kifelejtett alkalom a dátumától függetlenül bármikor pótolható.
 */
export function ReszFul({
  cim, leiras, vegpont, gyulekezetId, ev, sorok, mezok, szerkeszthet, betolt, nyomtat, kiegeszito, extraAdat, szerkesztesKor,
}: {
  cim: string;
  leiras: string;
  vegpont: string;
  gyulekezetId: string;
  ev: number;
  sorok: Sor[];
  mezok: Mezo[];
  szerkeszthet: boolean;
  betolt: () => void;
  nyomtat: () => void;
  /** az űrlap felett megjelenő extra vezérlők; `kitolt` a mezőket tölti ki */
  kiegeszito?: (kitolt: (resz: Record<string, string>) => void) => ReactNode;
  /** a mezőkön kívüli, a mentésnél is elküldött érték (pl. szemelyId) */
  extraAdat?: { ertek: Record<string, unknown>; torol: () => void };
  /** a sor szerkesztésre töltésekor (pl. a mezőkön kívüli, tárolt kapcsolat visszatöltése, hogy mentéskor ne vesszen el) */
  szerkesztesKor?: (s: Sor) => void;
}) {
  const alapDatum = MA().startsWith(String(ev)) ? MA() : `${ev}-01-01`;
  const ures = (): Record<string, string> => Object.fromEntries(mezok.map((m) => [m.kulcs, m.tipus === "datum" ? alapDatum : m.tipus === "valaszto" ? (m.lehetosegek?.[0]?.kulcs ?? "") : ""]));
  const [ertekek, setErtekek] = useState<Record<string, string>>(ures);
  const [azon, setAzon] = useState<string | null>(null);
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [siker, setSiker] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setErtekek(ures()); setAzon(null); }, [ev, gyulekezetId]);

  const be = (m: Mezo, v: string) => setErtekek((e) => ({ ...e, [m.kulcs]: m.tipus === "egesz" ? v.replace(/\D/g, "") : m.tipus === "lej" ? v.replace(/[^\d.,]/g, "") : v }));

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    setUzenet(null);
    setSiker(null);
    const torzs: Record<string, unknown> = {};
    for (const m of mezok) {
      const v = ertekek[m.kulcs] ?? "";
      if (m.tipus === "egesz") torzs[m.kulcs] = egeszBol(v);
      else if (m.tipus === "lej") {
        const n = szamBol(v);
        if (v.trim() !== "" && n === null) return setUzenet(`${m.cimke}: érvénytelen összeg`);
        torzs[m.kulcs] = n;
      } else torzs[m.kulcs] = v;
    }
    if (extraAdat) Object.assign(torzs, extraAdat.ertek);
    setMentes(true);
    try {
      if (azon) await api.patch(`/api/munkanaplo/${vegpont}/${azon}`, torzs);
      else await api.post(`/api/munkanaplo/${vegpont}`, { gyulekezetId, ...torzs });
      setSiker(azon ? "Módosítva" : "Felvéve");
      // a következő bejegyzés gyakran ugyanarra a napra / ugyanattól a szolgálótól való
      const uj = ures();
      for (const m of mezok) if (m.ujraKiterit) uj[m.kulcs] = ertekek[m.kulcs] ?? uj[m.kulcs];
      setErtekek(uj);
      setAzon(null);
      extraAdat?.torol();
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function szerkeszt(s: Sor) {
    setUzenet(null);
    setSiker(null);
    setAzon(s.id);
    szerkesztesKor?.(s);
    setErtekek(Object.fromEntries(mezok.map((m) => [m.kulcs, s[m.kulcs] === null || s[m.kulcs] === undefined ? "" : m.tipus === "lej" ? String(s[m.kulcs]).replace(".", ",") : String(s[m.kulcs])])));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function torol(s: Sor) {
    if (!window.confirm("Törlöd ezt a bejegyzést? A papírkosárból visszaállítható.")) return;
    try {
      await api.delete(`/api/munkanaplo/${vegpont}/${s.id}`);
      if (azon === s.id) {
        setAzon(null);
        setErtekek(ures());
      }
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  const kitolt = (resz: Record<string, string>) => setErtekek((e) => ({ ...e, ...resz }));
  const cella = (m: Mezo, s: Sor) => {
    const v = s[m.kulcs];
    if (m.tipus === "datum") return datumRo(v);
    if (v === null || v === undefined) return "";
    if (m.megjelenit) return m.megjelenit(v);
    if (m.tipus === "lej") return lej(v);
    return String(v);
  };
  const szam = (m: Mezo) => m.tipus === "egesz" || m.tipus === "lej";

  const oszlop = (m: Mezo) => (!m.szeles ? "kv-s4" : m.szeles <= 110 ? "kv-s2" : m.szeles <= 160 ? "kv-s3" : "kv-s4");

  return (
    <div className="stack">
      <SzakaszFej cim={`${cim} ${ev}`} leiras={leiras}>
        <button className="btn btn-secondary" onClick={nyomtat} disabled={sorok.length === 0}>
          <IconPrinter style={{ width: 20, height: 20 }} />
          Nyomtatás ({sorok.length} bejegyzés)
        </button>
      </SzakaszFej>

      {szerkeszthet && (
        <form className={`card stack kv-urlap${azon ? " kv-urlap--szerk" : ""}`} onSubmit={ment}>
          <UrlapFej cim={azon ? "Bejegyzés módosítása" : "Új bejegyzés"} szerkeszt={!!azon} />
          {kiegeszito?.(kitolt)}
          <div className="kv-racs">
            {mezok.map((m) => (
              <div key={m.kulcs} className={`field ${oszlop(m)}`}>
                <label>{m.cimke}{m.kotelezo ? " *" : ""}</label>
                {m.tipus === "valaszto" ? (
                  <select value={ertekek[m.kulcs] ?? ""} onChange={(e) => be(m, e.target.value)}>
                    {m.lehetosegek?.map((l) => <option key={l.kulcs} value={l.kulcs}>{l.felirat}</option>)}
                  </select>
                ) : (
                  <input
                    type={m.tipus === "datum" ? "date" : "text"}
                    inputMode={m.tipus === "egesz" ? "numeric" : m.tipus === "lej" ? "decimal" : undefined}
                    value={ertekek[m.kulcs] ?? ""}
                    min={m.tipus === "datum" ? `${ev}-01-01` : undefined}
                    max={m.tipus === "datum" ? `${ev}-12-31` : undefined}
                    required={m.kotelezo}
                    style={szam(m) ? { textAlign: "right" } : undefined}
                    onChange={(e) => be(m, e.target.value)}
                  />
                )}
              </div>
            ))}
          </div>
          {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
          {siker && <Uzenet tone="ok">{siker}</Uzenet>}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes}>{azon ? "Módosítás mentése" : "Felvétel"}</button>
            {azon && <button type="button" className="btn btn-secondary" onClick={() => { setAzon(null); setErtekek(ures()); extraAdat?.torol(); }}>Mégse</button>}
          </UrlapLab>
        </form>
      )}

      <TablaKartya szoveg={cim}>
        <table className="kv-tabla">
          <thead><tr><th>#</th>{mezok.map((m) => <th key={m.kulcs} className={szam(m) ? "r" : undefined}>{m.cimke}</th>)}<th /></tr></thead>
          <tbody>
            {sorok.length === 0 && (
              <UresSor colSpan={mezok.length + 2} ikon={IconNotebook} cim={`Még nincs bejegyzés a(z) ${ev}. évben`} leiras={szerkeszthet ? "Az első bejegyzést a fenti űrlappal veheted fel; a kifelejtett alkalom a dátumától függetlenül pótolható." : undefined} />
            )}
            {sorok.map((s, i) => (
              <tr key={s.id} className={azon === s.id ? "kv-kijelolt" : ""}>
                <td>{i + 1}</td>
                {mezok.map((m) => <td key={m.kulcs} className={`${szam(m) ? "r" : ""}${m.tipus === "szoveg" ? " kv-tartalom" : ""}`.trim() || undefined} style={m.tipus === "datum" ? { whiteSpace: "nowrap" } : undefined}>{cella(m, s)}</td>)}
                <td>
                  <div className="kv-muveletek">
                    {szerkeszthet && (
                      <>
                        <IkonGomb ikon={IconPencil} cim="Szerkesztés" onClick={() => szerkeszt(s)} />
                        <IkonGomb ikon={IconTrash} cim="Törlés (papírkosárba kerül)" onClick={() => torol(s)} veszely />
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablaKartya>
    </div>
  );
}
