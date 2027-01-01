import { usePaymentSession } from "../context/PaymentSessionContext";
import { useNyitottNyugtak } from "../lib/nyugtaValasztas";
import { NyitottNyugtak } from "./NyitottNyugtak";

/** Az oldal alján: a nyitott nyugta ablaka, és ha egy mentés nem sikerült vagy tudni kell róla valamit, az üzenet. */
export function NyugtaSav() {
  const { kuldesek, ujra, bezar } = usePaymentSession();
  const lapok = kuldesek.filter((k) => k.allapot !== "kuld");
  const vanNyitott = Object.keys(useNyitottNyugtak()).length > 0;
  if (lapok.length === 0 && !vanNyitott) return null;
  return (
    <div className="nyugta-sav no-print">
      {lapok.map((k) => (
        <div key={k.id} role="alert" className={`nyugta-lap${k.allapot === "hiba" ? " nyugta-lap--hiba" : ""}`}>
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
      <NyitottNyugtak />
    </div>
  );
}
