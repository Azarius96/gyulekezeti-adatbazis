import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, lej } from "../../lib/gyulEv";
import { utalvanyNyomtat, type UtalvanyAdat } from "./utalvanyNyomtatvany";
import { parsePenz, useFejlec } from "./common";
import { BillentyuSugo } from "../../components/gyors/BillentyuSugo";
import { DatumMezo } from "../../components/gyors/DatumMezo";
import { Kombo, javaslatLista } from "../../components/gyors/Kombo";
import { IconMasolas } from "../../components/gyors/ikonok";
import { datumEmlekbe, emlek, emlekDatum, emlekbe, norm, urlapBillentyuk, useAutoKitoltes, useElsoMezo, useJavaslatok, useMentesZar } from "../../components/gyors/gyors";
import { IkonGomb, KisStat, Pill, SzakaszCim, SzakaszFej, TablaKartya, TabSav, UresSor, UrlapFej, UrlapLab, Uzenet, type FulDef } from "../../components/ui/Modul";
import { PageLoader } from "../../components/Loading";
import { IconInbox, IconPencil, IconPrinter, IconX } from "../../components/icons";
import { maiNap } from "../../lib/datum";

type Tipus = "KIFIZETES" | "BEVETELEZES";

interface Adat {
  ev: number;
  evek: number[];
  tetelek: UtalvanyAdat[];
  kovetkezo: Record<Tipus, number>;
}

interface Urlap {
  id: string | null;
  datum: string;
  nev: string;
  tisztseg: string;
  osszeg: string;
  cel: string;
  okmanyTipus: string;
  okmanySzeria: string;
  okmanySzam: string;
  megjegyzes: string;
}

const alapDatum = (ev: number) => (maiNap().startsWith(String(ev)) ? maiNap() : `${ev}-01-01`);
const uresUrlap = (ev: number, datum?: string | null): Urlap => ({ id: null, datum: datum ?? alapDatum(ev), nev: "", tisztseg: "", osszeg: "", cel: "", okmanyTipus: "CI", okmanySzeria: "", okmanySzam: "", megjegyzes: "" });
const vesszos = (n: number) => String(n).replace(".", ",");

/** A korábbi utalványokból levezetett javaslatok (GET /api/javaslatok?terulet=utalvany). */
interface Elozmenyek {
  tagok: string[];
  partnerek: { tipus: Tipus; nev: string; tisztseg: string | null; cel: string | null; okmanyTipus: string | null; okmanySzeria: string | null; okmanySzam: string | null; db: number }[];
  celok: { tipus: Tipus; cel: string }[];
  tisztsegek: string[];
}
const OKMANYOK = ["CI", "BI", "Pașaport", "Permis de conducere", "Egyéb"];

const CIMKE: Record<Tipus, { sok: string; egy: string; szemely: string; cel: string }> = {
  KIFIZETES: { sok: "Kifizetési utalványok", egy: "kifizetési utalvány", szemely: "Kifizetés címzettje (név)", cel: "Kifizetés célja" },
  BEVETELEZES: { sok: "Bevételi elismervények", egy: "bevételi elismervény", szemely: "Befizető (név)", cel: "Bevételezés célja" },
};

/**
 * Kifizetési utalvány és bevételi elismervény (Dispoziţie de plată / încasare către casierie): a kifizetések és a bevételezések
 * külön vihetők fel, évente és típusonként külön számozva; a kifelejtett utalvány a dátumától függetlenül pótolható.
 */
