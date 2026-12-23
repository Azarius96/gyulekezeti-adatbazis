import { useEffect, useState, type ButtonHTMLAttributes } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useCimAllapot } from "../lib/useCimAllapot";
import { canEditGyulekezet, tartozasReszek } from "../lib/types";
import { useAuth } from "../context/AuthContext";
import { usePaymentSession, type BefizetesValasz } from "../context/PaymentSessionContext";
import { tartozasPdf } from "../lib/tartozasPdf";
import { age as eletkor } from "../lib/age";

const CURRENT_YEAR = new Date().getFullYear();

/**
 * Gomb egy .field-ekből álló soron belül. A láthatatlan címke ugyanakkora helyet foglal,
 * mint a mellette lévő mezők valódi címkéje, így a gomb alja pontosan a beviteli mezők
 * aljához igazodik (nem csúszik el tőlük függőlegesen).
 */
function FieldButton({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <div className="field">
      <label style={{ visibility: "hidden" }}>_</label>
      <button {...props}>{children}</button>
    </div>
  );
}

interface DebtorYear {
  ev: number;
  esedekesOsszeg: number;
  fizetve: number;
  hianyzo: number;
  becsult: boolean;
  befizetesek: { osszeg: number; datum: string | null; nyugta: string | null }[];
}

interface Debtor {
  personId: string;
  nev: string;
  cim: string;
  szuletesiDatum: string | null;
  gyulekezetId: string;
  gyulekezetNev: string;
  osszesTartozas: number;
  korabbiTartozas: number;
  evek: DebtorYear[];
}

interface DebtorsResponse {
  evTol: number;
  evIg: number;
  debtors: Debtor[];
}

/** Tartozás kifizetése (részben vagy egészben): a befizetett összeg a legrégebbi hátralékra számolódik el
 * (előbb a nyitó tartozásra, majd évenként növekvő sorrendben az egyes évek hiányzó összegére), így
 * a személy a lista maradék tartozásával marad, vagy kikerül belőle, ha mindent rendezett. */
