import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useGyulekezetek } from "../components/GyulekezetSelect";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { IconPlus, IconTrash, IconLock, IconLockOpen, IconBook, IconChevronRight, IconMapPin } from "../components/icons";
import { canEditGyulekezet } from "../lib/types";
import { useAuth } from "../context/AuthContext";
import { usePaymentSession } from "../context/PaymentSessionContext";
import { useNyugta } from "../lib/nyugtaValasztas";
import { NyugtaMezo } from "../components/NyugtaMezo";
import { nyugtaFelirat } from "../lib/nyugta";
import { DateInput } from "../components/DateInput";
import { TemetoFejkep, Kopjafa } from "../components/TemetoKepek";
import { type BurialData, type CemeteryData, type ParcellaData, type SirhelyData } from "../components/AddBurialForm";
import { szemelyNev } from "../lib/nev";
import {
  ADAT_NELKUL,
  ELO_HELY,
  ekezetNelkul,
  eletevek,
  helyKereses,
  parcellaNev,
  parcellaSorrend,
  parcellazott,
  sirFeliratai,
  sirHelye,
  sirhelySzam,
  sirSorrend,
  temetesSzam,
  temetoAdatok,
  temetoSorrend,
  type BejegyzettNev,
  type Nyugvo,
  type Sir,
} from "../lib/temeto";
import { maiNap } from "../lib/datum";

/** Egyszerre ennyi sort mutatunk egy listában, a többi gombnyomásra jön. */
const LAPMERET = 100;

/** A nézet állapotának módosítása. `lepes`: új oldal az előzményekben (a böngésző Vissza gombja ide tér vissza). */
type Beallit = (valtozas: Record<string, string | null>, lepes?: boolean) => void;

