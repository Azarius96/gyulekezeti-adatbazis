import { useEffect, useState, type ReactNode, useRef } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, szamBol } from "../../lib/gyulEv";
import { egeszBol } from "./common";
import { IkonGomb, SzakaszFej, TablaKartya, UresSor, UrlapFej, UrlapLab, Uzenet } from "../../components/ui/Modul";
import { Kombo, type Javaslat } from "../../components/gyors/Kombo";
import { DatumMezo } from "../../components/gyors/DatumMezo";
import { BillentyuSugo } from "../../components/gyors/BillentyuSugo";
import { urlapBillentyuk, useElsoMezo } from "../../components/gyors/gyors";
import { IconNotebook, IconPencil, IconPrinter, IconTrash } from "../../components/icons";
import { maiNap } from "../../lib/datum";

export type MezoTipus = "szoveg" | "datum" | "egesz" | "lej" | "valaszto";
export interface Mezo {
  kulcs: string;
  cimke: string;
  tipus: MezoTipus;
  kotelezo?: boolean;
  /** hány rácsoszlopot foglal (12-ből) */
  oszlop?: 2 | 3 | 4 | 6;
  lehetosegek?: { kulcs: string; felirat: string }[];
  max?: number;
  ujraKiterit?: boolean; // az új sor felvétele után is megmarad az értéke (pl. dátum, szolgáló)
  /** összetartozó mezők közös címe (egymás utáni, azonos csoportú mezők egy blokkba kerülnek) */
  csoport?: string;
  /** a ritkán kellő mező csak akkor jelenik meg, amikor már szükség lehet rá */
  latszik?: (ertekek: Record<string, string>) => boolean;
  /** a korábbi bejegyzések értékeit felajánlja (felismerni gyorsabb, mint újra beírni) */
  javaslat?: boolean;
  /** üresen a legutóbbi bejegyzés értékét kapja */
  elozobol?: boolean;
  /** ritkán kitöltött mező: csak a „További adatok” megnyitása után látszik */
  ritka?: boolean;
}
export interface Oszlop<T> {
  cim: string;
  cella: (s: T) => ReactNode;
  r?: boolean;
  nowrap?: boolean;
}

type Sor = { id: string; sorszam: number; datum: string };

/**
 * A munkanapló egy részének (szolgálati alkalmak / katekézis / családlátogatás) általános szerkesztője: új bejegyzés
 * felvitele, módosítás, puha törlés (papírkosár) és nyomtatás. A kifelejtett alkalom bármilyen dátummal pótolható.
 */
