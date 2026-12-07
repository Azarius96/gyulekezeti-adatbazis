import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useGyulekezetek } from "../components/GyulekezetSelect";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { IconPlus, IconTrash, IconLock, IconLockOpen } from "../components/icons";
import { canEditGyulekezet } from "../lib/types";
import { useAuth } from "../context/AuthContext";
import { DateInput } from "../components/DateInput";
import { type BurialData, type CemeteryData, type ParcellaData, type SirhelyData } from "../components/AddBurialForm";
import { szemelyNev } from "../lib/nev";
import {
  ekezetNelkul,
  eletevek,
  parcellaSorrend,
  sirSorrend,
  temetoAdatok,
  type Nyugvo,
  type Sir,
} from "../lib/temeto";

/** Egyszerre ennyi sort mutatunk egy listában, a többi gombnyomásra jön. */
const LAPMERET = 100;

type Nezet = "parcellak" | "nevsor" | "megvaltasok";
type Beallit = (valtozas: Record<string, string | null>) => void;

export function Temeto() {
  const { user } = useAuth();
  const gyulekezetek = useGyulekezetek();
  const [gyulekezetId] = useSelectedGyulekezet();
  const [params, setParams] = useSearchParams();

  const [cemeteries, setCemeteries] = useState<CemeteryData[] | null>(null);
  const [showNewCemetery, setShowNewCemetery] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function loadCemeteries() {
    const query = new URLSearchParams();
    if (gyulekezetId) query.set("gyulekezetId", gyulekezetId);
    api
      .get<CemeteryData[]>(`/api/temeto?${query.toString()}`)
      .then((adat) => {
        setCemeteries(adat);
        setError(null);
      })
      .catch(() => setError("Nem sikerült betölteni a temetőket"));
  }

  useEffect(() => {
    loadCemeteries();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gyulekezetId]);

  // A nézet állapota a címsorban van, így egy adatlapról visszalépve ugyanott folytatható a keresés.
  const beallit: Beallit = (valtozas) => {
    setParams(
      (elozo) => {
        const uj = new URLSearchParams(elozo);
        for (const [kulcs, ertek] of Object.entries(valtozas)) {
          if (ertek) uj.set(kulcs, ertek);
          else uj.delete(kulcs);
        }
        return uj;
      },
      { replace: true }
    );
  };

  const activeGyulekezetId = gyulekezetId || gyulekezetek[0]?.id || "";
  // A legtöbb temetéssel bíró temető áll elöl (ez nyílik meg elsőként)
  const rendezett = useMemo(
    () => [...(cemeteries ?? [])].sort((a, b) => temetesSzam(b) - temetesSzam(a) || a.nev.localeCompare(b.nev, "hu")),
    [cemeteries]
  );
  const adatok = useMemo(() => temetoAdatok(rendezett), [rendezett]);

  const kereses = params.get("q") ?? "";
  const temeto = rendezett.find((c) => c.id === params.get("t")) ?? rendezett[0];
  const nyitottSir = adatok.sirok.find((s) => s.sirhely.id === params.get("sir"));
  const nyisd = (sir: Sir) => beallit({ sir: sir.sirhely.id });

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div style={{ flex: "1 1 320px" }}>
          <h1 style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>Temető</h1>
          <p style={{ color: "var(--color-text-muted)", margin: "6px 0 0", fontSize: "var(--font-size-sm)" }}>
            Temetést az elhunyt adatlapján, az "Áthelyezés a temetőbe" gombbal lehet rögzíteni.
          </p>
        </div>
        {canEditGyulekezet(user, activeGyulekezetId) && (
          <button className="btn btn-secondary btn-sm" onClick={() => setShowNewCemetery((v) => !v)}>
            {showNewCemetery ? "Mégse" : (
              <>
                <IconPlus style={{ width: 16, height: 16 }} /> Új temető
              </>
            )}
          </button>
        )}
      </div>

      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}

      {showNewCemetery && (
        <NewCemeteryForm
          gyulekezetId={activeGyulekezetId}
          onCreated={() => {
            setShowNewCemetery(false);
            loadCemeteries();
          }}
        />
      )}

      {cemeteries === null && !error && <p style={{ color: "var(--color-text-muted)" }}>Betöltés…</p>}
      {cemeteries?.length === 0 && <p style={{ color: "var(--color-text-muted)" }}>Még nincs felvéve temető.</p>}

      {temeto && (
        <>
          <input
            type="search"
            className="temeto-kereso"
            aria-label="Keresés a temetőben"
            placeholder="Keresés: név, sírhely (pl. III/45), gondozó…"
            value={kereses}
            onChange={(e) => beallit({ q: e.target.value })}
          />

          {kereses.trim() ? (
            <Talalatok kereses={kereses} sirok={adatok.sirok} nyugvok={adatok.nyugvok} tobbTemeto={rendezett.length > 1} nyisd={nyisd} />
          ) : (
            <>
              {rendezett.length > 1 && (
                <div className="row" style={{ gap: 8 }}>
                  {rendezett.map((c) => (
                    <button
                      key={c.id}
                      className={c.id === temeto.id ? "btn btn-sm" : "btn btn-secondary btn-sm"}
                      onClick={() => beallit({ t: c.id, p: null, betu: null, szuro: null })}
                    >
                      {c.nev}
                    </button>
                  ))}
                </div>
              )}
              <TemetoNezet
                key={temeto.id}
                cemetery={temeto}
                sirok={adatok.sirok.filter((s) => s.cemetery.id === temeto.id)}
                nyugvok={adatok.nyugvok.filter((n) => n.cemetery.id === temeto.id)}
                params={params}
                beallit={beallit}
                nyisd={nyisd}
                onChanged={loadCemeteries}
                canEdit={canEditGyulekezet(user, temeto.gyulekezetId)}
              />
            </>
          )}
        </>
      )}

      {nyitottSir && (
        <SirPanel
          key={nyitottSir.sirhely.id}
          sir={nyitottSir}
          onClose={() => beallit({ sir: null })}
          onChanged={loadCemeteries}
          canEdit={canEditGyulekezet(user, nyitottSir.cemetery.gyulekezetId)}
        />
      )}
    </div>
  );
}

