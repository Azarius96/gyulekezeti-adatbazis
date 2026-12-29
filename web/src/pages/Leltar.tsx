import { useState } from "react";
import { HitelesitesSav } from "../components/HitelesitesSav";
import { OldalFej, useGyulEv } from "../lib/gyulEv";
import { PageLoader } from "../components/Loading";
import { Uzenet } from "../components/ui/Modul";
import { IconLeltar } from "../components/icons";
import { useLeltar } from "./leltar/common";
import { TargyakFul } from "./leltar/TargyakFul";
import { SelejtezesFul } from "./leltar/SelejtezesFul";
import { NyomtatasFul } from "./leltar/NyomtatasFul";
import { LeltarEmlekezteto, LeltarRendLista } from "./leltar/LeltarEmlekezteto";

type Ful = "targyak" | "selejtezes" | "nyomtatas";
const FULEK: { id: Ful; cim: string }[] = [
  { id: "targyak", cim: "Leltári tárgyak" },
  { id: "selejtezes", cim: "Selejtezés" },
  { id: "nyomtatas", cim: "Nyomtatás" },
];

/** Vagyonleltár: az egyházközség ingatlanai, ingóságai és kis értékű leltári tárgyai. */
export function Leltar() {
  const g = useGyulEv(FULEK, "targyak");
  const { adat, hiba, betolt } = useLeltar(g.gyulekezetId);
  const [selejtezendo, setSelejtezendo] = useState("");

  return (
    <div className="stack">
      <OldalFej
        cim="Leltár"
        ikon={IconLeltar}
        szin="orange"
        alcim={g.gyulekezet ? `${g.gyulekezet.nev}${!g.szerkeszthet ? " – csak megtekintés" : ""}` : undefined}
        gyulekezetek={g.gyulekezetek}
        gyulekezetId={g.gyulekezetId}
        setKivalasztott={g.setKivalasztott}
        ev={g.ev}
        setEv={g.setEv}
        evNelkul={g.ful !== "nyomtatas"}
        fulek={FULEK}
        ful={g.ful}
        setFul={(f) => {
          setSelejtezendo("");
          g.setFul(f);
        }}
      />
      {(!g.gyulekezet || (!adat && !hiba)) && <PageLoader compact />}
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
      {g.gyulekezet && adat && (
        <LeltarEmlekezteto gyulekezetId={g.gyulekezetId} gyulekezetNev={g.gyulekezet.nev} resz="leltar" targyak={adat.targyak} />
      )}
      {g.gyulekezet && g.ful === "nyomtatas" && <LeltarRendLista resz="leltar" />}
      {g.gyulekezet && g.ful === "nyomtatas" && <HitelesitesSav gyulekezetId={g.gyulekezetId} />}
      {g.gyulekezet && adat && g.ful === "targyak" && (
        <TargyakFul
          key={g.gyulekezetId}
          gyulekezetId={g.gyulekezetId}
          adat={adat}
          szerkeszthet={g.szerkeszthet}
          betolt={betolt}
          selejtez={(id) => {
            setSelejtezendo(id);
            g.setFul("selejtezes");
            window.scrollTo({ top: 0 });
          }}
        />
      )}
      {g.gyulekezet && adat && g.ful === "selejtezes" && (
        <SelejtezesFul key={g.gyulekezetId} gyulekezetId={g.gyulekezetId} gyulekezetNev={g.gyulekezet.nev} adat={adat} szerkeszthet={g.szerkeszthet} betolt={betolt} kezdoTargyId={selejtezendo} />
      )}
      {g.gyulekezet && adat && g.ful === "nyomtatas" && (
        <NyomtatasFul key={`${g.gyulekezetId}-${g.ev}`} gyulekezetId={g.gyulekezetId} gyulekezetNev={g.gyulekezet.nev} ev={g.ev} adat={adat} />
      )}
    </div>
  );
}
