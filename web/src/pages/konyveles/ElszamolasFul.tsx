import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, lej } from "../../lib/gyulEv";
import { IkonGomb, KisStat, Pill, SzakaszCim, SzakaszFej, TablaKartya, UresSor, UrlapFej, UrlapLab, Uzenet } from "../../components/ui/Modul";
import { PageLoader } from "../../components/Loading";
import { IconInbox, IconPencil, IconPrinter, IconTrash, IconX } from "../../components/icons";
import { elszamolasNyomtat, type ElszamolasAdat, type ElszamolasTetelAdat } from "./elszamolasNyomtatvany";
import { parsePenz } from "./common";
import { BillentyuSugo } from "../../components/gyors/BillentyuSugo";
import { DatumMezo } from "../../components/gyors/DatumMezo";
import { Kombo, javaslatLista } from "../../components/gyors/Kombo";
import { IconMasolas } from "../../components/gyors/ikonok";
import { datumEmlekbe, egeres, emlek, emlekDatum, emlekbe, norm, urlapBillentyuk, useAutoKitoltes, useElsoMezo, useJavaslatok, useMentesZar } from "../../components/gyors/gyors";
import { maiNap } from "../../lib/datum";

interface Adat {
  ev: number;
  evek: number[];
  elszamolasok: ElszamolasAdat[];
  kovetkezo: number;
}

const alapDatum = (ev: number) => (maiNap().startsWith(String(ev)) ? maiNap() : `${ev}-01-01`);
const IRAT_FAJTAK = ["Fact", "Chit", "Bon fiscal", "Számla", "Nyugta", "Egyéb"];

interface FejUrlap { id: string | null; datum: string; nev: string; jelleg: string; elolegOsszeg: string }
interface TetelUrlap { id: string | null; iratSzam: string; irat: string; iratDatum: string; kiallito: string; magyarazat: string; osszeg: string }

const uresFej = (ev: number, datum?: string | null): FejUrlap => ({ id: null, datum: datum ?? alapDatum(ev), nev: "", jelleg: "", elolegOsszeg: "" });
const uresTetel = (irat = "Fact"): TetelUrlap => ({ id: null, iratSzam: "", irat, iratDatum: "", kiallito: "", magyarazat: "", osszeg: "" });
const vesszos = (n: number) => String(n).replace(".", ",");
/** A pénzmezőbe írható karakterek (szóköz és pont ezres elválasztónak is jó). */
const csakOsszeg = (s: string) => s.replace(/[^\d.,\s]/g, "");

