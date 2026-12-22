import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { szemelyNev } from "../../lib/nev";
import { ALKALMAK, alkalomFelirat, type Csaladlatogatas, type Istentisztelet, type Katekezis } from "./common";
import { csaladlatogatasNyomtat, istentisztseletNyomtat, katekezisNyomtat } from "./nyomtatvanyok";
import { ReszFul, type Mezo } from "./ReszFul";

interface Props<T> { gyulekezetId: string; gyulekezetNev: string; ev: number; sorok: T[]; szerkeszthet: boolean; betolt: () => void }

const IST_MEZOK: Mezo[] = [
  { kulcs: "datum", cimke: "Dátum", tipus: "datum", kotelezo: true, szeles: 150, ujraKiterit: true },
  { kulcs: "ido", cimke: "Idő", tipus: "szoveg", szeles: 80 },
  { kulcs: "alkalom", cimke: "Alkalom", tipus: "valaszto", szeles: 220, lehetosegek: ALKALMAK, megjelenit: alkalomFelirat, ujraKiterit: true },
  { kulcs: "szolgalo", cimke: "Szolgáló", tipus: "szoveg", ujraKiterit: true },
  { kulcs: "hely", cimke: "Hely", tipus: "szoveg", ujraKiterit: true },
  { kulcs: "igehely", cimke: "Igehely", tipus: "szoveg", szeles: 140 },
  { kulcs: "tema", cimke: "Téma", tipus: "szoveg" },
  { kulcs: "resztvevok", cimke: "Résztvevők", tipus: "egesz", szeles: 100 },
  { kulcs: "urvacsorazok", cimke: "Úrvacsorázók", tipus: "egesz", szeles: 110 },
  { kulcs: "adomany", cimke: "Perselypénz (lej)", tipus: "lej", szeles: 130 },
  { kulcs: "megjegyzes", cimke: "Megjegyzés", tipus: "szoveg" },
];

export function IstentiszteletFul({ gyulekezetNev, ...p }: Props<Istentisztelet>) {
  return (
    <ReszFul
      cim="Istentiszteletek"
      leiras="Minden igehirdetési alkalom (vasárnapi, ünnepi, úrvacsorai, bibliaóra, temetés, esküvő…), a vendég- vagy beszolgáló lelkipásztoré is; a részvételt reálisan kell bevezetni. A kifelejtett alkalom a dátumától függetlenül bármikor pótolható."
      vegpont="istentisztelet"
      mezok={IST_MEZOK}
      nyomtat={() => istentisztseletNyomtat(gyulekezetNev, p.ev, p.sorok)}
      {...p}
    />
  );
}

const KAT_MEZOK: Mezo[] = [
  { kulcs: "datum", cimke: "Dátum", tipus: "datum", kotelezo: true, szeles: 150, ujraKiterit: true },
  { kulcs: "csoport", cimke: "Csoport / osztály", tipus: "szoveg", kotelezo: true, ujraKiterit: true },
  { kulcs: "szolgalo", cimke: "Szolgáló", tipus: "szoveg", ujraKiterit: true },
  { kulcs: "tema", cimke: "Téma", tipus: "szoveg" },
  { kulcs: "jelenlevok", cimke: "Jelenlévők", tipus: "egesz", szeles: 100 },
  { kulcs: "megjegyzes", cimke: "Megjegyzés", tipus: "szoveg" },
];

export function KatekezisFul({ gyulekezetNev, ...p }: Props<Katekezis>) {
  return (
    <ReszFul
      cim="Katekézis"
      leiras="Hitoktatási alkalmak csoportonként (gyermek-, konfirmációi, ifjúsági csoport…), a jelenlévők számával."
      vegpont="katekezis"
      mezok={KAT_MEZOK}
      nyomtat={() => katekezisNyomtat(gyulekezetNev, p.ev, p.sorok)}
      {...p}
    />
  );
}

const CSAL_MEZOK: Mezo[] = [
  { kulcs: "datum", cimke: "Dátum", tipus: "datum", kotelezo: true, szeles: 150, ujraKiterit: true },
  { kulcs: "csalad", cimke: "Család / személy", tipus: "szoveg", kotelezo: true },
  { kulcs: "cim", cimke: "Cím", tipus: "szoveg" },
  { kulcs: "szolgalo", cimke: "Látogató", tipus: "szoveg", ujraKiterit: true },
  { kulcs: "cel", cimke: "A látogatás célja", tipus: "szoveg" },
  { kulcs: "megjegyzes", cimke: "Megjegyzés", tipus: "szoveg" },
];

interface Talalat { id: string; vezeteknev: string; keresztnev: string; leanykoriNev?: string | null; cim?: string | null }

/** Családlátogatás: a család / személy a nyilvántartásból is kereshető (de szabad szöveg is megadható). */
export function CsaladlatogatasFul({ gyulekezetNev, ...p }: Props<Csaladlatogatas>) {
  const [szemelyId, setSzemelyId] = useState<string | null>(null);
  const [kereses, setKereses] = useState("");
  const [talalatok, setTalalatok] = useState<Talalat[]>([]);
  useEffect(() => {
    const q = kereses.trim();
    if (q.length < 2) return setTalalatok([]);
    let aktiv = true;
    const t = setTimeout(() => {
      api
        .get<Talalat[]>(`/api/persons?gyulekezetId=${p.gyulekezetId}&elhunyt=false&q=${encodeURIComponent(q)}`)
        .then((r) => aktiv && setTalalatok(r.slice(0, 8)))
        .catch(() => aktiv && setTalalatok([]));
    }, 250);
    return () => {
      aktiv = false;
      clearTimeout(t);
    };
  }, [kereses, p.gyulekezetId]);

  return (
    <ReszFul
      cim="Családlátogatások"
      leiras="A látogatott család vagy személy, a cím és a látogatás célja. A név kereshető a nyilvántartásból is, de szabadon is beírható."
      vegpont="csaladlatogatas"
      mezok={CSAL_MEZOK}
      nyomtat={() => csaladlatogatasNyomtat(gyulekezetNev, p.ev, p.sorok)}
      extraAdat={{ ertek: { szemelyId }, torol: () => { setSzemelyId(null); setKereses(""); setTalalatok([]); } }}
      szerkesztesKor={(s) => setSzemelyId((s.szemelyId as string | null) ?? null)}
      kiegeszito={(kitolt) => (
        <div className="field" style={{ maxWidth: 420, position: "relative" }}>
          <label>Keresés a nyilvántartásban (opcionális)</label>
          {/* Enter a keresőben ne mentse el a bejegyzést */}
          <input value={kereses} onChange={(e) => setKereses(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="név, legalább 2 betű…" />
          {szemelyId && <span className="kv-halvany">A nyilvántartás egy személyéhez kötve.</span>}
          {talalatok.length > 0 && (
            <div className="menu-panel kereso-talalatok kv-talalatok" style={{ top: "calc(100% + 6px)", left: 0, right: 0 }}>
              {talalatok.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    setSzemelyId(t.id);
                    kitolt({ csalad: szemelyNev(t), cim: t.cim ?? "" });
                    setKereses("");
                    setTalalatok([]);
                  }}
                >
                  {szemelyNev(t)}{t.cim ? ` – ${t.cim}` : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {...p}
    />
  );
}
