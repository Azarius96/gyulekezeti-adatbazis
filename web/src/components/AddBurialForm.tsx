import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { DateInput } from "./DateInput";
import { MezoLista, HALOTTI_MEZOK, uresErtekek, torzsBol } from "./AnyakonyviMezok";
import { szemelyNev } from "../lib/nev";
import { LEJARAT_ELORE_JELZES_HONAP, temetoSorrend } from "../lib/temeto";
import { maiNap } from "../lib/datum";

export interface PersonRef {
  id: string;
  vezeteknev: string;
  keresztnev: string;
}

export interface BurialData {
  id: string;
  datuma: string | null;
  halottiAnyakonyviSzam: string | null;
  jegyzet?: string | null;
  /** A születési és halálozási év, ha ismert (a /api/temeto válaszában). */
  person: PersonRef & { szulEv?: number | null; halEv?: number | null };
}

export interface PurchaseData {
  id: string;
  megvaltoNeve: string;
  megvaltoPerson: PersonRef | null;
  /** Régi (átvett) megváltásnál a dátum és az összeg ismeretlen lehet. */
  datuma: string | null;
  osszeg: string | null;
  lejarat: string;
  nyugta?: { szam: string | null; bank: boolean; kimaradt: boolean } | null;
}

export interface SirhelyData {
  id: string;
  jelzes: string;
  lezart: boolean;
  megjegyzes?: string | null;
  burials: BurialData[];
  purchases: PurchaseData[];
}

export interface ParcellaData {
  id: string;
  jelzes: string;
  sirhelyek: SirhelyData[];
}

export interface CemeteryData {
  id: string;
  gyulekezetId: string;
  nev: string;
  cim: string | null;
  telekkonyvSzam: string | null;
  helyrajziSzam: string | null;
  teruletNm: number | null;
  /** Nem a gyülekezet temetője (máshol, illetve ismeretlen helyen nyugvók). */
  kulso?: boolean;
  parcellak: ParcellaData[];
  /** Közvetlenül a temetőhöz rögzített (parcella/sírhely nélküli) temetések. */
  burials?: BurialData[];
}

/** Egy adott gyülekezet temetői, a teljes parcella/sírhely fával - az AddBurialForm ehhez
 * kínál autocomplete-et és foglaltság-ellenőrzést. */
export function useCemeteries(gyulekezetId: string) {
  const [cemeteries, setCemeteries] = useState<CemeteryData[]>([]);
  useEffect(() => {
    if (!gyulekezetId) {
      setCemeteries([]);
      return;
    }
    api
      .get<CemeteryData[]>(`/api/temeto?gyulekezetId=${gyulekezetId}`)
      .then((lista) => setCemeteries(lista.sort(temetoSorrend)))
      .catch(() => setCemeteries([]));
  }, [gyulekezetId]);
  return cemeteries;
}