export function UtalvanyFul({ gyulekezetId, gyulekezetNev, ev, szerkeszthet }: { gyulekezetId: string; gyulekezetNev: string; ev: number; szerkeszthet: boolean }) {
  const fejlec = useFejlec(gyulekezetId);
  const [tipus, setTipusAllapot] = useState<Tipus>(() => (emlek<{ tipus: Tipus }>(gyulekezetId, "utalvany").tipus === "BEVETELEZES" ? "BEVETELEZES" : "KIFIZETES"));
  // az adat a gyülekezethez és évhez kötve: váltáskor ne maradjon látható az előző lista / következő sorszám
  const [tarolt, setTarolt] = useState<{ kulcs: string; adat: Adat } | null>(null);
  const kulcs = `${gyulekezetId}|${ev}`;
  const adat = tarolt && tarolt.kulcs === kulcs ? tarolt.adat : null;
  const [betoltHiba, setBetoltHiba] = useState<string | null>(null);
  const [frissites, setFrissites] = useState(0);
  const betolt = useCallback(() => setFrissites((n) => n + 1), []);
  const [urlap, setUrlap] = useState<Urlap>(() => uresUrlap(ev, emlekDatum(gyulekezetId, "utalvany", ev)));
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [siker, setSiker] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  const [peldany, setPeldanyAllapot] = useState<1 | 2>(() => (emlek<{ peldany: number }>(gyulekezetId, "utalvany").peldany === 1 ? 1 : 2));
  const setPeldany = (v: 1 | 2) => {
    setPeldanyAllapot(v);
    emlekbe(gyulekezetId, "utalvany", { peldany: v });
  };
  const setTipus = (t: Tipus) => {
    setTipusAllapot(t);
    emlekbe(gyulekezetId, "utalvany", { tipus: t });
  };
  const urlapRef = useRef<HTMLFormElement>(null);
  const fokuszElso = useElsoMezo(urlapRef, szerkeszthet);
  const zar = useMentesZar();
  const auto = useAutoKitoltes<Urlap>();
  const [javaslatok, javaslatokUjra] = useJavaslatok<Elozmenyek>(gyulekezetId, "utalvany", szerkeszthet);

  useEffect(() => {
    let aktiv = true;
    setBetoltHiba(null);
    api
      .get<Adat>(`/api/utalvany?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((a) => aktiv && setTarolt({ kulcs, adat: a }))
      .catch((e) => aktiv && setBetoltHiba(hibaSzoveg(e)));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, frissites, kulcs]);
  useEffect(() => {
    auto.torol();
    setUrlap(uresUrlap(ev, emlekDatum(gyulekezetId, "utalvany", ev)));
  }, [ev, gyulekezetId, tipus, auto]);

  // a legfrissebb felül
  const lista = (adat?.tetelek ?? []).filter((t) => t.tipus === tipus).sort((a, b) => b.datum.localeCompare(a.datum) || b.sorszam - a.sorszam);
  const osszesen = lista.filter((t) => !t.sztorno).reduce((o, t) => o + Math.round(t.osszeg * 100), 0) / 100;
  const szerk = urlap.id ? lista.find((t) => t.id === urlap.id) : undefined;
  const c = CIMKE[tipus];

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    await zar(mentes_);
  }

  async function mentes_() {
    setUzenet(null);
    setSiker(null);
    const osszeg = parsePenz(urlap.osszeg);
    if (!(osszeg > 0)) return setUzenet("Az összeg legyen nullánál nagyobb szám (legfeljebb két tizedesjegy, pl. 1234,50)");
    setMentes(true);
    try {
      const kozos = {
        datum: urlap.datum, nev: urlap.nev, tisztseg: urlap.tisztseg, osszeg, cel: urlap.cel, megjegyzes: urlap.megjegyzes,
        ...(tipus === "KIFIZETES" ? { okmanyTipus: urlap.okmanyTipus, okmanySzeria: urlap.okmanySzeria, okmanySzam: urlap.okmanySzam } : {}),
      };
      if (urlap.id) {
        await api.patch(`/api/utalvany/${urlap.id}`, kozos);
        setSiker(`Módosítva: ${szerk?.nrDin ?? ""}`);
      } else {
        const r = await api.post<{ tetel: UtalvanyAdat }>("/api/utalvany", { gyulekezetId, tipus, ...kozos });
        setSiker(`Felvéve: ${r.tetel.nrDin}`);
      }
      // a következő utalvány gyakran ugyanarra a napra szól
      datumEmlekbe(gyulekezetId, "utalvany", urlap.datum);
      auto.torol();
      setUrlap(uresUrlap(ev, urlap.datum));
      fokuszElso();
      javaslatokUjra();
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  // Ismert név: a legutóbbi tisztség, cél és okmány bekerül az üres (vagy korábban így kitöltött) mezőkbe
  function partnerKesz(nev: string): boolean {
    const p = javaslatok?.partnerek.find((x) => x.tipus === tipus && norm(x.nev) === norm(nev));
    if (urlap.id) return false;
    const valtozas = auto.kitoltes(
      urlap,
      p
        ? {
            tisztseg: p.tisztseg ?? "",
            cel: p.cel ?? "",
            ...(tipus === "KIFIZETES" ? { okmanyTipus: p.okmanyTipus ?? "", okmanySzeria: p.okmanySzeria ?? "", okmanySzam: p.okmanySzam ?? "" } : {}),
          }
        : {},
      uresUrlap(ev),
    );
    if (Object.keys(valtozas).length === 0) return false;
    setUrlap((u) => ({ ...u, ...valtozas }));
    return true;
  }

  /** Egy korábbi utalvány adatai az űrlapba (dátum marad, mentés csak Enterre / gombra). */
  function masol(t: UtalvanyAdat) {
    setSiker(null);
    setUzenet(null);
    auto.torol();
    setUrlap((u) => ({
      ...uresUrlap(ev, u.datum), nev: t.nev ?? "", tisztseg: t.tisztseg ?? "", osszeg: vesszos(t.osszeg), cel: t.cel ?? "",
      okmanyTipus: t.okmanyTipus ?? "CI", okmanySzeria: t.okmanySzeria ?? "", okmanySzam: t.okmanySzam ?? "", megjegyzes: t.megjegyzes ?? "",
    }));
    fokuszElso();
  }
  const utolso = [...lista].filter((t) => !t.sztorno).sort((a, b) => b.sorszam - a.sorszam)[0];

  function megse() {
    auto.torol();
    setUrlap(uresUrlap(ev, emlekDatum(gyulekezetId, "utalvany", ev)));
    setUzenet(null);
    fokuszElso();
  }

  function gyorsBillentyu(e: KeyboardEvent<HTMLFormElement>) {
    if (e.altKey && !urlap.id && (e.code === "KeyK" || e.code === "KeyB")) {
      e.preventDefault();
      setTipus(e.code === "KeyK" ? "KIFIZETES" : "BEVETELEZES");
      fokuszElso();
    } else if (e.altKey && e.code === "KeyM" && utolso && !urlap.id) {
      e.preventDefault();
      masol(utolso);
    } else urlapBillentyuk(e, urlap.id ? megse : undefined);
  }

  function szerkeszt(t: UtalvanyAdat) {
    setSiker(null);
    setUzenet(null);
    auto.torol();
    fokuszElso();
    setUrlap({
      id: t.id, datum: t.datum, nev: t.nev ?? "", tisztseg: t.tisztseg ?? "", osszeg: String(t.osszeg).replace(".", ","), cel: t.cel ?? "",
      okmanyTipus: t.okmanyTipus ?? "CI", okmanySzeria: t.okmanySzeria ?? "", okmanySzam: t.okmanySzam ?? "", megjegyzes: t.megjegyzes ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function sztornozas(t: UtalvanyAdat) {
    const ok = window.prompt(`A(z) ${t.nrDin} utalvány nem törölhető (a sorszám már kiadott lehet), de sztornózható: a száma megmarad, „SZTORNÓ” jelzéssel.\n\nMiért sztornózod?`);
    if (ok === null) return;
    try {
      await api.post(`/api/utalvany/${t.id}/sztorno`, { ok });
      if (urlap.id === t.id) megse();
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  async function visszaallitas(t: UtalvanyAdat) {
    try {
      await api.post(`/api/utalvany/${t.id}/sztorno-vissza`);
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  const tipusFulek: FulDef<Tipus>[] = (["KIFIZETES", "BEVETELEZES"] as const).map((t) => ({
    id: t,
    cim: CIMKE[t].sok,
    jelveny: (adat?.tetelek ?? []).filter((x) => x.tipus === t && !x.sztorno).length,
    szin: t === "KIFIZETES" ? ("kiadas" as const) : ("bevetel" as const),
  }));

  return (
    <div className="stack">
      <TabSav fulek={tipusFulek} ful={tipus} setFul={setTipus} kicsi cimke="Utalvány típusa" />

      <SzakaszFej
        cim={`${c.sok} ${ev}`}
        leiras="Évente és típusonként újrakezdődő számozás; a dátum az évbe essen, az összeg legfeljebb 999 999 lej. A kifelejtett utalvány bármikor, a dátumától függetlenül pótolható (a sorszámot a felvitel sorrendje adja). Nem törölhető, csak sztornózható."
      >
        <KisStat cim="Összesen (sztornó nélkül)" ertek={`${lej(osszesen)} lej`} />
        <KisStat cim="Következő sorszám" ertek={adat?.kovetkezo[tipus] ?? 1} nagy />
      </SzakaszFej>

      {betoltHiba && <Uzenet tone="hiba">{betoltHiba}</Uzenet>}
      {!adat && !betoltHiba && <PageLoader compact />}

      {szerkeszthet && (
        <form ref={urlapRef} onKeyDown={gyorsBillentyu} className={`card stack kv-urlap ${tipus === "KIFIZETES" ? "kv-urlap--kiadas" : "kv-urlap--bevetel"}${urlap.id ? " kv-urlap--szerk" : ""}`} onSubmit={ment}>
          <UrlapFej
            cim={
              <>
                {urlap.id ? `Módosítás: ${szerk?.nrDin ?? ""}` : `Új ${c.egy}`}
                {!urlap.id && <small> – sorszám: <strong style={{ color: "var(--color-text)" }}>{adat?.kovetkezo[tipus] ?? 1}</strong></small>}
              </>
            }
            szerkeszt={!!urlap.id}
          />
          <SzakaszCim>Alapadatok</SzakaszCim>
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Dátum</label>
              <DatumMezo value={urlap.datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(datum) => setUrlap((u) => ({ ...u, datum }))} required />
            </div>
            <div className="field kv-s4">
              <label>{c.szemely}</label>
              <Kombo
                data-elso
                value={urlap.nev}
                onChange={(nev) => setUrlap((u) => ({ ...u, nev }))}
                onKesz={partnerKesz}
                javaslatok={javaslatLista(
                  (javaslatok?.partnerek ?? []).filter((p) => p.tipus === tipus).map((p) => ({ ertek: p.nev, reszlet: p.cel ?? undefined })),
                  javaslatok?.tagok,
                )}
              />
            </div>
            <div className="field kv-s2">
              <label>Összeg (lej) *</label>
              <input
                value={urlap.osszeg}
                onChange={(e) => setUrlap({ ...urlap, osszeg: e.target.value.replace(/[^\d.,\s]/g, "") })}
                inputMode="decimal"
                placeholder="0,00"
                style={{ textAlign: "right" }}
                aria-invalid={(urlap.osszeg.trim() !== "" && !Number.isFinite(parsePenz(urlap.osszeg))) || undefined}
                required
              />
              {urlap.osszeg.trim() !== "" && !Number.isFinite(parsePenz(urlap.osszeg)) && <span className="kv-mezohiba">Pl. 1234,50</span>}
            </div>
            <div className="field kv-s3">
              <label>Tisztség / minőség</label>
              <Kombo value={urlap.tisztseg} onChange={(tisztseg) => setUrlap((u) => ({ ...u, tisztseg }))} javaslatok={javaslatLista([], javaslatok?.tisztsegek)} placeholder="pl. gondnok" />
            </div>
            <div className="field kv-s12">
              <label>{c.cel}</label>
              <Kombo value={urlap.cel} onChange={(cel) => setUrlap((u) => ({ ...u, cel }))} javaslatok={javaslatLista((javaslatok?.celok ?? []).filter((x) => x.tipus === tipus).map((x) => ({ ertek: x.cel })))} />
            </div>
          </div>
          {tipus === "KIFIZETES" && (
            <>
              <SzakaszCim>Személyazonosság</SzakaszCim>
              <div className="kv-racs">
                <div className="field kv-s4">
                  <label>Okmány</label>
                  <select value={urlap.okmanyTipus} onChange={(e) => setUrlap({ ...urlap, okmanyTipus: e.target.value })}>
                    {OKMANYOK.map((o) => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div className="field kv-s3">
                  <label>Seria</label>
                  <input value={urlap.okmanySzeria} autoComplete="off" onChange={(e) => setUrlap({ ...urlap, okmanySzeria: e.target.value })} />
                </div>
                <div className="field kv-s5">
                  <label>Nr</label>
                  <input value={urlap.okmanySzam} autoComplete="off" onChange={(e) => setUrlap({ ...urlap, okmanySzam: e.target.value })} />
                </div>
              </div>
            </>
          )}
          <div className="kv-racs">
            <div className="field kv-s12">
              <label>Megjegyzés (nem kerül a nyomtatványra)</label>
              <input value={urlap.megjegyzes} onChange={(e) => setUrlap({ ...urlap, megjegyzes: e.target.value })} />
            </div>
          </div>
          {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
          {siker && <Uzenet tone="ok">{siker}</Uzenet>}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes}>{urlap.id ? "Módosítás mentése" : "Felvétel"}</button>
            {urlap.id && <button type="button" className="btn btn-secondary" onClick={megse}>Mégse</button>}
            {!urlap.id && utolso && (
              <button type="button" className="btn btn-secondary" onClick={() => masol(utolso)} title="A legutóbbi adatai az űrlapba kerülnek (Alt+M)">
                Előző megismétlése
              </button>
            )}
          </UrlapLab>
          <BillentyuSugo tovabbi={[["Alt+K / Alt+B", "kifizetés / bevételezés"], ["Alt+M", "előző megismétlése"], ["Esc", "mégse"]]} />
        </form>
      )}

      <div className="kv-szuro">
        <div className="field" style={{ width: 280 }}>
          <label>Nyomtatás: példányok</label>
          <select value={peldany} onChange={(e) => setPeldany(Number(e.target.value) as 1 | 2)}>
            <option value={2}>2 példány egy lapon (hivatalos)</option>
            <option value={1}>1 példány</option>
          </select>
        </div>
      </div>

      <TablaKartya szoveg={c.sok}>
        <table className="kv-tabla">
          <thead>
            <tr>
              <th>Nr</th>
              <th>Dátum</th>
              <th>{tipus === "KIFIZETES" ? "Név" : "Befizető"}</th>
              <th>Tisztség</th>
              <th className={`r ${tipus === "KIFIZETES" ? "kv-kia" : "kv-bev"}`}>Összeg</th>
              <th>Cél</th>
              {tipus === "KIFIZETES" && <th>Személyazonosság</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <UresSor colSpan={tipus === "KIFIZETES" ? 8 : 7} ikon={IconInbox} cim={`Még nincs ${c.egy} a(z) ${ev}. évben`} leiras={szerkeszthet ? "A fenti űrlappal vehető fel; a kifelejtett utalvány a dátumától függetlenül pótolható." : undefined} />
            )}
            {lista.map((t) => (
              <tr key={t.id} className={`${t.sztorno ? "ik-sztorno" : ""} ${urlap.id === t.id ? "kv-kijelolt" : ""}`}>
                <td style={{ fontWeight: 600 }}>{t.sorszam}</td>
                <td style={{ whiteSpace: "nowrap" }}>{datumRo(t.datum)}</td>
                <td>{t.nev}</td>
                <td>{t.tisztseg}</td>
                <td className={`r ${tipus === "KIFIZETES" ? "kv-kia" : "kv-bev"}`}>{lej(t.osszeg)}</td>
                <td className="kv-tartalom">{t.sztorno ? <><Pill tone="veszely">Sztornó</Pill> <strong>{t.sztornoOk}</strong></> : t.cel}</td>
                {tipus === "KIFIZETES" && <td>{[t.okmanyTipus, t.okmanySzeria, t.okmanySzam].filter(Boolean).join(" ")}</td>}
                <td>
                  <div className="kv-muveletek">
                    {!t.sztorno && <IkonGomb ikon={IconPrinter} cim="Nyomtatás" onClick={() => utalvanyNyomtat(fejlec?.gyulekezetNevRo?.trim() || gyulekezetNev, t, peldany)} />}
                    {szerkeszthet && !t.sztorno && <IkonGomb ikon={IconMasolas} cim="Hasonló felvitele (az adatok az űrlapba kerülnek)" onClick={() => { masol(t); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
                    {szerkeszthet && !t.sztorno && (
                      <>
                        <IkonGomb ikon={IconPencil} cim="Szerkesztés" onClick={() => szerkeszt(t)} />
                        <IkonGomb ikon={IconX} cim="Sztornó (törlés helyett: a sorszám megmarad, a tétel érvénytelen lesz)" onClick={() => sztornozas(t)} veszely />
                      </>
                    )}
                    {szerkeszthet && t.sztorno && <button className="btn btn-secondary btn-sm" onClick={() => visszaallitas(t)}>Visszaállítás</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablaKartya>
    </div>
  );
}
