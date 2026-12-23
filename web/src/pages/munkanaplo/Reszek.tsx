import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { szemelyNev } from "../../lib/nev";
import { lej } from "../../lib/gyulEv";
import { Pill } from "../../components/ui/Modul";
import { enekek, napszakFelirat, type Katekezis, type Latogatas, type NaploAdat, type Szolgalat } from "./common";
import { katekezisNyomtat, latogatasNyomtat, szolgalatNyomtat } from "./nyomtatvanyok";
import { ReszFul, type Mezo } from "./ReszFul";

interface Props<T> { gyulekezetId: string; gyulekezetNev: string; ev: number; sorok: T[]; listak: NaploAdat["listak"]; szerkeszthet: boolean; betolt: () => void }

const lista = (l: string[], felirat: (v: string) => string = (v) => v) => l.map((v) => ({ kulcs: v, felirat: felirat(v) }));

/** A listán nem szereplő (régi) jelleg jelölése: addig nem számít bele a jelentésbe. */
function Jelleg({ jelleg, ervenyes }: { jelleg: string; ervenyes: string[] }) {
  return <>{jelleg}{!ervenyes.includes(jelleg) && <> <Pill tone="figyelem" title="A szerkesztés gombbal válassz jelleget a listából">átsorolandó</Pill></>}</>;
}

export function SzolgalatFul({ gyulekezetNev, listak, ...p }: Props<Szolgalat>) {
  const mezok: Mezo[] = [
    { kulcs: "datum", cimke: "Dátum", tipus: "datum", kotelezo: true, oszlop: 3, ujraKiterit: true, csoport: "Alkalom" },
    { kulcs: "jelleg", cimke: "Szolgálat jellege", tipus: "valaszto", csoport: "Alkalom", kotelezo: true, oszlop: 6, lehetosegek: lista(listak.szolgalat), ujraKiterit: true },
    { kulcs: "napszak", cimke: "Du.", tipus: "valaszto", csoport: "Alkalom", oszlop: 3, lehetosegek: lista(listak.napszak, (v) => (v === "" ? "– (délelőtt)" : v)) },
    { kulcs: "ferfi", cimke: "Férfi", tipus: "egesz", oszlop: 3, csoport: "Jelenlét és persely" },
    { kulcs: "no", cimke: "Nő", tipus: "egesz", oszlop: 3, csoport: "Jelenlét és persely" },
    { kulcs: "persely", ritka: true, cimke: "Perselypénz (lej)", tipus: "lej", oszlop: 3, csoport: "Jelenlét és persely" },
    { kulcs: "bibliaolvasas", ritka: true, cimke: "Bibliaolvasás", tipus: "szoveg", max: 200, oszlop: 6, csoport: "Ige és énekek", javaslat: true },
    { kulcs: "alapige", ritka: true, cimke: "Alapige", tipus: "szoveg", max: 200, oszlop: 6, csoport: "Ige és énekek", javaslat: true },
    // a 4–6. ének csak akkor jelenik meg, ha az előtte lévő már ki van töltve
    ...[1, 2, 3, 4, 5, 6].map((i): Mezo => ({ kulcs: `enek${i}`, ritka: true, cimke: `${i}. ének`, tipus: "szoveg", max: 60, oszlop: 2, csoport: "Ige és énekek", latszik: i <= 3 ? undefined : (e) => !!(e[`enek${i - 1}`] || e[`enek${i}`]) })),
    { kulcs: "szolgalt", ritka: true, cimke: "Szolgált", tipus: "szoveg", max: 200, oszlop: 6, ujraKiterit: true, csoport: "Egyéb", javaslat: true, elozobol: true },
    { kulcs: "megjegyzes", ritka: true, cimke: "Megjegyzés", tipus: "szoveg", max: 500, oszlop: 6, csoport: "Egyéb" },
  ];
  return (
    <ReszFul
      cim="Szolgálati alkalmak"
      leiras="Minden lelkipásztori szolgálat, a vendég- vagy beszolgálóé is. A dátum és a jelleg kötelező, a többi oszlopot is ki kell tölteni; a jelentésbe a jelleg, a napszak és a résztvevők száma kerül."
      vegpont="istentisztelet"
      mezok={mezok}
      oszlopok={[
        { cim: "Szolgálat jellege", cella: (s) => <Jelleg jelleg={s.jelleg} ervenyes={listak.szolgalat} /> },
        { cim: "Du.", cella: (s) => (s.napszak ? napszakFelirat(s.napszak) : "") },
        { cim: "Férfi", r: true, cella: (s) => s.ferfi },
        { cim: "Nő", r: true, cella: (s) => s.no },
        { cim: "Bibliaolvasás", cella: (s) => s.bibliaolvasas },
        { cim: "Alapige", cella: (s) => s.alapige },
        { cim: "Énekek", cella: (s) => enekek(s) },
        { cim: "Szolgált", cella: (s) => s.szolgalt },
        { cim: "Perselypénz", r: true, cella: (s) => (s.persely === null ? "" : lej(s.persely)) },
        { cim: "Megjegyzés", cella: (s) => <>{s.megjegyzes}{s.regi && <span className="kv-halvany"> {s.regi}</span>}</> },
      ]}
      nyomtat={() => szolgalatNyomtat(gyulekezetNev, p.ev, p.sorok)}
      {...p}
    />
  );
}

