import { useState } from "react";
import { datumRo } from "../../lib/gyulEv";
import { Valto } from "../../components/ui/Modul";
import { Lista, NemErtettek, Sor, type Elemzes } from "./StatisztikaKozos";

type Rend = "gyakori" | "regi" | "szam";
const RENDEK = [{ id: "gyakori", cim: "Leggyakoribb" }, { id: "regi", cim: "Régen énekelt" }, { id: "szam", cim: "Szám szerint" }] as const;

export function StatisztikaEnek({ enek }: { enek: Elemzes["enek"] }) {
  const [rend, setRend] = useState<Rend>("gyakori");
  const max = enek.lista[0]?.napok ?? 1;
  const zsoltar = enek.lista.filter((e) => e.szam <= 150).length;
  const sorok = rend === "szam" ? [...enek.lista].sort((a, b) => a.szam - b.szam) : enek.lista;

  return (
    <>
      <div className="card stat-resz">
        <p className="stat-megj">
          <strong>{enek.lista.length}</strong> különböző ének ({zsoltar} zsoltár, {enek.lista.length - zsoltar} dicséret), {enek.alkalom} alkalom énekei alapján.
        </p>
        <Valto ertek={rend} setErtek={setRend} lehetosegek={RENDEK} cimke="Énekek sorrendje" />
        {rend === "regi" ? (
          <>
            <p className="stat-megj">
              {enek.regenNap} napnál régebben énekeltek a teljes eddigi napló alapján{enek.elsoAdat ? ` (énekek ${datumRo(enek.elsoAdat)} óta vannak beírva)` : ""}.
            </p>
            <Lista
              key={rend}
              elemek={enek.regen}
              ures="Nincs ilyen ének."
              sor={(e) => <Sor key={e.szam} nev={e.nev} db={`${Math.floor(e.napja / 30)} hónapja`} mikor={`${datumRo(e.utolso)} · összesen ${e.osszes}×`} alkalmak={e.alkalmak} />}
            />
          </>
        ) : (
          <Lista
            key={rend}
            elemek={sorok}
            ures="Ebben az időszakban nincs beírt ének."
            sor={(e) => <Sor key={e.szam} nev={e.nev} arany={e.napok / max} db={`${e.napok}×`} mikor={`utoljára ${datumRo(e.utolso)}`} alkalmak={e.alkalmak} />}
          />
        )}
      </div>
      <NemErtettek lista={enek.nemErtett} />
    </>
  );
}
