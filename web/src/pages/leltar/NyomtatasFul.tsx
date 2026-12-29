import { useState } from "react";
import { api, API_BASE } from "../../lib/api";
import { datumRo, hibaSzoveg, Kartya, NyomtatGomb } from "../../lib/gyulEv";
import { Uzenet } from "../../components/ui/Modul";
import { hatarozatok, KIS_ERTEK_HATAR, type LeltarValasz } from "./common";
import {
  alapeszkozLapok, leltarKonyv, leltarSzamRegiszter, leltariv, leltarozasiJegyzokonyv, registruInventar, selejtezesiJegyzokonyv, toroltFelvettLista, vagyonleltarJelentes,
  type LeltarivAdat, type VagyonleltarAdat,
} from "./nyomtatvanyok";
import { maiNap } from "../../lib/datum";
import { eszkozJel, evesJel, hatarozatJel, type LeltarFajta } from "./leltarRend";
import { megjelol } from "../konyveles/useNyomtatas";
import type { Jel } from "../konyveles/nyomtatasiRend";

/** Az évi leltár alapértelmezett napja: a mai nap, ha a választott év a folyó év, különben december 31. */
function alapDatum(ev: number): string {
  const ma = maiNap();
  return ma.startsWith(String(ev)) ? ma : `${ev}-12-31`;
}