function temetesSzam(c: CemeteryData): number {
  return (c.burials?.length ?? 0) + c.parcellak.reduce((s, p) => s + p.sirhelyek.reduce((n, sh) => n + sh.burials.length, 0), 0);
}

function NewCemeteryForm({ gyulekezetId, onCreated }: { gyulekezetId: string; onCreated: () => void }) {
  const [nev, setNev] = useState("");
  const [cim, setCim] = useState("");
  const [telekkonyvSzam, setTelekkonyvSzam] = useState("");
  const [helyrajziSzam, setHelyrajziSzam] = useState("");
  const [teruletNm, setTeruletNm] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!gyulekezetId) {
      setError("Nincs kiválasztva gyülekezet");
      return;
    }
    setError(null);
    try {
      await api.post("/api/temeto/cemeteries", {
        gyulekezetId,
        nev,
        cim: cim || null,
        telekkonyvSzam: telekkonyvSzam || null,
        helyrajziSzam: helyrajziSzam || null,
        teruletNm: teruletNm ? Number(teruletNm) : null,
      });
      onCreated();
    } catch {
      setError("Nem sikerült létrehozni a temetőt");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card stack">
      <h3 style={{ margin: 0 }}>Új temető</h3>
      <p style={{ color: "var(--color-text-muted)", margin: 0, fontSize: "var(--font-size-sm)" }}>
        A telekkönyvi adatok megadása nem kötelező - egy kisebb gyülekezet enélkül is felveheti a temetőt.
      </p>
      <div className="row">
        <div className="field" style={{ flex: 1 }}>
          <label>Név</label>
          <input required value={nev} onChange={(e) => setNev(e.target.value)} placeholder="pl. Református temető" />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label>Cím</label>
          <input value={cim} onChange={(e) => setCim(e.target.value)} />
        </div>
      </div>
      <div className="row">
        <div className="field">
          <label>Telekkönyvi szám</label>
          <input value={telekkonyvSzam} onChange={(e) => setTelekkonyvSzam(e.target.value)} />
        </div>
        <div className="field">
          <label>Helyrajzi szám</label>
          <input value={helyrajziSzam} onChange={(e) => setHelyrajziSzam(e.target.value)} />
        </div>
        <div className="field">
          <label>Terület (m²)</label>
          <input type="number" value={teruletNm} onChange={(e) => setTeruletNm(e.target.value)} />
        </div>
      </div>
      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}
      <button className="btn" type="submit" style={{ alignSelf: "flex-start" }}>
        Létrehozás
      </button>
    </form>
  );
}

