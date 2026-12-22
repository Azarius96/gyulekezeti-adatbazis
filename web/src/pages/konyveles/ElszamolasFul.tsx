import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, lej, szamBol } from "../../lib/gyulEv";
import { IkonGomb, KisStat, Pill, SzakaszCim, SzakaszFej, TablaKartya, UresSor, UrlapFej, UrlapLab, Uzenet } from "../../components/ui/Modul";
import { PageLoader } from "../../components/Loading";
import { IconInbox, IconPencil, IconPrinter, IconTrash, IconX } from "../../components/icons";
import { elszamolasNyomtat, type ElszamolasAdat, type ElszamolasTetelAdat } from "./elszamolasNyomtatvany";

interface Adat {
  ev: number;
  evek: number[];
  elszamolasok: ElszamolasAdat[];
  kovetkezo: number;
}

const MA = () => new Date().toISOString().slice(0, 10);
const alapDatum = (ev: number) => (MA().startsWith(String(ev)) ? MA() : `${ev}-01-01`);
const IRAT_FAJTAK = ["Fact", "Chit", "Bon fiscal", "Számla", "Nyugta", "Egyéb"];

interface FejUrlap { id: string | null; datum: string; nev: string; jelleg: string; elolegOsszeg: string }
interface TetelUrlap { id: string | null; iratSzam: string; irat: string; iratDatum: string; kiallito: string; magyarazat: string; osszeg: string }

const uresFej = (ev: number): FejUrlap => ({ id: null, datum: alapDatum(ev), nev: "", jelleg: "", elolegOsszeg: "" });
const uresTetel = (): TetelUrlap => ({ id: null, iratSzam: "", irat: "Fact", iratDatum: "", kiallito: "", magyarazat: "", osszeg: "" });

/**
 * Elszámolás (Decont de cheltuieli): a kapott előleg és az elszámolt iratok (irat száma, fajtája, kelte, kiállítója, magyarázat,
 * összeg); a különbözet (kifizetni / visszafizetni) automatikus, a nyomtatvány a hivatalos lap mása (20 sor/lap, több lapon is).
 */
