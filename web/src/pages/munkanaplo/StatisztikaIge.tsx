import { useState } from "react";
import { datumRo } from "../../lib/gyulEv";
import { Valto } from "../../components/ui/Modul";
import { Csukhato, Lista, NemErtettek, Sor, type Elemzes, type KonyvMezo, type KonyvSor } from "./StatisztikaKozos";

type Nezet = "alapige" | "olvasas" | "egyutt";
const NEZETEK = [{ id: "alapige", cim: "Alapige" }, { id: "olvasas", cim: "Bibliaolvasás" }, { id: "egyutt", cim: "Együtt" }] as const;
const SZOVETSEGEK = [{ id: "O", nev: "Ószövetség" }, { id: "U", nev: "Újszövetség" }] as const;

/** A kiválasztott nézet adata egy könyvre; „együtt” = a két mező napjai egyszer számolva. */
function nezet(k: KonyvSor, n: Nezet): KonyvMezo {
  if (n !== "egyutt") return k[n];
  const alkalmak = [...k.alapige.alkalmak, ...k.olvasas.alkalmak].sort((a, b) => b.datum.localeCompare(a.datum));
  const utolso = [k.alapige.utolso, k.olvasas.utolso].filter((x): x is string => !!x).sort().at(-1) ?? null;
  return { alkalmak, napok: new Set(alkalmak.map((a) => a.datum)).size, utolso };
}

const kozSzoveg = (nap: number) => (nap < 14 ? `${nap} nap` : nap < 61 ? `${Math.round(nap / 7)} hét` : `${Math.round(nap / 30)} hónap`);

export function StatisztikaIge({ ige }: { ige: Elemzes["ige"] }) {
  const [mit, setMit] = useState<Nezet>("alapige");
  const konyvek = ige.konyvek.map((k) => ({ ...k, m: nezet(k, mit) }));
  const hasznalt = konyvek.filter((k) => k.m.napok > 0).sort((a, b) => b.m.napok - a.m.napok);
  const max = hasznalt[0]?.m.napok ?? 1;
  const ossz = hasznalt.reduce((n, k) => n + k.m.napok, 0);
  const kimaradt = konyvek.filter((k) => k.m.napok === 0);
  const ismetlodo = ige.ismetlodo.filter((i) => mit === "egyutt" || i.mezo === mit);

  return (
    <>
      <div className="card stat-resz">
        <Valto ertek={mit} setErtek={setMit} lehetosegek={NEZETEK} cimke="Melyik igék" />
        {SZOVETSEGEK.map((sz) => {
          const n = hasznalt.filter((k) => k.szovetseg === sz.id).reduce((s, k) => s + k.m.napok, 0);
          return <Sor key={sz.id} nev={sz.nev} arany={ossz ? n / ossz : 0} db={`${n}×`} mikor={ossz ? `${Math.round((n * 100) / ossz)}%` : ""} />;
        })}
        <p className="stat-megj">A szám azt mutatja, hány napon került elő a könyv. A sorra kattintva látszanak a dátumok.</p>
      </div>

      <div className="card stat-resz">
        <strong className="stat-cim">Könyvek ({hasznalt.length} a 66-ból)</strong>
        <Lista
          key={mit}
          elemek={hasznalt}
          ures="Ebben az időszakban nincs felismerhető igehely."
          sor={(k) => <Sor key={k.rov} nev={k.nev} arany={k.m.napok / max} db={`${k.m.napok}×`} mikor={`utoljára ${datumRo(k.m.utolso!)}`} alkalmak={k.m.alkalmak} />}
        />
      </div>

      <div className="card stat-resz">
        <strong className="stat-cim">Többször elővett igeszakaszok ({ismetlodo.length})</strong>
        <Lista
          key={mit}
          elemek={ismetlodo}
          elso={8}
          ures="Nincs ismétlődés az időszakban."
          sor={(i) => <Sor key={`${i.mezo}-${i.cim}`} nev={<>{i.cim}{mit === "egyutt" && <small className="kv-halvany"> {i.mezo === "alapige" ? "alapige" : "olvasás"}</small>}</>} db={`${i.napok}×`} mikor={`legkisebb köz: ${kozSzoveg(i.legkisebbKoz)}`} alkalmak={i.alkalmak} />}
        />
      </div>

      <Csukhato cim={`Az időszakban nem szerepelt (${kimaradt.length} könyv)`}>
        {SZOVETSEGEK.map((sz) => (
          <div key={sz.id}>
            <p className="stat-megj">{sz.nev}</p>
            <ul className="stat-chipek">
              {kimaradt.filter((k) => k.szovetseg === sz.id).map((k) => (
                <li key={k.rov} title={k.m.utolso ? `${k.nev} – utoljára ${datumRo(k.m.utolso)}` : k.nev}>{k.rov}{k.m.utolso && <small>{k.m.utolso.slice(0, 4)}</small>}</li>
              ))}
            </ul>
          </div>
        ))}
        <p className="stat-megj">Az évszám azt jelzi, hogy korábban akkor került elő utoljára.</p>
      </Csukhato>

      <NemErtettek lista={ige.nemErtett} />
    </>
  );
}