/** Lista, amely hosszú találatsornál laponként bővül. */
function Lapozott<T>({ elemek, sor }: { elemek: T[]; sor: (elem: T) => ReactNode }) {
  const [hany, setHany] = useState(LAPMERET);
  return (
    <>
      {elemek.slice(0, hany).map(sor)}
      {elemek.length > hany && (
        <button className="btn btn-secondary btn-sm" style={{ alignSelf: "center", marginTop: 8 }} onClick={() => setHany((h) => h + LAPMERET)}>
          További sorok ({elemek.length - hany})
        </button>
      )}
    </>
  );
}

function LejaratJelzes({ sir }: { sir: Sir }) {
  if (!sir.lejarat) return <span className="temeto-halvany">—</span>;
  const ev = sir.lejarat.slice(0, 4);
  if (sir.allapot === "lejart") return <span className="badge-sm temeto-lejart">lejárt {ev}</span>;
  if (sir.allapot === "hamarosan") return <span className="badge-sm temeto-hamarosan">lejár {ev}</span>;
  return <span className="temeto-halvany">{ev}-ig</span>;
}

/** Ki nyugszik a sírban - ha még senki, akkor mit tudunk róla. */
function SirLakoi({ sir }: { sir: Sir }) {
  if (sir.sirhely.burials.length > 0) {
    return (
      <span className="temeto-nevek">
        {sir.sirhely.burials.map((b) => (
          <span key={b.id}>
            {szemelyNev(b.person)} <span className="temeto-halvany">{eletevek(b.person)}</span>
          </span>
        ))}
      </span>
    );
  }
  const tudott = sir.reszek.find((r) => r.kulcs === "Élő egyháztag helye" || r.kulcs === "A névjegyzékben halálozási adat nélkül");
  return <span className="temeto-halvany">{tudott ? `${tudott.kulcs}: ${tudott.ertek}` : "nincs rögzített temetés"}</span>;
}

function SirSorok({ sirok, nyisd, tobbTemeto }: { sirok: Sir[]; nyisd: (s: Sir) => void; tobbTemeto?: boolean }) {
  return (
    <div className="temeto-lista">
      <div className="temeto-sor temeto-sor--sir temeto-fejlec">
        <span>Sírhely</span>
        <span>Itt nyugszanak</span>
        <span>Gondozó / megváltó</span>
        <span>Megváltás</span>
      </div>
      <Lapozott
        elemek={sirok}
        sor={(s) => (
          <button key={s.sirhely.id} type="button" className="temeto-sor temeto-sor--sir list-row" onClick={() => nyisd(s)}>
            <span className="temeto-szam">
              {s.parcella.jelzes} / {s.sirhely.jelzes}
              {s.sirhely.lezart && <IconLock style={{ width: 14, height: 14, marginLeft: 6 }} />}
              {tobbTemeto && <small className="temeto-halvany">{s.cemetery.nev}</small>}
            </span>
            <SirLakoi sir={s} />
            <span className="temeto-halvany">{s.gondozo ?? ""}</span>
            <span>
              <LejaratJelzes sir={s} />
            </span>
          </button>
        )}
      />
    </div>
  );
}

function NevSorok({ nyugvok, nyisd, tobbTemeto }: { nyugvok: Nyugvo[]; nyisd: (s: Sir) => void; tobbTemeto?: boolean }) {
  return (
    <div className="temeto-lista">
      <div className="temeto-sor temeto-sor--nev temeto-fejlec">
        <span>Név</span>
        <span>Élt</span>
        <span>Parcella / sírhely</span>
      </div>
      <Lapozott
        elemek={nyugvok}
        sor={(n) => {
          const tartalom = (
            <>
              <strong>{n.nev}</strong>
              <span className="temeto-halvany">{eletevek(n.burial.person)}</span>
              <span>
                {n.sir ? `${n.sir.parcella.jelzes} / ${n.sir.sirhely.jelzes}` : <span className="temeto-halvany">parcella nélkül</span>}
                {tobbTemeto && <small className="temeto-halvany">{n.cemetery.nev}</small>}
              </span>
            </>
          );
          return n.sir ? (
            <button key={n.burial.id} type="button" className="temeto-sor temeto-sor--nev list-row" onClick={() => nyisd(n.sir!)}>
              {tartalom}
            </button>
          ) : (
            <Link key={n.burial.id} to={`/szemelyek/${n.burial.person.id}`} className="temeto-sor temeto-sor--nev list-row">
              {tartalom}
            </Link>
          );
        }}
      />
    </div>
  );
}

