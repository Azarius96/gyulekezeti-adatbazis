import { OldalFej, useGyulEv } from "../lib/gyulEv";
import { PageLoader } from "../components/Loading";
import { Uzenet } from "../components/ui/Modul";
import { IconNotebook } from "../components/icons";
import { useNaplo } from "./munkanaplo/common";
import { CsaladlatogatasFul, IstentiszteletFul, KatekezisFul } from "./munkanaplo/Reszek";
import { OsszesitoFul } from "./munkanaplo/OsszesitoFul";

type Ful = "istentisztelet" | "katekezis" | "csaladlatogatas" | "osszesito";
const FULEK: { id: Ful; cim: string }[] = [
  { id: "istentisztelet", cim: "Istentisztelet" },
  { id: "katekezis", cim: "Katekézis" },
  { id: "csaladlatogatas", cim: "Családlátogatás" },
  { id: "osszesito", cim: "Éves összesítő" },
];

/** Lelkipásztori munkanapló: istentisztelet, katekézis, családlátogatás és az éves lelkészi jelentés összesítése. */
export function Munkanaplo() {
  const g = useGyulEv(FULEK, "istentisztelet");
  const { adat, hiba, betolt } = useNaplo(g.gyulekezetId, g.ev);
  const kozos = { gyulekezetId: g.gyulekezetId, gyulekezetNev: g.gyulekezet?.nev ?? "", ev: g.ev, szerkeszthet: g.szerkeszthet, betolt };

  return (
    <div className="stack">
      <OldalFej
        cim="Munkanapló"
        ikon={IconNotebook}
        szin="blue"
        alcim={g.gyulekezet ? `${g.gyulekezet.nev}${!g.szerkeszthet ? " – csak megtekintés" : ""}` : undefined}
        gyulekezetek={g.gyulekezetek}
        gyulekezetId={g.gyulekezetId}
        setKivalasztott={g.setKivalasztott}
        ev={g.ev}
        setEv={g.setEv}
        fulek={FULEK}
        ful={g.ful}
        setFul={g.setFul}
      />
      {(!g.gyulekezet || (!hiba && !adat)) && <PageLoader compact />}
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
      {g.gyulekezet && adat && g.ful === "istentisztelet" && <IstentiszteletFul key={`${g.gyulekezetId}-${g.ev}`} {...kozos} sorok={adat.istentiszteletek} />}
      {g.gyulekezet && adat && g.ful === "katekezis" && <KatekezisFul key={`${g.gyulekezetId}-${g.ev}`} {...kozos} sorok={adat.katekezisek} />}
      {g.gyulekezet && adat && g.ful === "csaladlatogatas" && <CsaladlatogatasFul key={`${g.gyulekezetId}-${g.ev}`} {...kozos} sorok={adat.csaladlatogatasok} />}
      {g.gyulekezet && adat && g.ful === "osszesito" && <OsszesitoFul gyulekezetNev={g.gyulekezet.nev} o={adat.osszesito} />}
      <p className="kv-urlap-megj">
        Megjegyzés: a munkanapló elrendezése az egyházkerületi adminisztrációs szabályzat (Egyházi adminisztráció, VI. Lelkipásztori munkanapló) alapján készült,
        nem a hivatalos „Munkanapló_lelkészi jelentések.xlsx” fájl alapján; a fájl rendelkezésre állásakor az oszlopok hozzáigazíthatók.
      </p>
    </div>
  );
}
