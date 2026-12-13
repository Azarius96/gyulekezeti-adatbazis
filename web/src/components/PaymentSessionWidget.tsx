import { useState } from "react";
import { fmtLej, usePaymentSession, type SessionPayment } from "../context/PaymentSessionContext";

/** Diszkrét sarokablak: az aktuális munkamenetben rögzített befizetések összege - a nyugtára ezt a végösszeget kell írni. */
export function PaymentSessionWidget() {
  const { entries, remove, clear } = usePaymentSession();
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  if (entries.length === 0) return null;

  const total = entries.reduce((sum, e) => sum + e.osszeg, 0);
  const FAJTAK: { kind: SessionPayment["kind"]; felirat: string }[] = [
    { kind: "dues", felirat: "egyházfenntartó" },
    { kind: "donation", felirat: "adomány" },
    { kind: "gift", felirat: "ajándék" },
    { kind: "grave", felirat: "sírhelymegváltás" },
  ];
  const fajtankent = FAJTAK.map((f) => ({ ...f, osszeg: entries.filter((e) => e.kind === f.kind).reduce((sum, e) => sum + e.osszeg, 0) })).filter((f) => f.osszeg > 0);
  const tetelFelirat = (e: SessionPayment) =>
    e.kind === "donation" ? "adomány" : e.kind === "gift" ? `ajándék${e.cimke ? `: ${e.cimke}` : ""}` : e.kind === "grave" ? "sírhelymegváltás" : e.ev === null ? "korábbi tartozás" : e.ev;

  return (
    <div
      className="card no-print"
      style={{
        position: "fixed",
        right: 10,
        bottom: 10,
        zIndex: 50,
        width: open ? 260 : "auto",
        maxWidth: "calc(100vw - 20px)",
        padding: "5px 10px",
        gap: 4,
        borderRadius: 10,
        boxShadow: "0 4px 16px rgba(0, 0, 0, 0.3)",
        background: "var(--glass-bg)",
        border: "1px solid var(--color-border-strong)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="A mostani munkamenet befizetéseinek összege"
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 10,
          background: "none",
          border: "none",
          padding: 0,
          cursor: "pointer",
          color: "var(--color-text)",
          font: "inherit",
          textAlign: "left",
        }}
      >
        <span style={{ color: "var(--color-text-muted)", fontSize: 12 }}>
          Befizetések ({entries.length}) {open ? "▾" : "▴"}
        </span>
        <strong style={{ fontFamily: "var(--font-display)", fontSize: "var(--font-size-base)" }}>{fmtLej(total)}</strong>
      </button>
      {open && (
        <div className="stack" style={{ gap: 4 }}>
          <div style={{ maxHeight: 150, overflowY: "auto" }} className="stack">
            {entries.map((e) => (
              <div
                key={e.key}
                className="row"
                style={{ justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, flexWrap: "nowrap" }}
              >
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {e.nev}
                  <span style={{ color: "var(--color-text-muted)" }}>
                    {" "}
                    · {tetelFelirat(e)}
                  </span>
                </span>
                <span style={{ whiteSpace: "nowrap" }}>
                  {fmtLej(e.osszeg)}{" "}
                  <button
                    type="button"
                    title="Kivétel az összesítőből (a rögzített befizetés nem törlődik)"
                    onClick={() => remove(e.key)}
                    style={{ background: "none", border: "none", color: "var(--color-text-muted)", cursor: "pointer", padding: "0 4px", font: "inherit" }}
                  >
                    ×
                  </button>
                </span>
              </div>
            ))}
          </div>
          {fajtankent.length > 1 && (
            <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>{fajtankent.map((f) => `${f.felirat} ${fmtLej(f.osszeg)}`).join(" · ")}</div>
          )}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            {confirmClear ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    clear();
                    setConfirmClear(false);
                  }}
                >
                  Igen, új nyugta
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmClear(false)}>
                  Mégse
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmClear(true)}>
                Nullázás (új nyugta)
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