function PayDebt({
  personId,
  nev,
  osszeg,
  evTol,
  evIg,
  onDone,
}: {
  personId: string;
  nev: string;
  osszeg: number;
  evTol: number;
  evIg: number;
  onDone: () => void;
}) {
  const { record, munkamenet } = usePaymentSession();
  const [open, setOpen] = useState(false);
  const [fizetettOsszeg, setFizetettOsszeg] = useState(String(osszeg));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePay() {
    const paid = Number(fizetettOsszeg);
    if (!paid || paid <= 0) return;
    setSaving(true);
    setError(null);
    try {
      const r = await api.post<{ befizetesek: ({ ev: number | null; osszeg: number } & BefizetesValasz)[] }>("/api/dues-debtors/pay", { personId, osszeg: paid, evTol, evIg, munkamenet });
      for (const b of r.befizetesek) record({ personId, nev, kind: "dues", ev: b.ev, osszeg: b.osszeg, valasz: b });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nem sikerült rögzíteni");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
        Tartozás kifizetése
      </button>
    );
  }

  return (
    <div className="stack" style={{ gap: 6, alignItems: "flex-end" }}>
      <div className="row" style={{ alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
        <input
          type="number"
          min="0"
          max={osszeg}
          style={{ width: 90 }}
          value={fizetettOsszeg}
          onChange={(e) => setFizetettOsszeg(e.target.value)}
        />
        <button className="btn btn-secondary btn-sm" disabled={saving} onClick={handlePay}>
          {saving ? "Mentés..." : "Rögzítés"}
        </button>
        <button className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
          Mégse
        </button>
      </div>
      {error && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{error}</span>}
    </div>
  );
}

export function Tartozasok({ gyulekezetId, showGyulekezetNev, alapEvekSzama }: { gyulekezetId: string; showGyulekezetNev: boolean; alapEvekSzama: number }) {
  const { user } = useAuth();
  // Alapból a két előző évet is belevesszük (ugyanúgy, mint a személy-/háztartásnézet tartozása), hogy
  // egy korábbi évről áthúzódó elmaradás sose maradjon rejtve pusztán azért, mert valaki csak a folyó évre nézi a listát.
  const [evTol, setEvTol] = useCimAllapot("evTol", String(CURRENT_YEAR - alapEvekSzama + 1));
  const [evIg, setEvIg] = useCimAllapot("evIg", String(CURRENT_YEAR));
  const [data, setData] = useState<DebtorsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load(tol: string, ig: string) {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set("evTol", tol);
    params.set("evIg", ig);
    if (gyulekezetId) params.set("gyulekezetId", gyulekezetId);
    api
      .get<DebtorsResponse>(`/api/dues-debtors?${params.toString()}`)
      .then(setData)
      .catch(() => setError("Nem sikerült betölteni a listát"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load(evTol, evIg);
  }, [gyulekezetId, alapEvekSzama]);

  function includePreviousYears() {
    const tol = String(CURRENT_YEAR - 5);
    setEvTol(tol);
    load(tol, evIg);
  }

  return (
    <div className="stack">
      <div className="card row tartozas-szuro" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
        <div className="field" style={{ width: 110 }}>
          <label>Évtől</label>
          <input type="number" value={evTol} onChange={(e) => setEvTol(e.target.value)} />
        </div>
        <div className="field" style={{ width: 110 }}>
          <label>Évig</label>
          <input type="number" value={evIg} onChange={(e) => setEvIg(e.target.value)} />
        </div>
        <FieldButton className="btn" onClick={() => load(evTol, evIg)} disabled={loading}>
          {loading ? "Keresés..." : "Keresés"}
        </FieldButton>
        {alapEvekSzama < 6 && (
          <FieldButton className="btn btn-secondary" onClick={includePreviousYears} disabled={loading}>
            Utolsó 5 év
          </FieldButton>
        )}
        <FieldButton
          className="btn btn-secondary"
          disabled={loading || !data || data.debtors.length === 0}
          onClick={() => {
            if (!data) return;
            const nevek = Array.from(new Set(data.debtors.map((d) => d.gyulekezetNev)));
            tartozasPdf(data.debtors, data.evTol, data.evIg, nevek.length === 1 ? nevek[0] : "", nevek.length > 1);
          }}
          title="Nyomtatható kimutatás: a részben fizetők nyugtaszámmal és dátummal, majd az összes tartozó cím szerint (PDF-be menthető)"
        >
          PDF letöltése
        </FieldButton>
      </div>

      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}

      {data && (
        <div className="stack">
          <p style={{ margin: 0, fontWeight: 600 }}>
            {data.debtors.length === 0
              ? `Nincs tartozás a(z) ${data.evTol}–${data.evIg} időszakra.`
              : `${data.debtors.length} személy tartozik a(z) ${data.evTol}–${data.evIg} időszakra.`}
          </p>
          {data.debtors.length > 0 && (
          <div className="lista-kartya">
          {data.debtors.map((d) => {
            const reszletek = tartozasReszek(d.osszesTartozas, d.evek);
            return (
              <div key={d.personId} className={`lista-sor${d.korabbiTartozas > 0 ? " lista-sor--veszely" : ""}`}>
                <div>
                  <Link to={`/szemelyek/${d.personId}`} style={{ fontWeight: 700 }}>
                    {d.nev}
                  </Link>
                  {eletkor(d.szuletesiDatum) !== null && <span style={{ fontWeight: 400 }}> ({eletkor(d.szuletesiDatum)} év)</span>}
                  {(d.cim || showGyulekezetNev) && <span style={{ color: "var(--color-text-muted)" }}> — {d.cim || d.gyulekezetNev}</span>}
                  <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
                    {reszletek.join(", ")}
                    {d.evek.some((e) => e.becsult) && " (becsült, nincs születési dátum)"}
                  </div>
                </div>
                <div className="row" style={{ gap: 10, justifyContent: "flex-end", marginLeft: "auto" }}>
                  <strong style={{ color: "var(--color-danger)", whiteSpace: "nowrap" }}>{d.osszesTartozas} lej</strong>
                  {canEditGyulekezet(user, d.gyulekezetId) && (
                    <PayDebt
                      personId={d.personId}
                      nev={d.nev}
                      osszeg={d.osszesTartozas}
                      evTol={data.evTol}
                      evIg={data.evIg}
                      onDone={() => load(evTol, evIg)}
                    />
                  )}
                </div>
              </div>
            );
          })}
          </div>
          )}
        </div>
      )}
    </div>
  );
}