function Talalatok({
  kereses,
  sirok,
  nyugvok,
  tobbTemeto,
  nyisd,
}: {
  kereses: string;
  sirok: Sir[];
  nyugvok: Nyugvo[];
  tobbTemeto: boolean;
  nyisd: (s: Sir) => void;
}) {
  const szoveg = ekezetNelkul(kereses).trim();
  const szavak = szoveg.split(/\s+/).filter(Boolean);
  // "III/45" alakú keresés: pontosan az adott parcella adott sírhelye
  const hely = szoveg.match(/^(.+?)\s*\/\s*(.+)$/);

  const nevTalalat = hely ? [] : nyugvok.filter((n) => szavak.every((sz) => n.keresoszoveg.includes(sz)));
  const nevSirjai = new Set(nevTalalat.map((n) => n.sir?.sirhely.id));
  const sirTalalat = hely
    ? sirok.filter((s) => ekezetNelkul(s.parcella.jelzes) === hely[1] && ekezetNelkul(s.sirhely.jelzes) === hely[2])
    : sirok.filter((s) => !nevSirjai.has(s.sirhely.id) && szavak.every((sz) => s.keresoszoveg.includes(sz)));

  if (nevTalalat.length === 0 && sirTalalat.length === 0) {
    return <p style={{ color: "var(--color-text-muted)" }}>Nincs találat erre: "{kereses.trim()}".</p>;
  }
  return (
    <div className="stack" key={szoveg}>
      {nevTalalat.length > 0 && (
        <div className="card stack">
          <h2 className="temeto-cim">Itt nyugszik ({nevTalalat.length})</h2>
          <NevSorok nyugvok={nevTalalat} nyisd={nyisd} tobbTemeto={tobbTemeto} />
        </div>
      )}
      {sirTalalat.length > 0 && (
        <div className="card stack">
          <h2 className="temeto-cim">
            {hely ? "Sírhely" : "Sírhelyek gondozó, megváltó vagy megjegyzés alapján"} ({sirTalalat.length})
          </h2>
          <SirSorok sirok={sirTalalat} nyisd={nyisd} tobbTemeto={tobbTemeto} />
        </div>
      )}
    </div>
  );
}

function TemetoNezet({
  cemetery,
  sirok,
  nyugvok,
  params,
  beallit,
  nyisd,
  onChanged,
  canEdit,
}: {
  cemetery: CemeteryData;
  sirok: Sir[];
  nyugvok: Nyugvo[];
  params: URLSearchParams;
  beallit: Beallit;
  nyisd: (s: Sir) => void;
  onChanged: () => void;
  canEdit: boolean;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const nezet = (params.get("nezet") as Nezet | null) ?? "parcellak";
  const lejarok = sirok.filter((s) => s.allapot === "lejart" || s.allapot === "hamarosan").length;

  async function removeCemetery() {
    await api.delete(`/api/temeto/cemeteries/${cemetery.id}`);
    onChanged();
  }

  return (
    <div className="card stack">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <strong style={{ fontSize: "var(--font-size-lg)" }}>{cemetery.nev}</strong>
          <div className="temeto-halvany">
            {cemetery.cim && <>{cemetery.cim} · </>}
            {nyugvok.length} elhunyt · {cemetery.parcellak.length} parcella · {sirok.length} sírhely
            {cemetery.telekkonyvSzam && <> · telekkönyv: {cemetery.telekkonyvSzam}</>}
            {cemetery.helyrajziSzam && <> · helyrajzi szám: {cemetery.helyrajziSzam}</>}
            {cemetery.teruletNm && <> · {cemetery.teruletNm} m²</>}
          </div>
        </div>
        {canEdit &&
          (!confirmDelete ? (
            <button className="btn-icon btn-icon-danger" title="Temető törlése" onClick={() => setConfirmDelete(true)}>
              <IconTrash style={{ width: 18, height: 18 }} />
            </button>
          ) : (
            <span className="row" style={{ alignItems: "center" }}>
              <span style={{ color: "var(--color-danger)" }}>Biztosan törli (minden parcellával, sírhellyel együtt)?</span>
              <button className="btn btn-danger btn-sm" onClick={removeCemetery}>
                Igen, törlöm
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => setConfirmDelete(false)}>
                Mégse
              </button>
            </span>
          ))}
      </div>

      <div className="temeto-fulek" role="tablist">
        {(
          [
            ["parcellak", "Parcellák"],
            ["nevsor", "Névsor"],
            ["megvaltasok", `Lejáró megváltások (${lejarok})`],
          ] as const
        ).map(([id, cimke]) => (
          <button key={id} role="tab" aria-selected={nezet === id} className="temeto-ful" onClick={() => beallit({ nezet: id === "parcellak" ? null : id })}>
            {cimke}
          </button>
        ))}
      </div>

      {nezet === "parcellak" && (
        <ParcellaNezet cemetery={cemetery} sirok={sirok} nyugvok={nyugvok} params={params} beallit={beallit} nyisd={nyisd} onChanged={onChanged} canEdit={canEdit} />
      )}
      {nezet === "nevsor" && <NevsorNezet nyugvok={nyugvok} betu={params.get("betu")} beallit={beallit} nyisd={nyisd} />}
      {nezet === "megvaltasok" && <MegvaltasNezet sirok={sirok} nyisd={nyisd} />}
    </div>
  );
}

