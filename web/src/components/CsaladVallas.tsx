import { useState } from "react";
import { api } from "../lib/api";

/** A besorolás forrása: KEZI (a lelkész adta meg), VALLAS (rögzített vallások), NEV (román hangzású név), ALAP (nincs jele a vegyes vallásnak). */
export type VallasForras = "KEZI" | "VALLAS" | "NEV" | "ALAP";

const VEGYES_STILUS = { background: "rgba(255, 159, 10, 0.16)", color: "var(--color-accent)", fontWeight: 600 } as const;
const EGYEZO_STILUS = { background: "rgba(150, 150, 150, 0.14)", color: "var(--color-text-muted)", fontWeight: 600 } as const;

const FORRAS_FELIRAT: Record<VallasForras, string> = { KEZI: "kézi", VALLAS: "vallásból", NEV: "névből", ALAP: "automatikus" };

type Tipus = "EGYEZO" | "VEGYES";

/**
 * A család vallási besorolásának jelzése a listában. Szerkesztőnek kattintható: egy kattintás átállítja (kézi érték) a másik
 * típusra. A tooltip megmutatja, miből következik a jelenlegi besorolás. Egyező családnál is látszik (halványan), hogy rá lehessen kattintani.
 */
export function VallasTipusGomb({
  householdId, tipus, forras, indok, canEdit, onChanged,
}: {
  householdId: string; tipus: string; forras?: string; indok?: string; canEdit: boolean;
  onChanged: (tipus: Tipus, forras: VallasForras, indok: string) => void;
}) {
  const [foglalt, setFoglalt] = useState(false);
  const vegyes = tipus === "VEGYES";
  const stilus = vegyes ? VEGYES_STILUS : EGYEZO_STILUS;
  const felirat = `${vegyes ? "vegyes vallású" : "egyező vallású"}${forras && forras !== "ALAP" ? ` · ${FORRAS_FELIRAT[forras as VallasForras]}` : ""}`;
  async function atallit(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const uj: Tipus = vegyes ? "EGYEZO" : "VEGYES";
    setFoglalt(true);
    try {
      await api.put(`/api/households/${householdId}`, { vallasTipusManualis: uj });
      onChanged(uj, "KEZI", `Kézzel megadva: ${uj === "VEGYES" ? "vegyes" : "egyező"} vallású`);
    } finally {
      setFoglalt(false);
    }
  }
  const cim = `${indok ?? ""}${canEdit ? `${indok ? " — " : ""}Kattintásra átállítja: ${vegyes ? "egyező" : "vegyes"} vallású` : ""}`;
  if (!canEdit) return <span className="badge" style={stilus} title={cim}>{felirat}</span>;
  return (
    <button type="button" className="badge" disabled={foglalt} onClick={atallit} title={cim} style={{ ...stilus, border: "none", cursor: "pointer" }}>
      {felirat}
    </button>
  );
}

/** A háztartás oldalán: a család vallása három állású választóval (Automatikus / Egyező / Vegyes), a besorolás okával. */
export function CsaladVallasValaszto({
  householdId, kezi, tipus, indok, canEdit, onSaved,
}: {
  householdId: string; kezi: string | null | undefined; tipus: string; indok?: string; canEdit: boolean; onSaved: () => void;
}) {
  const [foglalt, setFoglalt] = useState(false);
  const [hiba, setHiba] = useState<string | null>(null);
  const aktualis = kezi === "EGYEZO" || kezi === "VEGYES" ? kezi : "";
  async function mentes(ertek: "" | Tipus) {
    setFoglalt(true);
    setHiba(null);
    try {
      await api.put(`/api/households/${householdId}`, { vallasTipusManualis: ertek || null });
      onSaved();
    } catch {
      setHiba("A mentés nem sikerült");
    } finally {
      setFoglalt(false);
    }
  }
  const opciok: { ertek: "" | Tipus; felirat: string }[] = [
    { ertek: "", felirat: "Automatikus" },
    { ertek: "EGYEZO", felirat: "Egyező vallású" },
    { ertek: "VEGYES", felirat: "Vegyes vallású" },
  ];
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <strong>A család vallása:</strong>
        {opciok.map((o) => (
          <button
            key={o.felirat}
            type="button"
            className={aktualis === o.ertek ? "btn btn-sm" : "btn btn-secondary btn-sm"}
            disabled={!canEdit || foglalt}
            onClick={() => aktualis !== o.ertek && mentes(o.ertek)}
          >
            {o.felirat}
          </button>
        ))}
      </div>
      <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
        Jelenleg: <strong>{tipus === "VEGYES" ? "vegyes vallású" : "egyező vallású"}</strong>{indok ? ` — ${indok}` : ""}
        {aktualis === "" ? "" : ". Az Automatikus gomb visszaállítja a vallásból és a nevekből következtetett besorolást."}
      </span>
      {hiba && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{hiba}</span>}
    </div>
  );
}
