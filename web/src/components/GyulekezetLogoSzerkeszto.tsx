import { useRef, useState } from "react";
import { api } from "../lib/api";
import { LOGO_MAX_PX, logoFeldolgoz, useGyulekezetLogo } from "../lib/gyulekezetLogo";

/** Logó feltöltése / törlése. A kép a böngészőben max. 256×256 px-re és néhány tíz KB-ra tömörödik; törlés után az alapértelmezett jelkép látszik. */
export function GyulekezetLogoSzerkeszto({ gyulekezetId }: { gyulekezetId: string }) {
  const [frissites, setFrissites] = useState(0);
  const logo = useGyulekezetLogo(gyulekezetId, frissites);
  const [foglalt, setFoglalt] = useState(false);
  const [hiba, setHiba] = useState<string | null>(null);
  const [meret, setMeret] = useState<number | null>(null);
  const bemenet = useRef<HTMLInputElement>(null);

  async function feltolt(file: File) {
    setHiba(null);
    setFoglalt(true);
    try {
      const adat = await logoFeldolgoz(file);
      await api.put(`/api/gyulekezetek/${gyulekezetId}/logo`, { adat });
      setMeret(Math.round((adat.length * 3) / 4 / 1024));
      setFrissites((n) => n + 1);
    } catch (e) {
      setHiba(e instanceof Error ? e.message : "A feltöltés nem sikerült");
    } finally {
      setFoglalt(false);
      if (bemenet.current) bemenet.current.value = "";
    }
  }

  async function torol() {
    setHiba(null);
    setFoglalt(true);
    try {
      await api.delete(`/api/gyulekezetek/${gyulekezetId}/logo`);
      setMeret(null);
      setFrissites((n) => n + 1);
    } catch (e) {
      setHiba(e instanceof Error ? e.message : "A törlés nem sikerült");
    } finally {
      setFoglalt(false);
    }
  }

  return (
    <div className="field">
      <label>Logó</label>
      <div className="row" style={{ gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        {logo.url ? (
          <img src={logo.url} alt="Logó" style={{ width: 72, height: 72, objectFit: "contain", background: "#fff", borderRadius: 8, padding: 4 }} />
        ) : (
          <div style={{ width: 72, height: 72, border: "1px dashed var(--color-border)", borderRadius: 8, display: "grid", placeItems: "center", color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>nincs</div>
        )}
        <div className="stack" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={foglalt} onClick={() => bemenet.current?.click()}>
              {logo.url ? "Logó cseréje" : "Logó feltöltése"}
            </button>
            {logo.url && (
              <button type="button" className="btn btn-secondary btn-sm" disabled={foglalt} onClick={torol}>
                Logó törlése
              </button>
            )}
          </div>
          <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
            {logo.url ? "Feltöltött logó" : "Nincs logó feltöltve"} · PNG, JPEG, WebP vagy SVG (az SVG-t képpé alakítjuk); automatikusan legfeljebb {LOGO_MAX_PX} px-re méretezi (SVG: 384 px-re)
            {meret !== null ? ` (most ~${meret} KB)` : " (általában 10–50 KB)"}.
          </span>
          {hiba && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{hiba}</span>}
        </div>
        <input ref={bemenet} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(e) => e.target.files?.[0] && feltolt(e.target.files[0])} />
      </div>
    </div>
  );
}