export function ReszFul<T extends Sor>({
  cim, leiras, vegpont, gyulekezetId, ev, sorok, mezok, oszlopok, szerkeszthet, betolt, nyomtat, kiegeszito, extraAdat, szerkesztesKor,
}: {
  cim: string;
  leiras: string;
  vegpont: string;
  gyulekezetId: string;
  ev: number;
  sorok: T[];
  mezok: Mezo[];
  oszlopok: Oszlop<T>[];
  szerkeszthet: boolean;
  betolt: () => void;
  nyomtat: () => void;
  /** az űrlap felett megjelenő extra vezérlők; `kitolt` a mezőket tölti ki */
  kiegeszito?: (kitolt: (resz: Record<string, string>) => void) => ReactNode;
  /** a mezőkön kívüli, a mentésnél is elküldött érték (pl. szemelyId) */
  extraAdat?: { ertek: Record<string, unknown>; torol: () => void };
  /** a sor szerkesztésre töltésekor (pl. a mezőkön kívüli, tárolt kapcsolat visszatöltése, hogy mentéskor ne vesszen el) */
  szerkesztesKor?: (s: T) => void;
}) {
  const alapDatum = maiNap().startsWith(String(ev)) ? maiNap() : `${ev}-01-01`;
  const ures = (): Record<string, string> => Object.fromEntries(mezok.map((m) => [m.kulcs, m.tipus === "datum" ? alapDatum : m.tipus === "valaszto" ? (m.lehetosegek?.[0]?.kulcs ?? "") : ""]));
  const [ertekek, setErtekek] = useState<Record<string, string>>(ures);
  const [azon, setAzon] = useState<string | null>(null);
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [siker, setSiker] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setErtekek(ures()); setAzon(null); }, [ev, gyulekezetId]);

  const urlapRef = useRef<HTMLFormElement>(null);
  const elsore = useElsoMezo(urlapRef);
  const [felvitt, setFelvitt] = useState(0); // hány új bejegyzés került fel a mostani munkamenetben
  const [tobb, setTobb] = useState(() => localStorage.getItem(`mn-tobb:${vegpont}`) === "1");
  const vanRitka = mezok.some((m) => m.ritka);

  // a legutóbbi bejegyzés értékeivel töltjük ki az `elozobol` mezőket, ha még üresek
  useEffect(() => {
    if (azon || sorok.length === 0) return;
    const utolso = sorok.reduce((a, b) => (b.datum > a.datum || (b.datum === a.datum && b.sorszam > a.sorszam) ? b : a)) as unknown as Record<string, unknown>;
    setErtekek((e) => {
      const uj = { ...e };
      for (const m of mezok) if (m.elozobol && !uj[m.kulcs] && typeof utolso[m.kulcs] === "string") uj[m.kulcs] = utolso[m.kulcs] as string;
      return uj;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorok]);

  /** a korábban beírt értékek, a leggyakoribb elöl */
  const korabbiak = (kulcs: string): Javaslat[] => {
    const db = new Map<string, number>();
    for (const s of sorok) {
      const v = (s as unknown as Record<string, unknown>)[kulcs];
      if (typeof v === "string" && v.trim()) db.set(v, (db.get(v) ?? 0) + 1);
    }
    return [...db].sort((a, b) => b[1] - a[1]).map(([ertek]) => ({ ertek }));
  };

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
      const mentettEv = String(torzs.datum ?? "").slice(0, 4);
      const mit = [datumRo(String(torzs.datum ?? "")), mezok.find((m) => m.tipus === "valaszto" && m.kulcs === "jelleg") ? String(torzs.jelleg ?? "") : ""].filter(Boolean).join(" · ");
      if (!azon) setFelvitt((n) => n + 1);
      setSiker(`${azon ? "Módosítva" : "Felvéve"}: ${mit}${azon ? "" : ` (most eddig ${felvitt + 1})`}${mentettEv !== String(ev) ? ` – a bejegyzés a ${mentettEv}. évhez került (fent válthatsz évet)` : ""}`);
      // a következő bejegyzés gyakran ugyanarra a napra / ugyanattól a szolgálótól való
      const uj = ures();
      for (const m of mezok) if (m.ujraKiterit) uj[m.kulcs] = ertekek[m.kulcs] ?? uj[m.kulcs];
      setErtekek(uj);
      setAzon(null);
      extraAdat?.torol();
      betolt();
      elsore(); // a kurzor vissza az első mezőre: jöhet a következő bejegyzés
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function szerkeszt(s: T) {
    setUzenet(null);
    setSiker(null);
    setAzon(s.id);
    szerkesztesKor?.(s);
    // ha a bejegyzésben van ritka adat, az is látszódjon
    if (mezok.some((m) => m.ritka && (s as unknown as Record<string, unknown>)[m.kulcs])) setTobb(true);
    const sor = s as unknown as Record<string, unknown>;
    setErtekek(
      Object.fromEntries(
        mezok.map((m) => {
          const v = sor[m.kulcs];
          if (v === null || v === undefined) return [m.kulcs, ""];
          // a listán már nem szereplő (régi) érték helyett újra választani kell
          if (m.tipus === "valaszto" && !m.lehetosegek?.some((l) => l.kulcs === v)) return [m.kulcs, ""];
          return [m.kulcs, m.tipus === "lej" ? String(v).replace(".", ",") : String(v)];
        }),
      ),
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
    elsore();
  }

  function megse() {
    setAzon(null);
    setErtekek(ures());
    setUzenet(null);
    extraAdat?.torol();
  }

  async function torol(s: T) {
    if (!window.confirm("Törlöd ezt a bejegyzést? A papírkosárból visszaállítható.")) return;
    try {
      await api.delete(`/api/munkanaplo/${vegpont}/${s.id}`);
      if (azon === s.id) megse();
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  const kitolt = (resz: Record<string, string>) => setErtekek((e) => ({ ...e, ...resz }));

  const csoportok: { cim: string; mezok: Mezo[] }[] = [];
  for (const m of mezok) {
    if (m.ritka && !tobb) continue;
    const utolso = csoportok[csoportok.length - 1];
    if (utolso && utolso.cim === (m.csoport ?? "")) utolso.mezok.push(m);
    else csoportok.push({ cim: m.csoport ?? "", mezok: [m] });
  }

  function mezo(m: Mezo, elso: boolean) {
    const id = `mn-${m.kulcs}`;
    const ertek = ertekek[m.kulcs] ?? "";
    if (m.tipus === "datum") return <DatumMezo id={id} data-elso={elso} value={ertek} min="2000-01-01" max="2100-12-31" required={m.kotelezo} onChange={(v) => be(m, v)} />;
    if (m.tipus === "valaszto")
      return (
        <select id={id} data-elso={elso || undefined} value={ertek} required={m.kotelezo} onChange={(e) => be(m, e.target.value)}>
          {m.kotelezo && ertek === "" && <option value="">– válassz a listából –</option>}
          {m.lehetosegek?.map((l) => <option key={l.kulcs} value={l.kulcs}>{l.felirat}</option>)}
        </select>
      );
    if (m.javaslat) return <Kombo id={id} data-elso={elso || undefined} value={ertek} maxLength={m.max} required={m.kotelezo} onChange={(v) => be(m, v)} javaslatok={korabbiak(m.kulcs)} />;
    return (
      <input
        id={id}
        data-elso={elso || undefined}
        type="text"
        autoComplete="off"
        inputMode={m.tipus === "egesz" ? "numeric" : m.tipus === "lej" ? "decimal" : undefined}
        value={ertek}
        maxLength={m.max}
        required={m.kotelezo}
        style={m.tipus === "egesz" || m.tipus === "lej" ? { textAlign: "right" } : undefined}
        onChange={(e) => be(m, e.target.value)}
      />
    );
  }

  return (
    <div className="stack">
      {szerkeszthet && (
        <form ref={urlapRef} className={`card stack kv-urlap${azon ? " kv-urlap--szerk" : ""}`} onSubmit={ment} onKeyDown={(e) => urlapBillentyuk(e, azon ? megse : undefined)}>
          <UrlapFej cim={azon ? "Bejegyzés módosítása" : "Új bejegyzés"} szerkeszt={!!azon} />
          {kiegeszito?.(kitolt)}
          {csoportok.map((cs, ci) => (
            <fieldset key={cs.cim || ci} className="kv-csoport">
              {cs.cim && <legend>{cs.cim}</legend>}
              <div className="kv-racs">
                {cs.mezok
                  .filter((m) => !m.latszik || m.latszik(ertekek))
                  .map((m) => (
                    <div key={m.kulcs} className={`field kv-s${m.oszlop ?? 4}`}>
                      <label htmlFor={`mn-${m.kulcs}`}>{m.cimke}{m.kotelezo ? " *" : ""}</label>
                      {mezo(m, m.kulcs === mezok[0].kulcs)}
                    </div>
                  ))}
              </div>
            </fieldset>
          ))}
          {vanRitka && (
            <button
              type="button"
              className="kv-tobb-mezo"
              aria-expanded={tobb}
              onClick={() => {
                setTobb(!tobb);
                localStorage.setItem(`mn-tobb:${vegpont}`, tobb ? "0" : "1");
              }}
            >
              {tobb ? "Kevesebb mező" : `+ További adatok: ${mezok.filter((m) => m.ritka && !/^enek[2-6]$/.test(m.kulcs)).map((m) => (m.kulcs === "enek1" ? "énekek" : m.cimke.toLowerCase())).join(", ")}`}
              {/* a magától kitöltött érték rejtve se maradjon észrevétlen */}
              {!tobb && mezok.filter((m) => m.ritka && m.elozobol && ertekek[m.kulcs]).map((m) => <small key={m.kulcs}>{m.cimke}: {ertekek[m.kulcs]}</small>)}
            </button>
          )}
          {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
          {siker && <Uzenet tone="ok">{siker}</Uzenet>}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes}>{azon ? "Módosítás mentése" : "Felvétel"}</button>
            {azon && <button type="button" className="btn btn-secondary" onClick={megse}>Mégse</button>}
          </UrlapLab>
          <BillentyuSugo />
        </form>
      )}

      <SzakaszFej cim={`${cim} ${ev}`} leiras={leiras}>
        <button className="btn btn-secondary" onClick={nyomtat} disabled={sorok.length === 0}>
          <IconPrinter style={{ width: 20, height: 20 }} />
          Nyomtatás ({sorok.length} bejegyzés)
        </button>
      </SzakaszFej>
      {!szerkeszthet && uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}

      <TablaKartya szoveg={cim}>
        <table className="kv-tabla">
          <thead><tr><th>S.sz.</th><th>Dátum</th>{oszlopok.map((o) => <th key={o.cim} className={o.r ? "r" : undefined}>{o.cim}</th>)}<th /></tr></thead>
          <tbody>
            {sorok.length === 0 && (
              <UresSor colSpan={oszlopok.length + 3} ikon={IconNotebook} cim={`Még nincs bejegyzés a(z) ${ev}. évben`} leiras={szerkeszthet ? "Az első bejegyzést a fenti űrlappal veheted fel; a kifelejtett alkalom a dátumától függetlenül pótolható." : undefined} />
            )}
            {sorok.map((s) => (
              <tr key={s.id} className={azon === s.id ? "kv-kijelolt" : ""}>
                <td>{s.sorszam}</td>
                <td style={{ whiteSpace: "nowrap" }}>{datumRo(s.datum)}</td>
                {oszlopok.map((o) => <td key={o.cim} className={o.r ? "r" : "kv-tartalom"} style={o.nowrap ? { whiteSpace: "nowrap" } : undefined}>{o.cella(s)}</td>)}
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
