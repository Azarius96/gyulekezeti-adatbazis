import { datumRo, lej } from "../../lib/gyulEv";
import { SzakaszFej, StatKartya, StatRacs, TablaKartya } from "../../components/ui/Modul";
import { IconBook, IconChurch, IconHome, IconUsers, IconWallet } from "../../components/icons";
import { szam, type NaploAdat } from "./common";

const HONAPOK = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];

/** A naplók segédösszesítése: alkalmak jellegenként (de./du.) és havonta. */
export function StatisztikaFul({ adat }: { adat: NaploAdat }) {
  const t = adat.statisztika;
  const osszes = (f: (x: (typeof t)[number]) => number) => t.reduce((n, x) => n + f(x), 0);
  const persely = osszes((x) => x.perselyBani) + adat.katekezisek.reduce((n, k) => n + Math.round((k.persely ?? 0) * 100), 0);
  const havi = HONAPOK.map((nev, i) => {
    const h = `-${String(i + 1).padStart(2, "0")}-`;
    const sz = adat.szolgalatok.filter((s) => s.datum.includes(h));
    return {
      nev,
      szolgalat: sz.length,
      reszt: sz.reduce((n, s) => n + (s.ferfi ?? 0) + (s.no ?? 0), 0),
      katekezis: adat.katekezisek.filter((s) => s.datum.includes(h)).length,
      latogatas: adat.latogatasok.filter((s) => s.datum.includes(h)).length,
    };
  });
  const utolso = adat.szolgalatok.at(-1)?.datum;

  return (
    <div className="stack">
      <SzakaszFej cim={`Statisztika ${adat.ev}`} leiras={utolso ? `A naplók összesítése; az utolsó szolgálati bejegyzés: ${datumRo(utolso)}.` : "A naplók összesítése."} />
      <StatRacs>
        <StatKartya cim="Szolgálati alkalom" ertek={adat.szolgalatok.length} ikon={IconChurch} szin="blue" />
        <StatKartya cim="Résztvevők összesen" ertek={osszes((x) => x.osszes)} ikon={IconUsers} szin="teal" />
        <StatKartya cim="Katekézis alkalom" ertek={adat.katekezisek.length} ikon={IconBook} szin="purple" />
        <StatKartya cim="Látogatás" ertek={adat.latogatasok.length} ikon={IconHome} szin="orange" />
        <StatKartya cim="Perselypénz a naplókban" ertek={lej(persely / 100)} egyseg="lej" ikon={IconWallet} szin="green" />
      </StatRacs>

      <TablaKartya szoveg="Alkalmak jellegenként" magas={false}>
        <table className="kv-tabla">
          <thead><tr><th>Szolgálat jellege</th><th className="r">de.</th><th className="r">du.</th><th className="r">Férfi</th><th className="r">Nő</th><th className="r">Résztvevő</th><th className="r">Átlag</th><th className="r">Perselypénz</th></tr></thead>
          <tbody>
            {t.map((x) => (
              <tr key={x.jelleg}><td>{x.jelleg}</td><td className="r">{x.deDb}</td><td className="r">{x.duDb}</td><td className="r">{x.ferfi}</td><td className="r">{x.no}</td><td className="r">{x.osszes}</td><td className="r">{x.atlag === null ? "–" : szam(x.atlag)}</td><td className="r">{lej(x.perselyBani / 100)}</td></tr>
            ))}
            {t.length === 0 && <tr><td colSpan={8} className="kv-halvany">Még nincs szolgálati bejegyzés.</td></tr>}
            <tr className="kv-osszesen"><td>Összesen</td><td className="r">{osszes((x) => x.deDb)}</td><td className="r">{osszes((x) => x.duDb)}</td><td className="r">{osszes((x) => x.ferfi)}</td><td className="r">{osszes((x) => x.no)}</td><td className="r">{osszes((x) => x.osszes)}</td><td className="r" /><td className="r">{lej(osszes((x) => x.perselyBani) / 100)}</td></tr>
          </tbody>
        </table>
      </TablaKartya>

      <TablaKartya szoveg="Havi bontás" magas={false}>
        <table className="kv-tabla">
          <thead><tr><th>Hónap</th><th className="r">Szolgálati alkalom</th><th className="r">Résztvevő</th><th className="r">Katekézis</th><th className="r">Látogatás</th></tr></thead>
          <tbody>
            {havi.map((h) => <tr key={h.nev}><td>{h.nev}</td><td className="r">{h.szolgalat}</td><td className="r">{h.reszt}</td><td className="r">{h.katekezis}</td><td className="r">{h.latogatas}</td></tr>)}
          </tbody>
        </table>
      </TablaKartya>
    </div>
  );
}