/** Nyomtatási központ és elektronikus másolat (CSV). */
export function NyomtatasFul({ gyulekezetId, gyulekezetNev, ev, adat }: { gyulekezetId: string; gyulekezetNev: string; ev: number; adat: LeltarValasz }) {
  const [datum, setDatum] = useState(() => alapDatum(ev));
  const [hatarozatKulcs, setHatarozatKulcs] = useState("");
  const [hiba, setHiba] = useState<string | null>(null);
  const [eszkozId, setEszkozId] = useState("");
  const [hasznalatiEv, setHasznalatiEv] = useState("");
  const [fajta, setFajta] = useState<"torolt" | "felvett">("torolt");
  // alapeszköz: a kis értékhatár feletti, még meglévő tárgy
  const alapeszkozok = adat.targyak.filter((t) => t.csoport !== "KIS_ERTEKU" && t.egysegErtek >= KIS_ERTEK_HATAR && t.maradek > 0).sort((a, b) => a.leltariSzam - b.leltariSzam);
  const lista = hatarozatok(adat.targyak);
  const hatarozat = lista.find((h) => h.kulcs === hatarozatKulcs);
  const ures = adat.targyak.length === 0;
  const evbenVan = datum.startsWith(String(ev));

  // a leltározási jegyzőkönyv adatai; a bizottság nevei a következő évre is megmaradnak ezen a gépen
  const tarolo = `leltarBizottsag:${gyulekezetId}`;
  const [tagok, setTagok] = useState<string[]>(() => {
    try {
      const t = JSON.parse(localStorage.getItem(tarolo) ?? "[]");
      return [0, 1, 2].map((i) => String(t[i] ?? ""));
    } catch {
      return ["", "", ""];
    }
  });
  const [iktatoszam, setIktatoszam] = useState("");
  const [megallapitas, setMegallapitas] = useState("");
  function setTag(i: number, nev: string) {
    const uj = tagok.map((t, j) => (j === i ? nev : t));
    setTagok(uj);
    try {
      localStorage.setItem(tarolo, JSON.stringify(uj));
    } catch {
      // ha a böngésző nem enged tárolni, csak nem jegyzi meg
    }
  }
  const jelol = (jelek: Jel[]) => void megjelol(gyulekezetId, jelek);
  const kinyomtatva = (fajta: LeltarFajta) => jelol([evesJel(fajta, ev)]);
  const vagyonUrl = `/api/leltar/vagyonleltar?gyulekezetId=${gyulekezetId}&ev=${ev}&datum=${evbenVan ? datum : alapDatum(ev)}`;

  async function lekerEsNyomtat<T>(url: string, nyomtat: (a: T) => void, fajta?: LeltarFajta) {
    setHiba(null);
    try {
      nyomtat(await api.get<T>(url));
      if (fajta) kinyomtatva(fajta);
    } catch (e) {
      setHiba(hibaSzoveg(e));
    }
  }

  return (
    <div className="stack">
      <div className="kv-nyomtat-racs">
        <Kartya cim="Leltárív / Lista de inventariere" leiras="Az évi leltározás íve a választott napon meglévő tárgyakról (az addig selejtezettek nélkül), tárgycsoportonként külön, átvitellel és bizottsági aláírássorokkal (fekvő lap, mint az Excelben).">
          <div className="field">
            <label>Leltározás napja</label>
            <input type="date" value={datum} onChange={(e) => e.target.value && setDatum(e.target.value)} />
          </div>
          <NyomtatGomb onClick={() => lekerEsNyomtat<LeltarivAdat>(`/api/leltar/leltariv?gyulekezetId=${gyulekezetId}&datum=${datum}`, (a) => leltariv(gyulekezetNev, a), "leltariv")} disabled={ures} />
        </Kartya>

        <Kartya cim="Leltározási jegyzőkönyv" leiras={`A(z) ${ev}. évi leltározás eredménye tárgycsoportonként, a selejtezésre javasolt tárgyakkal és a bizottság aláírásával (${datumRo(evbenVan ? datum : alapDatum(ev))} szerint, a fenti napra).`}>
          <div className="field" style={{ width: 150 }}>
            <label>Iktatószám</label>
            <input value={iktatoszam} onChange={(e) => setIktatoszam(e.target.value)} />
          </div>
          {tagok.map((t, i) => (
            <div key={i} className="field" style={{ minWidth: "min(200px, 100%)" }}>
              <label>{i === 0 ? "Bizottság elnöke" : `${i + 1}. tag`}</label>
              <input value={t} onChange={(e) => setTag(i, e.target.value)} />
            </div>
          ))}
          <div className="field" style={{ minWidth: "100%" }}>
            <label>Megállapítások (üresen: kézzel kitölthető sorok)</label>
            <textarea rows={3} value={megallapitas} onChange={(e) => setMegallapitas(e.target.value)} />
          </div>
          <NyomtatGomb
            disabled={ures}
            onClick={() =>
              lekerEsNyomtat<VagyonleltarAdat>(vagyonUrl, (a) => leltarozasiJegyzokonyv(gyulekezetNev, a, { iktatoszam, tagok, megallapitas, targyak: adat.targyak }), "leltarjkv")
            }
          />
        </Kartya>

        <Kartya cim="Vagyonleltári jelentés" leiras={`Az Excel jelentése: leltári értékek soronként, anyagraktár, pénztár és bank, tartozások, kinnlevőségek, összvagyon, a bizottság és az esperesi hivatal aláírássoraival. A(z) ${ev}. évre, ${datumRo(evbenVan ? datum : alapDatum(ev))} állapot szerint.`}>
          <NyomtatGomb onClick={() => lekerEsNyomtat<VagyonleltarAdat>(vagyonUrl, (a) => vagyonleltarJelentes(gyulekezetNev, a), "leltar")} />
        </Kartya>

        <Kartya cim="Registru inventar" leiras="Összesítő a leltározott elemekről, a pénztár és a bankszámlák egyenlegével, követelésekkel és adósságokkal (a fenti vagyonleltári napra).">
          <NyomtatGomb onClick={() => lekerEsNyomtat<VagyonleltarAdat>(vagyonUrl, (a) => registruInventar(gyulekezetNev, a), "reginventar")} />
        </Kartya>

        <Kartya cim="Törölt / felvett tárgyak listája" leiras={`A(z) ${ev}. évben a leltárból törölt (selejtezett), illetve a leltárba felvett tárgyak, bizottsági aláírássorokkal.`}>
          <div className="field" style={{ minWidth: "min(220px, 100%)" }}>
            <label>Lista</label>
            <select value={fajta} onChange={(e) => setFajta(e.target.value as "torolt" | "felvett")}>
              <option value="torolt">Leltárból törölt tárgyak</option>
              <option value="felvett">Leltárba felvett tárgyak</option>
            </select>
          </div>
          <NyomtatGomb onClick={() => { toroltFelvettLista(gyulekezetNev, adat.targyak, fajta, `${ev}-01-01`, `${ev}-12-31`); kinyomtatva("toroltlista"); }} disabled={ures} />
        </Kartya>

        <Kartya cim="Leltárkönyv" leiras="Minden leltári tárgy tárgycsoportonként, a selejtezések határozatával; számozott lapok, hitelesítő záradék.">
          <NyomtatGomb onClick={() => leltarKonyv(gyulekezetNev, adat.targyak)} disabled={ures} />
        </Kartya>

        <Kartya cim="Leltárszám-regiszter" leiras="A leltári számok sorrendben, megnevezéssel és hellyel.">
          <NyomtatGomb onClick={() => leltarSzamRegiszter(gyulekezetNev, adat.targyak)} disabled={ures} />
        </Kartya>

        <Kartya cim="Alapeszköz nyilvántartási lap (Fişa mijlocului fix)" leiras={`Tárgyanként egy lap a ${KIS_ERTEK_HATAR} lej vagy annál nagyobb egységértékű tárgyakról; a pénzügyi vizsgálatkor be kell mutatni.`}>
          <div className="field" style={{ minWidth: "min(220px, 100%)" }}>
            <label>Tárgy</label>
            <select value={eszkozId} onChange={(e) => setEszkozId(e.target.value)}>
              <option value="">Minden alapeszköz ({alapeszkozok.length} lap)</option>
              {alapeszkozok.map((t) => (
                <option key={t.id} value={t.id}>{t.leltariSzam} – {t.megnevezes.slice(0, 60)}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ width: 150 }}>
            <label>Használati idő (év)</label>
            <input type="number" min={1} max={100} value={hasznalatiEv} placeholder="üresen: kézzel" onChange={(e) => setHasznalatiEv(e.target.value)} />
          </div>
          <NyomtatGomb
            disabled={alapeszkozok.length === 0}
            onClick={() => {
              const evek = Number(hasznalatiEv);
              const lapok = eszkozId ? alapeszkozok.filter((t) => t.id === eszkozId) : alapeszkozok;
              alapeszkozLapok(gyulekezetNev, lapok, evek >= 1 && evek <= 100 ? Math.round(evek) : null);
              jelol(lapok.map(eszkozJel));
            }}
          />
        </Kartya>

        <Kartya cim="Selejtezési jegyzőkönyv" leiras="Egy presbiteri határozathoz tartozó selejtezett tárgyak, aláírássorokkal.">
          <div className="field" style={{ minWidth: "min(220px, 100%)" }}>
            <label>Határozat</label>
            <select value={hatarozatKulcs} onChange={(e) => setHatarozatKulcs(e.target.value)}>
              <option value="">— válassz —</option>
              {lista.map((h) => (
                <option key={h.kulcs} value={h.kulcs}>{h.szam} – {datumRo(h.datum)}</option>
              ))}
            </select>
          </div>
          <NyomtatGomb onClick={() => { if (!hatarozat) return; selejtezesiJegyzokonyv(gyulekezetNev, hatarozat); jelol([hatarozatJel(hatarozat)]); }} disabled={!hatarozat} />
        </Kartya>

        <Kartya cim="Elektronikus másolat (CSV)" leiras="A teljes leltár táblázatkezelőben megnyitható fájlban. Az elektronikus másolat megőrzése kötelező: évente mentsd el a leltározás után.">
          <a className="btn" href={`${API_BASE}/api/leltar/export?gyulekezetId=${gyulekezetId}`} onClick={() => kinyomtatva("leltarcsv")}>CSV letöltése</a>
        </Kartya>
      </div>
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
    </div>
  );
}
