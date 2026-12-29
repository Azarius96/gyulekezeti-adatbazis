import { useState, type ReactNode } from "react";
import { datumRo } from "../../lib/gyulEv";
import { Osszecsukhato } from "../../components/ui/Modul";

/* A GET /api/munkanaplo/elemzes válasza (server/src/modules/munkanaploElemzes.ts). */
export interface Alkalom { datum: string; jelleg: string; szoveg?: string }
export interface KonyvMezo { alkalmak: Alkalom[]; napok: number; utolso: string | null }
export interface KonyvSor { rov: string; nev: string; szovetseg: "O" | "U"; alapige: KonyvMezo; olvasas: KonyvMezo }
export interface Ismetles { mezo: "alapige" | "olvasas"; cim: string; napok: number; legkisebbKoz: number; alkalmak: Alkalom[] }
export interface NemErtett { datum: string; jelleg: string; mezo: string; szoveg: string; ok: string }
export interface EnekSor { szam: number; nev: string; napok: number; utolso: string; alkalmak: Alkalom[] }
export interface RegiEnek { szam: number; nev: string; utolso: string; napja: number; osszes: number; alkalmak: Alkalom[] }
export interface Elemzes {
  tol: string; ig: string; referencia: string; alkalmak: number;
  ige: { kitoltott: { alapige: number; olvasas: number }; konyvek: KonyvSor[]; ismetlodo: Ismetles[]; nemErtett: NemErtett[] };
  enek: { alkalom: number; lista: EnekSor[]; regen: RegiEnek[]; regenNap: number; elsoAdat: string | null; nemErtett: NemErtett[] };
  jelenlet: {
    vasarnap: { atlag: number | null; alkalom: number };
    elozoEv: { atlag: number; alkalom: number } | null;
    havi: { honap: string; alkalom: number; atlag: number }[];
    urvacsora: { datum: string; ferfi: number; no: number; osszes: number }[];
    betegUrvacsora: { alkalom: number; resztvevo: number };
    szolgalt: { nev: string; db: number }[];
    katekezis: { jelleg: string; alkalom: number; atlag: number | null }[];
  };
  latogatas: {
    csl: number; bl: number;
    csaladok: { nev: string; db: number; utolso: string; napja: number; alkalmak: Alkalom[] }[];
    regen: { nev: string; utolso: string; napja: number }[];
  };
}

/** Egy sor: név, egyszínű sáv (ha van arány), szám és megjegyzés; ha vannak alkalmak, kattintásra a dátumok is látszanak. */
export function Sor({ nev, arany, db, mikor, alkalmak }: { nev: ReactNode; arany?: number; db?: ReactNode; mikor?: ReactNode; alkalmak?: Alkalom[] }) {
  const [nyitva, setNyitva] = useState(false);
  const fej = (
    <>
      <span className="stat-nev">{nev}</span>
      <span className={`stat-sav${arany === undefined ? " stat-sav--nincs" : ""}`} aria-hidden="true">{arany !== undefined && <i style={{ width: `${Math.round(arany * 100)}%` }} />}</span>
      <span className="stat-db">{db}</span>
      <span className="stat-mikor">{mikor}</span>
    </>
  );
  if (!alkalmak?.length) return <div className="stat-sor"><div className="stat-sor-fej">{fej}</div></div>;
  return (
    <details className="stat-sor" onToggle={(e) => setNyitva(e.currentTarget.open)}>
      <summary className="stat-sor-fej">{fej}</summary>
      {/* a dátumlista csak nyitáskor épül fel, hogy sok sornál is gyors maradjon */}
      {nyitva && (
        <ul className="stat-alkalmak">
          {alkalmak.map((a, i) => (
            <li key={i}><span>{datumRo(a.datum)}</span><span>{a.jelleg}</span>{a.szoveg && <span className="kv-halvany">{a.szoveg}</span>}</li>
          ))}
        </ul>
      )}
    </details>
  );
}

/** Hosszú lista: az első `elso` sor látszik, a többi egy gombbal nyílik ki. */
export function Lista<T>({ elemek, sor, elso = 15, ures }: { elemek: T[]; sor: (e: T) => ReactNode; elso?: number; ures: string }) {
  const [mind, setMind] = useState(false);
  if (!elemek.length) return <p className="stat-megj">{ures}</p>;
  return (
    <>
      <div className="stat-sorok">{(mind ? elemek : elemek.slice(0, elso)).map(sor)}</div>
      {elemek.length > elso && (
        <button type="button" className="kv-tobb-mezo" aria-expanded={mind} onClick={() => setMind(!mind)}>{mind ? "Kevesebb" : `Mind a ${elemek.length} megjelenítése`}</button>
      )}
    </>
  );
}

export function Csukhato({ cim, children }: { cim: string; children: ReactNode }) {
  const [nyitva, setNyitva] = useState(false);
  return <Osszecsukhato cim={cim} nyitva={nyitva} valt={() => setNyitva(!nyitva)}>{children}</Osszecsukhato>;
}

export function NemErtettek({ lista }: { lista: NemErtett[] }) {
  if (!lista.length) return null;
  return (
    <Csukhato cim={`Nem értelmezhető bejegyzés (${lista.length})`}>
      <p className="stat-megj">Ezek (vagy egy részük) kimaradtak a számolásból. A „Szolgálati alkalmak” fülön javíthatók.</p>
      <ul className="stat-alkalmak">
        {lista.map((n, i) => (
          <li key={i}><span>{datumRo(n.datum)}</span><span>{n.mezo}: <strong>„{n.szoveg}”</strong></span><span className="kv-halvany">{n.ok}</span></li>
        ))}
      </ul>
    </Csukhato>
  );
}
