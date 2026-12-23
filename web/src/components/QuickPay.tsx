import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { parsePenz } from "../pages/konyveles/common";
import { useMentesZar } from "./gyors/gyors";
import { usePaymentSession, type BefizetesValasz } from "../context/PaymentSessionContext";

interface HianyzoEv {
  ev: number;
  esedekesOsszeg: number;
  fizetve: number;
  hianyzo: number;
}

/**
 * Gyors befizetés-rögzítő - egyházfenntartónál nem csak a folyó évre enged fizetni, hanem
 * lekérdezi, mely korábbi évekre (is) tartozik még a személy, és azt ajánlja fel elsőként
 * (a legkorábbi hiányzó évet, a helyes - akkor érvényes - összeggel előtöltve). Enélkül a
 * mező mindig a folyó évre és annak díjára ugrott vissza, így egy több éve elmaradt tag
 * régebbi éveit gyakorlatilag lehetetlen volt korrekt összeggel rögzíteni.
 */
export function QuickPay({
  personId,
  nev,
  defaultOsszeg,
  fizetveIdenre,
  reszbenFizetett = false,
}: {
  personId: string;
  nev: string;
  /** Az előtöltött összeg: részfizetésnél a hátralék. */
  defaultOsszeg: number | null;
  /** Igaz, ha az idei díj teljes egészében ki van fizetve. */
  fizetveIdenre: boolean;
  /** Igaz, ha idén már fizetett, de még nem a teljes összeget. */
  reszbenFizetett?: boolean;
}) {
  const { record, munkamenet } = usePaymentSession();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"dues" | "donation">("dues");
  const [hianyzoEvek, setHianyzoEvek] = useState<HianyzoEv[] | null>(null);
  const [ev, setEv] = useState(String(new Date().getFullYear()));
  const [customEv, setCustomEv] = useState(false);
  const [osszeg, setOsszeg] = useState(defaultOsszeg !== null ? String(defaultOsszeg) : "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const osszegRef = useRef<HTMLInputElement>(null);
  const zar = useMentesZar();
  // az előtöltött összeg kijelölve marad: Enter elfogadja, gépelés felülírja
  useEffect(() => {
    if (open && document.activeElement === osszegRef.current) osszegRef.current?.select();
  }, [open, hianyzoEvek]);

  useEffect(() => {
    if (!open || kind !== "dues" || hianyzoEvek !== null) return;
    api
      .get<{ evek: HianyzoEv[] }>(`/api/persons/${personId}/hianyzo-evek`)
      .then((res) => {
        setHianyzoEvek(res.evek);
        if (res.evek.length > 0) {
          setEv(String(res.evek[0].ev));
          setOsszeg(String(res.evek[0].hianyzo));
        }
      })
      .catch(() => setHianyzoEvek([]));
  }, [open, kind, hianyzoEvek, personId]);

  function handleYearSelect(value: string) {
    if (value === "egyeb") {
      setCustomEv(true);
      return;
    }
    setCustomEv(false);
    setEv(value);
    const match = hianyzoEvek?.find((e) => String(e.ev) === value);
    if (match) setOsszeg(String(match.hianyzo));
  }

  const handleSave = () => zar(mentes);

  async function mentes() {
    if (!osszeg) return;
    const fizetett = parsePenz(osszeg);
    if (!(fizetett > 0)) return setError("Pozitív összeget adj meg (pl. 150 vagy 150,50)");
    setSaving(true);
    setError(null);
    try {
      const valasz = await api.post<BefizetesValasz>(kind === "dues" ? "/api/dues-payments" : "/api/donations", {
        personId,
        ev: Number(ev),
        osszeg: fizetett,
        munkamenet,
      });
      record({ personId, nev, kind, ev: Number(ev), osszeg: fizetett, valasz });
      setOsszeg("");
      setHianyzoEvek(null);
      setSaved(true);
      setTimeout(() => {
        setSaved(false);
        setOpen(false);
      }, 700);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Nem sikerült rögzíteni");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button
        className={fizetveIdenre ? "btn btn-secondary btn-sm btn-kesz" : "btn btn-secondary btn-sm"}
        style={reszbenFizetett ? { borderColor: "var(--color-accent)", color: "var(--color-accent)" } : undefined}
        title={reszbenFizetett ? "Részben fizetett - a hátralék előtöltődik" : undefined}
        onClick={(e) => {
          e.preventDefault();
          setOpen(true);
        }}
      >
        {fizetveIdenre ? "✓ Befizetve" : reszbenFizetett ? "Részben fizetve" : "Befizetés"}
      </button>
    );
  }

  const showYearSelect = kind === "dues" && !customEv && hianyzoEvek !== null && hianyzoEvek.length > 0;

  return (
    <span
      className="row"
      style={{ alignItems: "center" }}
      onClick={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
        else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          if (!e.repeat) void handleSave();
        }
      }}
    >
      <select
        value={kind}
        onChange={(e) => {
          setKind(e.target.value as "dues" | "donation");
          setCustomEv(false);
        }}
      >
        <option value="dues">Egyházfenntartó</option>
        <option value="donation">Adomány</option>
      </select>
      {showYearSelect ? (
        <select value={ev} onChange={(e) => handleYearSelect(e.target.value)} style={{ minWidth: 190 }}>
          {hianyzoEvek!.map((e) => (
            <option key={e.ev} value={e.ev}>
              {e.ev} — {e.hianyzo} lej hiányzik
            </option>
          ))}
          <option value="egyeb">Egyéb év...</option>
        </select>
      ) : (
        <input type="number" placeholder="Év" style={{ width: 95 }} value={ev} onChange={(e) => setEv(e.target.value)} />
      )}
      <input ref={osszegRef} autoFocus onFocus={(e) => e.target.select()} inputMode="decimal" autoComplete="off" placeholder="Összeg" aria-label="Összeg (lej)" style={{ width: 115 }} value={osszeg} onChange={(e) => setOsszeg(e.target.value)} />
      <button className="btn btn-secondary btn-sm" disabled={saving} onClick={handleSave}>
        {saved ? "Mentve ✓" : "Mentés"}
      </button>
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
        Mégse
      </button>
      {error && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{error}</span>}
    </span>
  );
}
