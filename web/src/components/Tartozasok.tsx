import { useEffect, useState, type ButtonHTMLAttributes, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useCimAllapot } from "../lib/useCimAllapot";
import { canEditGyulekezet, tartozasReszek } from "../lib/types";
import { useAuth } from "../context/AuthContext";
import { usePaymentSession, useReloadOnPayment } from "../context/PaymentSessionContext";
import { useNyugta } from "../lib/nyugtaValasztas";
import { parsePenz } from "../pages/konyveles/common";
import { NyugtaMezo } from "./NyugtaMezo";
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
interface PayDebtProps {
  personId: string;
  gyulekezetId: string;
  nev: string;
  osszeg: number;
  evTol: number;
  evIg: number;
}

function PayDebt(props: PayDebtProps) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
        Tartozás kifizetése
      </button>
    );
  }
  return <PayDebtForm {...props} onClose={() => setOpen(false)} />;
}

function PayDebtForm({ personId, gyulekezetId, nev, osszeg, evTol, evIg, onClose }: PayDebtProps & { onClose: () => void }) {
  const { kuld } = usePaymentSession();
  const nyugta = useNyugta(gyulekezetId);
  const [fizetettOsszeg, setFizetettOsszeg] = useState(String(osszeg));
  const [error, setError] = useState<string | null>(null);

  function handlePay(e: FormEvent) {
    e.preventDefault();
    const paid = parsePenz(fizetettOsszeg);
    if (!(paid > 0)) return setError("Pozitív összeget adj meg");
    if (paid - osszeg > 0.01) return setError(`Nagyobb a tartozásnál (${osszeg} lej)`);
    if (nyugta.hiba) return setError(nyugta.hiba);
    void kuld(gyulekezetId, nyugta.keres(), [{ url: "/api/dues-debtors/pay", torzs: { personId, osszeg: paid, evTol, evIg }, personId, nev, mi: "tartozás", osszeg: paid }]);
    onClose();
  }

  return (
    <form className="stack" style={{ gap: 6, alignItems: "flex-end" }} onSubmit={handlePay}>
      <div className="row" style={{ alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
        <input autoFocus onFocus={(e) => e.target.select()} inputMode="decimal" aria-label="Összeg (lej)" style={{ width: 90 }} value={fizetettOsszeg} onChange={(e) => setFizetettOsszeg(e.target.value)} />
        <NyugtaMezo nyugta={nyugta} />
        <button className="btn btn-secondary btn-sm" type="submit">
          Rögzítés
        </button>
        <button className="btn btn-secondary btn-sm" type="button" onClick={onClose}>
          Mégse
        </button>
      </div>
      {error && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{error}</span>}
    </form>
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

  // befizetés után a lista a háttérben frissül
  useReloadOnPayment(() => load(evTol, evIg));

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
                      gyulekezetId={d.gyulekezetId}
                      nev={d.nev}
                      osszeg={d.osszesTartozas}
                      evTol={data.evTol}
                      evIg={data.evIg}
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