/** Minden, ami egy temetőn belüli helyzetet jelöl - szintváltáskor törlendő. */
const URES_HELY = { t: null, p: null, nezet: null, ful: null, betu: null, szuro: null, melyik: null, mt: null, sir: null };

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

  // A nézet állapota a címsorban van, így egy adatlapról visszalépve ugyanott folytatható a böngészés.
  const beallit: Beallit = (valtozas, lepes) => {
    setParams(
      (elozo) => {
        const uj = new URLSearchParams(elozo);
        for (const [kulcs, ertek] of Object.entries(valtozas)) {
          if (ertek) uj.set(kulcs, ertek);
          else uj.delete(kulcs);
        }
        return uj;
      },
      { replace: !lepes }
    );
  };

  const activeGyulekezetId = gyulekezetId || gyulekezetek[0]?.id || "";
  const rendezett = useMemo(() => [...(cemeteries ?? [])].sort(temetoSorrend), [cemeteries]);
  const adatok = useMemo(() => temetoAdatok(rendezett), [rendezett]);

  const kereses = params.get("q") ?? "";
  const megvaltasok = params.get("nezet") === "megvaltasok";
  const egyetlen = rendezett.length === 1;
  const temeto = rendezett.find((c) => c.id === params.get("t")) ?? (egyetlen ? rendezett[0] : undefined);
  const nyitottSir = adatok.sirok.find((s) => s.sirhely.id === params.get("sir"));
  const nyisd = (sir: Sir) => beallit({ sir: sir.sirhely.id });
  const fooldalra = () => beallit(URES_HELY, true);

  return (
    <div className="stack temeto-oldal">
      <TemetoFejkep />

      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}
      {cemeteries === null && !error && <p className="temeto-halvany">Betöltés…</p>}

      {rendezett.length > 0 && (
        <input
          type="search"
          className="temeto-kereso"
          aria-label="Keresés a temetőben"
          placeholder="Kit keres? Név, sírhely (pl. III/45), gondozó…"
          value={kereses}
          onChange={(e) => beallit({ q: e.target.value })}
        />
      )}

      {kereses.trim() ? (
        <Talalatok kereses={kereses} sirok={adatok.sirok} nyugvok={adatok.nyugvok} tobbTemeto={!egyetlen} nyisd={nyisd} />
      ) : megvaltasok ? (
        <>
          <Utvonal fooldalra={fooldalra} lepesek={[{ cimke: "Sírhelymegváltások" }]} />
          <MegvaltasNezet temetok={rendezett.filter((c) => sirhelySzam(c) > 0)} sirok={adatok.sirok} params={params} beallit={beallit} nyisd={nyisd} />
        </>
      ) : temeto ? (
        <>
          <TemetoNezet
            key={temeto.id}
            cemetery={temeto}
            egyetlen={egyetlen}
            sirok={adatok.sirok.filter((s) => s.cemetery.id === temeto.id)}
            nyugvok={adatok.nyugvok.filter((n) => n.cemetery.id === temeto.id)}
            params={params}
            beallit={beallit}
            nyisd={nyisd}
            fooldalra={fooldalra}
            onChanged={loadCemeteries}
            canEdit={canEditGyulekezet(user, temeto.gyulekezetId)}
          />
          {egyetlen && <MegvaltasResz sirok={adatok.sirok} onClick={() => beallit({ nezet: "megvaltasok" }, true)} />}
        </>
      ) : (
        rendezett.length > 0 && (
          <>
            {[
              { cim: "Temetők", lista: rendezett.filter((c) => !c.kulso) },
              { cim: "Máshol nyugszanak", lista: rendezett.filter((c) => c.kulso) },
            ]
              .filter((resz) => resz.lista.length > 0)
              .map((resz) => (
                <div key={resz.cim} className="card stack">
                  <h2 className="temeto-cim">{resz.cim}</h2>
                  <div className="card-grid">
                    {resz.lista.map((c) => (
                      <Csempe
                        key={c.id}
                        jel={<Kopjafa />}
                        cim={c.nev}
                        alcim={[
                          c.kulso ? null : parcellazott(c) ? `${c.parcellak.filter((p) => p.jelzes).length} parcella` : sirhelySzam(c) > 0 ? "parcellák nélkül" : "sírhely nélkül",
                          `${temetesSzam(c)} elhunyt`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        onClick={() => beallit({ ...URES_HELY, t: c.id }, true)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            <MegvaltasResz sirok={adatok.sirok} onClick={() => beallit({ nezet: "megvaltasok" }, true)} />
          </>
        )
      )}

      {cemeteries?.length === 0 && <p className="temeto-halvany">Még nincs felvéve temető.</p>}

      {!kereses.trim() && !megvaltasok && (egyetlen || !temeto) && canEditGyulekezet(user, activeGyulekezetId) && (
        <button className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setShowNewCemetery((v) => !v)}>
          {showNewCemetery ? "Mégse" : (
            <>
              <IconPlus style={{ width: 16, height: 16 }} /> Új temető
            </>
          )}
        </button>
      )}
      {showNewCemetery && (
        <NewCemeteryForm
          gyulekezetId={activeGyulekezetId}
          onCreated={() => {
            setShowNewCemetery(false);
            loadCemeteries();
          }}
        />
      )}

      <p className="temeto-halvany" style={{ margin: 0 }}>
        Temetést az elhunyt adatlapján, az "Áthelyezés a temetőbe" gombbal lehet rögzíteni.
      </p>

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

function Utvonal({ fooldalra, lepesek }: { fooldalra: () => void; lepesek: { cimke: string; onClick?: () => void }[] }) {
  return (
    <nav className="temeto-utvonal" aria-label="Útvonal">
      <button type="button" onClick={fooldalra}>
        ← Temető
      </button>
      {lepesek.map((l) => (
        <span key={l.cimke}>
          <span aria-hidden="true">›</span>
          {l.onClick ? (
            <button type="button" onClick={l.onClick}>
              {l.cimke}
            </button>
          ) : (
            <strong>{l.cimke}</strong>
          )}
        </span>
      ))}
    </nav>
  );
}

/** Kattintható csempe, ugyanolyan, mint a főoldal "Gyors műveletek" sorai. */
function Csempe({ jel, cim, alcim, onClick }: { jel: ReactNode; cim: string; alcim: string; onClick: () => void }) {
  return (
    <button type="button" className="list-row temeto-csempe" onClick={onClick}>
      <span className="temeto-csempe-jel">{jel}</span>
      <span className="temeto-csempe-szoveg">
        {cim}
        <small className="temeto-halvany">{alcim}</small>
      </span>
      <IconChevronRight className="temeto-csempe-nyil" />
    </button>
  );
}

/** A megváltások külön része: kattintásra nyílik meg. */
function MegvaltasResz({ sirok, onClick }: { sirok: Sir[]; onClick: () => void }) {
  const hamarosan = sirok.filter((s) => s.allapot === "hamarosan").length;
  const lejart = sirok.filter((s) => s.allapot === "lejart").length;
  return (
    <div className="card stack">
      <h2 className="temeto-cim">Nyilvántartás</h2>
      <div className="card-grid">
        <Csempe jel={<IconBook />} cim="Sírhelymegváltások" alcim={`${hamarosan} hamarosan lejár · ${lejart} lejárt`} onClick={onClick} />
      </div>
    </div>
  );
}

function NewCemeteryForm({ gyulekezetId, onCreated }: { gyulekezetId: string; onCreated: () => void }) {
  const [nev, setNev] = useState("");
  const [cim, setCim] = useState("");
  const [telekkonyvSzam, setTelekkonyvSzam] = useState("");
  const [helyrajziSzam, setHelyrajziSzam] = useState("");
  const [teruletNm, setTeruletNm] = useState("");
  const [kulso, setKulso] = useState(false);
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
        kulso,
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
      <label className="row" style={{ alignItems: "center", gap: 8, fontSize: "var(--font-size-sm)" }}>
        <input type="checkbox" checked={kulso} onChange={(e) => setKulso(e.target.checked)} />
        Nem a gyülekezet temetője (máshol nyugvók nyilvántartásához)
      </label>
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
  if (sir.sirhely.burials.length === 0 && sir.bejegyzettek.length === 0) {
    return <span className="temeto-halvany">nincs rögzített temetés</span>;
  }
  return (
    <span className="temeto-nevek">
      {sir.sirhely.burials.map((b) => (
        <span key={b.id}>
          {szemelyNev(b.person)} <span className="temeto-halvany">{eletevek(b.person)}</span>
        </span>
      ))}
      {sir.bejegyzettek.map((n, i) => (
        <span key={i} className="temeto-halvany">
          {n.nev} · {allapotSzoveg(n)}
        </span>
      ))}
    </span>
  );
}

const allapotSzoveg = (n: BejegyzettNev) => (n.elo ? "fenntartott hely (élő)" : "nincs halálozási adat");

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
              {sirHelye(s)}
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
        <span>{!tobbTemeto && nyugvok[0]?.cemetery.kulso ? "Megjegyzés" : "Sírhely"}</span>
      </div>
      <Lapozott
        elemek={nyugvok}
        sor={(n) => {
          const tartalom = (
            <>
              <span>
                <strong>{n.nev}</strong>
                {n.bejegyzett && <small className="temeto-halvany">{allapotSzoveg(n.bejegyzett)}</small>}
              </span>
              <span className="temeto-halvany">{eletevek(n.burial?.person ?? { szulEv: n.bejegyzett?.szulEv })}</span>
              <span>
                {n.sir ? sirHelye(n.sir) : <span className="temeto-halvany">{(n.cemetery.kulso && n.burial?.jegyzet) || "sírhely nélkül"}</span>}
                {tobbTemeto && <small className="temeto-halvany">{n.cemetery.nev}</small>}
              </span>
            </>
          );
          return n.sir || !n.burial ? (
            <button key={n.id} type="button" className="temeto-sor temeto-sor--nev list-row" onClick={() => nyisd(n.sir!)}>
              {tartalom}
            </button>
          ) : (
            <Link key={n.id} to={`/szemelyek/${n.burial.person.id}`} className="temeto-sor temeto-sor--nev list-row">
              {tartalom}
            </Link>
          );
        }}
      />
    </div>
  );
}

/** A sírok sírkövekként, számsorrendben - egy pillantásra látszik, melyik üres és melyik megváltása járt le. */
function Sirkovek({ sirok, nyisd }: { sirok: Sir[]; nyisd: (s: Sir) => void }) {
  return (
    <div className="temeto-kert">
      {sirok.map((s) => {
        const { nevek, ismertTemetes } = sirFeliratai(s);
        const osztaly = ["sirko", !ismertTemetes && "sirko--ures", s.allapot === "lejart" && "sirko--lejart", s.allapot === "hamarosan" && "sirko--hamarosan"]
          .filter(Boolean)
          .join(" ");
        const teljesNevek = s.sirhely.burials.map((b) => `${szemelyNev(b.person)} ${eletevek(b.person)}`.trim()).join("\n");
        return (
          <button key={s.sirhely.id} type="button" className={osztaly} title={teljesNevek || undefined} onClick={() => nyisd(s)}>
            <span className="sirko-szam">
              {s.sirhely.jelzes.startsWith("(") ? "?" : s.sirhely.jelzes}
              {s.sirhely.lezart && <IconLock style={{ width: 13, height: 13, marginLeft: 4 }} />}
            </span>
            {nevek.slice(0, 3).map((n) => (
              <span key={n} className="sirko-nev">
                {n}
              </span>
            ))}
            {nevek.length > 3 && <span className="sirko-nev">+{nevek.length - 3}</span>}
            {nevek.length === 0 && <span className="sirko-nev">—</span>}
          </button>
        );
      })}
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
  const szavak = ekezetNelkul(kereses).split(/\s+/).filter(Boolean);
  const hely = helyKereses(kereses, sirok);

  const nevTalalat = hely ? [] : nyugvok.filter((n) => szavak.every((sz) => n.keresoszoveg.includes(sz)));
  const eltemetettek = nevTalalat.filter((n) => n.burial);
  const bejegyzettek = nevTalalat.filter((n) => !n.burial);
  const nevSirjai = new Set(nevTalalat.map((n) => n.sir?.sirhely.id));
  const sirTalalat = hely ?? sirok.filter((s) => !nevSirjai.has(s.sirhely.id) && szavak.every((sz) => s.keresoszoveg.includes(sz)));

  if (nevTalalat.length === 0 && sirTalalat.length === 0) {
    return <p className="temeto-halvany">Nincs találat erre: "{kereses.trim()}".</p>;
  }
  return (
    <div className="stack" key={kereses}>
      {eltemetettek.length > 0 && (
        <div className="card stack">
          <h2 className="temeto-cim">Itt nyugszik ({eltemetettek.length})</h2>
          <NevSorok nyugvok={eltemetettek} nyisd={nyisd} tobbTemeto={tobbTemeto} />
        </div>
      )}
      {bejegyzettek.length > 0 && (
        <div className="card stack">
          <h2 className="temeto-cim">Sírhelyen szereplő név ({bejegyzettek.length})</h2>
          <NevSorok nyugvok={bejegyzettek} nyisd={nyisd} tobbTemeto={tobbTemeto} />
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

/** Egy temető: parcellaválasztó, a választott parcella sírjai, illetve a temető névsora. */
function TemetoNezet({
  cemetery,
  egyetlen,
  sirok,
  nyugvok,
  params,
  beallit,
  nyisd,
  fooldalra,
  onChanged,
  canEdit,
}: {
  cemetery: CemeteryData;
  egyetlen: boolean;
  sirok: Sir[];
  nyugvok: Nyugvo[];
  params: URLSearchParams;
  beallit: Beallit;
  nyisd: (s: Sir) => void;
  fooldalra: () => void;
  onChanged: () => void;
  canEdit: boolean;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [ujParcella, setUjParcella] = useState<string | null>(null);

  const osztott = parcellazott(cemetery);
  const parcellak = [...cemetery.parcellak].filter((p) => p.jelzes || p.sirhelyek.length > 0).sort(parcellaSorrend);
  const sirNelkul = nyugvok.filter((n) => !n.sir);
  // Parcellázott temetőben előbb parcellát kell választani; parcella nélküliben rögtön a sírok látszanak.
  const parcella: ParcellaData | undefined = osztott ? parcellak.find((p) => p.id === params.get("p")) : parcellak[0];
  const nelkulValasztva = osztott && params.get("p") === "nincs" && sirNelkul.length > 0;
  const nevsor = params.get("ful") === "nevsor";

  const temetobe = () => beallit({ p: null, ful: null, szuro: null }, true);
  const lepesek = [
    ...(egyetlen ? [] : [{ cimke: cemetery.nev, onClick: osztott && (parcella || nelkulValasztva) ? temetobe : undefined }]),
    ...(osztott && parcella ? [{ cimke: parcellaNev(parcella.jelzes) }] : []),
    ...(nelkulValasztva ? [{ cimke: "Sírhely nélkül" }] : []),
  ];

  async function removeCemetery() {
    await api.delete(`/api/temeto/cemeteries/${cemetery.id}`);
    fooldalra();
    onChanged();
  }

  async function addParcella(e: FormEvent) {
    e.preventDefault();
    if (!ujParcella) return;
    await api.post("/api/temeto/parcellak", { cemeteryId: cemetery.id, jelzes: ujParcella });
    setUjParcella(null);
    onChanged();
  }

  const szinten = !osztott || (!parcella && !nelkulValasztva); // a temető "bejárata"

  return (
    <>
      {lepesek.length > 0 && <Utvonal fooldalra={fooldalra} lepesek={lepesek} />}
      <div className="card stack">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <h2 className="temeto-nev">
              {cemetery.nev}
              {osztott && parcella && <span> · {parcellaNev(parcella.jelzes)}</span>}
            </h2>
            <div className="temeto-halvany">
              {cemetery.cim && <>{cemetery.cim} · </>}
              {osztott && parcella ? (
                <>
                  {parcella.sirhelyek.length} sírhely · {parcella.sirhelyek.reduce((n, s) => n + s.burials.length, 0)} elhunyt
                </>
              ) : (
                <>
                  {osztott && `${cemetery.parcellak.filter((p) => p.jelzes).length} parcella · `}
                  {sirok.length > 0 && `${sirok.length} sírhely · `}
                  {nyugvok.filter((n) => n.burial).length} elhunyt
                </>
              )}
              {cemetery.telekkonyvSzam && <> · telekkönyv: {cemetery.telekkonyvSzam}</>}
              {cemetery.helyrajziSzam && <> · helyrajzi szám: {cemetery.helyrajziSzam}</>}
              {cemetery.teruletNm && <> · {cemetery.teruletNm} m²</>}
            </div>
          </div>
          {canEdit &&
            szinten &&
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

        {szinten && sirok.length > 0 && (
          <div className="temeto-fulek" role="tablist">
            <button role="tab" aria-selected={!nevsor} className="temeto-ful" onClick={() => beallit({ ful: null })}>
              {osztott ? "Parcellák" : "Sírok"}
            </button>
            <button role="tab" aria-selected={nevsor} className="temeto-ful" onClick={() => beallit({ ful: "nevsor" })}>
              Névsor
            </button>
          </div>
        )}

        {((szinten && nevsor) || (!osztott && sirok.length === 0 && nyugvok.length > 0)) && (
          <NevsorNezet nyugvok={nyugvok} betu={params.get("betu")} beallit={beallit} nyisd={nyisd} />
        )}

        {osztott && !parcella && !nelkulValasztva && !nevsor && (
          <div className="card-grid">
            {parcellak.map((p) => (
              <Csempe
                key={p.id}
                jel={<IconMapPin />}
                cim={parcellaNev(p.jelzes)}
                alcim={`${p.sirhelyek.length} sír · ${p.sirhelyek.reduce((n, s) => n + s.burials.length, 0)} elhunyt`}
                onClick={() => beallit({ p: p.id, szuro: null }, true)}
              />
            ))}
            {sirNelkul.length > 0 && (
              <Csempe jel={<IconMapPin />} cim="Sírhely nélkül" alcim={`${sirNelkul.length} elhunyt`} onClick={() => beallit({ p: "nincs" }, true)} />
            )}
          </div>
        )}

        {nelkulValasztva && <NevSorok nyugvok={sirNelkul} nyisd={nyisd} />}

        {!nevsor && (parcella || (!osztott && canEdit && !cemetery.kulso)) && (
          <SirNezet
            key={parcella?.id ?? cemetery.id}
            cemetery={cemetery}
            parcella={parcella}
            sirok={sirok.filter((s) => s.parcella.id === parcella?.id).sort((a, b) => sirSorrend(a.sirhely, b.sirhely))}
            params={params}
            beallit={beallit}
            nyisd={nyisd}
            onChanged={onChanged}
            canEdit={canEdit}
          />
        )}

        {!osztott && !nevsor && sirok.length > 0 && sirNelkul.length > 0 && (
          <div className="stack">
            <h3 className="temeto-alcim">Sírhely nélkül nyilvántartott elhunytak ({sirNelkul.length})</h3>
            <NevSorok nyugvok={sirNelkul} nyisd={nyisd} />
          </div>
        )}

        {canEdit && szinten && !nevsor && !cemetery.kulso &&
          (ujParcella === null ? (
            <button className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setUjParcella("")}>
              <IconPlus style={{ width: 16, height: 16 }} /> Új parcella
            </button>
          ) : (
            <form onSubmit={addParcella} className="row">
              <input required autoFocus value={ujParcella} onChange={(e) => setUjParcella(e.target.value)} placeholder="pl. IX" />
              <button className="btn btn-secondary btn-sm" type="submit">
                Hozzáadás
              </button>
              <button className="btn btn-secondary btn-sm" type="button" onClick={() => setUjParcella(null)}>
                Mégse
              </button>
            </form>
          ))}
      </div>
    </>
  );
}

const SZUROK = [
  ["mind", "Mind", (_: Sir) => true],
  ["temetes", "Van temetés", (s: Sir) => s.sirhely.burials.length > 0],
  ["ures", "Nincs temetés", (s: Sir) => s.sirhely.burials.length === 0],
  ["lejaro", "Lejárt vagy lejáró", (s: Sir) => s.allapot === "lejart" || s.allapot === "hamarosan"],
] as const;

/** Egy parcella (vagy parcella nélküli temető) sírjai: sírkövek vagy lista. */
function SirNezet({
  cemetery,
  parcella,
  sirok,
  params,
  beallit,
  nyisd,
  onChanged,
  canEdit,
}: {
  cemetery: CemeteryData;
  parcella: ParcellaData | undefined;
  sirok: Sir[];
  params: URLSearchParams;
  beallit: Beallit;
  nyisd: (s: Sir) => void;
  onChanged: () => void;
  canEdit: boolean;
}) {
  const [ujSirhely, setUjSirhely] = useState<string | null>(null);
  const [hiba, setHiba] = useState<string | null>(null);
  const szuro = SZUROK.find(([id]) => id === params.get("szuro")) ?? SZUROK[0];
  const lista = params.get("lista") === "1";
  const szurt = sirok.filter(szuro[2]);

  async function addSirhely(e: FormEvent) {
    e.preventDefault();
    if (!ujSirhely) return;
    try {
      await api.post("/api/temeto/sirhelyek", parcella ? { parcellaId: parcella.id, jelzes: ujSirhely } : { cemeteryId: cemetery.id, jelzes: ujSirhely });
      setUjSirhely(null);
      setHiba(null);
      onChanged();
    } catch (err) {
      setHiba(err instanceof Error ? err.message : "Nem sikerült felvenni a sírhelyet");
    }
  }

  async function removeParcella() {
    if (!parcella) return;
    await api.delete(`/api/temeto/parcellak/${parcella.id}`);
    beallit({ p: null });
    onChanged();
  }

  return (
    <div className="stack">
      {sirok.length > 0 && (
        <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
          <div className="row" style={{ gap: 6 }}>
            {SZUROK.map(([id, cimke, illik]) => (
              <button key={id} type="button" className="temeto-szuro" aria-pressed={szuro[0] === id} onClick={() => beallit({ szuro: id === "mind" ? null : id })}>
                {cimke} ({sirok.filter(illik).length})
              </button>
            ))}
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="temeto-szuro" aria-pressed={!lista} onClick={() => beallit({ lista: null })}>
              Sírkövek
            </button>
            <button type="button" className="temeto-szuro" aria-pressed={lista} onClick={() => beallit({ lista: "1" })}>
              Lista
            </button>
          </div>
        </div>
      )}

      {lista ? (
        <SirSorok key={szuro[0]} sirok={szurt} nyisd={nyisd} />
      ) : (
        sirok.length > 0 && (
          <>
            <Sirkovek sirok={szurt} nyisd={nyisd} />
            <div className="temeto-jelmagyarazat">
              <span className="jel">eltemetett</span>
              <span className="jel jel--ures">nincs temetés</span>
              <span className="jel jel--hamarosan">megváltás hamarosan lejár</span>
              <span className="jel jel--lejart">megváltás lejárt</span>
            </div>
          </>
        )
      )}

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
          {parcella && parcella.jelzes && sirok.length === 0 && (
            <button className="btn-icon btn-icon-danger" title="Parcella törlése" onClick={removeParcella}>
              <IconTrash style={{ width: 16, height: 16 }} />
            </button>
          )}
          {hiba && <span style={{ color: "var(--color-danger)" }}>{hiba}</span>}
        </div>
      )}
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
  // rövid névsornál nincs szükség betűválasztóra
  if (rendezett.length <= LAPMERET / 2) return <NevSorok nyugvok={rendezett} nyisd={nyisd} />;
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

function MegvaltasNezet({
  temetok,
  sirok,
  params,
  beallit,
  nyisd,
}: {
  temetok: CemeteryData[];
  sirok: Sir[];
  params: URLSearchParams;
  beallit: Beallit;
  nyisd: (s: Sir) => void;
}) {
  const temetoId = temetok.find((c) => c.id === params.get("mt"))?.id ?? null;
  const itt = sirok.filter((s) => !temetoId || s.cemetery.id === temetoId);
  // a hamarosan lejárók és az érvényesek időrendben, a már lejártak a legfrissebbel kezdve
  const idorendben = (a: Sir, b: Sir) => a.lejarat!.localeCompare(b.lejarat!);
  const csoportok = [
    { id: "hamarosan", cimke: "Egy éven belül lejár", lista: itt.filter((s) => s.allapot === "hamarosan").sort(idorendben) },
    { id: "lejart", cimke: "Már lejárt", lista: itt.filter((s) => s.allapot === "lejart").sort((a, b) => idorendben(b, a)) },
    { id: "ervenyes", cimke: "Érvényes", lista: itt.filter((s) => s.allapot === "ervenyes").sort(idorendben) },
  ];
  const valasztott = csoportok.find((c) => c.id === params.get("melyik")) ?? csoportok.find((c) => c.lista.length > 0) ?? csoportok[0];

  return (
    <div className="card stack">
      <h2 className="temeto-nev">Sírhelymegváltások</h2>
      {temetok.length > 1 && (
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="temeto-szuro" aria-pressed={!temetoId} onClick={() => beallit({ mt: null })}>
            Minden temető
          </button>
          {temetok.map((c) => (
            <button key={c.id} type="button" className="temeto-szuro" aria-pressed={temetoId === c.id} onClick={() => beallit({ mt: c.id })}>
              {c.nev}
            </button>
          ))}
        </div>
      )}
      <div className="temeto-fulek" role="tablist">
        {csoportok.map((c) => (
          <button key={c.id} role="tab" aria-selected={c.id === valasztott.id} className="temeto-ful" onClick={() => beallit({ melyik: c.id })}>
            {c.cimke} ({c.lista.length})
          </button>
        ))}
      </div>
      {valasztott.lista.length > 0 ? (
        <SirSorok key={`${valasztott.id}-${temetoId}`} sirok={valasztott.lista} nyisd={nyisd} tobbTemeto={!temetoId && temetok.length > 1} />
      ) : (
        <p className="temeto-halvany">Nincs ilyen megváltás.</p>
      )}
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
      <aside className="temeto-panel stack" role="dialog" aria-modal="true" aria-label={`Sírhely adatai: ${sirHelye(sir)}`} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "nowrap" }}>
          <div>
            <h2 className="temeto-panel-cim">
              {sir.parcella.jelzes ? `${sirhely.jelzes}. sírhely` : sirHelye(sir)}
            </h2>
            <div className="temeto-halvany">
              {sir.cemetery.nev}
              {sir.parcella.jelzes && ` · ${parcellaNev(sir.parcella.jelzes)}`}
            </div>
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

        {sir.bejegyzettek.length > 0 && (
          <section className="stack" style={{ gap: 8 }}>
            <h3 className="temeto-alcim">A névjegyzékben még ({sir.bejegyzettek.length})</h3>
            {sir.bejegyzettek.map((n, i) => (
              <div key={i} className="temeto-doboz">
                <strong>{n.nev}</strong> <span className="temeto-halvany">{eletevek({ szulEv: n.szulEv })}</span>
                <div className="temeto-halvany">
                  {allapotSzoveg(n)}
                  {n.megjegyzes && ` · ${n.megjegyzes}`}
                </div>
              </div>
            ))}
          </section>
        )}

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
                  {nyugtaFelirat(p.nyugta) && <> · {nyugtaFelirat(p.nyugta)}</>}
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
                {sir.reszek.filter((r) => r.kulcs !== ADAT_NELKUL && r.kulcs !== ELO_HELY).map((r, i) => (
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
  const { kuld } = usePaymentSession();
  const nyugta = useNyugta(gyulekezetId);
  const [megvaltoNeve, setMegvaltoNeve] = useState("");
  const [datuma, setDatuma] = useState(maiNap());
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
    if (nyugta.hiba) {
      setError(nyugta.hiba);
      return setSaving(false);
    }
    const ok = await kuld(gyulekezetId, nyugta.keres(), [
      {
        url: "/api/temeto/grave-purchases",
        torzs: { sirhelyId, megvaltoNeve, datuma, ...(osszeg ? { osszeg: Number(osszeg) } : {}) },
        personId: "",
        nev: megvaltoNeve,
        mi: "sírhelymegváltás",
        osszeg: Number(osszeg) || 0,
      },
    ]);
    setSaving(false);
    // hiba esetén az üzenet és az "Újra" gomb az alsó sávon van
    if (ok) onDone();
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
        <NyugtaMezo nyugta={nyugta} />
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
