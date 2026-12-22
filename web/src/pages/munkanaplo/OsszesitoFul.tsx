import { lej } from "../../lib/gyulEv";
import { HONAPOK, type Osszesito } from "./common";
import { evesJelentesNyomtat } from "./nyomtatvanyok";
import { SzakaszFej, StatKartya, StatRacs, TablaKartya } from "../../components/ui/Modul";
import { IconChurch, IconHome, IconPrinter, IconTrendUp, IconUsers, IconWallet, IconHeart, IconBook } from "../../components/icons";

/** Éves összesítő: típusonként és havonként, az éves lelkészi jelentés számaival és nyomtatásával. */
export function OsszesitoFul({ gyulekezetNev, o }: { gyulekezetNev: string; o: Osszesito }) {
  const ist = o.istentisztelet;
  const atlag = (n: number | null) => (n === null ? "–" : String(n).replace(".", ","));
  return (
    <div className="stack">
      <SzakaszFej cim={`Éves összesítő ${o.ev}`} leiras="A munkanapló három részének összesítése; az éves lelkészi jelentés alapja.">
        <button className="btn" onClick={() => evesJelentesNyomtat(gyulekezetNev, o)}>
          <IconPrinter style={{ width: 20, height: 20 }} />
          Éves lelkészi jelentés nyomtatása
        </button>
      </SzakaszFej>

      <StatRacs>
        <StatKartya cim="Istentiszteleti alkalom" ertek={ist.alkalmak} ikon={IconChurch} szin="blue" />
        <StatKartya cim="Résztvevők összesen" ertek={ist.resztvevok} ikon={IconUsers} szin="teal" />
        <StatKartya cim="Átlag / alkalom" ertek={atlag(ist.atlag)} ikon={IconTrendUp} szin="indigo" />
        <StatKartya cim="Úrvacsorázók" ertek={ist.urvacsorazok} ikon={IconHeart} szin="pink" />
        <StatKartya cim="Perselypénz" ertek={lej(ist.adomanyBani / 100)} egyseg="lej" ikon={IconWallet} szin="green" />
        <StatKartya cim="Katekézis alkalom" ertek={o.katekezis.alkalmak} ikon={IconBook} szin="purple" />
        <StatKartya cim="Családlátogatás" ertek={o.csaladlatogatas.latogatasok} ikon={IconHome} szin="orange" />
      </StatRacs>

      <TablaKartya szoveg="Összesítő" magas={false}>
        <table className="kv-tabla">
          <thead><tr><th>Istentisztelet típusonként</th><th className="r">Alkalom</th><th className="r">Résztvevők</th><th className="r">Átlag</th><th className="r">Úrvacsorázók</th><th className="r">Perselypénz</th></tr></thead>
          <tbody>
            {o.tipusonkent.filter((t) => t.osszesito.alkalmak > 0).map((t) => (
              <tr key={t.kulcs}><td>{t.felirat}</td><td className="r">{t.osszesito.alkalmak}</td><td className="r">{t.osszesito.resztvevok}</td><td className="r">{atlag(t.osszesito.atlag)}</td><td className="r">{t.osszesito.urvacsorazok}</td><td className="r">{lej(t.osszesito.adomanyBani / 100)}</td></tr>
            ))}
            {ist.alkalmak === 0 && <tr><td colSpan={6} className="kv-halvany">Még nincs istentiszteleti bejegyzés.</td></tr>}
            <tr className="kv-osszesen"><td>Összesen</td><td className="r">{ist.alkalmak}</td><td className="r">{ist.resztvevok}</td><td className="r">{atlag(ist.atlag)}</td><td className="r">{ist.urvacsorazok}</td><td className="r">{lej(ist.adomanyBani / 100)}</td></tr>
          </tbody>
        </table>
      </TablaKartya>

      <TablaKartya szoveg="Összesítő" magas={false}>
        <table className="kv-tabla">
          <thead><tr><th>Hónap</th><th className="r">Istentiszteleti alkalom</th><th className="r">Résztvevők</th><th className="r">Úrvacsorázók</th><th className="r">Perselypénz</th><th className="r">Katekézis alkalom</th><th className="r">Katekézis jelenlévők</th><th className="r">Családlátogatás</th></tr></thead>
          <tbody>
            {o.havonta.map((h) => (
              <tr key={h.honap}>
                <td>{HONAPOK[h.honap - 1]}</td><td className="r">{h.istentisztelet.alkalmak}</td><td className="r">{h.istentisztelet.resztvevok}</td><td className="r">{h.istentisztelet.urvacsorazok}</td>
                <td className="r">{lej(h.istentisztelet.adomanyBani / 100)}</td><td className="r">{h.katekezisAlkalom}</td><td className="r">{h.katekezisJelenlevok}</td><td className="r">{h.csaladlatogatas}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablaKartya>

      <TablaKartya szoveg="Összesítő" magas={false}>
        <table className="kv-tabla">
          <thead><tr><th>Katekézis csoportonként</th><th className="r">Alkalom</th><th className="r">Jelenlévők</th></tr></thead>
          <tbody>
            {o.katekezis.csoportok.map((c) => <tr key={c.csoport}><td>{c.csoport}</td><td className="r">{c.alkalmak}</td><td className="r">{c.jelenlevok}</td></tr>)}
            {o.katekezis.csoportok.length === 0 && <tr><td colSpan={3} className="kv-halvany">Még nincs katekézis-bejegyzés.</td></tr>}
          </tbody>
        </table>
      </TablaKartya>
      <p className="kv-urlap-megj">Családlátogatás: {o.csaladlatogatas.latogatasok} látogatás, {o.csaladlatogatas.kulonbozoCsaladok} különböző család / személy.</p>
    </div>
  );
}