export function KatekezisFul({ gyulekezetNev, listak, ...p }: Props<Katekezis>) {
  const mezok: Mezo[] = [
    { kulcs: "datum", cimke: "Dátum", tipus: "datum", kotelezo: true, oszlop: 3, ujraKiterit: true },
    { kulcs: "jelleg", cimke: "Katekézis jellege", tipus: "valaszto", kotelezo: true, oszlop: 4, lehetosegek: lista(listak.katekezis), ujraKiterit: true },
    { kulcs: "reszt", cimke: "Részt vett", tipus: "egesz", oszlop: 2 },
    { kulcs: "persely", ritka: true, cimke: "Perselypénz (lej)", tipus: "lej", oszlop: 3 },
    { kulcs: "tananyag", cimke: "Tananyag", tipus: "szoveg", max: 300, oszlop: 6, javaslat: true },
    { kulcs: "tartotta", cimke: "A katekézist tartotta", tipus: "szoveg", max: 200, oszlop: 6, ujraKiterit: true, javaslat: true, elozobol: true },
    { kulcs: "megjegyzes", ritka: true, cimke: "Megjegyzés", tipus: "szoveg", max: 500, oszlop: 6 },
  ];
  return (
    <ReszFul
      cim="Katekézis"
      leiras="Vallásóra (csoportonként), konfirmációi felkészítő, gyermekistentisztelet, vasárnapi iskola… A jelentésbe a jelleg és a résztvevők száma kerül."
      vegpont="katekezis"
      mezok={mezok}
      oszlopok={[
        { cim: "Katekézis jellege", cella: (s) => <Jelleg jelleg={s.jelleg} ervenyes={listak.katekezis} /> },
        { cim: "Részt vett", r: true, cella: (s) => s.reszt },
        { cim: "Tananyag", cella: (s) => s.tananyag },
        { cim: "Perselypénz", r: true, cella: (s) => (s.persely === null ? "" : lej(s.persely)) },
        { cim: "A katekézist tartotta", cella: (s) => s.tartotta },
        { cim: "Megjegyzés", cella: (s) => s.megjegyzes },
      ]}
      nyomtat={() => katekezisNyomtat(gyulekezetNev, p.ev, p.sorok)}
      {...p}
    />
  );
}

interface Talalat { id: string; vezeteknev: string; keresztnev: string; leanykoriNev?: string | null; cim?: string | null }

/** Családlátogatás: a család / személy a nyilvántartásból is kereshető (de szabad szöveg is megadható). */
export function LatogatasFul({ gyulekezetNev, listak, ...p }: Props<Latogatas>) {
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

  const mezok: Mezo[] = [
    { kulcs: "datum", cimke: "Dátum", tipus: "datum", kotelezo: true, oszlop: 3, ujraKiterit: true },
    { kulcs: "jelleg", cimke: "CsL / BL", tipus: "valaszto", kotelezo: true, oszlop: 3, lehetosegek: lista(listak.latogatas, (v) => (v === "BL" ? "BL – beteglátogatás" : "CsL – családlátogatás")) },
    { kulcs: "csalad", cimke: "A meglátogatott család neve", tipus: "szoveg", kotelezo: true, max: 300, oszlop: 6 },
    { kulcs: "cim", ritka: true, cimke: "A meglátogatott család címe", tipus: "szoveg", max: 300, oszlop: 6, javaslat: true },
    { kulcs: "jelenVolt", ritka: true, cimke: "Jelen volt", tipus: "szoveg", max: 300, oszlop: 6, javaslat: true },
    { kulcs: "jegyzet", ritka: true, cimke: "Jegyzet (olvasott bibliai rész, ének, egyéb)", tipus: "szoveg", max: 500, oszlop: 6 },
  ];

  return (
    <ReszFul
      cim="Családlátogatás – beteglátogatás"
      leiras="A jelentésbe a dátum és a látogatás jellege (CsL / BL) kerül. A név kereshető a nyilvántartásból is, de szabadon is beírható."
      vegpont="csaladlatogatas"
      mezok={mezok}
      oszlopok={[
        { cim: "CsL / BL", cella: (s) => s.jelleg },
        { cim: "A meglátogatott család neve", cella: (s) => s.csalad },
        { cim: "Címe", cella: (s) => s.cim },
        { cim: "Jelen volt", cella: (s) => s.jelenVolt },
        { cim: "Jegyzet", cella: (s) => <>{s.jegyzet}{s.regi && <span className="kv-halvany"> {s.regi}</span>}</> },
      ]}
      nyomtat={() => latogatasNyomtat(gyulekezetNev, p.ev, p.sorok)}
      extraAdat={{ ertek: { szemelyId }, torol: () => { setSzemelyId(null); setKereses(""); setTalalatok([]); } }}
      szerkesztesKor={(s) => setSzemelyId(s.szemelyId)}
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