const SZUROK = [
  ["mind", "Mind", (_: Sir) => true],
  ["temetes", "Van temetés", (s: Sir) => s.sirhely.burials.length > 0],
  ["ures", "Nincs temetés", (s: Sir) => s.sirhely.burials.length === 0],
  ["lejaro", "Lejárt vagy lejáró", (s: Sir) => s.allapot === "lejart" || s.allapot === "hamarosan"],
] as const;

function ParcellaNezet({
  cemetery,
  sirok,
  nyugvok,
  params,
  beallit,
  nyisd,
  onChanged,
  canEdit,
}: {
  cemetery: CemeteryData;
  sirok: Sir[];
  nyugvok: Nyugvo[];
  params: URLSearchParams;
  beallit: Beallit;
  nyisd: (s: Sir) => void;
  onChanged: () => void;
  canEdit: boolean;
}) {
  const parcellak = [...cemetery.parcellak].sort(parcellaSorrend);
  const parcellaNelkul = nyugvok.filter((n) => !n.sir);
  const nelkulValasztva = parcellaNelkul.length > 0 && (params.get("p") === "nincs" || parcellak.length === 0);
  const parcella: ParcellaData | undefined = nelkulValasztva ? undefined : parcellak.find((p) => p.id === params.get("p")) ?? parcellak[0];
  const szuro = SZUROK.find(([id]) => id === params.get("szuro")) ?? SZUROK[0];

  const parcellaSirok = sirok.filter((s) => s.parcella.id === parcella?.id).sort((a, b) => sirSorrend(a.sirhely, b.sirhely));

  const [ujParcella, setUjParcella] = useState<string | null>(null);
  const [ujSirhely, setUjSirhely] = useState<string | null>(null);

  async function addParcella(e: FormEvent) {
    e.preventDefault();
    if (!ujParcella) return;
    await api.post("/api/temeto/parcellak", { cemeteryId: cemetery.id, jelzes: ujParcella });
    setUjParcella(null);
    onChanged();
  }

  async function addSirhely(e: FormEvent) {
    e.preventDefault();
    if (!ujSirhely || !parcella) return;
    await api.post("/api/temeto/sirhelyek", { parcellaId: parcella.id, jelzes: ujSirhely });
    setUjSirhely(null);
    onChanged();
  }

  async function removeParcella() {
    if (!parcella) return;
    await api.delete(`/api/temeto/parcellak/${parcella.id}`);
    beallit({ p: null });
    onChanged();
  }

  return (
    <div className="stack">
      <div className="temeto-parcellak">
        {parcellak.map((p) => (
          <button key={p.id} type="button" className="temeto-parcella" aria-pressed={p.id === parcella?.id} onClick={() => { setUjSirhely(null); beallit({ p: p.id }); }}>
            <strong>{p.jelzes}</strong>
            <small>{p.sirhelyek.length} sírhely</small>
          </button>
        ))}
        {parcellaNelkul.length > 0 && (
          <button type="button" className="temeto-parcella" aria-pressed={nelkulValasztva} onClick={() => beallit({ p: "nincs" })}>
            <strong>Parcella nélkül</strong>
            <small>{parcellaNelkul.length} temetés</small>
          </button>
        )}
        {canEdit && ujParcella === null && (
          <button type="button" className="temeto-parcella temeto-parcella--uj" onClick={() => setUjParcella("")}>
            <IconPlus style={{ width: 16, height: 16 }} />
            <small>Új parcella</small>
          </button>
        )}
      </div>

      {ujParcella !== null && (
        <form onSubmit={addParcella} className="row">
          <input required autoFocus value={ujParcella} onChange={(e) => setUjParcella(e.target.value)} placeholder="pl. A sor" />
          <button className="btn btn-secondary btn-sm" type="submit">
            Hozzáadás
          </button>
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => setUjParcella(null)}>
            Mégse
          </button>
        </form>
      )}

      {nelkulValasztva && <NevSorok nyugvok={parcellaNelkul} nyisd={nyisd} />}

      {parcella && (
        <>
          <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
            <div className="row" style={{ gap: 6 }}>
              {SZUROK.map(([id, cimke, illik]) => (
                <button key={id} type="button" className="temeto-szuro" aria-pressed={szuro[0] === id} onClick={() => beallit({ szuro: id === "mind" ? null : id })}>
                  {cimke} ({parcellaSirok.filter(illik).length})
                </button>
              ))}
            </div>
            {canEdit && (
              <div className="row" style={{ gap: 8 }}>
                {ujSirhely === null ? (
                  <button className="btn btn-secondary btn-sm" onClick={() => setUjSirhely("")}>
                    <IconPlus style={{ width: 16, height: 16 }} /> Új sírhely
                  </button>
                ) : (
                  <form onSubmit={addSirhely} className="row" style={{ gap: 8 }}>
                    <input required autoFocus value={ujSirhely} onChange={(e) => setUjSirhely(e.target.value)} placeholder="Sírhely száma" />
                    <button className="btn btn-secondary btn-sm" type="submit">
                      Hozzáadás
                    </button>
                    <button className="btn btn-secondary btn-sm" type="button" onClick={() => setUjSirhely(null)}>
                      Mégse
                    </button>
                  </form>
                )}
                {parcellaSirok.length === 0 && (
                  <button className="btn-icon btn-icon-danger" title="Parcella törlése" onClick={removeParcella}>
                    <IconTrash style={{ width: 16, height: 16 }} />
                  </button>
                )}
              </div>
            )}
          </div>
          <SirSorok key={`${parcella.id}-${szuro[0]}`} sirok={parcellaSirok.filter(szuro[2])} nyisd={nyisd} />
        </>
      )}

      {parcellak.length === 0 && parcellaNelkul.length === 0 && <p className="temeto-halvany">Még nincs parcella és temetés.</p>}
    </div>
  );
}

