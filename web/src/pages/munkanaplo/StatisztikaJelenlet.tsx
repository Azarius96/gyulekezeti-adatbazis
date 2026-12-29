import { datumRo } from "../../lib/gyulEv";
import { szam } from "./common";
import { Csukhato, Lista, Sor, type Elemzes } from "./StatisztikaKozos";

const HONAPOK = ["jan.", "febr.", "márc.", "ápr.", "máj.", "jún.", "júl.", "aug.", "szept.", "okt.", "nov.", "dec."];
const honapNev = (h: string) => `${h.slice(0, 4)}. ${HONAPOK[Number(h.slice(5)) - 1]}`;

export function StatisztikaJelenlet({ j }: { j: Elemzes["jelenlet"] }) {
  const max = Math.max(1, ...j.havi.map((h) => h.atlag));
  const kulonbseg = j.elozoEv && j.vasarnap.atlag !== null ? Math.round((j.vasarnap.atlag - j.elozoEv.atlag) * 10) / 10 : null;
  return (
    <>
      <div className="card stat-resz">
        <strong className="stat-cim">Vasárnapi istentisztelet</strong>
        {j.vasarnap.atlag === null ? (
          <p className="stat-megj">Ebben az időszakban nincs beírt létszám.</p>
        ) : (
          <>
            <span className="stat-nagy">átlag {szam(j.vasarnap.atlag)} fő</span>
            <p className="stat-megj">
              {j.vasarnap.alkalom} alkalom alapján, ahol a létszám be van írva.
              {j.elozoEv && ` Egy évvel korábban ugyanekkor: ${szam(j.elozoEv.atlag)} fő (${j.elozoEv.alkalom} alkalom), változás: ${kulonbseg! > 0 ? "+" : ""}${szam(kulonbseg!)}.`}
            </p>
            <Lista
              elemek={j.havi}
              elso={24}
              ures=""
              sor={(h) => <Sor key={h.honap} nev={honapNev(h.honap)} arany={h.atlag / max} db={szam(h.atlag)} mikor={`${h.alkalom} alkalom`} />}
            />
          </>
        )}
      </div>

      <div className="card stat-resz">
        <strong className="stat-cim">Úrvacsora</strong>
        <Lista
          elemek={j.urvacsora}
          elso={6}
          ures="Nincs beírt úrvacsoraosztás a templomban."
          sor={(u) => <Sor key={u.datum} nev={datumRo(u.datum)} db={u.osszes ? `${u.osszes} fő` : "–"} mikor={u.osszes ? `férfi ${u.ferfi} · nő ${u.no}` : "nincs létszám"} />}
        />
        {j.betegUrvacsora.alkalom > 0 && <p className="stat-megj">Betegúrvacsora: {j.betegUrvacsora.alkalom} alkalom, {j.betegUrvacsora.resztvevo} résztvevő.</p>}
      </div>

      {j.katekezis.length > 0 && (
        <Csukhato cim="Katekézis: átlagos létszám">
          <div className="stat-sorok">
            {j.katekezis.map((k) => <Sor key={k.jelleg} nev={k.jelleg} db={k.atlag === null ? "–" : `${szam(k.atlag)} fő`} mikor={`${k.alkalom} alkalom`} />)}
          </div>
        </Csukhato>
      )}
      {j.szolgalt.length > 0 && (
        <Csukhato cim="Ki szolgált">
          <div className="stat-sorok">{j.szolgalt.map((s) => <Sor key={s.nev} nev={s.nev} db={`${s.db}×`} />)}</div>
        </Csukhato>
      )}
    </>
  );
}

export function StatisztikaLatogatas({ l }: { l: Elemzes["latogatas"] }) {
  const max = l.csaladok[0]?.db ?? 1;
  return (
    <>
      <div className="card stat-resz">
        <p className="stat-megj">
          <strong>{l.csl}</strong> családlátogatás és <strong>{l.bl}</strong> beteglátogatás, <strong>{l.csaladok.length}</strong> családnál / személynél.
        </p>
        <Lista
          elemek={l.csaladok}
          ures="Ebben az időszakban nincs beírt látogatás."
          sor={(c) => <Sor key={`${c.nev}-${c.utolso}`} nev={c.nev} arany={c.db / max} db={`${c.db}×`} mikor={`utoljára ${datumRo(c.alkalmak[0].datum)}`} alkalmak={c.alkalmak} />}
        />
      </div>
      {l.regen.length > 0 && (
        <Csukhato cim={`Fél évnél régebben látogatott (${l.regen.length})`}>
          <p className="stat-megj">Akiknél már jártál, de fél éve nem. Aki még sosem szerepelt a naplóban, az itt nem látszik.</p>
          <Lista
            elemek={l.regen}
            ures=""
            sor={(c) => <Sor key={`${c.nev}-${c.utolso}`} nev={c.nev} db={`${Math.floor(c.napja / 30)} hónapja`} mikor={datumRo(c.utolso)} />}
          />
        </Csukhato>
      )}
    </>
  );
}
