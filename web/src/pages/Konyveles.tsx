import { useEffect, useState } from "react";
import { HitelesitesSav } from "../components/HitelesitesSav";
import { NyugtatombJelzes } from "../components/NyugtatombJelzes";
import { useSearchParams } from "react-router-dom";
import { useGyulekezetek } from "../components/GyulekezetSelect";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { useAuth } from "../context/AuthContext";
import { canEditGyulekezet } from "../lib/types";
import { api } from "../lib/api";
import { OldalFej } from "../lib/gyulEv";
import { PageLoader } from "../components/Loading";
import { Uzenet, type FulDef } from "../components/ui/Modul";
import { IconLedger } from "../components/icons";
import { useReloadOnPayment } from "../context/PaymentSessionContext";
import { EllenorzendoLista } from "../components/EllenorzendoLista";
import { useEvAdat, useTabla } from "./konyveles/common";
import { AttekintesFul } from "./konyveles/AttekintesFul";
import { Konyvek } from "./konyveles/Konyvek";
import { KivonatFul } from "./konyveles/KivonatFul";
import { KoltsegvetesFul } from "./konyveles/KoltsegvetesFul";
import { SzamadasFul } from "./konyveles/SzamadasFul";
import { HibakFul } from "./konyveles/HibakFul";
import { NyomtatasFul } from "./konyveles/NyomtatasFul";
import { NyomtatasEmlekezteto } from "./konyveles/NyomtatasEmlekezteto";
import { UtalvanyFul } from "./konyveles/UtalvanyFul";
import { ElszamolasFul } from "./konyveles/ElszamolasFul";
import { ExcelMentesFul } from "./konyveles/ExcelMentesFul";

type Ful = "attekintes" | "konyv" | "kivonat" | "koltsegvetes" | "szamadas" | "hibak" | "nyomtatas" | "utalvany" | "elszamolas" | "excel";
/** A fülek két csoportban: a könyvelés maga, és a hozzá tartozó nyomtatványok. */
const FULEK: FulDef<Ful>[] = [
  { id: "attekintes", cim: "Áttekintés", csoport: "konyveles" },
  { id: "konyv", cim: "Pénztárkönyv", csoport: "konyveles" },
  { id: "kivonat", cim: "Banki kivonat", csoport: "konyveles" },
  { id: "koltsegvetes", cim: "Költségvetés", csoport: "konyveles" },
  { id: "szamadas", cim: "Számadás", csoport: "konyveles" },
  { id: "hibak", cim: "Hibák", csoport: "konyveles" },
  { id: "nyomtatas", cim: "Nyomtatás", csoport: "nyomtatvany" },
  { id: "utalvany", cim: "Utalvány", csoport: "nyomtatvany" },
  { id: "elszamolas", cim: "Elszámolás", csoport: "nyomtatvany" },
  { id: "excel", cim: "Excel-mentés", csoport: "nyomtatvany" },
];

