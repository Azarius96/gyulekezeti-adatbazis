import { OldalFej, useGyulEv } from "../lib/gyulEv";
import { HitelesitesSav } from "../components/HitelesitesSav";
import { PageLoader } from "../components/Loading";
import { Uzenet } from "../components/ui/Modul";
import { IconBox } from "../components/icons";
import { useBizonylatok, useCikkek } from "./raktar/common";
import { BizonylatFul } from "./raktar/BizonylatFul";
import { KeszletFul } from "./raktar/KeszletFul";
import { NyomtatasFul } from "./raktar/NyomtatasFul";

type Ful = "keszlet" | "bevetel" | "kiadas" | "nyomtatas";
const FULEK: { id: Ful; cim: string }[] = [
  { id: "keszlet", cim: "Készlet" },
  { id: "bevetel", cim: "Bevételezés" },
  { id: "kiadas", cim: "Kiadás" },
  { id: "nyomtatas", cim: "Nyomtatás" },
];

/** Anyagraktár (Anyagraktarkonyv.xlsx megfelelője): készletlap, bevételezési bizonylatok, kiadási utalványok, raktárkönyv, leltár. */
export function Raktar() {
  const g = useGyulEv(FULEK, "keszlet");
  const { cikkek, hiba: cikkHiba, betolt: cikkBetolt } = useCikkek(g.gyulekezetId);
  const { adat, hiba: bizHiba, betolt: bizBetolt } = useBizonylatok(g.gyulekezetId, g.ev);
  // a bizonylatok változása a készletet is módosítja
  const mind = () => {
    cikkBetolt();
    bizBetolt();
  };

  return (
    <div className="stack">
      <OldalFej
        cim="Raktár"
        ikon={IconBox}
        szin="pink"
        alcim={g.gyulekezet ? `${g.gyulekezet.nev}${!g.szerkeszthet ? " – csak megtekintés" : ""}` : undefined}
        gyulekezetek={g.gyulekezetek}
        gyulekezetId={g.gyulekezetId}
        setKivalasztott={g.setKivalasztott}
        ev={g.ev}
        setEv={g.setEv}
        evNelkul={g.ful === "keszlet"}
        fulek={FULEK}
        ful={g.ful}
        setFul={g.setFul}
      />
      {(!g.gyulekezet || (!cikkHiba && !bizHiba && (!cikkek || (!adat && g.ful !== "keszlet" && g.ful !== "nyomtatas")))) && <PageLoader compact />}
      {g.gyulekezet && <HitelesitesSav gyulekezetId={g.gyulekezetId} />}
      {(cikkHiba || bizHiba) && <Uzenet tone="hiba">{cikkHiba ?? bizHiba}</Uzenet>}
      {g.gyulekezet && cikkek && g.ful === "keszlet" && <KeszletFul key={g.gyulekezetId} gyulekezetId={g.gyulekezetId} cikkek={cikkek} szerkeszthet={g.szerkeszthet} betolt={mind} />}
      {g.gyulekezet && cikkek && adat && (g.ful === "bevetel" || g.ful === "kiadas") && (
        <BizonylatFul
          key={`${g.gyulekezetId}-${g.ev}-${g.ful}`}
          irany={g.ful === "bevetel" ? "BEVETEL" : "KIADAS"}
          gyulekezetId={g.gyulekezetId}
          gyulekezetNev={g.gyulekezet.nev}
          ev={g.ev}
          adat={adat}
          cikkek={cikkek}
          szerkeszthet={g.szerkeszthet}
          betolt={mind}
        />
      )}
      {g.gyulekezet && cikkek && g.ful === "nyomtatas" && <NyomtatasFul key={`${g.gyulekezetId}-${g.ev}`} gyulekezetId={g.gyulekezetId} gyulekezetNev={g.gyulekezet.nev} ev={g.ev} cikkek={cikkek} />}
    </div>
  );
}