function NevsorNezet({ nyugvok, betu, beallit, nyisd }: { nyugvok: Nyugvo[]; betu: string | null; beallit: Beallit; nyisd: (s: Sir) => void }) {
  const rendezett = [...nyugvok].sort((a, b) => a.nev.localeCompare(b.nev, "hu"));
  // az ékezetes kezdőbetű az alapbetűhöz tartozik (A és Á együtt)
  const kezdobetu = (n: Nyugvo) => ekezetNelkul(n.nev.charAt(0)).toLocaleUpperCase("hu");
  const betuk = [...new Set(rendezett.map(kezdobetu))];
  const valasztott = betu && betuk.includes(betu) ? betu : betuk[0];
  if (!valasztott) return <p className="temeto-halvany">Még nincs rögzített temetés.</p>;
  return (
    <div className="stack">
      <div className="row" style={{ gap: 4 }}>
        {betuk.map((b) => (
          <button key={b} type="button" className="temeto-szuro temeto-betu" aria-pressed={b === valasztott} onClick={() => beallit({ betu: b })}>
            {b}
          </button>
        ))}
      </div>
      <NevSorok key={valasztott} nyugvok={rendezett.filter((n) => kezdobetu(n) === valasztott)} nyisd={nyisd} />
    </div>
  );
}

function MegvaltasNezet({ sirok, nyisd }: { sirok: Sir[]; nyisd: (s: Sir) => void }) {
  // a hamarosan lejárók időrendben, a már lejártak a legfrissebbel kezdve
  const hamarosan = sirok.filter((s) => s.allapot === "hamarosan").sort((a, b) => a.lejarat!.localeCompare(b.lejarat!));
  const lejart = sirok.filter((s) => s.allapot === "lejart").sort((a, b) => b.lejarat!.localeCompare(a.lejarat!));
  const [melyik, setMelyik] = useState<"hamarosan" | "lejart">(hamarosan.length > 0 ? "hamarosan" : "lejart");
  const lista = melyik === "hamarosan" ? hamarosan : lejart;
  return (
    <div className="stack">
      <div className="row" style={{ gap: 6 }}>
        <button type="button" className="temeto-szuro" aria-pressed={melyik === "hamarosan"} onClick={() => setMelyik("hamarosan")}>
          Egy éven belül lejár ({hamarosan.length})
        </button>
        <button type="button" className="temeto-szuro" aria-pressed={melyik === "lejart"} onClick={() => setMelyik("lejart")}>
          Már lejárt ({lejart.length})
        </button>
      </div>
      {lista.length > 0 ? <SirSorok key={melyik} sirok={lista} nyisd={nyisd} /> : <p className="temeto-halvany">Nincs ilyen megváltás.</p>}
    </div>
  );
}