/** Az évi „Hibák” ellenőrzés találatainak száma (a fül jelvényéhez); `frissit` változásakor újratölt. */
function useHibakSzama(gyulekezetId: string, ev: number, frissit: number): number | null {
  const [szam, setSzam] = useState<{ kulcs: string; db: number } | null>(null);
  const kulcs = `${gyulekezetId}|${ev}`;
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    api
      .get<{ hibak: unknown[] }>(`/api/konyveles/hibak?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((r) => aktiv && setSzam({ kulcs, db: r.hibak.length }))
      .catch(() => aktiv && setSzam(null));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, frissit, kulcs]);
  return szam && szam.kulcs === kulcs ? szam.db : null;
}

/** A gyülekezet pénzügyi könyvelése az EREK hivatalos rendje szerint (kassza, bankszámlák, költségvetés, számadás). */
export function Konyveles() {
  const { user } = useAuth();
  const gyulekezetek = useGyulekezetek();
  const [kivalasztott, setKivalasztott] = useSelectedGyulekezet();
  const [params, setParams] = useSearchParams();
  const ful: Ful = FULEK.some((f) => f.id === params.get("ful")) ? (params.get("ful") as Ful) : "attekintes";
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
  const tabla = useTabla();
  const { adat, hiba, betolt } = useEvAdat(gyulekezetId, ev);
  const [hibaFrissit, setHibaFrissit] = useState(0);
  const betoltEsHibak = () => {
    betolt();
    setHibaFrissit((n) => n + 1);
  };

  // a máshol rögzített befizetés azonnal megjelenik a nyitott könyvelésben is
  useReloadOnPayment(betoltEsHibak);

  const hibakSzama = useHibakSzama(gyulekezetId, ev, hibaFrissit);
  const fulek: FulDef<Ful>[] = FULEK.map((f) =>
    f.id === "hibak" && hibakSzama !== null ? { ...f, jelveny: hibakSzama === 0 ? "✓" : hibakSzama, jelvenyJel: hibakSzama === 0 ? "ok" : "veszely" } : f,
  );

  return (
    <div className="stack">
      <OldalFej
        cim="Könyvelés"
        alcim={gyulekezet ? `${gyulekezet.nev}${!szerkeszthet ? " – csak megtekintés" : ""}` : undefined}
        ikon={IconLedger}
        szin="teal"
        gyulekezetek={gyulekezetek}
        gyulekezetId={gyulekezetId}
        setKivalasztott={setKivalasztott}
        ev={ev}
        setEv={setEv}
        fulek={fulek}
        ful={ful}
        setFul={setFul}
      />

      {/* Az utalvány és az elszámolás nem a számlák tábláját használja, ezért a táblától függetlenül is megnyílik */}
      {gyulekezet && ful !== "attekintes" && ful !== "hibak" && ful !== "excel" && ful !== "kivonat" && <HitelesitesSav gyulekezetId={gyulekezetId} />}
      {gyulekezet && ful === "utalvany" && <UtalvanyFul gyulekezetId={gyulekezetId} gyulekezetNev={gyulekezet.nev} ev={ev} szerkeszthet={szerkeszthet} />}
      {gyulekezet && ful === "elszamolas" && <ElszamolasFul gyulekezetId={gyulekezetId} gyulekezetNev={gyulekezet.nev} ev={ev} szerkeszthet={szerkeszthet} />}

      {gyulekezet && ful === "excel" && <ExcelMentesFul gyulekezetId={gyulekezetId} ev={ev} />}

      {gyulekezet && (ful === "attekintes" || ful === "konyv") && <NyugtatombJelzes gyulekezetId={gyulekezetId} frissit={adat} />}
      {gyulekezet && (ful === "attekintes" || ful === "konyv") && (
        <NyomtatasEmlekezteto gyulekezetId={gyulekezetId} kiseroivek={ful === "attekintes"} megnyit={(f, e) => { const p = new URLSearchParams(params); p.set("ful", f); p.set("ev", String(e)); setEvAllapot(e); setParams(p, { replace: true }); }} />
      )}
      {!gyulekezet && <PageLoader compact />}
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
      {gyulekezet && !hiba && ful !== "utalvany" && ful !== "elszamolas" && ful !== "excel" && (!tabla || (!adat && (ful === "attekintes" || ful === "konyv" || ful === "nyomtatas"))) && <PageLoader compact />}
      {gyulekezet && tabla && ful !== "excel" && (
        <>
          {(ful === "attekintes" || ful === "konyv") && <EllenorzendoLista key={gyulekezetId} gyulekezetId={gyulekezetId} />}
          {ful === "attekintes" && adat && <AttekintesFul adat={adat} tabla={tabla} konyvre={() => setFul("konyv")} />}
          {ful === "konyv" && adat && (
            <Konyvek key={`${gyulekezetId}-${ev}`} gyulekezetId={gyulekezetId} gyulekezetNev={gyulekezet.nev} ev={ev} adat={adat} tabla={tabla} szerkeszthet={szerkeszthet} betolt={betoltEsHibak} hibakraUgras={() => setFul("hibak")} hibakSzama={hibakSzama} />
          )}
          {ful === "kivonat" && <KivonatFul key={gyulekezetId} gyulekezetId={gyulekezetId} tabla={tabla} szerkeszthet={szerkeszthet} konyvelve={betoltEsHibak} />}
          {ful === "koltsegvetes" && <KoltsegvetesFul gyulekezetId={gyulekezetId} gyulekezetNev={gyulekezet.nev} ev={ev} tabla={tabla} szerkeszthet={szerkeszthet} />}
          {ful === "szamadas" && (
            <SzamadasFul key={`${gyulekezetId}-${ev}-${hibaFrissit}`} gyulekezetId={gyulekezetId} gyulekezetNev={gyulekezet.nev} ev={ev} tabla={tabla} szerkeszthet={szerkeszthet} hibakraUgras={() => setFul("hibak")} />
          )}
          {ful === "hibak" && <HibakFul gyulekezetId={gyulekezetId} ev={ev} frissit={hibaFrissit} />}
          {ful === "nyomtatas" && adat && <NyomtatasFul gyulekezetId={gyulekezetId} gyulekezetNev={gyulekezet.nev} ev={ev} adat={adat} tabla={tabla} />}
        </>
      )}
    </div>
  );
}
