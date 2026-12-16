import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { szemelyNev } from "../lib/nev";
import { datumSzoveg, lejarat, maIso } from "../lib/tisztseg";
import { DateInput } from "./DateInput";
import { InlineLoader } from "./Loading";

interface Tisztsegviselo {
  id: string;
  tisztseg: string;
  kezdete: string;
  mandatumVege: string | null;
  /** Szerepel-e a választói névjegyzékben (17. §). */
  valaszto: boolean;
  person: { id: string; vezeteknev: string; keresztnev: string; leanykoriNev: string | null; telefon: string | null; elkoltozott: boolean; cim: string | null };
}

interface Talalat {
  id: string;
  vezeteknev: string;
  keresztnev: string;
  leanykoriNev?: string | null;
  szuletesiDatum?: string | null;
  cim?: string | null;
}

const CSOPORTOK: { kulcs: string; cim: string; uj: string }[] = [
  { kulcs: "FOGONDNOK", cim: "Főgondnok", uj: "Főgondnok" },
  { kulcs: "GONDNOK", cim: "Gondnok", uj: "Gondnok" },
  { kulcs: "PRESBITER", cim: "Presbiterek", uj: "Presbiter" },
  { kulcs: "POTPRESBITER", cim: "Pótpresbiterek", uj: "Pótpresbiter" },
  { kulcs: "NOSZOVETSEGI_ELNOK", cim: "Nőszövetség elnöke", uj: "Elnök" },
  { kulcs: "NOSZOVETSEGI_TAG", cim: "Nőszövetségi tagok", uj: "Nőszövetségi tag" },
];

const VALASZTOTT = ["FOGONDNOK", "GONDNOK", "PRESBITER", "POTPRESBITER"];

/** Amit a törvény a presbitérium összetételéről előír, és az adatok nem teljesítenek. */
function torvenyiEltresek(lista: Tisztsegviselo[]): string[] {
  const db = (t: string) => lista.filter((x) => x.tisztseg === t).length;
  const presbiter = db("PRESBITER");
  if (presbiter === 0) return [];
  const eltresek: string[] = [];
  if (presbiter < 4 || presbiter > 36) eltresek.push(`A presbiterek száma ${presbiter}; a törvény szerint 4 és 36 között lehet (48. §).`);
  const pot = Math.round(presbiter / 4);
  if (db("POTPRESBITER") !== pot) eltresek.push(`${presbiter} presbiterhez ${pot} pótpresbiter tartozik (a létszám negyede, 42. és 48. §), most ${db("POTPRESBITER")} van rögzítve.`);
  if (db("GONDNOK") + db("FOGONDNOK") === 0) eltresek.push("Nincs rögzítve gondnok (23. §).");
  const presbiterek = new Set(lista.filter((x) => x.tisztseg === "PRESBITER").map((x) => x.person.id));
  for (const g of lista.filter((x) => (x.tisztseg === "GONDNOK" || x.tisztseg === "FOGONDNOK") && !presbiterek.has(x.person.id))) {
    eltresek.push(`${szemelyNev(g.person)} nincs a presbiterek között, pedig a (fő)gondnokot a presbiterek közül választják (23. §).`);
  }
  return eltresek;
}

