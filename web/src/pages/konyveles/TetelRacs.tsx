import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import { DatumMezo } from "../../components/gyors/DatumMezo";
import { Kombo, javaslatLista } from "../../components/gyors/Kombo";
import { ListaValaszto } from "../../components/gyors/ListaValaszto";
import { IconPlus, IconTrash } from "../../components/icons";
import { Uzenet } from "../../components/ui/Modul";
import { szamlaNevRovid, iratValasztek, NYUGTA_TIPUS, nyugtaIratTipus, parsePenz, penz, szamUtana, type Szamla } from "./common";

type Irany = "BEVETEL" | "KIADAS";
interface Sor {
  kulcs: number;
  datum: string;
  iratTipus: string;
  /** Kézzel beírt iratszám; null: a számozás adja. */
  iratszam: string | null;
  tetelKod: string;
  nev: string;
  osszeg: string;
  megjegyzes: string;
  /** A szerver szerint ez már benne van a könyvben (nem mentette még egyszer). */
  duplikat?: string;
  /** A felhasználó szerint mégis külön tétel. */
  megis?: boolean;
}
interface Valasztek {
  ertek: string;
  felirat: string;
  keres?: string;
  csoport?: string;
}
interface Props {
  gyulekezetId: string;
  ev: number;
  szamla: Szamla;
  alapDatum: string;
  kezdoIrany: Irany;
  valasztek: Record<Irany, Valasztek[]>;
  javaslatok: { tagok: string[]; partnerek: { irany: Irany; nev: string | null; tetelKod: string | null }[] } | null;
  /** A nyugtaszámozás következő száma; null, ha nincs beállítva. */
  kovetkezo: string | null;
  mentve: () => void;
  bezar: () => void;
  /** A lábléc fölötti értesítés (pl. nyomtatandó kiadási kísérőív). */
  ertesites?: ReactNode;
}

let sorszamlalo = Date.now();

