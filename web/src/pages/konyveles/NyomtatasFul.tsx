import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { Osszecsukhato, Uzenet } from "../../components/ui/Modul";
import { IconInfo, IconPrinter } from "../../components/icons";
import { szamlaNevRovid, HONAPOK, datumHu, penz, tetelCsoportok, useFejlec, type EvAdat, type Tabla } from "./common";
import { csoportNaploNyomtat, extrasDeCont, foKonyv, kasszakonyvNap, kiadasosNapok, kiseroivNap, szamlaNaplo, type CsoportSor } from "./nyomtatvanyok";
import { maiNap } from "../../lib/datum";
import { NYOMTATASI_REND, kiseroivJelek, rendSorok, type Fajta, type Teendo } from "./nyomtatasiRend";
import { megjelol, szamlaRovid, teendok, useNyomtatasAllapot, useNyomtatasMuvelet } from "./useNyomtatas";
import { IdoszakSor, Visszajelzes } from "./NyomtatasEmlekezteto";
import "./nyomtatas.css";

/** Egy nyomtatvány sora: név, egy rövid mondat, jobbra a mezők és a gomb. */
function Tetel({ fajta, children }: { fajta: Fajta; children?: ReactNode }) {
  const r = NYOMTATASI_REND[fajta];
  return (
    <div className="nyomt-tetel" title={`Forrás: ${r.forras}`}>
      <div className="nyomt-tetel-fej">
        <strong>{r.cim}</strong>
        <span>{r.leiras}</span>
      </div>
      {children && <div className="nyomt-mezok">{children}</div>}
    </div>
  );
}

function Szakasz({ cim, fej, children }: { cim: string; fej?: ReactNode; children: ReactNode }) {
  return (
    <section className="card nyomt-szakasz">
      <div className="nyomt-mezok" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2>{cim}</h2>
        {fej}
      </div>
      {children}
    </section>
  );
}

function Gomb({ onClick, disabled, felirat = "Nyomtatás" }: { onClick: () => void; disabled?: boolean; felirat?: string }) {
  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={onClick} disabled={disabled}>
      <IconPrinter aria-hidden="true" style={{ width: 16, height: 16 }} /> {felirat}
    </button>
  );
}

const LATHATO_NAP = 6;

