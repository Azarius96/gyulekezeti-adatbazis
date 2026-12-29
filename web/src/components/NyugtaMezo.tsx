import { szamlaNevRovid } from "../pages/konyveles/common";
import { fmtLej } from "../context/PaymentSessionContext";
import type { Nyugta } from "../lib/nyugtaValasztas";

/** Nyugtaszám és a pénz helye - minden befizetési űrlapon ugyanígy. */
export function NyugtaMezo({ nyugta }: { nyugta: Nyugta }) {
  const bankok = nyugta.allapot?.szamlak.filter((s) => s.tipus === "BANK") ?? [];
  return (
    <span className="nyugta-mezo">
      {nyugta.keszpenz && (
        <label>
          Nyugtaszám
          <input
            value={nyugta.szam}
            onChange={(e) => nyugta.setSzam(e.target.value)}
            onFocus={(e) => e.target.select()}
            inputMode="numeric"
            autoComplete="off"
          />
        </label>
      )}
      <select value={nyugta.cel} onChange={(e) => nyugta.setCel(e.target.value)} aria-label="Hova került a pénz">
        <option value="">Készpénz</option>
        {bankok.map((s) => (
          <option key={s.id} value={s.id}>
            Bank: {s.kod} – {szamlaNevRovid(s.nev)}
          </option>
        ))}
        <option value="nem">Nem kerül a könyvelésbe</option>
      </select>
      {nyugta.keszpenz && nyugta.elozo && nyugta.elozo !== nyugta.szam && (
        <button type="button" className="btn btn-secondary btn-sm" title="Ugyanarra a nyugtára, mint az előző" onClick={() => nyugta.setSzam(nyugta.elozo)}>
          ↶ {nyugta.elozo}
          {nyugta.elozoNyugta ? ` · ${fmtLej(nyugta.elozoNyugta.osszesen)}` : ""}
        </button>
      )}
      {nyugta.rajta && (
        <span className="nyugta-rajta">
          Ezen a nyugtán már: <strong>{fmtLej(nyugta.rajta.osszesen)}</strong> ({nyugta.rajta.nevek.join(", ")})
        </span>
      )}
      {nyugta.hiba && <span className="nyugta-hiba">{nyugta.hiba}</span>}
    </span>
  );
}
