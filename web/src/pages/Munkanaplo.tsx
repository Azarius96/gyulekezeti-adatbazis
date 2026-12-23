import { OldalFej, useGyulEv } from "../lib/gyulEv";
import { HitelesitesSav } from "../components/HitelesitesSav";
import { PageLoader } from "../components/Loading";
import { Uzenet } from "../components/ui/Modul";
import { IconNotebook } from "../components/icons";
import { useLekeres, type NaploAdat } from "./munkanaplo/common";
import { KatekezisFul, LatogatasFul, SzolgalatFul } from "./munkanaplo/Reszek";
import { StatisztikaFul } from "./munkanaplo/StatisztikaFul";
import { AdatlapFul } from "./munkanaplo/AdatlapFul";
import { JelentesFul } from "./munkanaplo/JelentesFul";
import { SugoKartya } from "./munkanaplo/Sugo";

type Ful = "istentisztelet" | "katekezis" | "csaladlatogatas" | "statisztika" | "adatlap" | "jelentes";
const FULEK: { id: Ful; cim: string; csoport: string }[] = [
  { id: "istentisztelet", cim: "Szolgálati alkalmak", csoport: "naplo" },
  { id: "katekezis", cim: "Katekézis", csoport: "naplo" },
  { id: "csaladlatogatas", cim: "Családlátogatás", csoport: "naplo" },
  { id: "statisztika", cim: "Statisztika", csoport: "naplo" },
  { id: "adatlap", cim: "Adatlap", csoport: "jelentes" },
  { id: "jelentes", cim: "Lelkészi jelentés", csoport: "jelentes" },
];

/** Lelkipásztori munkanapló (három napló) és lelkészi jelentés (adatlap + nyomtatvány), a hivatalos munkafüzet szerint. */
export function Munkanaplo() {
  const g = useGyulEv(FULEK, "istentisztelet");
  const naploFul = g.ful !== "adatlap" && g.ful !== "jelentes";
  const { adat, hiba, betolt } = useLekeres<NaploAdat>(g.gyulekezetId && naploFul ? `/api/munkanaplo?gyulekezetId=${g.gyulekezetId}&ev=${g.ev}` : null);
  const nev = g.gyulekezet?.nev ?? "";
  const kozos = { gyulekezetId: g.gyulekezetId, gyulekezetNev: nev, ev: g.ev, szerkeszthet: g.szerkeszthet, betolt };
  const kulcs = `${g.gyulekezetId}-${g.ev}`;

  return (
    <div className="stack">
      <OldalFej
        cim="Munkanapló"
        ikon={IconNotebook}
        szin="blue"
        alcim={g.gyulekezet ? `${nev}${!g.szerkeszthet ? " – csak megtekintés" : ""}` : undefined}
        gyulekezetek={g.gyulekezetek}
        gyulekezetId={g.gyulekezetId}
        setKivalasztott={g.setKivalasztott}
        ev={g.ev}
        setEv={g.setEv}
        fulek={FULEK}
        ful={g.ful}
        setFul={g.setFul}
      />
      {g.gyulekezet && g.ful !== "adatlap" && g.ful !== "statisztika" && <HitelesitesSav gyulekezetId={g.gyulekezetId} />}
      {(!g.gyulekezet || (naploFul && !hiba && !adat)) && <PageLoader compact />}
      {naploFul && hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
      {g.gyulekezet && adat && g.ful === "istentisztelet" && <SzolgalatFul key={kulcs} {...kozos} listak={adat.listak} sorok={adat.szolgalatok} />}
      {g.gyulekezet && adat && g.ful === "katekezis" && <KatekezisFul key={kulcs} {...kozos} listak={adat.listak} sorok={adat.katekezisek} />}
      {g.gyulekezet && adat && g.ful === "csaladlatogatas" && <LatogatasFul key={kulcs} {...kozos} listak={adat.listak} sorok={adat.latogatasok} />}
      {g.gyulekezet && adat && g.ful === "statisztika" && <StatisztikaFul adat={adat} />}
      {g.gyulekezet && g.ful === "adatlap" && <AdatlapFul key={kulcs} gyulekezetId={g.gyulekezetId} ev={g.ev} szerkeszthet={g.szerkeszthet} />}
      {g.gyulekezet && g.ful === "jelentes" && <JelentesFul key={kulcs} gyulekezetId={g.gyulekezetId} gyulekezetNev={nev} ev={g.ev} />}
      {g.ful === "istentisztelet" && <SugoKartya key="sz" melyik="szolgalat" />}
      {g.ful === "katekezis" && <SugoKartya key="kat" melyik="katekezis" />}
      {g.ful === "csaladlatogatas" && <SugoKartya key="lat" melyik="latogatas" />}
      {g.ful === "adatlap" && <SugoKartya key="adat" melyik="adatlap" />}
    </div>
  );
}
