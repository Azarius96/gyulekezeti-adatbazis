import { useState } from "react";
import { HitelesitesSav } from "../components/HitelesitesSav";
import { useSearchParams } from "react-router-dom";
import { useGyulekezetek } from "../components/GyulekezetSelect";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { useAuth } from "../context/AuthContext";
import { canEditGyulekezet } from "../lib/types";
import { useIktatoEv, useUgykorok } from "./iktato/common";
import { OldalFej } from "../lib/gyulEv";
import { PageLoader } from "../components/Loading";
import { Uzenet, type FulDef } from "../components/ui/Modul";
import { IconInbox } from "../components/icons";
import { Iktatokonyv } from "./iktato/Iktatokonyv";
import { NyomtatasFul } from "./iktato/NyomtatasFul";
import { UgykorFul } from "./iktato/UgykorFul";

type Ful = "konyv" | "nyomtatas" | "ugykor";
const FULEK: FulDef<Ful>[] = [
  { id: "konyv", cim: "Iktatókönyv" },
  { id: "nyomtatas", cim: "Nyomtatás" },
  { id: "ugykor", cim: "Ügykörjegyzék" },
];

/** A gyülekezet iktatókönyve (Iktato.xlsx megfelelője): iktatás, irattári leltár, nyomtatható iktató, iktatópecsét. */
export function Iktato() {
  const { user } = useAuth();
  const gyulekezetek = useGyulekezetek();
  const [kivalasztott, setKivalasztott] = useSelectedGyulekezet();
  const [params, setParams] = useSearchParams();
  const ful: Ful = FULEK.some((f) => f.id === params.get("ful")) ? (params.get("ful") as Ful) : "konyv";
  const evParam = Number(params.get("ev"));
  const [ev, setEvAllapot] = useState(evParam >= 2000 && evParam <= 2100 ? evParam : new Date().getFullYear());
  const setEv = (v: number) => {
    setEvAllapot(v);
    const p = new URLSearchParams(params);
    p.set("ev", String(v));
    setParams(p, { replace: true });
  };
  const setFul = (f: Ful) => {
    const p = new URLSearchParams(params);
    p.set("ful", f);
    setParams(p, { replace: true });
  };

  const gyulekezet = gyulekezetek.find((g) => g.id === kivalasztott) ?? gyulekezetek[0];
  const gyulekezetId = gyulekezet?.id ?? "";
  const szerkeszthet = canEditGyulekezet(user, gyulekezetId);
  const ugykorok = useUgykorok();
  const { adat, hiba, betolt } = useIktatoEv(gyulekezetId, ev);

  return (
    <div className="stack">
      <OldalFej
        cim="Iktató"
        alcim={gyulekezet ? `${gyulekezet.nev}${!szerkeszthet ? " – csak megtekintés" : ""}` : undefined}
        ikon={IconInbox}
        szin="indigo"
        gyulekezetek={gyulekezetek}
        gyulekezetId={gyulekezetId}
        setKivalasztott={setKivalasztott}
        ev={ev}
        setEv={setEv}
        fulek={FULEK}
        ful={ful}
        setFul={setFul}
      />

      {!gyulekezet && <PageLoader compact />}
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
      {gyulekezet && !hiba && ful !== "ugykor" && (!ugykorok || !adat) && <PageLoader compact />}
      {gyulekezet && ful === "nyomtatas" && <HitelesitesSav gyulekezetId={gyulekezetId} />}
      {gyulekezet && ful === "ugykor" && <UgykorFul adat={ugykorok} />}
      {gyulekezet && ugykorok && adat && ful === "konyv" && (
        <Iktatokonyv key={`${gyulekezetId}-${ev}`} gyulekezetId={gyulekezetId} gyulekezetNev={gyulekezet.nev} ev={ev} adat={adat} iratgyujtok={ugykorok.iratgyujtok} szerkeszthet={szerkeszthet} betolt={betolt} />
      )}
      {gyulekezet && ugykorok && adat && ful === "nyomtatas" && <NyomtatasFul gyulekezetNev={gyulekezet.nev} ev={ev} adat={adat} iratgyujtok={ugykorok.iratgyujtok} ugykorok={ugykorok.ugykorok} />}
    </div>
  );
}
