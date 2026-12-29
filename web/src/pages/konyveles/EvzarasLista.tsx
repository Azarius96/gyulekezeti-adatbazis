import { Link } from "react-router-dom";
import { maiNap } from "../../lib/datum";
import { datumHu } from "./common";
import { useNyomtatasJelzes, useKonyv } from "./useNyomtatas";
import { useEvzaras, type EvzarasSor } from "./useEvzaras";
import "./nyomtatas.css";

function Sor({ sor, szerkeszthet, valt }: { sor: EvzarasSor; szerkeszthet: boolean; valt: (kesz: boolean) => void }) {
  const lejart = !sor.kesz && !!sor.hatarido && maiNap() > sor.hatarido;
  return (
    <div className={`evz-sor${sor.kesz ? " evz-kesz" : ""}`} title={`Forrás: ${sor.forras}`}>
      <label>
        <input type="checkbox" checked={sor.kesz} disabled={!szerkeszthet || sor.magatol || sor.korai} onChange={(e) => valt(e.target.checked)} />
        <span>
          <span className="evz-cim">{sor.cim}</span>
          {(sor.hatarido || sor.reszlet || sor.magatol) && (
            <span className="evz-alatta">
              {sor.hatarido && <span className={lejart ? "evz-lejart" : undefined}>{datumHu(sor.hatarido)}-ig</span>}
              {sor.reszlet && <span>{sor.reszlet}</span>}
              {sor.magatol && <span>a program szerint kész</span>}
            </span>
          )}
        </span>
      </label>
      {sor.link && !sor.kesz && (
        <Link className="btn btn-secondary btn-sm" to={sor.link}>Megnyitás</Link>
      )}
    </div>
  );
}

/** Az év lezárásának teendőlistája: pipálható, a gyülekezet és az év szerint a szerveren tárolva. */
export function EvzarasLista({ gyulekezetId, ev }: { gyulekezetId: string; ev: number }) {
  const adat = useKonyv(gyulekezetId, ev, useNyomtatasJelzes("tetel"));
  const { sorok, csoportok, szerkeszthet, hiba, valt } = useEvzaras(gyulekezetId, ev, adat);
  if (!sorok) return hiba ? <div className="nyomt-hiba" role="alert">{hiba}</div> : <p className="kv-halvany">Betöltés…</p>;
  const kesz = sorok.filter((s) => s.kesz).length;

  return (
    <div className="stack">
      <div className="evz-halad">
        <progress value={kesz} max={sorok.length} aria-label="Elvégzett teendők" />
        <strong>{kesz} / {sorok.length} kész</strong>
      </div>
      {hiba && <div className="nyomt-hiba" role="alert">{hiba}</div>}
      {csoportok.map((cs) => {
        const tagok = sorok.filter((s) => s.csoport === cs.id);
        if (tagok.length === 0) return null;
        return (
          <section key={cs.id} className="card nyomt-szakasz">
            <h2>{cs.cim}</h2>
            {tagok.map((s) => (
              <Sor key={s.id} sor={s} szerkeszthet={szerkeszthet} valt={(k) => void valt(s, k)} />
            ))}
          </section>
        );
      })}
      <details className="kv-halvany">
        <summary>Források</summary>
        <ul style={{ margin: "6px 0 0 18px" }}>
          {sorok.map((s) => (
            <li key={s.id}>{s.cim}: {s.forras}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
