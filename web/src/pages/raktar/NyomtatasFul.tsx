import { useState } from "react";
import { api } from "../../lib/api";
import { Kartya, NyomtatGomb, hibaSzoveg } from "../../lib/gyulEv";
import { Uzenet } from "../../components/ui/Modul";
import type { Cikk } from "./common";
import { anyagraktarKonyvNyomtat, leltarNyomtat, vagyonleltarNyomtat, type KonyvAdat, type LeltarAdat, type VagyonleltarAdat } from "./nyomtatvanyok";
import { maiNap } from "../../lib/datum";
import { evesJel, type LeltarFajta } from "../leltar/leltarRend";
import { megjelol } from "../konyveles/useNyomtatas";

/** Nyomtatási központ: anyagraktárkönyv, leltárív, vagyonleltári jelentés (a kísérőívek a Bevételezés / Kiadás fülön, soronként nyomtathatók). */
export function NyomtatasFul({ gyulekezetId, gyulekezetNev, ev, cikkek }: { gyulekezetId: string; gyulekezetNev: string; ev: number; cikkek: Cikk[] }) {
  const ma = maiNap();
  const [cikkId, setCikkId] = useState("");
  // a leltár napja a választott évhez igazodik (más év nézetében az év vége), különben „nincs nyomtatható adat” lenne
  const [leltarDatum, setLeltarDatum] = useState(ma.startsWith(String(ev)) ? ma : `${ev}-12-31`);
  const [vagyonDatum, setVagyonDatum] = useState(`${ev}-12-31`);
  const [uzenet, setUzenet] = useState<string | null>(null);
  const kinyomtatva = (fajta: LeltarFajta) => void megjelol(gyulekezetId, [evesJel(fajta, ev)]);

  async function futtat(muvelet: () => Promise<boolean>) {
    setUzenet(null);
    try {
      if (!(await muvelet())) setUzenet("Nincs nyomtatható adat.");
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  return (
    <div className="stack">
      <Uzenet tone="info">
        A bevételezési bizonylat és a kiadási utalvány (kísérőív, két példány egy lapon) a Bevételezés és a Kiadás fülön, a bizonylat sorából nyomtatható.
      </Uzenet>
      <div className="kv-nyomtat-racs">
      <Kartya cim="Anyagraktárkönyv" leiras="Egy anyag teljes mozgásnaplója időrendben (S.sz, Kelte, Irat száma, Magyarázat, mennyiség és érték: bevétel, kiadás, egyenleg), 30 sor/lap, áthozat és átvitel sorral.">
        <div className="field" style={{ minWidth: "min(320px, 100%)" }}>
          <label>Anyag</label>
          <select value={cikkId} onChange={(e) => setCikkId(e.target.value)}>
            <option value="">— válassz —</option>
            <option value="mind">Minden anyag (évvégi nyomtatás)</option>
            {cikkek.map((c) => <option key={c.id} value={c.id}>{c.megnevezes}</option>)}
          </select>
        </div>
        <NyomtatGomb
          disabled={!cikkId}
          onClick={() =>
            futtat(async () => {
              const idk = cikkId === "mind" ? cikkek.filter((c) => c.mozgasokSzama > 0).map((c) => c.id) : [cikkId];
              const konyvek: KonyvAdat[] = [];
              for (const id of idk) konyvek.push(await api.get<KonyvAdat>(`/api/raktar/konyv?gyulekezetId=${gyulekezetId}&cikkId=${id}`));
              if (konyvek.length === 0) return false;
              anyagraktarKonyvNyomtat(gyulekezetNev, konyvek);
              if (cikkId === "mind") kinyomtatva("anyagraktar");
              return true;
            })
          }
        />
      </Kartya>

      <Kartya cim="Leltárív" leiras="A megadott napon készlettel rendelkező anyagok (Nr crt, megnevezés, mértékegység, mennyiség, könyvelési egységár és érték), 50 sor/lap, összesen sorral és a leltározó bizottság aláírásával.">
        <div className="field" style={{ width: 170 }}>
          <label>Leltár napja</label>
          <input type="date" value={leltarDatum} onChange={(e) => setLeltarDatum(e.target.value)} />
        </div>
        <NyomtatGomb
          disabled={!leltarDatum}
          onClick={() =>
            futtat(async () => {
              const l = await api.get<LeltarAdat>(`/api/raktar/leltar?gyulekezetId=${gyulekezetId}&datum=${leltarDatum}`);
              if (l.lapok.every((x) => x.sorok.length === 0)) return false;
              leltarNyomtat(gyulekezetNev, l);
              kinyomtatva("raktarleltar");
              return true;
            })
          }
        />
      </Kartya>

      <Kartya cim="Vagyonleltári jelentés" leiras="Az anyagraktári készletek sora a vagyonleltári jelentésbe való átíráshoz: előző évi egyenleg (a), bevétel (b), kiadás (c), egyenleg (a+b-c). Ha több tárgycsoport van (Készlet fül), azok külön sorban is látszanak.">
        <div className="field" style={{ width: 170 }}>
          <label>Állapot napja ({ev}. év)</label>
          <input type="date" value={vagyonDatum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => setVagyonDatum(e.target.value)} />
        </div>
        <NyomtatGomb
          disabled={!vagyonDatum}
          onClick={() =>
            futtat(async () => {
              const v = await api.get<VagyonleltarAdat>(`/api/raktar/vagyonleltar?gyulekezetId=${gyulekezetId}&ev=${ev}&datum=${vagyonDatum}`);
              vagyonleltarNyomtat(v);
              return true;
            })
          }
        />
      </Kartya>
      </div>
      {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
    </div>
  );
}
