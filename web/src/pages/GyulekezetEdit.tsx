import { VisszaGomb } from "../components/VisszaGomb";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { PageLoader } from "../components/Loading";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { canEditGyulekezet, isAdmin } from "../lib/types";
import { useAuth } from "../context/AuthContext";
import { GyulekezetLogoSzerkeszto } from "../components/GyulekezetLogoSzerkeszto";
import { Tisztsegviselok } from "../components/Tisztsegviselok";
import { TemaKartya } from "../components/TemaKartya";
import { useCimAllapot } from "../lib/useCimAllapot";
import { AlapadatMezok, URES_ALAPADAT, alapadatBetoltes, alapadatKuldes, type AlapadatErtekek } from "../components/GyulekezetAlapadatok";
import { IconPlus, IconCross, IconWallet, IconChurch, IconChevronRight, IconChevronDown } from "../components/icons";

interface GyulekezetData {
  id: string;
  nev: string;
  nevRo: string | null;
  telepulesHu: string | null;
  telepulesRo: string | null;
  cimRo: string | null;
  publicAddress: string | null;
  codFiscal: string | null;
  postaiCim: string | null;
  megyeKod?: string | null;
  vegyesNevekbol?: boolean;
  hatralekAktualisDijon?: boolean;
  hatralekMaxEv?: number;
  egyhazmegyeId: string;
  _count: { persons: number; households: number };
}

interface EgyhazmegyeOption {
  id: string;
  nev: string;
  nevRo?: string | null;
  kerulet: { nev: string };
}

interface DuesConfig {
  id: string;
  korhatarTol: number;
  korhatarIg: number;
  osszeg: string;
  ervenyesEttolEv: number;
}

interface GravePriceConfig {
  id: string;
  ervenyessegEv: number;
  osszeg: string;
  ervenyesEttolEv: number;
}

function DuesConfigRow({ config, onChanged, canEdit }: { config: DuesConfig; onChanged: () => void; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [korhatarTol, setKorhatarTol] = useState(String(config.korhatarTol));
  const [korhatarIg, setKorhatarIg] = useState(String(config.korhatarIg));
  const [osszeg, setOsszeg] = useState(config.osszeg);
  const [ervenyesEttolEv, setErvenyesEttolEv] = useState(String(config.ervenyesEttolEv));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A szerver 409-cel jelzi, ha a módosítás egy már lezárt évet érint - ilyenkor a figyelmeztetés
  // után a felhasználó megerősítheti, hogy mégis végre akarja hajtani (pl. elírt korhatár javítása).
  const LEZART_FIGYELMEZTETES =
    "Figyelem: ez a korsáv egy már lezárt évtől érvényes. A módosítás visszamenőleg megváltoztatja a korábbi évek tartozás- és díjszámítását is.\n\nBiztosan mégis módosítod?";

  async function save(megerosit = false) {
    setSaving(true);
    setError(null);
    try {
      await api.put(`/api/dues-config/${config.id}${megerosit ? "?megerosit=1" : ""}`, {
        korhatarTol: Number(korhatarTol),
        korhatarIg: Number(korhatarIg),
        osszeg: Number(osszeg),
        ervenyesEttolEv: Number(ervenyesEttolEv),
      });
      setEditing(false);
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && !megerosit && window.confirm(LEZART_FIGYELMEZTETES)) {
        setSaving(false);
        return save(true);
      }
      setError(err instanceof ApiError ? err.message : "Nem sikerült menteni");
    } finally {
      setSaving(false);
    }
  }

  async function remove(megerosit = false) {
    setError(null);
    try {
      await api.delete(`/api/dues-config/${config.id}${megerosit ? "?megerosit=1" : ""}`);
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && !megerosit && window.confirm(LEZART_FIGYELMEZTETES.replace("módosítod", "törlöd"))) {
        return remove(true);
      }
      setError(err instanceof ApiError ? err.message : "Nem sikerült törölni");
    }
  }

  if (editing) {
    return (
      <div className="stack" style={{ gap: 4 }}>
        <div className="row" style={{ alignItems: "center" }}>
          <input type="number" style={{ width: 85 }} value={korhatarTol} onChange={(e) => setKorhatarTol(e.target.value)} />
          <span>–</span>
          <input type="number" style={{ width: 85 }} value={korhatarIg} onChange={(e) => setKorhatarIg(e.target.value)} />
          <span>év,</span>
          <input type="number" style={{ width: 115 }} value={osszeg} onChange={(e) => setOsszeg(e.target.value)} />
          <span>lej/év, érvényes ettől:</span>
          <input type="number" style={{ width: 95 }} value={ervenyesEttolEv} onChange={(e) => setErvenyesEttolEv(e.target.value)} />
          <button className="btn btn-secondary btn-sm" disabled={saving} onClick={() => save()}>
            Mentés
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>
            Mégse
          </button>
        </div>
        {error && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{error}</span>}
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span>
          {config.korhatarTol}–{config.korhatarIg} év
          <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
            {" "}
            · érvényes {config.ervenyesEttolEv}-től
          </span>
        </span>
        <div className="row" style={{ alignItems: "center" }}>
          <strong>{config.osszeg} lej / év</strong>
          {canEdit && (
            <>
              <button className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}>
                Szerkesztés
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => remove()}>
                Törlés
              </button>
            </>
          )}
        </div>
      </div>
      {error && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{error}</span>}
    </div>
  );
}

