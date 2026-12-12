import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { szemelyNev } from "../lib/nev";
import { age } from "../lib/age";

export type CsaladSzin = "hazastars" | "gyermek" | "szulo" | "nagyszulo" | "semleges";

/** A család egy csoportja (házastárs, gyermekek, szülők, nagyszülők...): saját színű, feliratos keret a tagokkal. */
export function CsaladBlokk({
  cim,
  szin,
  darab,
  ures,
  children,
  muvelet,
}: {
  cim: string;
  szin: CsaladSzin;
  darab: number;
  /** Mit írjon ki, ha nincs tag. */
  ures: string;
  children?: ReactNode;
  /** A blokk alján: "hozzáadás" gomb vagy űrlap. */
  muvelet?: ReactNode;
}) {
  return (
    <section className={`csalad-blokk csalad-${szin}`} aria-label={cim}>
      <header className="csalad-fej">
        <h3>{cim}</h3>
        <span className="csalad-darab">{darab}</span>
      </header>
      {darab === 0 ? <p className="csalad-ures">{ures}</p> : <div className="csalad-lista">{children}</div>}
      {muvelet && <div className="csalad-muvelet">{muvelet}</div>}
    </section>
  );
}

const ev = (iso: string | null | undefined) => (iso ? iso.slice(0, 4) : null);

/** "szül. 1950 · 76 éves" vagy "szül. 1950 · elhunyt 2010". */
export function eletSzoveg(sz: { szuletesiDatum?: string | null; elhunyt?: boolean; elhunytDatuma?: string | null }): string {
  const szul = ev(sz.szuletesiDatum);
  if (sz.elhunyt) {
    const halal = ev(sz.elhunytDatuma);
    return [szul && `szül. ${szul}`, halal ? `† ${halal}` : "† elhunyt"].filter(Boolean).join(" · ");
  }
  const kor = age(sz.szuletesiDatum);
  return [szul && `szül. ${szul}`, kor !== null && `${kor} éves`].filter(Boolean).join(" · ");
}

/** Egy családtag csempéje: név (az adatlapra visz), a viszony megnevezése, élet-adatok, és opcionális további tartalom. */
export function SzemelyCsempe({
  szemely,
  cimke,
  kulso = false,
  halvany = false,
  children,
  muveletek,
}: {
  szemely: { id: string | null; vezeteknev: string; leanykoriNev?: string | null; keresztnev: string; szuletesiDatum?: string | null; elhunyt?: boolean; elhunytDatuma?: string | null };
  /** A viszony: "felesége", "fia", "apai nagyapa"... */
  cimke: string;
  /** Nem gyülekezeti tag: nincs adatlapja. */
  kulso?: boolean;
  halvany?: boolean;
  children?: ReactNode;
  muveletek?: ReactNode;
}) {
  const nev = szemelyNev(szemely);
  const elet = kulso ? "" : eletSzoveg(szemely);
  return (
    <div className={`csalad-csempe${halvany || szemely.elhunyt ? " csalad-halvany" : ""}`}>
      <div className="csalad-csempe-fej">
        <div className="csalad-sor">
          <span className="csalad-viszony">{cimke}</span>
          {szemely.id && !kulso ? (
            <Link to={`/szemelyek/${szemely.id}`} className="csalad-nev">
              {nev}
            </Link>
          ) : (
            <span className="csalad-nev">{nev}</span>
          )}
          {elet && <span className="csalad-elet">{elet}</span>}
          {kulso && <span className="csalad-elet">nem gyülekezeti tag</span>}
        </div>
        {muveletek && <div className="csalad-csempe-muveletek">{muveletek}</div>}
      </div>
      {children}
    </div>
  );
}