/** Egy sírhely minden adata és művelete, az oldal fölé csúszó panelen. */
function SirPanel({ sir, onClose, onChanged, canEdit }: { sir: Sir; onClose: () => void; onChanged: () => void; canEdit: boolean }) {
  const sirhely: SirhelyData = sir.sirhely;
  const [showPurchaseForm, setShowPurchaseForm] = useState(false);
  const [megjegyzes, setMegjegyzes] = useState<string | null>(null);

  useEffect(() => {
    const billentyu = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", billentyu);
    return () => window.removeEventListener("keydown", billentyu);
  }, [onClose]);

  async function mentMegjegyzes(e: FormEvent) {
    e.preventDefault();
    await api.put(`/api/temeto/sirhelyek/${sirhely.id}`, { megjegyzes: megjegyzes?.trim() || null });
    setMegjegyzes(null);
    onChanged();
  }

  async function toggleLezart() {
    await api.put(`/api/temeto/sirhelyek/${sirhely.id}`, { lezart: !sirhely.lezart });
    onChanged();
  }

  async function removeSirhely() {
    await api.delete(`/api/temeto/sirhelyek/${sirhely.id}`);
    onClose();
    onChanged();
  }

  const ures = sirhely.burials.length === 0 && sirhely.purchases.length === 0;

  return (
    <div className="temeto-hatter" onClick={onClose}>
      <aside className="temeto-panel stack" role="dialog" aria-modal="true" aria-label="Sírhely adatai" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "nowrap" }}>
          <div>
            <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>
              {sir.parcella.jelzes} / {sirhely.jelzes}
            </h2>
            <div className="temeto-halvany">parcella / sírhely · {sir.cemetery.nev}</div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={onClose}>
            Bezárás
          </button>
        </div>

        <div className="row" style={{ gap: 8 }}>
          {sirhely.lezart && (
            <span className="badge-sm">
              <IconLock style={{ width: 13, height: 13 }} /> zárt sírhely
            </span>
          )}
          {sir.lejarat && <LejaratJelzes sir={sir} />}
        </div>

        <section className="stack" style={{ gap: 8 }}>
          <h3 className="temeto-alcim">Itt nyugszanak ({sirhely.burials.length})</h3>
          {sirhely.burials.length === 0 && <span className="temeto-halvany">Nincs rögzített temetés.</span>}
          {sirhely.burials.map((b: BurialData) => (
            <div key={b.id} className="temeto-doboz">
              <Link to={`/szemelyek/${b.person.id}`}>
                <strong>{szemelyNev(b.person)}</strong>
              </Link>{" "}
              <span className="temeto-halvany">{eletevek(b.person)}</span>
              {(b.datuma || b.halottiAnyakonyviSzam) && (
                <div className="temeto-halvany">
                  {b.datuma && <>temetés: {b.datuma.slice(0, 10)}</>}
                  {b.datuma && b.halottiAnyakonyviSzam && " · "}
                  {b.halottiAnyakonyviSzam && <>anyakönyvi szám: {b.halottiAnyakonyviSzam}</>}
                </div>
              )}
              {b.jegyzet && <div className="temeto-halvany">{b.jegyzet}</div>}
            </div>
          ))}
        </section>

        {sirhely.purchases.length > 0 && (
          <section className="stack" style={{ gap: 8 }}>
            <h3 className="temeto-alcim">Megváltás</h3>
            {sirhely.purchases.map((p) => (
              <div key={p.id} className="temeto-doboz">
                {p.megvaltoPerson ? <Link to={`/szemelyek/${p.megvaltoPerson.id}`}>{p.megvaltoNeve}</Link> : <strong>{p.megvaltoNeve}</strong>}
                <div className="temeto-halvany">
                  lejárat: {p.lejarat.slice(0, 10)}
                  {p.datuma && <> · megváltva: {p.datuma.slice(0, 10)}</>}
                  {p.osszeg !== null && <> · {p.osszeg} lej</>}
                </div>
              </div>
            ))}
          </section>
        )}

        {(sir.reszek.length > 0 || megjegyzes !== null) && (
          <section className="stack" style={{ gap: 8 }}>
            <h3 className="temeto-alcim">Megjegyzés</h3>
            {megjegyzes === null ? (
              <dl className="temeto-adatok">
                {sir.reszek.map((r, i) => (
                  <div key={i}>
                    {r.kulcs && <dt>{r.kulcs}</dt>}
                    <dd>{r.ertek}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <form onSubmit={mentMegjegyzes} className="stack" style={{ gap: 8 }}>
                <textarea autoFocus rows={5} value={megjegyzes} onChange={(e) => setMegjegyzes(e.target.value)} />
                <button className="btn btn-sm" type="submit" style={{ alignSelf: "flex-start" }}>
                  Mentés
                </button>
              </form>
            )}
          </section>
        )}

        {canEdit && (
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-secondary btn-sm" onClick={() => setMegjegyzes((v) => (v === null ? sirhely.megjegyzes ?? "" : null))}>
              {megjegyzes === null ? "Megjegyzés szerkesztése" : "Szerkesztés elvetése"}
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => setShowPurchaseForm((v) => !v)}>
              {showPurchaseForm ? "Mégse" : "Megváltás rögzítése"}
            </button>
            <button className="btn btn-secondary btn-sm" onClick={toggleLezart}>
              {sirhely.lezart ? <IconLockOpen style={{ width: 16, height: 16 }} /> : <IconLock style={{ width: 16, height: 16 }} />}
              {sirhely.lezart ? "Feloldás" : "Lezárás"}
            </button>
            {ures && (
              <button className="btn btn-danger btn-sm" onClick={removeSirhely}>
                <IconTrash style={{ width: 16, height: 16 }} /> Sírhely törlése
              </button>
            )}
          </div>
        )}

        {showPurchaseForm && (
          <AddGravePurchaseForm
            sirhelyId={sirhely.id}
            gyulekezetId={sir.cemetery.gyulekezetId}
            onDone={() => {
              setShowPurchaseForm(false);
              onChanged();
            }}
          />
        )}
      </aside>
    </div>
  );
}