/** Egy `ervenyesEttolEv` szerinti csoportosítás - a lista sorbarendezve érkezik a szervertől
 * (év szerint csökkenő), ezért itt elég csoportokba gyűjteni, nem kell újrarendezni. */
function groupByYear<T extends { ervenyesEttolEv: number }>(items: T[]): { year: number; items: T[] }[] {
  const groups: { year: number; items: T[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.year === item.ervenyesEttolEv) last.items.push(item);
    else groups.push({ year: item.ervenyesEttolEv, items: [item] });
  }
  return groups;
}

/** Egy teljes korsáv-készlet (évjárat) átmásolása egy új évre - így nem kell évente egyenként
 * újra begépelni ugyanazokat a korhatárokat, csak az összegeket kell utólag, soronként igazítani. */
function CopyYearForm({
  gyulekezetId,
  sourceItems,
  onDone,
  onCancel,
}: {
  gyulekezetId: string;
  sourceItems: DuesConfig[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [targetYear, setTargetYear] = useState(String(sourceItems[0].ervenyesEttolEv + 1));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCopy() {
    setSaving(true);
    setError(null);
    try {
      for (const c of sourceItems) {
        await api.post(`/api/gyulekezetek/${gyulekezetId}/dues-config`, {
          korhatarTol: c.korhatarTol,
          korhatarIg: c.korhatarIg,
          osszeg: Number(c.osszeg),
          ervenyesEttolEv: Number(targetYear),
        });
      }
      onDone();
    } catch {
      setError("Nem sikerült másolni a korsávokat - lehet, hogy erre az évre már léteznek");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="row" style={{ alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ color: "var(--color-text-muted)" }}>
        A {sourceItems[0].ervenyesEttolEv}-től érvényes mind a(z) {sourceItems.length} korsáv másolása erre az évre:
      </span>
      <input type="number" style={{ width: 95 }} value={targetYear} onChange={(e) => setTargetYear(e.target.value)} />
      <button className="btn btn-secondary btn-sm" disabled={saving} onClick={handleCopy}>
        {saving ? "Másolás..." : "Másolás"}
      </button>
      <button className="btn btn-secondary btn-sm" onClick={onCancel}>
        Mégse
      </button>
      {error && <span style={{ color: "var(--color-danger)" }}>{error}</span>}
    </div>
  );
}

/**
 * Egy évjárat összecsukott állapotban csak az évet és a "teljes" (kedvezmények nélküli,
 * azaz a sávok közül a legmagasabb) díjat mutatja - a mentes/kedvezményes korcsoportok
 * részletei csak kattintásra jelennek meg, hogy egy évjárat egy pillantásra átlátható
 * maradjon, ne az összes korsáv egyszerre zsúfolódjon a képernyőre.
 */
function DuesYearBlock({
  group,
  canEdit,
  onChanged,
}: {
  group: { year: number; items: DuesConfig[] };
  canEdit: boolean;
  onChanged: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const teljesDij = Math.max(...group.items.map((c) => Number(c.osszeg)));

  return (
    <div
      className="stack"
      style={{ gap: 8, padding: "var(--space-2)", borderRadius: "var(--radius-sm)", background: "var(--color-surface-alt)" }}
    >
      <button
        onClick={() => setExpanded((v) => !v)}
        className="row list-row"
        style={{
          justifyContent: "space-between",
          alignItems: "center",
          width: "100%",
          padding: "6px 8px",
          background: "none",
          border: "none",
          borderRadius: "var(--radius-sm)",
          cursor: "pointer",
          font: "inherit",
          color: "inherit",
        }}
      >
        <span className="row" style={{ alignItems: "center", gap: 10 }}>
          <strong>{group.year}-tól érvényes</strong>
          <span className="badge-sm">{teljesDij} lej/év</span>
          {group.items.length > 1 && <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>{group.items.length} korsáv</span>}
        </span>
        {expanded ? (
          <IconChevronDown style={{ width: 18, height: 18, color: "var(--color-text-muted)", flexShrink: 0 }} />
        ) : (
          <IconChevronRight style={{ width: 18, height: 18, color: "var(--color-text-muted)", flexShrink: 0 }} />
        )}
      </button>
      {expanded && (
        <div className="stack" style={{ gap: 6 }}>
          {group.items.map((c) => (
            <DuesConfigRow key={c.id} config={c} onChanged={onChanged} canEdit={canEdit} />
          ))}
        </div>
      )}
    </div>
  );
}

function GravePriceConfigRow({ config, onChanged, canEdit }: { config: GravePriceConfig; onChanged: () => void; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [ervenyessegEv, setErvenyessegEv] = useState(String(config.ervenyessegEv));
  const [osszeg, setOsszeg] = useState(config.osszeg);
  const [ervenyesEttolEv, setErvenyesEttolEv] = useState(String(config.ervenyesEttolEv));
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await api.put(`/api/grave-price-config/${config.id}`, {
        ervenyessegEv: Number(ervenyessegEv),
        osszeg: Number(osszeg),
        ervenyesEttolEv: Number(ervenyesEttolEv),
      });
      setEditing(false);
      onChanged();
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    await api.delete(`/api/grave-price-config/${config.id}`);
    onChanged();
  }

  if (editing) {
    return (
      <div className="row" style={{ alignItems: "center" }}>
        <input type="number" style={{ width: 95 }} value={ervenyessegEv} onChange={(e) => setErvenyessegEv(e.target.value)} />
        <span>év,</span>
        <input type="number" style={{ width: 115 }} value={osszeg} onChange={(e) => setOsszeg(e.target.value)} />
        <span>lej, érvényes ettől:</span>
        <input type="number" style={{ width: 95 }} value={ervenyesEttolEv} onChange={(e) => setErvenyesEttolEv(e.target.value)} />
        <button className="btn btn-secondary btn-sm" disabled={saving} onClick={save}>
          Mentés
        </button>
        <button className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>
          Mégse
        </button>
      </div>
    );
  }

  return (
    <div className="row" style={{ justifyContent: "space-between" }}>
      <span>
        {config.ervenyessegEv} év érvényesség
        <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
          {" "}
          · érvényes {config.ervenyesEttolEv}-től
        </span>
      </span>
      <div className="row" style={{ alignItems: "center" }}>
        <strong>{config.osszeg} lej</strong>
        {canEdit && (
          <>
            <button className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}>
              Szerkesztés
            </button>
            <button className="btn btn-secondary btn-sm" onClick={remove}>
              Törlés
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** `embeddedId`: ha meg van adva, az oldal a Gyülekezetek menüben, a kiválasztott gyülekezet nézeteként
 * jelenik meg (nincs "vissza" link, az azonosító nem az URL-ből jön). */
/** Hogyan számoljuk az elmaradt éveket: az adott év díjával (alap), vagy a folyó évi díjjal, korlátozott évre. */
function HatralekSzabaly({ gyulekezet, canEdit, onChanged }: { gyulekezet: GyulekezetData; canEdit: boolean; onChanged: () => void }) {
  const [maxEv, setMaxEv] = useState(String(gyulekezet.hatralekMaxEv ?? 10));
  const [error, setError] = useState<string | null>(null);
  const aktualis = !!gyulekezet.hatralekAktualisDijon;

  async function ment(adat: { hatralekAktualisDijon?: boolean; hatralekMaxEv?: number }) {
    setError(null);
    try {
      await api.put(`/api/gyulekezetek/${gyulekezet.id}`, adat);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Nem sikerült menteni");
    }
  }

  return (
    <div className="stack" style={{ gap: 6 }}>
      <label className="row" style={{ alignItems: "center", gap: 8 }}>
        <input type="checkbox" checked={aktualis} disabled={!canEdit} onChange={(e) => ment({ hatralekAktualisDijon: e.target.checked })} />
        <span>Az elmaradt éveket a folyó évi díjjal számoljuk</span>
      </label>
      {aktualis && (
        <div className="row" style={{ alignItems: "center", gap: 8 }}>
          <span>Legfeljebb ennyi évre visszamenőleg (a folyó évvel együtt):</span>
          <input type="number" min="1" max="50" style={{ width: 90 }} disabled={!canEdit} value={maxEv} onChange={(e) => setMaxEv(e.target.value)} />
          {canEdit && Number(maxEv) !== gyulekezet.hatralekMaxEv && (
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => ment({ hatralekMaxEv: Number(maxEv) })}>
              Mentés
            </button>
          )}
        </div>
      )}
      {error && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{error}</span>}
    </div>
  );
}

export function GyulekezetEdit({ embeddedId }: { embeddedId?: string } = {}) {
  const { user } = useAuth();
  const params = useParams<{ id: string }>();
  const id = embeddedId ?? params.id;
  const [, setSelectedGyulekezetId] = useSelectedGyulekezet();
  const navigate = useNavigate();
  const [gyulekezet, setGyulekezet] = useState<GyulekezetData | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [duesConfigs, setDuesConfigs] = useState<DuesConfig[]>([]);
  const [gravePriceConfigs, setGravePriceConfigs] = useState<GravePriceConfig[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [beallitasokHiba, setBeallitasokHiba] = useState(false);
  // a kinyitott témakör a címben marad, így a Vissza gombbal ugyanide térünk vissza
  const [resz, setResz] = useCimAllapot("resz", "");
  const reszValt = (kulcs: string) => setResz(resz === kulcs ? "" : kulcs);

  const [alap, setAlap] = useState<AlapadatErtekek>(URES_ALAPADAT);
  const [egyhazmegyeId, setEgyhazmegyeId] = useState("");
  const [egyhazmegyek, setEgyhazmegyek] = useState<EgyhazmegyeOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [duesOsszeg, setDuesOsszeg] = useState("");
  const [duesKorhatarTol, setDuesKorhatarTol] = useState("18");
  const [duesKorhatarIg, setDuesKorhatarIg] = useState("120");
  const [duesErvenyesEttolEv, setDuesErvenyesEttolEv] = useState(String(new Date().getFullYear()));
  const [showManualDues, setShowManualDues] = useState(false);
  const [showCopyYear, setShowCopyYear] = useState(false);

  const [sirOsszeg, setSirOsszeg] = useState("");
  const [sirEv, setSirEv] = useState("25");
  const [sirErvenyesEttolEv, setSirErvenyesEttolEv] = useState(String(new Date().getFullYear()));

  function load() {
    if (!id) return;
    api
      .get<GyulekezetData>(`/api/gyulekezetek/${id}`)
      .then((g) => {
        setGyulekezet(g);
        setAlap(alapadatBetoltes(g));
        setEgyhazmegyeId(g.egyhazmegyeId ?? "");
      })
      .catch(() => setError("Nem sikerült betölteni a gyülekezet adatait"));
    api
      .get<{ duesConfigs: DuesConfig[]; gravePriceConfigs: GravePriceConfig[] }>(`/api/gyulekezetek/${id}/beallitasok`)
      .then((d) => {
        setDuesConfigs(d.duesConfigs);
        setGravePriceConfigs(d.gravePriceConfigs);
        setBeallitasokHiba(false);
      })
      .catch(() => setBeallitasokHiba(true));
    api.get<EgyhazmegyeOption[]>("/api/egyhazmegyek").then(setEgyhazmegyek).catch(() => {});
  }

  useEffect(load, [id]);

  async function saveBasic(e: FormEvent) {
    e.preventDefault();
    if (!id) return;
    setSaving(true);
    setSaved(false);
    try {
      await api.put(`/api/gyulekezetek/${id}`, {
        ...alapadatKuldes(alap),
        egyhazmegyeId,
      });
      setSaved(true);
      load();
    } catch {
      setError("Nem sikerült menteni");
    } finally {
      setSaving(false);
    }
  }

  async function addDues() {
    if (!id || !duesOsszeg) return;
    await api.post(`/api/gyulekezetek/${id}/dues-config`, {
      korhatarTol: Number(duesKorhatarTol),
      korhatarIg: Number(duesKorhatarIg),
      osszeg: Number(duesOsszeg),
      ervenyesEttolEv: Number(duesErvenyesEttolEv),
    });
    setDuesOsszeg("");
    load();
  }

  const duesYearGroups = useMemo(() => groupByYear(duesConfigs), [duesConfigs]);

  async function addSir() {
    if (!id || !sirOsszeg) return;
    await api.post(`/api/gyulekezetek/${id}/grave-price-config`, {
      ervenyessegEv: Number(sirEv),
      osszeg: Number(sirOsszeg),
      ervenyesEttolEv: Number(sirErvenyesEttolEv),
    });
    setSirOsszeg("");
    load();
  }

  const sirYearGroups = useMemo(() => groupByYear(gravePriceConfigs), [gravePriceConfigs]);

  async function handleDelete() {
    if (!id || !gyulekezet) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await api.delete(`/api/gyulekezetek/${id}`, { megerositesNev: deleteConfirmText });
      if (embeddedId) setSelectedGyulekezetId("");
      navigate("/gyulekezetek");
    } catch {
      setDeleteError("A törlés nem sikerült. Ellenőrizze, hogy pontosan a gyülekezet nevét írta-e be.");
    } finally {
      setDeleting(false);
    }
  }

  if (error) return <p style={{ color: "var(--color-danger)" }}>{error}</p>;
  if (!gyulekezet) return <PageLoader />;

  const canEdit = canEditGyulekezet(user, gyulekezet.id);
  const admin = isAdmin(user);

  // a díj-kártyák összegzése: a folyó évben érvényes díjszabás
  const ervenyes = <T,>(csoportok: { year: number; items: T[] }[]) => csoportok.find((c) => c.year <= new Date().getFullYear()) ?? csoportok[0];
  const ervenyesDij = ervenyes(duesYearGroups);
  const ervenyesSir = ervenyes(sirYearGroups);
  const nincsDij = beallitasokHiba ? "A díjszabás nem tölthető be." : "Még nincs beállítva.";

  return (
    <div className="stack" style={{ maxWidth: 1100 }}>
      {!embeddedId && <VisszaGomb alap="/gyulekezetek" />}
      <h1 style={{ fontSize: "var(--font-size-xl)" }}>{gyulekezet.nev}</h1>

      {canEdit ? (
        <TemaKartya
          cim="Alapadatok"
          ikon={IconChurch}
          szin="blue"
          nyitva={resz === "alap"}
          onValt={() => reszValt("alap")}
          osszegzes={
            <>
              <span>{alap.nev}{alap.nevRo ? ` / ${alap.nevRo}` : ""}</span>
              {gyulekezet.publicAddress && <span>{gyulekezet.publicAddress}</span>}
            </>
          }
        >
            <form onSubmit={saveBasic} className="stack">
              <AlapadatMezok ertek={alap} onChange={setAlap} />
              <GyulekezetLogoSzerkeszto gyulekezetId={gyulekezet.id} />
              <div className="field">
                <label>Egyházmegye</label>
                <select value={egyhazmegyeId} onChange={(e) => setEgyhazmegyeId(e.target.value)}>
                  <option value="">— nincs kiválasztva —</option>
                  {egyhazmegyek.map((em) => (
                    <option key={em.id} value={em.id}>
                      {em.nev}{em.nevRo ? ` / ${em.nevRo}` : ""} — {em.kerulet.nev}
                    </option>
                  ))}
                </select>
              </div>
              <button className="btn" type="submit" disabled={saving} style={{ alignSelf: "flex-start" }}>
                {saved ? "Mentve ✓" : saving ? "Mentés..." : "Mentés"}
              </button>
            </form>
        </TemaKartya>
      ) : (
        <div className="card stack">
          <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Alapadatok</h2>
          <div>
            <strong>Cím:</strong> {gyulekezet.publicAddress ?? "—"}
          </div>
          <div>
            <strong>{gyulekezet._count.persons} személy, {gyulekezet._count.households} háztartás</strong>
          </div>
        </div>
      )}

      <Tisztsegviselok key={gyulekezet.id} gyulekezetId={gyulekezet.id} canEdit={canEdit} nyitott={resz} onValt={reszValt} />

      <TemaKartya
        cim="Egyházfenntartói díj"
        ikon={IconWallet}
        szin="green"
        nyitva={resz === "dij"}
        onValt={() => reszValt("dij")}
        osszegzes={
          ervenyesDij ? (
            <span>
              {ervenyesDij.year}-tól: <strong>{Math.max(...ervenyesDij.items.map((c) => Number(c.osszeg)))} lej / év</strong>
            </span>
          ) : (
            <span>{nincsDij}</span>
          )
        }
      >
        <p style={{ color: "var(--color-text-muted)", margin: 0 }}>
          Korsávok és a hozzájuk tartozó éves összeg (0 lej = mentesség), évjáratonként csoportosítva - minden
          évjárat attól az évtől érvényes, amíg egy újabbat fel nem vesz. Amelyik korra egy évjáratban nincs sáv
          megadva, azt a rendszer mentesnek tekinti.
        </p>
        {beallitasokHiba && <p style={{ margin: 0, color: "var(--color-danger)" }}>A díjszabás nem tölthető be.</p>}
        {!beallitasokHiba && duesConfigs.length === 0 && <p style={{ margin: 0 }}>Még nincs beállítva díjszabás.</p>}
        <div className="stack" style={{ gap: 10 }}>
          {duesYearGroups.map((g) => (
            <DuesYearBlock key={g.year} group={g} canEdit={canEdit} onChanged={load} />
          ))}
        </div>
        <HatralekSzabaly key={`${gyulekezet.id}-${gyulekezet.hatralekMaxEv}`} gyulekezet={gyulekezet} canEdit={canEdit} onChanged={load} />
        {canEdit && (
          <div className="stack" style={{ gap: 10, borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
            {duesYearGroups.length > 0 &&
              (showCopyYear ? (
                <CopyYearForm
                  gyulekezetId={id!}
                  sourceItems={duesYearGroups[0].items}
                  onDone={() => {
                    setShowCopyYear(false);
                    load();
                  }}
                  onCancel={() => setShowCopyYear(false)}
                />
              ) : (
                <button className="btn btn-secondary" type="button" style={{ alignSelf: "flex-start" }} onClick={() => setShowCopyYear(true)}>
                  <IconPlus style={{ width: 16, height: 16 }} /> Másolás a legutóbbi évjáratból új évre
                </button>
              ))}

            {showManualDues ? (
              <div className="stack" style={{ gap: 10 }}>
                <div className="row">
                  <div className="field">
                    <label>Kortól</label>
                    <input type="number" value={duesKorhatarTol} onChange={(e) => setDuesKorhatarTol(e.target.value)} />
                  </div>
                  <div className="field">
                    <label>Korig</label>
                    <input type="number" value={duesKorhatarIg} onChange={(e) => setDuesKorhatarIg(e.target.value)} />
                  </div>
                  <div className="field">
                    <label>Éves összeg (lej)</label>
                    <input type="number" value={duesOsszeg} onChange={(e) => setDuesOsszeg(e.target.value)} />
                  </div>
                  <div className="field">
                    <label>Érvényes ettől (év)</label>
                    <input type="number" value={duesErvenyesEttolEv} onChange={(e) => setDuesErvenyesEttolEv(e.target.value)} />
                  </div>
                </div>
                <div className="row">
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => {
                      addDues();
                      setShowManualDues(false);
                    }}
                    disabled={!duesOsszeg}
                  >
                    Hozzáadás
                  </button>
                  <button className="btn btn-secondary btn-sm" type="button" onClick={() => setShowManualDues(false)}>
                    Mégse
                  </button>
                </div>
              </div>
            ) : (
              <button className="btn btn-secondary btn-sm" type="button" style={{ alignSelf: "flex-start" }} onClick={() => setShowManualDues(true)}>
                <IconPlus style={{ width: 16, height: 16 }} /> Új korsáv kézzel
              </button>
            )}
          </div>
        )}
      </TemaKartya>

      <TemaKartya
        cim="Sírhelymegváltás díja"
        ikon={IconCross}
        szin="graphite"
        nyitva={resz === "sirhely"}
        onValt={() => reszValt("sirhely")}
        osszegzes={
          ervenyesSir ? (
            ervenyesSir.items.map((c) => (
              <span key={c.id}>
                {c.ervenyessegEv} év: <strong>{Number(c.osszeg)} lej</strong>
              </span>
            ))
          ) : (
            <span>{nincsDij}</span>
          )
        }
      >
        {!beallitasokHiba && gravePriceConfigs.length === 0 && <p style={{ margin: 0 }}>Még nincs beállítva díjszabás.</p>}
        <div className="stack" style={{ gap: 10 }}>
          {sirYearGroups.map((g) => (
            <div
              key={g.year}
              className="stack"
              style={{ gap: 8, padding: "var(--space-2)", borderRadius: "var(--radius-sm)", background: "var(--color-surface-alt)" }}
            >
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <strong>{g.year}-tól érvényes</strong>
                <span className="badge-sm">{g.items.length} díjszabás</span>
              </div>
              <div className="stack" style={{ gap: 6 }}>
                {g.items.map((c) => (
                  <GravePriceConfigRow key={c.id} config={c} onChanged={load} canEdit={canEdit} />
                ))}
              </div>
            </div>
          ))}
        </div>
        {canEdit && (
          <>
            <div className="row">
              <div className="field">
                <label>Érvényesség (év)</label>
                <input type="number" value={sirEv} onChange={(e) => setSirEv(e.target.value)} />
              </div>
              <div className="field">
                <label>Összeg (lej)</label>
                <input type="number" value={sirOsszeg} onChange={(e) => setSirOsszeg(e.target.value)} />
              </div>
              <div className="field">
                <label>Érvényes ettől (év)</label>
                <input type="number" value={sirErvenyesEttolEv} onChange={(e) => setSirErvenyesEttolEv(e.target.value)} />
              </div>
            </div>
            <button className="btn btn-secondary" type="button" onClick={addSir} disabled={!sirOsszeg} style={{ alignSelf: "flex-start" }}>
              Új díjszabás hozzáadása
            </button>
          </>
        )}
      </TemaKartya>

      {admin && (
        <div className="card stack" style={{ borderColor: "var(--color-danger)" }}>
          <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0, color: "var(--color-danger)" }}>Veszélyes zóna</h2>
          <p style={{ margin: 0 }}>
            A gyülekezet törlése <strong>véglegesen és visszavonhatatlanul</strong> eltávolítja az összes hozzá tartozó
            adatot: {gyulekezet._count.persons} személyt, {gyulekezet._count.households} háztartást, minden
            befizetést, anyakönyvi bejegyzést és rokoni kapcsolatot.
          </p>
          {!deleteOpen ? (
            <button className="btn btn-danger" style={{ alignSelf: "flex-start" }} onClick={() => setDeleteOpen(true)}>
              Gyülekezet törlése
            </button>
          ) : (
            <div className="stack">
              <div className="field">
                <label>Írja be a gyülekezet nevét a megerősítéshez: "{gyulekezet.nev}"</label>
                <input value={deleteConfirmText} onChange={(e) => setDeleteConfirmText(e.target.value)} />
              </div>
              {deleteError && <p style={{ color: "var(--color-danger)" }}>{deleteError}</p>}
              <div className="row">
                <button
                  className="btn btn-danger"
                  disabled={deleting || deleteConfirmText !== gyulekezet.nev}
                  onClick={handleDelete}
                >
                  {deleting ? "Törlés..." : "Véglegesen törlöm"}
                </button>
                <button className="btn btn-secondary" onClick={() => setDeleteOpen(false)}>
                  Mégse
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