export function ElszamolasFul({ gyulekezetId, gyulekezetNev, ev, szerkeszthet }: { gyulekezetId: string; gyulekezetNev: string; ev: number; szerkeszthet: boolean }) {
  const [tarolt, setTarolt] = useState<{ kulcs: string; adat: Adat } | null>(null);
  const kulcs = `${gyulekezetId}|${ev}`;
  const adat = tarolt && tarolt.kulcs === kulcs ? tarolt.adat : null;
  const [betoltHiba, setBetoltHiba] = useState<string | null>(null);
  const [frissites, setFrissites] = useState(0);
  const betolt = useCallback(() => setFrissites((n) => n + 1), []);
  const [nyitott, setNyitott] = useState<string | null>(null);
  const [fej, setFej] = useState<FejUrlap>(() => uresFej(ev));
  const [tetel, setTetel] = useState<TetelUrlap>(uresTetel);
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [tetelUzenet, setTetelUzenet] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);

  useEffect(() => {
    let aktiv = true;
    setBetoltHiba(null);
    api
      .get<Adat>(`/api/elszamolas?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((a) => aktiv && setTarolt({ kulcs, adat: a }))
      .catch((e) => aktiv && setBetoltHiba(hibaSzoveg(e)));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, frissites, kulcs]);
  useEffect(() => {
    setNyitott(null);
    setFej(uresFej(ev));
    setTetel(uresTetel());
  }, [gyulekezetId, ev]);

  const lista = adat?.elszamolasok ?? [];
  const e = nyitott ? lista.find((x) => x.id === nyitott) : undefined;

  async function fejMent(ev2: React.FormEvent) {
    ev2.preventDefault();
    setUzenet(null);
    const elolegOsszeg = fej.elolegOsszeg.trim() === "" ? 0 : szamBol(fej.elolegOsszeg);
    if (elolegOsszeg === null || elolegOsszeg < 0) return setUzenet("A kapott előleg nemnegatív szám legyen");
    if (!fej.nev.trim()) return setUzenet("A név kitöltése kötelező");
    setMentes(true);
    try {
      const kozos = { datum: fej.datum, nev: fej.nev, jelleg: fej.jelleg, elolegOsszeg };
      if (fej.id) {
        await api.patch(`/api/elszamolas/${fej.id}`, kozos);
      } else {
        const r = await api.post<{ elszamolas: ElszamolasAdat }>("/api/elszamolas", { gyulekezetId, ...kozos });
        setNyitott(r.elszamolas.id);
      }
      setFej(uresFej(ev));
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function fejSzerkeszt(x: ElszamolasAdat) {
    setUzenet(null);
    setFej({ id: x.id, datum: x.datum, nev: x.nev, jelleg: x.jelleg ?? "", elolegOsszeg: x.elolegOsszeg ? String(x.elolegOsszeg).replace(".", ",") : "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function tetelMent(ev2: React.FormEvent) {
    ev2.preventDefault();
    if (!e) return;
    setTetelUzenet(null);
    const osszeg = szamBol(tetel.osszeg);
    if (osszeg === null || osszeg <= 0) return setTetelUzenet("Az összeg legyen nullánál nagyobb szám");
    setMentes(true);
    try {
      const kozos = { iratSzam: tetel.iratSzam, irat: tetel.irat, iratDatum: tetel.iratDatum, kiallito: tetel.kiallito, magyarazat: tetel.magyarazat, osszeg };
      if (tetel.id) await api.patch(`/api/elszamolas/tetelek/${tetel.id}`, kozos);
      else await api.post(`/api/elszamolas/${e.id}/tetelek`, kozos);
      // a következő irat gyakran ugyanattól a kiállítótól való: az irat fajtája és a kiállító marad
      setTetel({ ...uresTetel(), irat: tetel.irat, kiallito: tetel.id ? "" : tetel.kiallito });
      betolt();
    } catch (err) {
      setTetelUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function tetelSzerkeszt(t: ElszamolasTetelAdat) {
    setTetelUzenet(null);
    setTetel({ id: t.id, iratSzam: t.iratSzam ?? "", irat: t.irat ?? "", iratDatum: t.iratDatum ?? "", kiallito: t.kiallito ?? "", magyarazat: t.magyarazat ?? "", osszeg: String(t.osszeg).replace(".", ",") });
  }

  async function tetelTorol(t: ElszamolasTetelAdat) {
    if (!window.confirm(`Törlöd a(z) ${t.sor}. sort (${t.magyarazat ?? ""} – ${lej(t.osszeg)} lej)? A törlés az audit naplóban megmarad.`)) return;
    try {
      await api.delete(`/api/elszamolas/tetelek/${t.id}`);
      if (tetel.id === t.id) setTetel(uresTetel());
      betolt();
    } catch (err) {
      setTetelUzenet(hibaSzoveg(err));
    }
  }

  async function sztornozas(x: ElszamolasAdat) {
    const ok = window.prompt(`A(z) ${x.sorszam}/${x.ev} elszámolás nem törölhető (a sorszám megmarad), de sztornózható.\n\nMiért sztornózod?`);
    if (ok === null) return;
    try {
      await api.post(`/api/elszamolas/${x.id}/sztorno`, { ok });
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }
  async function visszaallitas(x: ElszamolasAdat) {
    try {
      await api.post(`/api/elszamolas/${x.id}/sztorno-vissza`);
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  return (
    <div className="stack">
      <SzakaszFej
        cim={`Elszámolások ${ev}`}
        leiras="Egy elszámolás = egy személy (név) kapott előlege és az általa bemutatott iratok. A különbözetet a rendszer számolja (kifizetni, ha a költség több az előlegnél; különben visszafizetni). A kifelejtett irat utólag, a dátumától függetlenül pótolható; az elszámolás nem törölhető, csak sztornózható."
      >
        <KisStat cim="Következő sorszám" ertek={`${adat?.kovetkezo ?? 1}/${ev}`} nagy />
      </SzakaszFej>
      {betoltHiba && <Uzenet tone="hiba">{betoltHiba}</Uzenet>}
      {!adat && !betoltHiba && <PageLoader compact />}

      {szerkeszthet && (
        <form className={`card stack kv-urlap${fej.id ? " kv-urlap--szerk" : ""}`} onSubmit={fejMent}>
          <UrlapFej cim={fej.id ? "Elszámolás adatainak módosítása" : <>Új elszámolás<small> – sorszám: {adat?.kovetkezo ?? 1}</small></>} szerkeszt={!!fej.id} />
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Dátum</label>
              <input type="date" value={fej.datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(x) => setFej({ ...fej, datum: x.target.value })} required />
            </div>
            <div className="field kv-s3">
              <label>Név *</label>
              <input value={fej.nev} onChange={(x) => setFej({ ...fej, nev: x.target.value })} required />
            </div>
            <div className="field kv-s4">
              <label>Elszámolás jellege</label>
              <input value={fej.jelleg} onChange={(x) => setFej({ ...fej, jelleg: x.target.value })} placeholder="pl. karbantartási kiadások" />
            </div>
            <div className="field kv-s2">
              <label>Kapott előleg (lej)</label>
              <input value={fej.elolegOsszeg} onChange={(x) => setFej({ ...fej, elolegOsszeg: x.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" style={{ textAlign: "right" }} />
            </div>
          </div>
          {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes}>{fej.id ? "Módosítás mentése" : "Elszámolás létrehozása"}</button>
            {fej.id && <button type="button" className="btn btn-secondary" onClick={() => setFej(uresFej(ev))}>Mégse</button>}
          </UrlapLab>
        </form>
      )}

      <TablaKartya szoveg="Elszámolások">
        <table className="kv-tabla">
          <thead>
            <tr><th>Sz.</th><th>Dátum</th><th>Név</th><th>Jelleg</th><th className="r">Előleg</th><th className="r">Összköltség</th><th className="r">Különbözet</th><th /></tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <UresSor colSpan={8} ikon={IconInbox} cim={`Még nincs elszámolás a(z) ${ev}. évben`} leiras={szerkeszthet ? "Hozz létre egyet a fenti űrlappal, majd add hozzá az elszámolt iratokat." : undefined} />
            )}
            {lista.map((x) => (
              <tr key={x.id} className={`${x.sztorno ? "ik-sztorno" : ""} ${nyitott === x.id ? "kv-kijelolt" : ""}`}>
                <td style={{ fontWeight: 600 }}>{x.sorszam}/{x.ev}</td>
                <td style={{ whiteSpace: "nowrap" }}>{datumRo(x.datum)}</td>
                <td className="kv-tartalom">{x.nev}{x.sztorno && <div><Pill tone="veszely">Sztornó</Pill> <strong>{x.sztornoOk}</strong></div>}</td>
                <td className="kv-tartalom">{x.jelleg}</td>
                <td className="r">{lej(x.elolegOsszeg)}</td>
                <td className="r">{lej(x.osszkoltseg)}</td>
                <td className="r">
                  {lej(x.kulonbozet)}
                  <div><Pill tone={x.irany === "KIFIZETNI" ? "figyelem" : "info"}>{x.irany === "KIFIZETNI" ? "kifizetni" : "visszafizetni"}</Pill></div>
                </td>
                <td>
                  <div className="kv-muveletek">
                    <button className="btn btn-secondary btn-sm" onClick={() => { setTetel(uresTetel()); setTetelUzenet(null); setNyitott(nyitott === x.id ? null : x.id); }}>{nyitott === x.id ? "Bezár" : `Tételek (${x.tetelek.length})`}</button>
                    <IkonGomb ikon={IconPrinter} cim="Nyomtatás" onClick={() => elszamolasNyomtat(gyulekezetNev, x)} />
                    {szerkeszthet && !x.sztorno && (
                      <>
                        <IkonGomb ikon={IconPencil} cim="Szerkesztés" onClick={() => fejSzerkeszt(x)} />
                        <IkonGomb ikon={IconX} cim="Sztornó (törlés helyett: a sorszám megmarad)" onClick={() => sztornozas(x)} veszely />
                      </>
                    )}
                    {szerkeszthet && x.sztorno && <button className="btn btn-secondary btn-sm" onClick={() => visszaallitas(x)}>Visszaállítás</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablaKartya>

      {e && (
        <div className="card stack">
          <div className="kv-fej" style={{ padding: 0, border: 0, boxShadow: "none", background: "none" }}>
            <div className="kv-fej-szoveg">
              <strong className="kv-fej-cim">{e.sorszam}/{e.ev} – {e.nev}</strong>
              <div className="kv-fej-leiras">{e.jelleg ? `${e.jelleg} · ` : ""}elszámolt iratok</div>
            </div>
            <div className="kv-fej-jobb">
              <KisStat cim="Kapott előleg" ertek={`${lej(e.elolegOsszeg)} lej`} />
              <KisStat cim="Összköltség" ertek={`${lej(e.osszkoltseg)} lej`} />
              <KisStat cim={e.irany === "KIFIZETNI" ? "Különbözet, kifizetni" : "Különbözet, visszafizetni"} ertek={`${lej(e.kulonbozet)} lej`} nagy />
            </div>
          </div>
          {e.tetelek.length > 20 && <Uzenet tone="figyelem">20-nál több sor: a nyomtatvány több lapon folytatódik (áthozat / átvitel sorokkal).</Uzenet>}

          {szerkeszthet && !e.sztorno && (
            <form className={`stack kv-urlap-beagyazott${tetel.id ? " kv-urlap--szerk" : ""}`} onSubmit={tetelMent}>
              <SzakaszCim>{tetel.id ? "Tétel módosítása" : "Új irat hozzáadása"}</SzakaszCim>
              <div className="kv-racs">
                <div className="field kv-s2">
                  <label>Irat sz.</label>
                  <input value={tetel.iratSzam} onChange={(x) => setTetel({ ...tetel, iratSzam: x.target.value })} />
                </div>
                <div className="field kv-s2">
                  <label>Irat fajtája</label>
                  <input list="irat-fajtak" value={tetel.irat} onChange={(x) => setTetel({ ...tetel, irat: x.target.value })} />
                  <datalist id="irat-fajtak">{IRAT_FAJTAK.map((f) => <option key={f} value={f} />)}</datalist>
                </div>
                <div className="field kv-s3">
                  <label>Irat dátuma</label>
                  <input type="date" value={tetel.iratDatum} onChange={(x) => setTetel({ ...tetel, iratDatum: x.target.value })} />
                </div>
                <div className="field kv-s5">
                  <label>Irat kiállítója</label>
                  <input value={tetel.kiallito} onChange={(x) => setTetel({ ...tetel, kiallito: x.target.value })} />
                </div>
                <div className="field kv-s8">
                  <label>Magyarázat</label>
                  <input value={tetel.magyarazat} onChange={(x) => setTetel({ ...tetel, magyarazat: x.target.value })} />
                </div>
                <div className="field kv-s4">
                  <label>Összeg (lej) *</label>
                  <input value={tetel.osszeg} onChange={(x) => setTetel({ ...tetel, osszeg: x.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" style={{ textAlign: "right" }} required />
                </div>
              </div>
              {tetelUzenet && <Uzenet tone="hiba">{tetelUzenet}</Uzenet>}
              <UrlapLab>
                <button className="btn" type="submit" disabled={mentes}>{tetel.id ? "Mentés" : "+ Sor hozzáadása"}</button>
                {tetel.id && <button type="button" className="btn btn-secondary" onClick={() => setTetel(uresTetel())}>Mégse</button>}
              </UrlapLab>
            </form>
          )}

          <TablaKartya szoveg="Elszámolt iratok" magas={false}>
            <table className="kv-tabla">
              <thead><tr><th>Nr.</th><th>Irat sz.</th><th>Irat</th><th>Dátum</th><th>Kiállító</th><th>Magyarázat</th><th className="r kv-kia">Összeg</th><th /></tr></thead>
              <tbody>
                {e.tetelek.length === 0 && <UresSor colSpan={8} ikon={IconInbox} cim="Még nincs tétel" leiras="Az elszámolt iratokat a fenti űrlappal add hozzá." />}
                {e.tetelek.map((t) => (
                  <tr key={t.id} className={tetel.id === t.id ? "kv-kijelolt" : ""}>
                    <td>{t.sor}</td><td>{t.iratSzam}</td><td>{t.irat}</td><td>{t.iratDatum ? datumRo(t.iratDatum) : ""}</td><td className="kv-tartalom">{t.kiallito}</td><td className="kv-tartalom">{t.magyarazat}</td>
                    <td className="r kv-kia">{lej(t.osszeg)}</td>
                    <td>
                      <div className="kv-muveletek">
                        {szerkeszthet && !e.sztorno && (
                          <>
                            <IkonGomb ikon={IconPencil} cim="Szerkesztés" onClick={() => tetelSzerkeszt(t)} />
                            <IkonGomb ikon={IconTrash} cim="Törlés" onClick={() => tetelTorol(t)} veszely />
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TablaKartya>
        </div>
      )}
    </div>
  );
}