function AddGravePurchaseForm({ sirhelyId, gyulekezetId, onDone }: { sirhelyId: string; gyulekezetId: string; onDone: () => void }) {
  const [megvaltoNeve, setMegvaltoNeve] = useState("");
  const [datuma, setDatuma] = useState(new Date().toISOString().slice(0, 10));
  const [osszeg, setOsszeg] = useState("");
  // Az utoljára automatikusan (a beállított ár alapján) kitöltött érték - amíg az
  // összeg mező ezzel egyezik, dátumváltáskor felülírható; ha a felhasználó
  // kézzel módosította, onnantól nem nyúlunk hozzá.
  const [autoOsszeg, setAutoOsszeg] = useState<string | null>(null);
  const [noConfig, setNoConfig] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const ev = new Date(datuma).getFullYear();
    if (!gyulekezetId || Number.isNaN(ev)) return;
    api
      .get<{ osszeg: number | null; ervenyessegEv: number | null }>(
        `/api/temeto/grave-price?gyulekezetId=${gyulekezetId}&ev=${ev}`
      )
      .then((res) => {
        setNoConfig(res.osszeg === null);
        const nextValue = res.osszeg !== null ? String(res.osszeg) : "";
        setOsszeg((current) => (autoOsszeg === null || current === autoOsszeg ? nextValue : current));
        setAutoOsszeg(nextValue);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gyulekezetId, datuma]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post("/api/temeto/grave-purchases", {
        sirhelyId,
        megvaltoNeve,
        datuma,
        ...(osszeg ? { osszeg: Number(osszeg) } : {}),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nem sikerült rögzíteni");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ alignItems: "center", flexWrap: "wrap" }}>
        <input required placeholder="Megváltó neve" value={megvaltoNeve} onChange={(e) => setMegvaltoNeve(e.target.value)} />
        <DateInput value={datuma} onChange={(e) => setDatuma(e.target.value)} />
        <input
          type="number"
          placeholder={noConfig ? "Nincs beállított ár - adja meg" : "Összeg"}
          style={{ width: 220 }}
          value={osszeg}
          onChange={(e) => setOsszeg(e.target.value)}
        />
        <button className="btn btn-secondary btn-sm" type="submit" disabled={saving}>
          Mentés
        </button>
      </div>
      {!noConfig && autoOsszeg && (
        <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
          Az összeg a beállított sírhelyárral van előtöltve - szükség esetén szerkeszthető.
        </span>
      )}
      {error && <span style={{ color: "var(--color-danger)" }}>{error}</span>}
    </form>
  );
}