export function AddBurialForm({
  personId,
  gyulekezetId,
  cemeteries,
  initialElhunytDatuma,
  onDone,
  onCancel,
}: {
  personId: string;
  gyulekezetId: string;
  cemeteries: CemeteryData[];
  /** Ha a személy már el van jelölve elhunytként, ennek a meglévő halálozási dátuma - előtöltésre. */
  initialElhunytDatuma?: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [cemeteryId, setCemeteryId] = useState(cemeteries[0]?.id ?? "");
  const [parcellaJelzes, setParcellaJelzes] = useState("");
  const [sirhelyJelzes, setSirhelyJelzes] = useState("");
  const [elhunytDatuma, setElhunytDatuma] = useState(
    initialElhunytDatuma ? initialElhunytDatuma.slice(0, 10) : maiNap()
  );
  const [datuma, setDatuma] = useState(maiNap());
  const [halottiAnyakonyviSzam, setHalottiAnyakonyviSzam] = useState("");
  // A halotti anyakönyv további (papír) mezői
  const [halottiReszletek, setHalottiReszletek] = useState(() => uresErtekek(HALOTTI_MEZOK));
  const [elfogadva, setElfogadva] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!cemeteryId && cemeteries.length > 0) setCemeteryId(cemeteries[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cemeteries]);

  const valasztottTemeto = cemeteries.find((c) => c.id === cemeteryId);
  const parcellazott = valasztottTemeto?.parcellak.some((p) => p.jelzes !== "") ?? false;
  // Parcellák nélküli temetőben a parcella mező nem látszik, a beírt értéke sem számít
  const parcella = parcellazott ? parcellaJelzes : "";

  const matchedSirhely = useMemo(() => {
    const norm = (s: string) => s.trim().toLowerCase();
    const cemetery = cemeteries.find((c) => c.id === cemeteryId);
    const talalt = cemetery?.parcellak.find((p) => norm(p.jelzes) === norm(parcella));
    return talalt?.sirhelyek.find((s) => norm(s.jelzes) === norm(sirhelyJelzes)) ?? null;
  }, [cemeteries, cemeteryId, parcella, sirhelyJelzes]);

  const occupied = matchedSirhely !== null && matchedSirhely.burials.length > 0;
  const latestPurchase = matchedSirhely?.purchases[0] ?? null;
  const purchaseHorizon = useMemo(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + LEJARAT_ELORE_JELZES_HONAP);
    return d;
  }, []);
  const purchaseExpiring = latestPurchase ? new Date(latestPurchase.lejarat) <= purchaseHorizon : false;
  const purchaseExpired = latestPurchase ? new Date(latestPurchase.lejarat) < new Date() : false;

  useEffect(() => {
    setElfogadva(false);
  }, [matchedSirhely]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!cemeteryId) {
      setError("Előbb vegyen fel legalább egy temetőt");
      return;
    }
    if (parcellazott && !!parcella.trim() !== !!sirhelyJelzes.trim()) {
      setError("A parcellát és a sírhelyet együtt adja meg - vagy mindkettőt hagyja üresen, ha a sír helye nem ismert");
      return;
    }
    if (occupied && !elfogadva) {
      setError("Erősítse meg, hogy tudomásul vette, hogy a sírhely már foglalt");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.post("/api/temeto/burials", {
        personId,
        cemeteryId,
        parcellaJelzes: parcella,
        sirhelyJelzes,
        datuma,
        elhunytDatuma,
        halottiAnyakonyviSzam: halottiAnyakonyviSzam || null,
        ...torzsBol(HALOTTI_MEZOK, halottiReszletek),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nem sikerült rögzíteni a temetést");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card stack">
      <h3 style={{ margin: 0 }}>Temetés rögzítése</h3>
      <div className="row">
        <div className="field">
          <label>Elhalálozás dátuma</label>
          <DateInput required value={elhunytDatuma} onChange={(e) => setElhunytDatuma(e.target.value)} />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label>Halotti anyakönyvi szám</label>
          <input
            value={halottiAnyakonyviSzam}
            onChange={(e) => setHalottiAnyakonyviSzam(e.target.value)}
            placeholder="ha ismert"
          />
        </div>
      </div>
      <div className="row">
        <div className="field" style={{ flex: 1 }}>
          <label>Temető</label>
          <select value={cemeteryId} onChange={(e) => setCemeteryId(e.target.value)}>
            {cemeteries.length === 0 && <option value="">— nincs felvéve temető —</option>}
            {cemeteries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nev}
              </option>
            ))}
          </select>
        </div>
        {parcellazott && (
          <div className="field">
            <label>Parcella (nem kötelező)</label>
            <input list="parcella-list" value={parcellaJelzes} onChange={(e) => setParcellaJelzes(e.target.value)} placeholder="pl. III" />
            <datalist id="parcella-list">
              {valasztottTemeto?.parcellak.filter((p) => p.jelzes).map((p) => <option key={p.id} value={p.jelzes} />)}
            </datalist>
          </div>
        )}
        <div className="field">
          <label>Sírhely (nem kötelező)</label>
          <input value={sirhelyJelzes} onChange={(e) => setSirhelyJelzes(e.target.value)} placeholder="pl. 12-es sírhely" />
        </div>
        <div className="field">
          <label>Temetés dátuma</label>
          <DateInput required value={datuma} onChange={(e) => setDatuma(e.target.value)} />
        </div>
      </div>

      <p style={{ margin: 0, color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
        Ha a sír helye nem ismert, hagyja üresen - ilyenkor a temetés közvetlenül a temetőhöz kerül.
      </p>

      {occupied && (
        <div
          className="stack"
          style={{ gap: 8, padding: "12px 14px", borderRadius: "var(--radius-sm)", background: "rgba(255, 69, 58, 0.14)", border: "1px solid var(--color-danger)" }}
        >
          <strong style={{ color: "var(--color-danger)" }}>Ez a sírhely már foglalt.</strong>
          <div style={{ fontSize: "var(--font-size-sm)" }}>
            Ide már temettek:{" "}
            {matchedSirhely!.burials.map((b, i) => (
              <span key={b.id}>
                {i > 0 && ", "}
                <Link to={`/szemelyek/${b.person.id}`}>{szemelyNev(b.person)}</Link> ({b.datuma?.slice(0, 10) ?? "dátum nem ismert"})
              </span>
            ))}
          </div>
          <label className="row" style={{ alignItems: "center", fontWeight: 600, fontSize: "var(--font-size-sm)" }}>
            <input type="checkbox" checked={elfogadva} onChange={(e) => setElfogadva(e.target.checked)} />
            Tudomásul veszem, hogy a sírhely már foglalt, mégis ide szeretnék temetni
          </label>
        </div>
      )}

      {latestPurchase && (purchaseExpired || purchaseExpiring) && (
        <div
          className="row"
          style={{ alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "var(--color-accent-light)" }}
        >
          <span style={{ color: "var(--color-accent)", fontWeight: 600, fontSize: "var(--font-size-sm)" }}>
            {purchaseExpired ? "A sírhely megváltása lejárt" : "A sírhely megváltása hamarosan lejár"}
            {" "}(lejárat: {latestPurchase.lejarat.slice(0, 10)}) - érdemes rendezni a megújítást.
          </span>
        </div>
      )}

      <h4 style={{ margin: "4px 0 0" }}>Halotti anyakönyv (papír bejegyzés)</h4>
      <MezoLista defs={HALOTTI_MEZOK} ertekek={halottiReszletek} onChange={setHalottiReszletek} />

      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}
      <div className="row">
        <button className="btn" type="submit" disabled={saving || !gyulekezetId || (occupied && !elfogadva)}>
          {saving ? "Mentés..." : "Mentés"}
        </button>
        <button className="btn btn-secondary" type="button" onClick={onCancel}>
          Mégse
        </button>
      </div>
    </form>
  );
}