/** Nyomtatási központ a nyomtatási rend szerint: mi vár még nyomtatásra, és bármi újra kinyomtatható. */
export function NyomtatasFul({ gyulekezetId, gyulekezetNev, ev, adat, tabla }: { gyulekezetId: string; gyulekezetNev: string; ev: number; adat: EvAdat; tabla: Tabla }) {
  const fejlec = useFejlec(gyulekezetId);
  const allapot = useNyomtatasAllapot(gyulekezetId, ev);
  const muvelet = useNyomtatasMuvelet(gyulekezetId);
  const kassza = adat.szamlak.find((s) => s.tipus === "KASSZA");
  const bankok = adat.szamlak.filter((s) => s.tipus === "BANK");
  const ma = maiNap();
  const idei = ma.startsWith(String(ev));

  // alapértelmezett hónap: az utoljára lezárult
  const [honap, setHonap] = useState(() => (idei ? Math.max(1, Number(ma.slice(5, 7)) - 1) : ev < Number(ma.slice(0, 4)) ? 12 : 1));
  const [nap, setNap] = useState(idei ? ma : `${ev}-01-01`);
  const [naploSzamla, setNaploSzamla] = useState(kassza?.id ?? adat.szamlak[0]?.id ?? "");
  const [naploHonap, setNaploHonap] = useState("ev");
  const [bank, setBank] = useState(bankok[0]?.id ?? "");
  const [szuro, setSzuro] = useState("");
  const [csTetel, setCsTetel] = useState("");
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [kiserSzamla, setKiserSzamla] = useState(kassza?.id ?? adat.szamlak[0]?.id ?? "");
  const kiserNapok = kiadasosNapok(adat.tetelek, kiserSzamla);
  const [kiserNap, setKiserNap] = useState("");
  // a kísérőívhez csak olyan nap választható, amelyen a számlán van kiadás
  useEffect(() => {
    setKiserNap((n) => (kiserNapok.includes(n) ? n : (kiserNapok[kiserNapok.length - 1] ?? "")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kiserSzamla, adat.tetelek]);
  const [extraSzamla, setExtraSzamla] = useState(bankok[0]?.id ?? "");
  const [extraTol, setExtraTol] = useState(`${ev}-01-01`);
  const [extraIg, setExtraIg] = useState(`${ev}-12-31`);
  const [extraIrany, setExtraIrany] = useState<"BEVETEL" | "KIADAS" | "MIND">("KIADAS");
  const [forrasNyitva, setForrasNyitva] = useState(false);

  const varo = useMemo(() => (allapot?.szerkeszthet ? teendok(adat, allapot) : null), [adat, allapot]);
  const napok = varo ? [...varo.kiseroivek].reverse() : [];
  const nyomtat = (t: Teendo) => void muvelet.nyomtat(t, { gyulekezetId, gyulekezetNev, fejlec, adat, tabla });
  /** A kézzel (újra) kinyomtatott lap is lekerül a várakozók listájáról. */
  const kesz = (szuk: (t: Teendo) => boolean) => {
    const jelek = varo?.idoszakok.flatMap((i) => i.teendok).filter(szuk).flatMap((t) => t.jelek) ?? [];
    if (jelek.length) void megjelol(gyulekezetId, jelek);
  };
  const szamlaFelirat = (id: string, nev: string) => (szamlaRovid(adat.szamlak, id) === "Kassza" ? "Kassza" : `${szamlaRovid(adat.szamlak, id)} – ${szamlaNevRovid(nev)}`);
  const idoszakSorok = (havi: boolean) =>
    varo?.idoszakok
      .filter((i) => (i.honap !== null) === havi)
      .map((i) => <IdoszakSor key={`${i.ev}-${i.honap}`} idoszak={i} szamlak={adat.szamlak} nyomtat={nyomtat} elrejt={muvelet.elrejt} />);
  const haviVar = idoszakSorok(true);
  const eviVar = idoszakSorok(false);

  return (
    <div className="stack">
      <Szakasz cim="Minden kifizetéshez">
        {napok.length > 0 && (
          <div className="nyomt-var">
            {napok.slice(0, LATHATO_NAP).map((t) => (
              <div className="nyomt-sor" key={`${t.nap}${t.szamlaId}`}>
                <span>
                  <strong>{datumHu(t.nap!)}</strong> · {szamlaRovid(adat.szamlak, t.szamlaId)} · {t.db} kiadás · {penz(t.osszeg)} lej{t.modosult ? " (módosult)" : ""}
                </span>
                <button type="button" className="btn btn-sm" onClick={() => nyomtat(t)}>
                  <IconPrinter aria-hidden="true" style={{ width: 16, height: 16 }} /> Nyomtatás
                </button>
              </div>
            ))}
            <div className="nyomt-sor">
              {napok.length > LATHATO_NAP && <span className="kv-halvany">még {napok.length - LATHATO_NAP} nap vár</span>}
              <button type="button" className="nyomt-link" onClick={() => muvelet.elrejt(`${napok.length} nap kísérőíve`, napok.flatMap((t) => t.jelek))}>
                mind elrejtése
              </button>
            </div>
          </div>
        )}
        <Tetel fajta="kiseroiv">
          <select aria-label="Számla" value={kiserSzamla} onChange={(e) => setKiserSzamla(e.target.value)}>
            {adat.szamlak.map((s) => (
              <option key={s.id} value={s.id}>{szamlaFelirat(s.id, s.nev)}</option>
            ))}
          </select>
          <select aria-label="Nap" value={kiserNap} onChange={(e) => setKiserNap(e.target.value)} disabled={kiserNapok.length === 0}>
            {kiserNapok.length === 0 && <option value="">Nincs kiadás</option>}
            {kiserNapok.map((n) => (
              <option key={n} value={n}>{datumHu(n)}</option>
            ))}
          </select>
          <Gomb
            disabled={!kiserNap}
            onClick={() => {
              const szamla = adat.szamlak.find((x) => x.id === kiserSzamla);
              if (!szamla || !kiseroivNap({ gyulekezetNev, fejlec, szamla, nap: kiserNap, tetelek: adat.tetelek, szamlak: adat.szamlak, tabla })) return;
              if (allapot?.szerkeszthet) void megjelol(gyulekezetId, kiseroivJelek(adat.tetelek, szamla.id, kiserNap));
            }}
          />
        </Tetel>
      </Szakasz>

      <Szakasz
        cim="Hónap végén"
        fej={
          <select aria-label="Hónap" value={honap} onChange={(e) => setHonap(Number(e.target.value))} style={{ maxWidth: 200 }}>
            {HONAPOK.map((h, i) => (
              <option key={h} value={i + 1}>{ev}. {h}</option>
            ))}
          </select>
        }
      >
        {!!haviVar?.length && <div className="nyomt-var">{haviVar}</div>}
        <Tetel fajta="kasszakonyv">
          <Gomb
            disabled={!kassza}
            onClick={() => {
              if (!kassza) return;
              szamlaNaplo(gyulekezetNev, kassza, adat.tetelek, adat.szamlak, tabla, ev, honap);
              kesz((t) => t.fajta === "kasszakonyv" && t.honap === honap && t.szamlaId === kassza.id);
            }}
          />
        </Tetel>
        <Tetel fajta="bankkivonat" />
        <Tetel fajta="fokonyv">
          <Gomb
            onClick={() => {
              foKonyv(gyulekezetNev, adat.szamlak, adat.tetelek, tabla, ev, honap);
              kesz((t) => t.fajta === "fokonyv" && t.honap === honap);
            }}
          />
        </Tetel>
      </Szakasz>

      <Szakasz cim="Év végén">
        {!!eviVar?.length && <div className="nyomt-var">{eviVar}</div>}
        <Tetel fajta="banknaplo">
          <select aria-label="Bankszámla" value={bank} onChange={(e) => setBank(e.target.value)} disabled={bankok.length === 0}>
            {bankok.length === 0 && <option value="">Nincs bankszámla</option>}
            {bankok.map((s) => (
              <option key={s.id} value={s.id}>{szamlaFelirat(s.id, s.nev)}</option>
            ))}
          </select>
          <Gomb
            disabled={!bank}
            onClick={() => {
              const szamla = bankok.find((x) => x.id === bank);
              if (!szamla) return;
              szamlaNaplo(gyulekezetNev, szamla, adat.tetelek, adat.szamlak, tabla, ev, null);
              kesz((t) => t.fajta === "banknaplo" && t.szamlaId === szamla.id);
            }}
          />
        </Tetel>
        <Tetel fajta="csoportnaplo">
          <select aria-label="Költségvetési tétel" value={csTetel} onChange={(e) => setCsTetel(e.target.value)}>
            <option value="">Bármelyik tétel</option>
            {(["BEVETEL", "KIADAS"] as const).flatMap((irany) =>
              tetelCsoportok(tabla, irany).map((cs) => (
                <optgroup key={`${irany}${cs.cim}`} label={cs.cim}>
                  {cs.tetelek.map((t) => (
                    <option key={t.kod} value={t.kod}>{t.kod} – {t.hu}</option>
                  ))}
                </optgroup>
              )),
            )}
          </select>
          <input
            aria-label="Szöveges szűrő"
            value={szuro}
            onChange={(e) => setSzuro(e.target.value)}
            placeholder="szűrő: villany*"
            title="A név, a megjegyzés és a román magyarázat között keres (? = egy betű, * = bármennyi)"
          />
          <Gomb
            onClick={async () => {
              setUzenet(null);
              try {
                const r = await api.get<{ sorok: CsoportSor[] }>(`/api/konyveles/csoportnaplo?gyulekezetId=${gyulekezetId}&ev=${ev}&tetel=${encodeURIComponent(csTetel)}&szuro=${encodeURIComponent(szuro)}`);
                csoportNaploNyomtat({ gyulekezetNev, ev, tetel: csTetel, szuro, sorok: r.sorok, tabla });
                if (!szuro.trim()) kesz((t) => t.fajta === "csoportnaplo" && t.tetelKod === csTetel);
              } catch (e) {
                setUzenet(e instanceof Error ? e.message : "Nem sikerült összeállítani a csoportnaplót");
              }
            }}
          />
        </Tetel>
        <Tetel fajta="szamadas">
          <Link className="btn btn-secondary btn-sm" to={`/konyveles?ful=szamadas&ev=${ev}`}>Számadás</Link>
        </Tetel>
        <Tetel fajta="koltsegvetes">
          <Link className="btn btn-secondary btn-sm" to={`/konyveles?ful=koltsegvetes&ev=${ev}`}>Költségvetés</Link>
        </Tetel>
        <Tetel fajta="leltar">
          <Link className="btn btn-secondary btn-sm" to="/leltar">Leltár</Link>
        </Tetel>
        <Tetel fajta="anyagraktar">
          <Link className="btn btn-secondary btn-sm" to="/raktar?ful=nyomtatas">Raktár</Link>
        </Tetel>
        <Tetel fajta="bizottsag" />
        <Link className="nyomt-link" to={`/teendok?nezet=evzaras&ev=${ev}`}>Évzárási teendőlista {ev}</Link>
      </Szakasz>

      <Szakasz cim="Szükség szerint">
        <Tetel fajta="reszszamadas">
          <Link className="btn btn-secondary btn-sm" to={`/konyveles?ful=szamadas&ev=${ev}`}>Számadás</Link>
        </Tetel>
        <Tetel fajta="egyezteto">
          <select aria-label="Bankszámla" value={extraSzamla} onChange={(e) => setExtraSzamla(e.target.value)} disabled={bankok.length === 0}>
            {bankok.length === 0 && <option value="">Nincs bankszámla</option>}
            {bankok.map((s) => (
              <option key={s.id} value={s.id}>{szamlaFelirat(s.id, s.nev)}</option>
            ))}
          </select>
          <input type="date" aria-label="Kezdete" value={extraTol} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => e.target.value && setExtraTol(e.target.value)} />
          <input type="date" aria-label="Vége" value={extraIg} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => e.target.value && setExtraIg(e.target.value)} />
          <select aria-label="Irány" value={extraIrany} onChange={(e) => setExtraIrany(e.target.value as "BEVETEL" | "KIADAS" | "MIND")}>
            <option value="KIADAS">Kiadások</option>
            <option value="BEVETEL">Bevételek</option>
            <option value="MIND">Mind</option>
          </select>
          <Gomb
            disabled={!extraSzamla || extraTol > extraIg}
            onClick={() => {
              const szamla = bankok.find((x) => x.id === extraSzamla);
              if (szamla) extrasDeCont({ gyulekezetNev, fejlec, szamla, szamlak: adat.szamlak, tabla, tetelek: adat.tetelek, tol: extraTol, ig: extraIg, irany: extraIrany });
            }}
          />
        </Tetel>
        <div className="nyomt-tetel">
          <div className="nyomt-tetel-fej">
            <strong>Kassza- vagy banknapló</strong>
            <span>Tetszőleges hónapra vagy az egész évre.</span>
          </div>
          <div className="nyomt-mezok">
            <select aria-label="Számla" value={naploSzamla} onChange={(e) => setNaploSzamla(e.target.value)}>
              {adat.szamlak.map((s) => (
                <option key={s.id} value={s.id}>{szamlaFelirat(s.id, s.nev)}</option>
              ))}
            </select>
            <select aria-label="Időszak" value={naploHonap} onChange={(e) => setNaploHonap(e.target.value)}>
              <option value="ev">Egész év</option>
              {HONAPOK.map((h, i) => (
                <option key={h} value={i + 1}>{h}</option>
              ))}
            </select>
            <Gomb
              disabled={!naploSzamla}
              onClick={() => {
                const szamla = adat.szamlak.find((x) => x.id === naploSzamla);
                if (szamla) szamlaNaplo(gyulekezetNev, szamla, adat.tetelek, adat.szamlak, tabla, ev, naploHonap === "ev" ? null : Number(naploHonap));
              }}
            />
          </div>
        </div>
        <Tetel fajta="kasszalap">
          <input type="date" aria-label="Nap" value={nap} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => setNap(e.target.value)} />
          <Gomb disabled={!kassza} onClick={() => kassza && kasszakonyvNap(gyulekezetNev, kassza, adat.tetelek, adat.szamlak, tabla, nap)} />
        </Tetel>
        <div className="nyomt-tetel">
          <div className="nyomt-tetel-fej">
            <strong>Utalvány, elszámolás</strong>
          </div>
          <div className="nyomt-mezok">
            <Link className="btn btn-secondary btn-sm" to={`/konyveles?ful=utalvany&ev=${ev}`}>Utalvány</Link>
            <Link className="btn btn-secondary btn-sm" to={`/konyveles?ful=elszamolas&ev=${ev}`}>Elszámolás</Link>
          </div>
        </div>
      </Szakasz>

      <Osszecsukhato cim="Források · pénzügyi vizsgálat" ikon={IconInfo} nyitva={forrasNyitva} valt={() => setForrasNyitva(!forrasNyitva)}>
        <div className="stack">
          <ul style={{ margin: "0 0 0 18px" }}>
            {(["kifizetes", "honap", "ev", "szukseg"] as const).flatMap(rendSorok).map((r) => (
              <li key={r.fajta}>
                {r.cim}{r.hatarido ? ` (${r.hatarido})` : ""}: <span className="kv-halvany">{r.forras}</span>
              </li>
            ))}
          </ul>
          <div>
            <strong>Pénzügyi vizsgálatkor bemutatandó iratok (pénzügyvitel)</strong>
            <ul style={{ margin: "4px 0 0 18px" }}>
              <li>Előző ellenőrzés jegyzőkönyve, jelentés a meghagyások teljesítéséről.</li>
              <li>Költségvetés, kiegészítés, számadás: presbiteri határozat, iktatószám, esperes és számvevő aláírása.</li>
              <li>Gazdasági bizottság féléves jegyzőkönyvei.</li>
              <li>Havi kasszakönyv, kísérőívek, bevételi iratok; segélyezésnél presbiteri határozat.</li>
              <li>Nyugta- és számlatömbök, anyagraktárkönyveik (csak az EREK iratterjesztőjétől vett nyugta használható).</li>
              <li>Banki iratgyűjtő számlánként (banknapló, kivonatok), Registru jurnal, csoportnaplók.</li>
              <li>Gépkocsiköltséghez használati szerződés vagy kiszállási lap; pályázatok, hitelek, egyesületek beszámolói.</li>
              <li>Leltárkönyv, leltárív, selejtezési jegyzőkönyv, leltárjelentés, leltárregiszter, telekkönyvek, bérleti szerződések.</li>
            </ul>
          </div>
        </div>
      </Osszecsukhato>

      {/* alul, rögzítve: nem tolja el a lapot, és mindig látszik */}
      <div className="nyomt-also">
        {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
        <Visszajelzes muvelet={muvelet} />
      </div>
    </div>
  );
}