/** A korábbi elszámolásokból levezetett javaslatok (GET /api/javaslatok?terulet=elszamolas). */
interface Elozmenyek {
  tagok: string[];
  nevek: { nev: string; jelleg: string | null }[];
  jellegek: string[];
  kiallitok: { kiallito: string; irat: string | null; magyarazat: string | null }[];
  magyarazatok: string[];
}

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
  const alapIrat = () => emlek<{ irat: string }>(gyulekezetId, "elszamolas").irat ?? "Fact";
  const [fej, setFej] = useState<FejUrlap>(() => uresFej(ev, emlekDatum(gyulekezetId, "elszamolas", ev)));
  const [tetel, setTetel] = useState<TetelUrlap>(() => uresTetel(alapIrat()));
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [tetelUzenet, setTetelUzenet] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  const fejRef = useRef<HTMLFormElement>(null);
  const tetelRef = useRef<HTMLFormElement>(null);
  const fokuszFej = useElsoMezo(fejRef, szerkeszthet);
  const fokuszTetel = useElsoMezo(tetelRef, false);
  const zarFej = useMentesZar();
  const zarTetel = useMentesZar();
  const autoFej = useAutoKitoltes<FejUrlap>();
  const autoTetel = useAutoKitoltes<TetelUrlap>();
  const [javaslatok, javaslatokUjra] = useJavaslatok<Elozmenyek>(gyulekezetId, "elszamolas", szerkeszthet);
  /** A most megnyitott elszámolás tételűrlapjára kell ugrani, amint betöltődött. */
  const ugrikTetelre = useRef(false);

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
    setFej(uresFej(ev, emlekDatum(gyulekezetId, "elszamolas", ev)));
    setTetel(uresTetel(emlek<{ irat: string }>(gyulekezetId, "elszamolas").irat ?? "Fact"));
  }, [gyulekezetId, ev]);

  // a legfrissebb felül
  const lista = [...(adat?.elszamolasok ?? [])].sort((a, b) => b.datum.localeCompare(a.datum) || b.sorszam - a.sorszam);
  const e = nyitott ? lista.find((x) => x.id === nyitott) : undefined;
  useEffect(() => {
    if (!e?.id || !ugrikTetelre.current) return;
    ugrikTetelre.current = false;
    if (egeres()) fokuszTetel();
  }, [e?.id, fokuszTetel]);

  async function fejMent(ev2: React.FormEvent) {
    ev2.preventDefault();
    await zarFej(fejMentes);
  }

  async function fejMentes() {
    setUzenet(null);
    const elolegOsszeg = fej.elolegOsszeg.trim() === "" ? 0 : parsePenz(fej.elolegOsszeg);
    if (!(elolegOsszeg >= 0)) return setUzenet("A kapott előleg nemnegatív szám legyen (pl. 500 vagy 500,50)");
    if (!fej.nev.trim()) return setUzenet("A név kitöltése kötelező");
    setMentes(true);
    try {
      const kozos = { datum: fej.datum, nev: fej.nev, jelleg: fej.jelleg, elolegOsszeg };
      if (fej.id) {
        await api.patch(`/api/elszamolas/${fej.id}`, kozos);
      } else {
        const r = await api.post<{ elszamolas: ElszamolasAdat }>("/api/elszamolas", { gyulekezetId, ...kozos });
        // az új elszámolás rögtön megnyílik, és a kurzor az első irat mezőjébe ugrik
        ugrikTetelre.current = true;
        setNyitott(r.elszamolas.id);
      }
      datumEmlekbe(gyulekezetId, "elszamolas", fej.datum);
      autoFej.torol();
      setFej(uresFej(ev, fej.datum));
      javaslatokUjra();
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function nevKesz(nev: string): boolean {
    if (fej.id) return false;
    const p = javaslatok?.nevek.find((x) => norm(x.nev) === norm(nev));
    const valtozas = autoFej.kitoltes(fej, { jelleg: p?.jelleg ?? "" }, uresFej(ev));
    if (Object.keys(valtozas).length === 0) return false;
    setFej((f) => ({ ...f, ...valtozas }));
    return true;
  }

  function kiallitoKesz(nev: string): boolean {
    if (tetel.id) return false;
    const p = javaslatok?.kiallitok.find((x) => norm(x.kiallito) === norm(nev));
    const valtozas = autoTetel.kitoltes(tetel, p ? { irat: p.irat ?? "", magyarazat: p.magyarazat ?? "" } : {}, uresTetel(alapIrat()));
    if (Object.keys(valtozas).length === 0) return false;
    setTetel((t) => ({ ...t, ...valtozas }));
    return true;
  }

  const utolsoSor = e?.tetelek[e.tetelek.length - 1];
  function sorMasol(t: ElszamolasTetelAdat) {
    setTetelUzenet(null);
    autoTetel.torol();
    setTetel({ id: null, iratSzam: "", irat: t.irat ?? "", iratDatum: t.iratDatum ?? "", kiallito: t.kiallito ?? "", magyarazat: t.magyarazat ?? "", osszeg: vesszos(t.osszeg) });
    fokuszTetel();
  }

  function fejMegse() {
    autoFej.torol();
    setFej(uresFej(ev, emlekDatum(gyulekezetId, "elszamolas", ev)));
    setUzenet(null);
    fokuszFej();
  }
  function tetelMegse() {
    autoTetel.torol();
    setTetel(uresTetel(alapIrat()));
    setTetelUzenet(null);
    fokuszTetel();
  }
  function tetelBillentyu(k: KeyboardEvent<HTMLFormElement>) {
    if (k.altKey && k.code === "KeyM" && utolsoSor && !tetel.id) {
      k.preventDefault();
      sorMasol(utolsoSor);
    } else urlapBillentyuk(k, tetel.id ? tetelMegse : undefined);
  }

  function fejSzerkeszt(x: ElszamolasAdat) {
    setUzenet(null);
    autoFej.torol();
    fokuszFej();
    setFej({ id: x.id, datum: x.datum, nev: x.nev, jelleg: x.jelleg ?? "", elolegOsszeg: x.elolegOsszeg ? String(x.elolegOsszeg).replace(".", ",") : "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function tetelMent(ev2: React.FormEvent) {
    ev2.preventDefault();
    await zarTetel(tetelMentes);
  }

  async function tetelMentes() {
    if (!e) return;
    setTetelUzenet(null);
    const osszeg = parsePenz(tetel.osszeg);
    if (!(osszeg > 0)) return setTetelUzenet("Az összeg legyen nullánál nagyobb szám (pl. 125,50)");
    setMentes(true);
    try {
      const kozos = { iratSzam: tetel.iratSzam, irat: tetel.irat, iratDatum: tetel.iratDatum, kiallito: tetel.kiallito, magyarazat: tetel.magyarazat, osszeg };
      if (tetel.id) await api.patch(`/api/elszamolas/tetelek/${tetel.id}`, kozos);
      else await api.post(`/api/elszamolas/${e.id}/tetelek`, kozos);
      // a következő irat gyakran ugyanattól a kiállítótól való: az irat fajtája és a kiállító marad
      emlekbe(gyulekezetId, "elszamolas", { irat: tetel.irat });
      autoTetel.torol();
      setTetel({ ...uresTetel(tetel.irat), kiallito: tetel.id ? "" : tetel.kiallito });
      fokuszTetel();
      javaslatokUjra();
      betolt();
    } catch (err) {
      setTetelUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function tetelSzerkeszt(t: ElszamolasTetelAdat) {
    setTetelUzenet(null);
    autoTetel.torol();
    fokuszTetel();
    setTetel({ id: t.id, iratSzam: t.iratSzam ?? "", irat: t.irat ?? "", iratDatum: t.iratDatum ?? "", kiallito: t.kiallito ?? "", magyarazat: t.magyarazat ?? "", osszeg: String(t.osszeg).replace(".", ",") });
  }

  async function tetelTorol(t: ElszamolasTetelAdat) {
    if (!window.confirm(`Törlöd a(z) ${t.sor}. sort (${t.magyarazat ?? ""} – ${lej(t.osszeg)} lej)? A törlés az audit naplóban megmarad.`)) return;
    try {
      await api.delete(`/api/elszamolas/tetelek/${t.id}`);
      if (tetel.id === t.id) tetelMegse();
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
        <form ref={fejRef} onKeyDown={(k) => urlapBillentyuk(k, fej.id ? fejMegse : undefined)} className={`card stack kv-urlap${fej.id ? " kv-urlap--szerk" : ""}`} onSubmit={fejMent}>
          <UrlapFej cim={fej.id ? "Elszámolás adatainak módosítása" : <>Új elszámolás<small> – sorszám: {adat?.kovetkezo ?? 1}</small></>} szerkeszt={!!fej.id} />
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Dátum</label>
              <DatumMezo value={fej.datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(datum) => setFej((f) => ({ ...f, datum }))} required />
            </div>
            <div className="field kv-s3">
              <label>Név *</label>
              <Kombo
                data-elso
                value={fej.nev}
                onChange={(nev) => setFej((f) => ({ ...f, nev }))}
                onKesz={nevKesz}
                javaslatok={javaslatLista((javaslatok?.nevek ?? []).map((x) => ({ ertek: x.nev, reszlet: x.jelleg ?? undefined })), javaslatok?.tagok)}
                required
              />
            </div>
            <div className="field kv-s4">
              <label>Elszámolás jellege</label>
              <Kombo value={fej.jelleg} onChange={(jelleg) => setFej((f) => ({ ...f, jelleg }))} javaslatok={javaslatLista([], javaslatok?.jellegek)} placeholder="pl. karbantartási kiadások" />
            </div>
            <div className="field kv-s2">
              <label>Kapott előleg (lej)</label>
              <input value={fej.elolegOsszeg} onChange={(x) => setFej({ ...fej, elolegOsszeg: csakOsszeg(x.target.value) })} inputMode="decimal" placeholder="0,00" style={{ textAlign: "right" }} />
            </div>
          </div>
          {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes}>{fej.id ? "Módosítás mentése" : "Elszámolás létrehozása"}</button>
            {fej.id && <button type="button" className="btn btn-secondary" onClick={fejMegse}>Mégse</button>}
          </UrlapLab>
          <BillentyuSugo mentes={fej.id ? "mentés" : "létrehozás, majd az iratok felvitele"} />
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
                    <button className="btn btn-secondary btn-sm" onClick={() => { autoTetel.torol(); setTetel(uresTetel(alapIrat())); setTetelUzenet(null); ugrikTetelre.current = nyitott !== x.id; setNyitott(nyitott === x.id ? null : x.id); }}>{nyitott === x.id ? "Bezár" : `Tételek (${x.tetelek.length})`}</button>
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
            <form ref={tetelRef} onKeyDown={tetelBillentyu} className={`stack kv-urlap-beagyazott${tetel.id ? " kv-urlap--szerk" : ""}`} onSubmit={tetelMent}>
              <SzakaszCim>{tetel.id ? "Tétel módosítása" : "Új irat hozzáadása"}</SzakaszCim>
              <div className="kv-racs">
                <div className="field kv-s2">
                  <label>Irat sz.</label>
                  <input data-elso autoComplete="off" value={tetel.iratSzam} onChange={(x) => setTetel({ ...tetel, iratSzam: x.target.value })} />
                </div>
                <div className="field kv-s2">
                  <label>Irat fajtája</label>
                  <Kombo value={tetel.irat} onChange={(irat) => setTetel((t) => ({ ...t, irat }))} javaslatok={javaslatLista([], IRAT_FAJTAK)} />
                </div>
                <div className="field kv-s3">
                  <label>Irat dátuma</label>
                  <DatumMezo value={tetel.iratDatum} alap={e.datum} onChange={(iratDatum) => setTetel((t) => ({ ...t, iratDatum }))} />
                </div>
                <div className="field kv-s5">
                  <label>Irat kiállítója</label>
                  <Kombo
                    value={tetel.kiallito}
                    onChange={(kiallito) => setTetel((t) => ({ ...t, kiallito }))}
                    onKesz={kiallitoKesz}
                    javaslatok={javaslatLista((javaslatok?.kiallitok ?? []).map((x) => ({ ertek: x.kiallito, reszlet: x.magyarazat ?? undefined })))}
                  />
                </div>
                <div className="field kv-s8">
                  <label>Magyarázat</label>
                  <Kombo value={tetel.magyarazat} onChange={(magyarazat) => setTetel((t) => ({ ...t, magyarazat }))} javaslatok={javaslatLista([], javaslatok?.magyarazatok)} />
                </div>
                <div className="field kv-s4">
                  <label>Összeg (lej) *</label>
                  <input
                    value={tetel.osszeg}
                    onChange={(x) => setTetel({ ...tetel, osszeg: csakOsszeg(x.target.value) })}
                    inputMode="decimal"
                    placeholder="0,00"
                    style={{ textAlign: "right" }}
                    aria-invalid={(tetel.osszeg.trim() !== "" && !Number.isFinite(parsePenz(tetel.osszeg))) || undefined}
                    required
                  />
                </div>
              </div>
              {tetelUzenet && <Uzenet tone="hiba">{tetelUzenet}</Uzenet>}
              <UrlapLab>
                <button className="btn" type="submit" disabled={mentes}>{tetel.id ? "Mentés" : "+ Sor hozzáadása"}</button>
                {tetel.id && <button type="button" className="btn btn-secondary" onClick={tetelMegse}>Mégse</button>}
                {!tetel.id && utolsoSor && (
                  <button type="button" className="btn btn-secondary" onClick={() => sorMasol(utolsoSor)} title="Az utolsó sor adatai az űrlapba (Alt+M)">
                    Előző megismétlése
                  </button>
                )}
              </UrlapLab>
              <BillentyuSugo tovabbi={[["Alt+M", "előző megismétlése"]]} />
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
                            <IkonGomb ikon={IconMasolas} cim="Hasonló sor felvitele" onClick={() => sorMasol(t)} />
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
