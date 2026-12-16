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
  /** Miért nincs a választói névjegyzékben (17. §); null, ha rajta van. */
  akadaly: string | null;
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
function UjTag({ gyulekezetId, tisztseg: alapTisztseg, megvan, onKesz }: { gyulekezetId: string; tisztseg: string; megvan: string[]; onKesz: () => void }) {
  // A gondnok kártyáján vehető fel a főgondnok is (külön kártyája csak akkor van, ha már van főgondnok)
  const [tisztseg, setTisztseg] = useState(alapTisztseg);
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
        {alapTisztseg === "GONDNOK" && (
          <div className="field" style={{ margin: 0 }}>
            <label>Tisztség</label>
            <select value={tisztseg} onChange={(e) => setTisztseg(e.target.value)}>
              <option value="GONDNOK">Gondnok</option>
              <option value="FOGONDNOK">Főgondnok</option>
            </select>
          </div>
        )}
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

/** A gyülekezet lelkipásztora, (fő)gondnoka, presbiterei és nőszövetsége, tisztségenként külön kártyán. */
export function Tisztsegviselok({ gyulekezetId, canEdit }: { gyulekezetId: string; canEdit: boolean }) {
  const [adat, setAdat] = useState<{ lelkeszek: string[]; tisztsegek: Tisztsegviselo[] } | null>(null);
  const [nyitva, setNyitva] = useState<string | null>(null);
  const [hiba, setHiba] = useState<string | null>(null);

  function betolt() {
    api
      .get<{ lelkeszek: string[]; tisztsegek: Tisztsegviselo[] }>(`/api/gyulekezetek/${gyulekezetId}/tisztsegek`)
      .then(setAdat)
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

  if (!adat) return hiba ? <p style={{ color: "var(--color-danger)", margin: 0 }}>{hiba}</p> : <InlineLoader />;

  const lista = adat.tisztsegek;
  const eltresek = torvenyiEltresek(lista);

  function kartya(cs: (typeof CSOPORTOK)[number]) {
    const tagok = lista.filter((t) => t.tisztseg === cs.kulcs);
    return (
      <div key={cs.kulcs} className="card stack" style={{ gap: 10 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h3 className="tiszt-cim">
            {cs.cim} {tagok.length > 1 && <span className="badge-sm">{tagok.length}</span>}
          </h3>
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
        {tagok.length > 0 && (
          <div className="tiszt-tagok">
            {tagok.map((t) => {
              const vege = lejarat(t).datum;
              const lejart = !!vege && vege <= maIso();
              return (
                <div key={t.id} className="tiszt-tag">
                  <Link to={`/szemelyek/${t.person.id}`} style={{ fontWeight: 700 }}>
                    {szemelyNev(t.person)}
                  </Link>
                  {t.person.cim && <div style={muted}>{t.person.cim}</div>}
                  {t.person.telefon && <div style={muted}>{t.person.telefon}</div>}
                  <div style={muted}>{vege ? `${datumSzoveg(t.kezdete)} – ${datumSzoveg(vege)}` : `${datumSzoveg(t.kezdete)} óta`}</div>
                  {lejart && <div className="tiszt-jelzes">⚠ a megbízatás lejárt</div>}
                  {t.person.elkoltozott && <div className="tiszt-jelzes">⚠ elköltözött</div>}
                  {VALASZTOTT.includes(t.tisztseg) && t.akadaly && <div className="tiszt-jelzes">⚠ {t.akadaly}</div>}
                  {canEdit && (
                    <button type="button" className="tiszt-lezaras" onClick={() => lezar(t)}>
                      Lezárás
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const csoport = (kulcs: string) => CSOPORTOK.find((c) => c.kulcs === kulcs)!;
  const vanFogondnok = lista.some((t) => t.tisztseg === "FOGONDNOK");

  return (
    <div className="stack">
      <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Tisztségviselők</h2>
      {hiba && <p style={{ color: "var(--color-danger)", margin: 0 }}>{hiba}</p>}

      <div className="tiszt-racs">
        <div className="card stack" style={{ gap: 10 }}>
          <h3 className="tiszt-cim">Lelkipásztor</h3>
          {adat.lelkeszek.length === 0 && <span style={muted}>Nincs rögzítve.</span>}
          {adat.lelkeszek.map((nev) => (
            <div key={nev} className="tiszt-tag" style={{ fontWeight: 700 }}>
              {nev}
            </div>
          ))}
        </div>
        {vanFogondnok && kartya(csoport("FOGONDNOK"))}
        {kartya(csoport("GONDNOK"))}
      </div>

      {kartya(csoport("PRESBITER"))}
      {kartya(csoport("POTPRESBITER"))}

      <div className="tiszt-racs">
        {kartya(csoport("NOSZOVETSEGI_ELNOK"))}
        {kartya(csoport("NOSZOVETSEGI_TAG"))}
      </div>

      {eltresek.length > 0 && (
        <div className="card stack" style={{ gap: 6, borderColor: "var(--color-accent)" }}>
          {eltresek.map((e) => (
            <div key={e} className="tiszt-jelzes">
              ⚠ {e}
            </div>
          ))}
        </div>
      )}

      <details style={muted}>
        <summary style={{ cursor: "pointer" }}>Törvényi előírások</summary>
        <p style={{ margin: "8px 0 0" }}>
          A presbitereket 6 évre, a főgondnokot, gondnokot és pótpresbitereket 3 évre választják; a presbiterek fele 3 évenként cserélődik (42. §).
          Tisztségre konfirmált, a választói névjegyzékben szereplő tag választható (17. §). A nőszövetség elnöke tanácskozási joggal vesz részt a
          presbitériumban (48. §).
        </p>
      </details>
    </div>
  );
}
