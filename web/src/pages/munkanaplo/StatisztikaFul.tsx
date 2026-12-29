import { useState } from "react";
import { datumRo, lej } from "../../lib/gyulEv";
import { maiNap } from "../../lib/datum";
import { SzakaszFej, StatKartya, StatRacs, TablaKartya, TabSav, Uzenet } from "../../components/ui/Modul";
import { DatumMezo } from "../../components/gyors/DatumMezo";
import { PageLoader } from "../../components/Loading";
import { IconBook, IconChurch, IconHome, IconUsers, IconWallet } from "../../components/icons";
import { szam, useLekeres, type NaploAdat } from "./common";
import { StatisztikaIge } from "./StatisztikaIge";
import { StatisztikaEnek } from "./StatisztikaEnek";
import { StatisztikaJelenlet, StatisztikaLatogatas } from "./StatisztikaJelenlet";
import type { Elemzes } from "./StatisztikaKozos";
import "./statisztika.css";

const HONAPOK = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];

type Resz = "osszesites" | "ige" | "enek" | "jelenlet" | "latogatas";
const RESZEK: { id: Resz; cim: string }[] = [
  { id: "osszesites", cim: "Összesítés" },
  { id: "ige", cim: "Igék" },
  { id: "enek", cim: "Énekek" },
  { id: "jelenlet", cim: "Jelenlét" },
  { id: "latogatas", cim: "Látogatás" },
];
const TAROLO = "mn-stat-resz";

/** A napló statisztikája: a kötelező összesítés, mellette a lelkész saját áttekintése (igék, énekek, jelenlét, látogatás). */
export function StatisztikaFul({ adat }: { adat: NaploAdat }) {
  const [resz, setResz] = useState<Resz>(() => RESZEK.find((r) => r.id === localStorage.getItem(TAROLO))?.id ?? "osszesites");
  const valt = (r: Resz) => {
    setResz(r);
    localStorage.setItem(TAROLO, r);
  };
  return (
    <div className="stack">
      <TabSav fulek={RESZEK} ful={resz} setFul={valt} kicsi cimke="Statisztika részei" />
      {resz === "osszesites" ? <Osszesites adat={adat} /> : <Lelkeszi adat={adat} resz={resz} />}
    </div>
  );
}

/** Az időszakválasztó és a kiválasztott rész. Az időszak alapból a fent kiválasztott év. */
function Lelkeszi({ adat, resz }: { adat: NaploAdat; resz: Exclude<Resz, "osszesites"> }) {
  const [idoszak, setIdoszak] = useState(String(adat.ev));
  const [egyeniTol, setTol] = useState(`${adat.ev}-01-01`);
  const [egyeniIg, setIg] = useState(`${adat.ev}-12-31`);
  const ma = maiNap();
  const [tol, ig] =
    idoszak === "12ho" ? [`${Number(ma.slice(0, 4)) - 1}${ma.slice(4) === "-02-29" ? "-03-01" : ma.slice(4)}`, ma]
    : idoszak === "mind" ? ["2000-01-01", "2100-12-31"]
    : idoszak === "egyeni" ? [egyeniTol, egyeniIg]
    : [`${idoszak}-01-01`, `${idoszak}-12-31`];
  const { gyulekezetId } = adat as NaploAdat & { gyulekezetId: string };
  const ervenyes = !!tol && !!ig && tol <= ig;
  const { adat: e, hiba } = useLekeres<Elemzes>(ervenyes ? `/api/munkanaplo/elemzes?gyulekezetId=${gyulekezetId}&tol=${tol}&ig=${ig}` : null);
  const evek = [...new Set([adat.ev, ...adat.evek])].sort((a, b) => b - a);

  return (
    <>
      <div className="card stat-resz stat-idoszak">
        <div className="field">
          <label htmlFor="stat-idoszak">Időszak</label>
          <select id="stat-idoszak" value={idoszak} onChange={(ev) => setIdoszak(ev.target.value)}>
            {evek.map((x) => <option key={x} value={x}>{x}. év</option>)}
            <option value="12ho">Utolsó 12 hónap</option>
            <option value="mind">Minden év</option>
            <option value="egyeni">Egyéni időszak…</option>
          </select>
        </div>
        {idoszak === "egyeni" && (
          <>
            <div className="field"><label htmlFor="stat-tol">Ettől</label><DatumMezo id="stat-tol" value={egyeniTol} min="2000-01-01" max="2100-12-31" onChange={setTol} /></div>
            <div className="field"><label htmlFor="stat-ig">Eddig</label><DatumMezo id="stat-ig" value={egyeniIg} min="2000-01-01" max="2100-12-31" onChange={setIg} /></div>
          </>
        )}
      </div>
      {!ervenyes && <Uzenet tone="figyelem">Add meg az időszak elejét és végét (a kezdet ne legyen a vége után).</Uzenet>}
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
      {ervenyes && !hiba && !e && <PageLoader compact />}
      {e && resz === "ige" && <StatisztikaIge ige={e.ige} />}
      {e && resz === "enek" && <StatisztikaEnek enek={e.enek} />}
      {e && resz === "jelenlet" && <StatisztikaJelenlet j={e.jelenlet} />}
      {e && resz === "latogatas" && <StatisztikaLatogatas l={e.latogatas} />}
    </>
  );
}

/** A kötelező (munkafüzet szerinti) összesítés: alkalmak jellegenként (de./du.) és havonta. */
function Osszesites({ adat }: { adat: NaploAdat }) {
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
