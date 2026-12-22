import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, lej, szamBol } from "../../lib/gyulEv";
import type { Bizonylat, BizonylatAdat, Cikk, Irany } from "./common";
import { kiseroNyomtat } from "./nyomtatvanyok";
import { IkonGomb, KisStat, Pill, SzakaszCim, SzakaszFej, TablaKartya, UresSor, UrlapFej, UrlapLab, Uzenet } from "../../components/ui/Modul";
import { IconBox, IconPencil, IconPlus, IconPrinter, IconX } from "../../components/icons";

interface SorUrlap { cikkId: string; mennyiseg: string; megjegyzes: string }
interface Urlap { id: string | null; datum: string; partner: string; megjegyzes: string; sorok: SorUrlap[] }

const MA = () => new Date().toISOString().slice(0, 10);
const alapDatum = (ev: number) => (MA().startsWith(String(ev)) ? MA() : `${ev}-01-01`);
const uresSor = (): SorUrlap => ({ cikkId: "", mennyiseg: "", megjegyzes: "" });
const uresUrlap = (ev: number): Urlap => ({ id: null, datum: alapDatum(ev), partner: "", megjegyzes: "", sorok: [uresSor()] });

const SZOVEG: Record<Irany, { sok: string; egy: string; partner: string; irat: string }> = {
  BEVETEL: { sok: "Bevételezések", egy: "bevételezési bizonylat", partner: "Kitől vettük be", irat: "Bevételezési bizonylat" },
  KIADAS: { sok: "Kiadások", egy: "anyagraktári kiadási utalvány", partner: "Kinek adtuk ki", irat: "Kiadási utalvány" },
};

/**
 * Bevételezési bizonylatok / kiadási utalványok (egy irány): évente külön számozva; a készlet semmilyen napon sem mehet
 * negatívba, a kifelejtett bevétel vagy kiadás viszont a dátumától függetlenül bármikor pótolható.
 */
