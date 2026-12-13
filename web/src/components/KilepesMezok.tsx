import { KILEPES_FELIRAT, KILEPES_MAGYARAZAT, type KilepesFajta } from "../lib/kilepes";

/**
 * A kilépés fajtájának és a másik egyháznak / gyülekezetnek (templomnak) a megadása - az adatlap szerkesztésében és az
 * "Elköltözés jelölése" űrlapon is ez jelenik meg. Az elköltözésnél a cím változik; átiratkozásnál a cím maradhat, helyette a
 * másik egyház neve a fontos; kiiratkozásnál nincs másik egyház.
 */
export function KilepesMezok({
  fajta,
  onFajta,
  celEgyhaz,
  onCelEgyhaz,
}: {
  fajta: KilepesFajta;
  onFajta: (f: KilepesFajta) => void;
  celEgyhaz: string;
  onCelEgyhaz: (v: string) => void;
}) {
  return (
    <>
      <div className="field" style={{ maxWidth: 360 }}>
        <label>A kilépés módja</label>
        <select value={fajta} onChange={(e) => onFajta(e.target.value as KilepesFajta)}>
          {(Object.keys(KILEPES_FELIRAT) as KilepesFajta[]).map((f) => (
            <option key={f} value={f}>
              {KILEPES_FELIRAT[f]}
            </option>
          ))}
        </select>
        <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>Vagyis: {KILEPES_MAGYARAZAT[fajta]}.</span>
      </div>
      {fajta !== "KIIRATKOZAS" && (
        <div className="field">
          <label>{fajta === "ATIRATKOZAS" ? "Melyik egyházhoz / gyülekezethez / templomhoz iratkozott át?" : "Másik egyház / gyülekezet / templom, ahová elment (ha ismert)"}</label>
          <input
            value={celEgyhaz}
            onChange={(e) => onCelEgyhaz(e.target.value)}
            placeholder="pl. Ortodox egyház, Alsókarácsonyfalva"
          />
        </div>
      )}
    </>
  );
}
