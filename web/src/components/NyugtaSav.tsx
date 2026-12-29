import { usePaymentSession } from "../context/PaymentSessionContext";

/** Csak akkor látszik, ha egy mentés nem sikerült, vagy tudni kell róla valamit. A rendes mentés nem jelez semmit. */
export function NyugtaSav() {
  const { kuldesek, ujra, bezar } = usePaymentSession();
  const lapok = kuldesek.filter((k) => k.allapot !== "kuld");
  if (lapok.length === 0) return null;
  return (
    <div className="nyugta-sav no-print" role="alert">
      {lapok.map((k) => (
        <div key={k.id} className={`nyugta-lap${k.allapot === "hiba" ? " nyugta-lap--hiba" : ""}`}>
          <div className="nyugta-lap-fej">
            <strong>{k.allapot === "hiba" ? `Nem sikerült menteni: ${k.hatralek.map((t) => t.nev).join(", ")}` : "Figyelem"}</strong>
            <button type="button" className="nyugta-x" aria-label="Bezárás" onClick={() => bezar(k.id)}>
              ×
            </button>
          </div>
          {k.uzenetek.map((u) => (
            <div key={u} className="nyugta-hiba">
              {u}
            </div>
          ))}
          {k.allapot === "hiba" && (
            <button type="button" className="btn btn-sm" onClick={() => ujra(k.id)}>
              Újra
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