export function BizonylatFul({
  irany, gyulekezetId, gyulekezetNev, ev, adat, cikkek, szerkeszthet, betolt,
}: { irany: Irany; gyulekezetId: string; gyulekezetNev: string; ev: number; adat: BizonylatAdat; cikkek: Cikk[]; szerkeszthet: boolean; betolt: () => void }) {
  const [urlap, setUrlap] = useState<Urlap>(() => uresUrlap(ev));
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [siker, setSiker] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  const sz = SZOVEG[irany];
  useEffect(() => setUrlap(uresUrlap(ev)), [ev, gyulekezetId, irany]);

  const lista = adat.bizonylatok.filter((b) => b.irany === irany);
  const cikkMap = useMemo(() => new Map(cikkek.map((c) => [c.id, c])), [cikkek]);
  const szerk = urlap.id ? lista.find((b) => b.id === urlap.id) : undefined;
  const vegosszeg = urlap.sorok.reduce((o, s) => {
    const c = cikkMap.get(s.cikkId);
    const m = szamBol(s.mennyiseg);
    return c && m ? o + Math.round(m * c.egysegar * 100) : o;
  }, 0) / 100;

  const frissSor = (i: number, resz: Partial<SorUrlap>) => setUrlap({ ...urlap, sorok: urlap.sorok.map((s, j) => (j === i ? { ...s, ...resz } : s)) });

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    setUzenet(null);
    setSiker(null);
    const sorok: { cikkId: string; mennyiseg: number; megjegyzes: string }[] = [];
    for (const [i, s] of urlap.sorok.entries()) {
      if (!s.cikkId && !s.mennyiseg.trim()) continue; // üres sor kimarad
      const m = szamBol(s.mennyiseg);
      if (!s.cikkId) return setUzenet(`A(z) ${i + 1}. sorban válaszd ki az anyagot`);
      if (m === null || m <= 0) return setUzenet(`A(z) ${i + 1}. sorban a mennyiség legyen nullánál nagyobb szám`);
      sorok.push({ cikkId: s.cikkId, mennyiseg: m, megjegyzes: s.megjegyzes });
    }
    if (sorok.length === 0) return setUzenet("Legalább egy tétel kell");
    setMentes(true);
    try {
      if (urlap.id) {
        await api.put(`/api/raktar/bizonylatok/${urlap.id}`, { datum: urlap.datum, partner: urlap.partner, megjegyzes: urlap.megjegyzes, sorok });
        setSiker(`Módosítva: ${szerk?.irat ?? ""}`);
      } else {
        const r = await api.post<{ bizonylat: Bizonylat }>("/api/raktar/bizonylatok", { gyulekezetId, irany, datum: urlap.datum, partner: urlap.partner, megjegyzes: urlap.megjegyzes, sorok });
        setSiker(`Felvéve: ${r.bizonylat.irat}`);
      }
      setUrlap({ ...uresUrlap(ev), datum: urlap.datum });
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function szerkeszt(b: Bizonylat) {
    setSiker(null);
    setUzenet(null);
    setUrlap({ id: b.id, datum: b.datum, partner: b.partner ?? "", megjegyzes: b.megjegyzes ?? "", sorok: b.sorok.map((s) => ({ cikkId: s.cikkId, mennyiseg: String(s.mennyiseg).replace(".", ","), megjegyzes: s.megjegyzes ?? "" })) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function sztornozas(b: Bizonylat) {
    const ok = window.prompt(`A(z) ${b.irat} bizonylat nem törölhető (a sorszám megmarad), de sztornózható: a mozgásai kikerülnek a készletből.\n\nMiért sztornózod?`);
    if (ok === null) return;
    try {
      await api.post(`/api/raktar/bizonylatok/${b.id}/sztorno`, { ok });
      if (urlap.id === b.id) setUrlap(uresUrlap(ev));
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }
  async function visszaallitas(b: Bizonylat) {
    try {
      await api.post(`/api/raktar/bizonylatok/${b.id}/sztorno-vissza`);
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  return (
    <div className="stack">
      <SzakaszFej
        cim={`${sz.sok} ${ev}`}
        leiras={`${irany === "BEVETEL" ? "A bevételezések" : "A kiadások"} külön vihetők fel, évente újrakezdődő számozással (pl. ${ev}/1). ${irany === "KIADAS" ? "Kiadni csak a készlet erejéig lehet, időrendben ellenőrizve. " : ""}A kifelejtett tétel a dátumától függetlenül pótolható; a bizonylat nem törölhető, csak sztornózható.`}
      >
        <KisStat cim="Következő iratszám" ertek={`${ev}/${adat.kovetkezo[irany]}`} nagy />
      </SzakaszFej>

      {szerkeszthet && (
        <form className={`card stack kv-urlap ${irany === "BEVETEL" ? "kv-urlap--bevetel" : "kv-urlap--kiadas"}${urlap.id ? " kv-urlap--szerk" : ""}`} onSubmit={ment}>
          <UrlapFej cim={urlap.id ? `Módosítás: ${szerk?.irat ?? ""}` : `Új ${sz.egy}`} szerkeszt={!!urlap.id} />
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Dátum</label>
              <input type="date" value={urlap.datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => setUrlap({ ...urlap, datum: e.target.value })} required />
            </div>
            <div className="field kv-s5">
              <label>{sz.partner}</label>
              <input value={urlap.partner} onChange={(e) => setUrlap({ ...urlap, partner: e.target.value })} />
            </div>
            <div className="field kv-s4">
              <label>Megjegyzés</label>
              <input value={urlap.megjegyzes} onChange={(e) => setUrlap({ ...urlap, megjegyzes: e.target.value })} />
            </div>
          </div>
          <SzakaszCim>Tételek</SzakaszCim>
          <div className="kv-sorok">
            {urlap.sorok.map((s, i) => {
              const c = cikkMap.get(s.cikkId);
              return (
                <div key={i} className="kv-sor">
                  <div className="field kv-sor-anyag">
                    <label>Anyag megnevezése *</label>
                    <select value={s.cikkId} onChange={(e) => frissSor(i, { cikkId: e.target.value })}>
                      <option value="">— válassz —</option>
                      {cikkek.map((x) => (
                        <option key={x.id} value={x.id}>{x.megnevezes} ({lej(x.egysegar)} lej/{x.mertekEgyseg}{irany === "KIADAS" ? `, készlet: ${x.keszletSzoveg}` : ""})</option>
                      ))}
                    </select>
                  </div>
                  <div className="field kv-sor-menny">
                    <label>Mennyiség *</label>
                    <input value={s.mennyiseg} onChange={(e) => frissSor(i, { mennyiseg: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" style={{ textAlign: "right" }} />
                  </div>
                  <div className="field kv-sor-me">
                    <label>M.e.</label>
                    <input value={c?.mertekEgyseg ?? ""} readOnly tabIndex={-1} />
                  </div>
                  <div className="field kv-sor-megj">
                    <label>Megjegyzés</label>
                    <input value={s.megjegyzes} onChange={(e) => frissSor(i, { megjegyzes: e.target.value })} />
                  </div>
                  <button type="button" className="btn-icon btn-icon-danger kv-sor-torol" onClick={() => setUrlap({ ...urlap, sorok: urlap.sorok.length > 1 ? urlap.sorok.filter((_, j) => j !== i) : [uresSor()] })} title="Sor eltávolítása" aria-label="Sor eltávolítása">
                    <IconX style={{ width: 18, height: 18 }} />
                  </button>
                </div>
              );
            })}
            <div className="row" style={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setUrlap({ ...urlap, sorok: [...urlap.sorok, uresSor()] })}>
                <IconPlus style={{ width: 18, height: 18 }} /> Sor
              </button>
              <KisStat cim="Összesen" ertek={`${lej(vegosszeg)} lej`} nagy />
            </div>
          </div>
          {cikkek.length === 0 && <Uzenet tone="figyelem">Előbb vegyél fel anyagot a Készlet fülön.</Uzenet>}
          {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
          {siker && <Uzenet tone="ok">{siker}</Uzenet>}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes || cikkek.length === 0}>{urlap.id ? "Módosítás mentése" : "Felvétel"}</button>
            {urlap.id && <button type="button" className="btn btn-secondary" onClick={() => setUrlap(uresUrlap(ev))}>Mégse</button>}
          </UrlapLab>
        </form>
      )}

      <TablaKartya szoveg={sz.sok}>
        <table className="kv-tabla">
          <thead><tr><th>Iratszám</th><th>Dátum</th><th>{sz.partner}</th><th>Tételek</th><th className={`r ${irany === "BEVETEL" ? "kv-bev" : "kv-kia"}`}>Érték</th><th /></tr></thead>
          <tbody>
            {lista.length === 0 && (
              <UresSor colSpan={6} ikon={IconBox} cim={`Még nincs ${sz.egy} a(z) ${ev}. évben`} leiras={szerkeszthet ? "A fenti űrlappal vehető fel; a kifelejtett bizonylat a dátumától függetlenül pótolható." : undefined} />
            )}
            {lista.map((b) => (
              <tr key={b.id} className={`${b.sztorno ? "ik-sztorno" : ""} ${urlap.id === b.id ? "kv-kijelolt" : ""}`}>
                <td style={{ fontWeight: 700 }}>{b.irat}</td>
                <td style={{ whiteSpace: "nowrap" }}>{datumRo(b.datum)}</td>
                <td className="kv-tartalom">{b.partner}{b.sztorno && <div><Pill tone="veszely">Sztornó</Pill> <strong>{b.sztornoOk}</strong></div>}</td>
                <td className="kv-tartalom">{b.sorok.map((s) => `${s.megnevezes}: ${s.mennyisegSzoveg} ${s.mertekEgyseg}`).join("; ")}</td>
                <td className={`r ${irany === "BEVETEL" ? "kv-bev" : "kv-kia"}`}>{lej(b.vegosszeg)}</td>
                <td>
                  <div className="kv-muveletek">
                    {!b.sztorno && <IkonGomb ikon={IconPrinter} cim={`${sz.irat} nyomtatása (két példány egy lapon)`} onClick={() => kiseroNyomtat(gyulekezetNev, b)} />}
                    {szerkeszthet && !b.sztorno && (
                      <>
                        <IkonGomb ikon={IconPencil} cim="Szerkesztés" onClick={() => szerkeszt(b)} />
                        <IkonGomb ikon={IconX} cim="Sztornó (törlés helyett: a sorszám megmarad)" onClick={() => sztornozas(b)} veszely />
                      </>
                    )}
                    {szerkeszthet && b.sztorno && <button className="btn btn-secondary btn-sm" onClick={() => visszaallitas(b)}>Visszaállítás</button>}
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
