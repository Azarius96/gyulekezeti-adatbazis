import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, lej, szamBol } from "../../lib/gyulEv";
import { utalvanyNyomtat, type UtalvanyAdat } from "./utalvanyNyomtatvany";
import { useFejlec } from "./common";
import { IkonGomb, KisStat, Pill, SzakaszCim, SzakaszFej, TablaKartya, TabSav, UresSor, UrlapFej, UrlapLab, Uzenet, type FulDef } from "../../components/ui/Modul";
import { PageLoader } from "../../components/Loading";
import { IconInbox, IconPencil, IconPrinter, IconX } from "../../components/icons";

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

const MA = () => new Date().toISOString().slice(0, 10);
const alapDatum = (ev: number) => (MA().startsWith(String(ev)) ? MA() : `${ev}-01-01`);
const uresUrlap = (ev: number): Urlap => ({ id: null, datum: alapDatum(ev), nev: "", tisztseg: "", osszeg: "", cel: "", okmanyTipus: "CI", okmanySzeria: "", okmanySzam: "", megjegyzes: "" });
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
  const [tipus, setTipus] = useState<Tipus>("KIFIZETES");
  // az adat a gyülekezethez és évhez kötve: váltáskor ne maradjon látható az előző lista / következő sorszám
  const [tarolt, setTarolt] = useState<{ kulcs: string; adat: Adat } | null>(null);
  const kulcs = `${gyulekezetId}|${ev}`;
  const adat = tarolt && tarolt.kulcs === kulcs ? tarolt.adat : null;
  const [betoltHiba, setBetoltHiba] = useState<string | null>(null);
  const [frissites, setFrissites] = useState(0);
  const betolt = useCallback(() => setFrissites((n) => n + 1), []);
  const [urlap, setUrlap] = useState<Urlap>(() => uresUrlap(ev));
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [siker, setSiker] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  const [peldany, setPeldany] = useState<1 | 2>(2);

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
  useEffect(() => setUrlap(uresUrlap(ev)), [ev, gyulekezetId, tipus]);

  const lista = (adat?.tetelek ?? []).filter((t) => t.tipus === tipus);
  const osszesen = lista.filter((t) => !t.sztorno).reduce((o, t) => o + Math.round(t.osszeg * 100), 0) / 100;
  const szerk = urlap.id ? lista.find((t) => t.id === urlap.id) : undefined;
  const c = CIMKE[tipus];

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    setUzenet(null);
    setSiker(null);
    const osszeg = szamBol(urlap.osszeg);
    if (osszeg === null || osszeg <= 0) return setUzenet("Az összeg legyen nullánál nagyobb szám");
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
      setUrlap({ ...uresUrlap(ev), datum: urlap.datum });
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function szerkeszt(t: UtalvanyAdat) {
    setSiker(null);
    setUzenet(null);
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
      if (urlap.id === t.id) setUrlap(uresUrlap(ev));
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
        <form className={`card stack kv-urlap ${tipus === "KIFIZETES" ? "kv-urlap--kiadas" : "kv-urlap--bevetel"}${urlap.id ? " kv-urlap--szerk" : ""}`} onSubmit={ment}>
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
              <input type="date" value={urlap.datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => setUrlap({ ...urlap, datum: e.target.value })} required />
            </div>
            <div className="field kv-s4">
              <label>{c.szemely}</label>
              <input value={urlap.nev} onChange={(e) => setUrlap({ ...urlap, nev: e.target.value })} />
            </div>
            <div className="field kv-s3">
              <label>Tisztség / minőség</label>
              <input value={urlap.tisztseg} onChange={(e) => setUrlap({ ...urlap, tisztseg: e.target.value })} placeholder="pl. gondnok" />
            </div>
            <div className="field kv-s2">
              <label>Összeg (lej) *</label>
              <input value={urlap.osszeg} onChange={(e) => setUrlap({ ...urlap, osszeg: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" style={{ textAlign: "right" }} required />
            </div>
            <div className="field kv-s12">
              <label>{c.cel}</label>
              <input value={urlap.cel} onChange={(e) => setUrlap({ ...urlap, cel: e.target.value })} />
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
                  <input value={urlap.okmanySzeria} onChange={(e) => setUrlap({ ...urlap, okmanySzeria: e.target.value })} />
                </div>
                <div className="field kv-s5">
                  <label>Nr</label>
                  <input value={urlap.okmanySzam} onChange={(e) => setUrlap({ ...urlap, okmanySzam: e.target.value })} />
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
            {urlap.id && <button type="button" className="btn btn-secondary" onClick={() => setUrlap(uresUrlap(ev))}>Mégse</button>}
          </UrlapLab>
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