/** Táblázatos rögzítő (a Kartotéka mintájára): több bevétel és kiadás egyszerre, soronként egy irat. */
export function TetelRacs({ gyulekezetId, ev, szamla, alapDatum, kezdoIrany, valasztek, javaslatok, kovetkezo, mentve, bezar, ertesites }: Props) {
  const bank = szamla.tipus === "BANK";
  const alapTipus = (irany: Irany) => (bank ? "extras" : irany === "BEVETEL" ? NYUGTA_TIPUS : "BF");
  const ujSor = (irany: Irany, elozo?: Sor): Sor => ({
    kulcs: ++sorszamlalo,
    datum: elozo?.datum ?? alapDatum,
    iratTipus: elozo?.iratTipus ?? alapTipus(irany),
    iratszam: null,
    tetelKod: elozo?.tetelKod ?? "",
    nev: "",
    osszeg: "",
    megjegyzes: "",
  });
  // a félbehagyott rögzítés a böngészőlapon megmarad
  const kulcs = `kv-racs:${gyulekezetId}:${ev}:${szamla.id}`;
  const [sorok, setSorok] = useState<Record<Irany, Sor[]>>(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(kulcs) ?? "") as Record<Irany, Sor[]>;
      if (v.BEVETEL?.length && v.KIADAS?.length) return v;
    } catch {
      /* nincs mentett piszkozat */
    }
    return { BEVETEL: [ujSor("BEVETEL")], KIADAS: [ujSor("KIADAS")] };
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(kulcs, JSON.stringify(sorok));
    } catch {
      /* a piszkozat mentése nem létszükséglet */
    }
  }, [kulcs, sorok]);
  const [irany, setIrany] = useState<Irany>(kezdoIrany);
  const [hiba, setHiba] = useState<string | null>(null);
  const [kesz, setKesz] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  const fut = useRef(false);
  // beállított számozás nélkül a legutóbb mentett nyugtaszámtól folytatjuk
  const [folytatas, setFolytatas] = useState("");
  const doboz = useRef<HTMLDivElement>(null);
  const fokuszSor = useRef<number | null>(null);

  useEffect(() => {
    doboz.current?.querySelector<HTMLInputElement>("tbody input")?.focus();
  }, [irany]);
  useEffect(() => {
    if (fokuszSor.current === null) return;
    doboz.current?.querySelector<HTMLInputElement>(`tr[data-sor="${fokuszSor.current}"] [data-nev] input`)?.focus();
    fokuszSor.current = null;
  }, [sorok]);

  const kitoltott = (s: Sor) => s.osszeg.trim() !== "" || s.nev.trim() !== "" || s.megjegyzes.trim() !== "" || !!s.iratszam?.trim();

  /** Soronként a nyugtaszám: a kézzel átírttól onnan folytatódik. `auto`: a szerver számlálója adja ki. */
  const szamok = useMemo(() => {
    const ki = new Map<number, { szam: string; auto: boolean }>();
    let kov = kovetkezo ?? folytatas;
    let kezi = false;
    for (const s of sorok.BEVETEL) {
      if (!nyugtaIratTipus(s.iratTipus)) continue;
      if (s.iratszam !== null) {
        ki.set(s.kulcs, { szam: s.iratszam, auto: false });
        kov = szamUtana(s.iratszam) || kov;
        kezi = true;
      } else {
        ki.set(s.kulcs, { szam: kov, auto: !kezi && !!kovetkezo });
        kov = szamUtana(kov);
      }
    }
    return ki;
  }, [sorok.BEVETEL, kovetkezo, folytatas]);

  const modosit = (k: number, v: Partial<Sor>) => setSorok((o) => ({ ...o, [irany]: o[irany].map((s) => (s.kulcs === k ? { ...s, duplikat: undefined, megis: undefined, ...v } : s)) }));
  const hozzaad = () => {
    const uj = ujSor(irany, sorok[irany].at(-1));
    fokuszSor.current = uj.kulcs;
    setSorok((o) => ({ ...o, [irany]: [...o[irany], uj] }));
  };
  const torol = (k: number) =>
    setSorok((o) => {
      const marad = o[irany].filter((s) => s.kulcs !== k);
      return { ...o, [irany]: marad.length ? marad : [ujSor(irany)] };
    });

  const osszesito = (i: Irany) => {
    const l = sorok[i].filter(kitoltott);
    return { db: l.length, osszeg: l.reduce((o, s) => o + (parsePenz(s.osszeg) || 0), 0) };
  };
  const be = osszesito("BEVETEL");
  const ki = osszesito("KIADAS");

  async function ment() {
    if (fut.current) return;
    setHiba(null);
    setKesz(null);
    const mind = (["BEVETEL", "KIADAS"] as const).flatMap((i) => sorok[i].filter(kitoltott).map((s, n) => ({ i, s, n })));
    if (mind.length === 0) return setHiba("Még nincs mit menteni.");
    // előbb minden sort ellenőrzünk, hogy hibás adattal semmi ne kerüljön be félig
    for (const { i, s } of mind) {
      const hol = `${i === "BEVETEL" ? "Bevételek" : "Kiadások"}, ${sorok[i].indexOf(s) + 1}. sor`;
      const o = parsePenz(s.osszeg);
      const baj = !Number.isFinite(o) ? "az összeg érvénytelen" : !s.tetelKod && o !== 0 ? "válassz költségvetési tételt" : !s.datum.startsWith(`${ev}-`) ? `a dátum a(z) ${ev}. évre essen` : "";
      if (baj) {
        setIrany(i);
        return setHiba(`${hol}: ${baj}.`);
      }
    }
    fut.current = true;
    setMentes(true);
    let db = 0;
    let kihagyott = 0;
    const figyelmeztetesek: string[] = [];
    try {
      for (const { i, s } of mind) {
        const sz = i === "BEVETEL" ? szamok.get(s.kulcs) : undefined;
        const valasz = await api.post<{ figyelmeztetes?: string | null; kihagyva?: boolean; uzenet?: string }>("/api/konyveles/tetelek", {
          gyulekezetId,
          szamlaId: szamla.id,
          datum: s.datum,
          irany: i,
          osszeg: parsePenz(s.osszeg),
          tetelKod: s.tetelKod || null,
          iratszam: sz ? sz.szam : (s.iratszam ?? ""),
          iratTipus: s.iratTipus,
          nev: s.nev,
          megjegyzes: s.megjegyzes,
          ...(sz?.auto ? { nyugtaAuto: true } : {}),
          ...(s.megis ? { megis: true } : {}),
        });
        if (valasz.kihagyva) {
          kihagyott++;
          setSorok((o) => ({ ...o, [i]: o[i].map((x) => (x.kulcs === s.kulcs ? { ...x, duplikat: valasz.uzenet } : x)) }));
          continue;
        }
        if (valasz.figyelmeztetes) figyelmeztetesek.push(valasz.figyelmeztetes);
        db++;
        if (sz) setFolytatas(szamUtana(sz.szam));
        // a mentett sor azonnal kikerül: hiba esetén az újrapróbálás nem rögzíti még egyszer
        setSorok((o) => {
          const marad = o[i].filter((x) => x.kulcs !== s.kulcs);
          return { ...o, [i]: marad.length ? marad : [ujSor(i, s)] };
        });
      }
      setKesz([`${db} tétel elmentve.`, ...(kihagyott ? [`${kihagyott} sor már benne volt a könyvben, azt nem írtam be újra (a táblázatban maradt).`] : []), ...figyelmeztetesek].join(" "));
    } catch (e) {
      setHiba(`${db} tétel elmentve, a többi a táblázatban maradt. ${e instanceof Error ? e.message : "A mentés nem sikerült"}`);
    } finally {
      fut.current = false;
      setMentes(false);
      if (db) mentve();
      // a mentett sorral a fókusz is eltűnik: vissza a táblázatba, hogy a billentyűk (Enter, Esc) tovább működjenek
      setTimeout(() => doboz.current?.querySelector<HTMLInputElement>("tbody [data-nev] input")?.focus(), 0);
    }
  }

  const tipusok = iratValasztek(bank);
  const lista = sorok[irany];

  return (
    <div className="kv-racs-hatter">
      <div
        ref={doboz}
        className={`kv-racs-ablak kv-racs-ablak--${irany === "BEVETEL" ? "bev" : "kia"}`}
        role="dialog"
        aria-modal="true"
        aria-label="Tételek rögzítése"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void ment();
          } else if (e.key === "Enter" && !e.defaultPrevented && e.target instanceof HTMLInputElement) {
            e.preventDefault();
            hozzaad();
          } else if (e.key === "Escape" && !e.defaultPrevented) bezar();
        }}
      >
        <header className="kv-racs-fej">
          <h2>Tételek rögzítése – {szamla.kod === "K" ? "Kassza" : `${szamla.kod} – ${szamlaNevRovid(szamla.nev)}`}</h2>
          <div className="kv-racs-valto">
            {(["BEVETEL", "KIADAS"] as const).map((i) => (
              <button key={i} type="button" aria-pressed={irany === i} className={`kv-racs-ful kv-racs-ful--${i === "BEVETEL" ? "bev" : "kia"}`} onClick={() => setIrany(i)}>
                {i === "BEVETEL" ? "Bevétel" : "Kiadás"} ({(i === "BEVETEL" ? be : ki).db})
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={hozzaad}>
            <IconPlus style={{ width: 16, height: 16 }} /> Új sor
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={bezar}>Bezárás</button>
        </header>

        <div className="kv-racs-torzs">
          <table className="kv-racs-tabla">
            <thead>
              <tr>
                <th>#</th>
                <th>Dátum</th>
                <th>Irattípus</th>
                <th>Irat sz.</th>
                <th>Költségvetési tétel</th>
                <th>{irany === "BEVETEL" ? "Befizető" : "Kedvezményezett"}</th>
                <th className="r">Összeg (lej)</th>
                <th>Megjegyzés</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.map((s, n) => {
                const szam = irany === "BEVETEL" ? szamok.get(s.kulcs) : undefined;
                return (
                  <Fragment key={s.kulcs}>
                  <tr data-sor={s.kulcs}>
                    <td className="kv-halvany">{n + 1}</td>
                    <td data-c="Dátum">
                      <DatumMezo value={s.datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(datum) => modosit(s.kulcs, { datum })} cimke="Dátum" />
                    </td>
                    <td data-c="Irattípus">
                      <select aria-label="Irattípus" value={s.iratTipus} onChange={(e) => modosit(s.kulcs, { iratTipus: e.target.value, iratszam: null })}>
                        {tipusok.map((t) => (
                          <option key={t.ertek} value={t.ertek}>{t.nev}</option>
                        ))}
                      </select>
                    </td>
                    <td data-c="Irat sz.">
                      <input aria-label="Irat száma" autoComplete="off" value={szam ? szam.szam : (s.iratszam ?? "")} onChange={(e) => modosit(s.kulcs, { iratszam: e.target.value })} />
                    </td>
                    <td data-c="Tétel">
                      <ListaValaszto value={s.tetelKod} onChange={(tetelKod) => modosit(s.kulcs, { tetelKod })} valasztek={valasztek[irany]} cimke="Költségvetési tétel" placeholder="szám vagy név" />
                    </td>
                    <td data-c="Név" data-nev>
                      <Kombo
                        aria-label={irany === "BEVETEL" ? "Befizető" : "Kedvezményezett"}
                        value={s.nev}
                        onChange={(nev) => modosit(s.kulcs, { nev })}
                        javaslatok={javaslatLista((javaslatok?.partnerek ?? []).filter((x) => x.irany === irany).map((x) => ({ ertek: x.nev ?? "" })), javaslatok?.tagok)}
                      />
                    </td>
                    <td data-c="Összeg">
                      <input aria-label="Összeg" autoComplete="off" inputMode="decimal" className="kv-racs-osszeg" value={s.osszeg} onChange={(e) => modosit(s.kulcs, { osszeg: e.target.value })} placeholder="0,00" />
                    </td>
                    <td data-c="Megjegyzés">
                      <input aria-label="Megjegyzés" autoComplete="off" value={s.megjegyzes} onChange={(e) => modosit(s.kulcs, { megjegyzes: e.target.value })} />
                    </td>
                    <td>
                      <button type="button" className="btn-icon" tabIndex={-1} title="Sor törlése" aria-label="Sor törlése" onClick={() => torol(s.kulcs)}>
                        <IconTrash style={{ width: 16, height: 16 }} />
                      </button>
                    </td>
                  </tr>
                  {s.duplikat && (
                    <tr className="kv-racs-duplikat">
                      <td />
                      <td colSpan={8}>
                        {s.duplikat}{" "}
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => torol(s.kulcs)}>Törlöm a sort</button>{" "}
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => modosit(s.kulcs, { megis: true })}>Ez külön tétel</button>
                      </td>
                    </tr>
                  )}
                  {s.megis && (
                    <tr className="kv-racs-duplikat">
                      <td />
                      <td colSpan={8}>Külön tételként mentődik: nyomd meg a Mentés gombot.</td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        <footer className="kv-racs-lab">
          {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
          {kesz && <Uzenet tone="ok">{kesz}</Uzenet>}
          {ertesites}
          {sorok.BEVETEL.some((s) => s.tetelKod === "101.01" && kitoltott(s)) && (
            <Uzenet tone="figyelem">A járulékot a személynél érdemes beírni: a tartozása is rendeződik, és magától könyvelődik.</Uzenet>
          )}
          <div className="kv-racs-lab-sor">
            <span className="kv-halvany">Enter: új sor · Tab: következő mező · Ctrl/⌘ + Enter: mentés · Esc: bezárás (a beírt sorok megmaradnak)</span>
            <span>
              Bevétel: <strong className="kv-bev">{penz(be.osszeg)}</strong> · Kiadás: <strong className="kv-kia">{penz(ki.osszeg)}</strong> lej
            </span>
            <button type="button" className="btn" onClick={() => void ment()} disabled={mentes || be.db + ki.db === 0}>
              {mentes ? "Mentés…" : `Mentés – ${be.db} bevétel + ${ki.db} kiadás`}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