const muted = { color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" } as const;

/** Új tisztségviselő felvétele: név szerinti keresés a gyülekezet élő tagjai között, a megbízatás kezdetével. */
function UjTag({ gyulekezetId, tisztseg, megvan, onKesz }: { gyulekezetId: string; tisztseg: string; megvan: string[]; onKesz: () => void }) {
  const [q, setQ] = useState("");
  const [talalatok, setTalalatok] = useState<Talalat[] | null>(null);
  const [kezdete, setKezdete] = useState(maIso);
  const [foglalt, setFoglalt] = useState(false);
  const [hiba, setHiba] = useState<string | null>(null);

  useEffect(() => {
    setTalalatok(null);
    if (q.trim().length < 2) return;
    let aktiv = true;
    const t = setTimeout(() => {
      api
        .get<Talalat[]>(`/api/persons?gyulekezetId=${gyulekezetId}&elhunyt=false&q=${encodeURIComponent(q.trim())}`)
        .then((r) => aktiv && setTalalatok(r.slice(0, 8)))
        .catch(() => aktiv && setHiba("A keresés nem sikerült"));
    }, 300);
    return () => {
      aktiv = false;
      clearTimeout(t);
    };
  }, [q, gyulekezetId]);

  async function felvesz(personId: string) {
    setFoglalt(true);
    setHiba(null);
    try {
      await api.post("/api/positions", { personId, tisztseg, kezdete });
      onKesz();
    } catch (e) {
      setHiba(e instanceof ApiError ? e.message : "A mentés nem sikerült");
      setFoglalt(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div className="field" style={{ flex: 1, margin: 0 }}>
          <label>Név</label>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="kezdje el beírni a nevét…" />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label>Tisztség kezdete</label>
          <DateInput value={kezdete} onChange={(e) => setKezdete(e.target.value)} />
        </div>
      </div>
      {talalatok?.map((j) => (
        <button key={j.id} type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} disabled={foglalt || megvan.includes(j.id)} onClick={() => felvesz(j.id)}>
          {szemelyNev(j)}
          {j.szuletesiDatum ? ` (${j.szuletesiDatum.slice(0, 4)})` : ""}
          {j.cim ? ` — ${j.cim}` : ""}
          {megvan.includes(j.id) ? " · már felvéve" : ""}
        </button>
      ))}
      {talalatok?.length === 0 && <span style={muted}>Nincs találat.</span>}
      {hiba && <span style={{ color: "var(--color-danger)" }}>{hiba}</span>}
    </div>
  );
}

/** A gyülekezet főgondnoka, gondnoka, presbiterei és nőszövetségi tagjai egy helyen. */
export function Tisztsegviselok({ gyulekezetId, canEdit }: { gyulekezetId: string; canEdit: boolean }) {
  const [lista, setLista] = useState<Tisztsegviselo[] | null>(null);
  const [nyitva, setNyitva] = useState<string | null>(null);
  const [hiba, setHiba] = useState<string | null>(null);

  function betolt() {
    api
      .get<Tisztsegviselo[]>(`/api/gyulekezetek/${gyulekezetId}/tisztsegek`)
      .then(setLista)
      .catch(() => setHiba("A tisztségviselők betöltése nem sikerült"));
  }
  useEffect(betolt, [gyulekezetId]);

  async function lezar(t: Tisztsegviselo) {
    if (!window.confirm(`${szemelyNev(t.person)} tisztségét mai dátummal lezárja?`)) return;
    setHiba(null);
    try {
      await api.put(`/api/positions/${t.id}/end`, {});
      betolt();
    } catch {
      setHiba("A lezárás nem sikerült");
    }
  }

  return (
    <div className="card stack">
      <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Tisztségviselők</h2>
      {hiba && <p style={{ color: "var(--color-danger)", margin: 0 }}>{hiba}</p>}
      <p style={{ ...muted, margin: 0 }}>
        Egyházközségi törvény: a presbitereket 6 évre, a főgondnokot, gondnokot és pótpresbitereket 3 évre választják; a presbiterek fele 3 évenként
        cserélődik (42. §). Tisztségre konfirmált, a választói névjegyzékben szereplő tag választható (17. §). A nőszövetség elnöke tanácskozási joggal
        vesz részt a presbitériumban (48. §).
      </p>
      {lista &&
        torvenyiEltresek(lista).map((e) => (
          <p key={e} style={{ color: "var(--color-accent)", fontSize: "var(--font-size-sm)", margin: 0 }}>
            ⚠ {e}
          </p>
        ))}
      {!lista && !hiba && <InlineLoader />}
      {lista &&
        CSOPORTOK.map((cs) => {
          const tagok = lista.filter((t) => t.tisztseg === cs.kulcs);
          return (
            <div key={cs.kulcs} className="stack" style={{ gap: 8, borderTop: "1px solid var(--color-border)", paddingTop: 10 }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <strong>
                  {cs.cim} <span style={muted}>({tagok.length})</span>
                </strong>
                {canEdit && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setNyitva(nyitva === cs.kulcs ? null : cs.kulcs)}>
                    {nyitva === cs.kulcs ? "Mégse" : `+ ${cs.uj}`}
                  </button>
                )}
              </div>
              {nyitva === cs.kulcs && (
                <UjTag
                  gyulekezetId={gyulekezetId}
                  tisztseg={cs.kulcs}
                  megvan={tagok.map((t) => t.person.id)}
                  onKesz={() => {
                    setNyitva(null);
                    betolt();
                  }}
                />
              )}
              {tagok.length === 0 && nyitva !== cs.kulcs && <span style={muted}>Nincs rögzítve.</span>}
              {tagok.map((t) => {
                const vege = lejarat(t).datum;
                const lejart = !!vege && vege <= maIso();
                return (
                  <div key={t.id} className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Link to={`/szemelyek/${t.person.id}`}>{szemelyNev(t.person)}</Link>
                      <div style={muted}>{[t.person.cim, t.person.telefon].filter(Boolean).join(" · ")}</div>
                      <div style={muted}>
                        {vege ? `${datumSzoveg(t.kezdete)} – ${datumSzoveg(vege)}` : `${datumSzoveg(t.kezdete)} óta`}
                        {lejart && <span style={{ color: "var(--color-danger)", fontWeight: 700 }}> · ⚠ lejárt</span>}
                        {t.person.elkoltozott && <span style={{ color: "var(--color-danger)", fontWeight: 700 }}> · elköltözött</span>}
                      </div>
                      {VALASZTOTT.includes(t.tisztseg) && !t.valaszto && (
                        <div style={{ color: "var(--color-accent)", fontSize: "var(--font-size-sm)" }}>
                          ⚠ Nincs a választói névjegyzékben (17. §): hiányzik a konfirmáció, a 18 év vagy a tavalyi járulék.
                        </div>
                      )}
                    </div>
                    {canEdit && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => lezar(t)}>
                        Lezárás
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
    </div>
  );
}
