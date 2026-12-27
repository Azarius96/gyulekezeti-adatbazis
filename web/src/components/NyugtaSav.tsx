import { useState } from "react";
import { fmtLej, usePaymentSession, type Kuldes } from "../context/PaymentSessionContext";
import { EllenorzendoLista } from "./EllenorzendoLista";

/** A mentés eredménye a képernyő alján: nyugtaszám, tételek és a végösszeg, amit a papírnyugtára kell írni. */
export function NyugtaSav() {
  const { kuldesek } = usePaymentSession();
  if (kuldesek.length === 0) return null;
  return (
    <div className="nyugta-sav no-print" aria-live="polite">
      {kuldesek.map((k) => (
        <Lap key={k.id} k={k} />
      ))}
    </div>
  );
}

function Lap({ k }: { k: Kuldes }) {
  const { ujra, bezar, atszamoz, dontes } = usePaymentSession();
  const [javit, setJavit] = useState<string | null>(null);
  const [hiba, setHiba] = useState<string | null>(null);
  // a visszatartott tételek lent, a döntés gombjaival látszanak
  const sorok = [...k.sorok.filter((s) => !k.kiszurt.includes(s.kulcs)), ...k.hatralek.map((t, i) => ({ kulcs: `h${i}`, nev: t.nev, mi: t.mi, osszeg: t.osszeg }))];
  // a papírnyugtára mind a befizetett pénz kerül, a visszatartott tételekkel együtt
  const visszatartott = k.sorok.filter((s) => k.kiszurt.includes(s.kulcs)).reduce((a, s) => a + s.osszeg, 0);
  const osszeg = (k.allapot === "kesz" && k.osszesen !== null ? k.osszesen : sorok.reduce((a, s) => a + s.osszeg, 0)) + visszatartott;
  const cim =
    k.allapot === "kuld"
      ? "Mentés…"
      : k.allapot === "hiba"
        ? "Nem sikerült menteni"
        : k.szam
          ? `✓ Nyugta ${k.szam}`
          : k.nyugtaId
            ? "✓ Rögzítve"
            : "Nem került a könyvelésbe";

  async function mentSzam() {
    const szam = javit?.trim();
    setJavit(null);
    if (!szam || szam === k.szam || !k.nyugtaId) return;
    setHiba(null);
    try {
      await atszamoz(k.nyugtaId, szam);
    } catch (e) {
      setHiba(e instanceof Error ? e.message : "A mentés nem sikerült");
    }
  }

  return (
    <div className={`nyugta-lap${k.allapot === "hiba" ? " nyugta-lap--hiba" : ""}`}>
      <div className="nyugta-lap-fej">
        <strong>
          {cim}
          {osszeg > 0 && ` · ${fmtLej(osszeg)}`}
        </strong>
        {k.allapot === "kesz" && k.szam && javit === null && (
          <button type="button" className="nyugta-link" onClick={() => setJavit(k.szam)}>
            Szám javítása
          </button>
        )}
        {k.allapot !== "kuld" && (
          <button type="button" className="nyugta-x" aria-label="Bezárás" onClick={() => bezar(k.id)}>
            ×
          </button>
        )}
      </div>
      {javit !== null && (
        <form
          className="nyugta-mezo"
          onSubmit={(e) => {
            e.preventDefault();
            void mentSzam();
          }}
        >
          <input autoFocus value={javit} inputMode="numeric" aria-label="A nyugta helyes száma" onFocus={(e) => e.target.select()} onChange={(e) => setJavit(e.target.value)} />
          <button type="submit" className="btn btn-sm">
            Átír
          </button>
        </form>
      )}
      <div className="nyugta-sorok">
        {sorok.map((s) => (
          <div key={s.kulcs}>
            <span>
              {s.nev} <small>· {s.mi}</small>
            </span>
            <span>{fmtLej(s.osszeg)}</span>
          </div>
        ))}
      </div>
      {visszatartott > 0 && <div className="nyugta-hiba">Ebből {fmtLej(visszatartott)} még nincs a könyvelésben:</div>}
      {k.figyelmeztetes && <div className="nyugta-hiba">{k.figyelmeztetes}</div>}
      {hiba && <div className="nyugta-hiba">{hiba}</div>}
      {k.allapot === "hiba" && (
        <div className="nyugta-lap-fej">
          <span className="nyugta-hiba">{k.hiba}</span>
          <button type="button" className="btn btn-sm" onClick={() => ujra(k.id)}>
            Újra
          </button>
        </div>
      )}
      {k.kiszurt.length > 0 && <EllenorzendoLista gyulekezetId={k.gyulekezetId} csakIdk={k.kiszurt} nyugta={k.nyugta} onDontes={(h, n) => dontes(k.id, h, n)} />}
    </div>
  );
}
