import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, lej, szamBol } from "../../lib/gyulEv";
import type { Bizonylat, BizonylatAdat, Cikk, Irany } from "./common";
import { kiseroNyomtat } from "./nyomtatvanyok";
import { bizonylatJel } from "../leltar/leltarRend";
import { megjelol } from "../konyveles/useNyomtatas";
import { BillentyuSugo } from "../../components/gyors/BillentyuSugo";
import { DatumMezo } from "../../components/gyors/DatumMezo";
import { Kombo, javaslatLista } from "../../components/gyors/Kombo";
import { ListaValaszto } from "../../components/gyors/ListaValaszto";
import { IconMasolas } from "../../components/gyors/ikonok";
import { datumEmlekbe, emlekDatum, urlapBillentyuk, useElsoMezo, useJavaslatok, useMentesZar } from "../../components/gyors/gyors";
import { IkonGomb, KisStat, Pill, SzakaszCim, SzakaszFej, TablaKartya, UresSor, UrlapFej, UrlapLab, Uzenet } from "../../components/ui/Modul";
import { IconBox, IconPencil, IconPlus, IconPrinter, IconX } from "../../components/icons";
import { maiNap } from "../../lib/datum";
import { nyugtatombNev, TOMB_LAP, type Tomb } from "../../lib/nyugtatomb";

interface SorUrlap { cikkId: string; mennyiseg: string; megjegyzes: string }
interface Urlap { id: string | null; datum: string; partner: string; megjegyzes: string; sorok: SorUrlap[] }

const alapDatum = (ev: number) => (maiNap().startsWith(String(ev)) ? maiNap() : `${ev}-01-01`);
const uresSor = (): SorUrlap => ({ cikkId: "", mennyiseg: "", megjegyzes: "" });
const uresUrlap = (ev: number, datum?: string | null): Urlap => ({ id: null, datum: datum ?? alapDatum(ev), partner: "", megjegyzes: "", sorok: [uresSor()] });
/** A szerkeszthető sorok: a kitöltött sorok után mindig legyen egy üres, hogy Tab-bal folytatni lehessen. */
const uresSorral = (sorok: SorUrlap[]) => (sorok.length === 0 || sorok[sorok.length - 1].cikkId ? [...sorok, uresSor()] : sorok);

/** A korábbi bizonylatokból levezetett javaslatok (GET /api/javaslatok?terulet=raktar). */
interface Elozmenyek {
  tagok: string[];
  partnerek: { irany: Irany; partner: string }[];
  megjegyzesek: string[];
}

const SZOVEG: Record<Irany, { sok: string; egy: string; partner: string; irat: string }> = {
  BEVETEL: { sok: "Bevételezések", egy: "bevételezési bizonylat", partner: "Kitől vettük be", irat: "Bevételezési bizonylat" },
  KIADAS: { sok: "Kiadások", egy: "anyagraktári kiadási utalvány", partner: "Kinek adtuk ki", irat: "Kiadási utalvány" },
};

/**
 * Bevételezési bizonylatok / kiadási utalványok (egy irány): évente külön számozva; a készlet semmilyen napon sem mehet
 * negatívba, a kifelejtett bevétel vagy kiadás viszont a dátumától függetlenül bármikor pótolható.
 */
export function BizonylatFul({
  irany, gyulekezetId, gyulekezetNev, ev, adat, cikkek, tombok, szerkeszthet, betolt,
}: { irany: Irany; gyulekezetId: string; gyulekezetNev: string; ev: number; adat: BizonylatAdat; cikkek: Cikk[]; tombok: Tomb[]; szerkeszthet: boolean; betolt: () => void }) {
  const [urlap, setUrlap] = useState<Urlap>(() => uresUrlap(ev));
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [siker, setSiker] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  const sz = SZOVEG[irany];
  const urlapRef = useRef<HTMLFormElement>(null);
  const fokuszElso = useElsoMezo(urlapRef, szerkeszthet);
  const zar = useMentesZar();
  const [javaslatok, javaslatokUjra] = useJavaslatok<Elozmenyek>(gyulekezetId, "raktar", szerkeszthet);
  useEffect(() => setUrlap(uresUrlap(ev, emlekDatum(gyulekezetId, "raktar", ev))), [ev, gyulekezetId, irany]);

  // a legfrissebb felül
  const lista = adat.bizonylatok.filter((b) => b.irany === irany).sort((a, b) => b.datum.localeCompare(a.datum) || b.sorszam - a.sorszam);
  const cikkMap = useMemo(() => new Map(cikkek.map((c) => [c.id, c])), [cikkek]);
  const szerk = urlap.id ? lista.find((b) => b.id === urlap.id) : undefined;
  const vegosszeg = urlap.sorok.reduce((o, s) => {
    const c = cikkMap.get(s.cikkId);
    const m = szamBol(s.mennyiseg);
    return c && m ? o + Math.round(m * c.egysegar * 100) : o;
  }, 0) / 100;

  const frissSor = (i: number, resz: Partial<SorUrlap>) =>
    setUrlap((u) => ({ ...u, sorok: uresSorral(u.sorok.map((s, j) => (j === i ? { ...s, ...resz } : s))) }));
  const torolSor = (i: number) => setUrlap((u) => ({ ...u, sorok: u.sorok.length > 1 ? u.sorok.filter((_, j) => j !== i) : [uresSor()] }));
  const cikkValasztek = useMemo(
    () => cikkek.map((x) => ({ ertek: x.id, felirat: `${x.megnevezes} (${lej(x.egysegar)} lej/${x.mertekEgyseg}${irany === "KIADAS" ? `, készlet: ${x.keszletSzoveg}` : ""})` })),
    [cikkek, irany],
  );

  const tombAnyag = (cikkId: string) => nyugtatombNev(cikkMap.get(cikkId)?.nev ?? "");

  /** Nyugtatömbnél elég az első sorszámot beírni: a vége a tömbök számából adódik (1 tömb = 50 lap). */
  function teljesTartomany(s: SorUrlap): string {
    const db = szamBol(s.mennyiseg);
    const m = /^\s*(\d{3,9})\s*-?\s*$/.exec(s.megjegyzes);
    if (!tombAnyag(s.cikkId) || !m || !db || !Number.isInteger(db)) return s.megjegyzes;
    return `${m[1]}-${String(Number(m[1]) + db * TOMB_LAP - 1).padStart(m[1].length, "0")}`;
  }
  function tartomanyKiegeszit(i: number) {
    const megjegyzes = teljesTartomany(urlap.sorok[i]);
    if (megjegyzes !== urlap.sorok[i].megjegyzes) frissSor(i, { megjegyzes });
  }

  /** Anyagválasztás: nyugtatömb kiadásánál a raktárban soron következő tömb tartománya kerül a sorba. */
  function anyagValaszt(i: number, cikkId: string) {
    const s = urlap.sorok[i];
    const kovetkezo = irany === "KIADAS" && tombAnyag(cikkId) && !s.megjegyzes
      ? tombok.find((t) => t.sajat && t.cikkId === cikkId && !t.kiadas && !urlap.sorok.some((x) => x.megjegyzes === `${t.tol}-${t.ig}`))
      : undefined;
    frissSor(i, { cikkId, ...(kovetkezo ? { megjegyzes: `${kovetkezo.tol}-${kovetkezo.ig}`, mennyiseg: s.mennyiseg || "1" } : {}) });
  }

  /** Egy korábbi bizonylat partnere és sorai az űrlapba (a dátum marad; felvétel csak Enterre / gombra). */
  function masol(b: Bizonylat) {
    setSiker(null);
    setUzenet(null);
    setUrlap((u) => ({
      ...uresUrlap(ev, u.datum),
      partner: b.partner ?? "",
      megjegyzes: b.megjegyzes ?? "",
      sorok: uresSorral(b.sorok.map((s) => ({ cikkId: s.cikkId, mennyiseg: String(s.mennyiseg).replace(".", ","), megjegyzes: s.megjegyzes ?? "" }))),
    }));
    fokuszElso();
  }
  const utolso = [...lista].filter((b) => !b.sztorno).sort((a, b) => b.sorszam - a.sorszam)[0];

  function megse() {
    setUrlap(uresUrlap(ev, emlekDatum(gyulekezetId, "raktar", ev)));
    setUzenet(null);
    fokuszElso();
  }

  function gyorsBillentyu(e: KeyboardEvent<HTMLFormElement>) {
    if (e.altKey && e.code === "KeyM" && !urlap.id && utolso) {
      e.preventDefault();
      masol(utolso);
    } else urlapBillentyuk(e, urlap.id ? megse : undefined);
  }

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    await zar(mentes_);
  }

  async function mentes_() {
    setUzenet(null);
    setSiker(null);
    const sorok: { cikkId: string; mennyiseg: number; megjegyzes: string }[] = [];
    for (const [i, s] of urlap.sorok.entries()) {
      if (!s.cikkId && !s.mennyiseg.trim()) continue; // üres sor kimarad
      const m = szamBol(s.mennyiseg);
      if (!s.cikkId) return setUzenet(`A(z) ${i + 1}. sorban válaszd ki az anyagot`);
      if (m === null || m <= 0) return setUzenet(`A(z) ${i + 1}. sorban a mennyiség legyen nullánál nagyobb szám`);
      sorok.push({ cikkId: s.cikkId, mennyiseg: m, megjegyzes: teljesTartomany(s) });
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
      datumEmlekbe(gyulekezetId, "raktar", urlap.datum);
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

  function szerkeszt(b: Bizonylat) {
    setSiker(null);
    setUzenet(null);
    fokuszElso();
    setUrlap({ id: b.id, datum: b.datum, partner: b.partner ?? "", megjegyzes: b.megjegyzes ?? "", sorok: b.sorok.map((s) => ({ cikkId: s.cikkId, mennyiseg: String(s.mennyiseg).replace(".", ","), megjegyzes: s.megjegyzes ?? "" })) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function sztornozas(b: Bizonylat) {
    const ok = window.prompt(`A(z) ${b.irat} bizonylat nem törölhető (a sorszám megmarad), de sztornózható: a mozgásai kikerülnek a készletből.\n\nMiért sztornózod?`);
    if (ok === null) return;
    try {
      await api.post(`/api/raktar/bizonylatok/${b.id}/sztorno`, { ok });
      if (urlap.id === b.id) megse();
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
        <form ref={urlapRef} onKeyDown={gyorsBillentyu} className={`card stack kv-urlap ${irany === "BEVETEL" ? "kv-urlap--bevetel" : "kv-urlap--kiadas"}${urlap.id ? " kv-urlap--szerk" : ""}`} onSubmit={ment}>
          <UrlapFej cim={urlap.id ? `Módosítás: ${szerk?.irat ?? ""}` : `Új ${sz.egy}`} szerkeszt={!!urlap.id} />
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Dátum</label>
              <DatumMezo value={urlap.datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(datum) => setUrlap((u) => ({ ...u, datum }))} required />
            </div>
            <div className="field kv-s5">
              <label>{sz.partner}</label>
              <Kombo
                data-elso
                value={urlap.partner}
                onChange={(partner) => setUrlap((u) => ({ ...u, partner }))}
                javaslatok={javaslatLista((javaslatok?.partnerek ?? []).filter((x) => x.irany === irany).map((x) => ({ ertek: x.partner })), javaslatok?.tagok)}
              />
            </div>
            <div className="field kv-s4">
              <label>Megjegyzés</label>
              <Kombo value={urlap.megjegyzes} onChange={(megjegyzes) => setUrlap((u) => ({ ...u, megjegyzes }))} javaslatok={javaslatLista([], javaslatok?.megjegyzesek)} />
            </div>
          </div>
          <SzakaszCim>Tételek</SzakaszCim>
          <div className="kv-sorok">
            {urlap.sorok.map((s, i) => {
              const c = cikkMap.get(s.cikkId);
              return (
                <div
                  key={i}
                  className="kv-sor"
                  onKeyDown={(k) => {
                    if (k.altKey && (k.key === "Delete" || k.key === "Backspace")) {
                      k.preventDefault();
                      torolSor(i);
                    }
                  }}
                >
                  <div className="field kv-sor-anyag">
                    <label>Anyag megnevezése *</label>
                    <ListaValaszto value={s.cikkId} onChange={(cikkId) => anyagValaszt(i, cikkId)} valasztek={cikkValasztek} placeholder="név…" cimke="Anyag megnevezése" />
                  </div>
                  <div className="field kv-sor-menny">
                    <label>Mennyiség *</label>
                    <input value={s.mennyiseg} onChange={(e) => frissSor(i, { mennyiseg: e.target.value.replace(/[^\d.,]/g, "") })} onBlur={() => tartomanyKiegeszit(i)} inputMode="decimal" style={{ textAlign: "right" }} />
                  </div>
                  <div className="field kv-sor-me">
                    <label>M.e.</label>
                    <input value={c?.mertekEgyseg ?? ""} readOnly tabIndex={-1} />
                  </div>
                  <div className="field kv-sor-megj">
                    <label>{tombAnyag(s.cikkId) ? "Sorszámtartomány" : "Megjegyzés"}</label>
                    <input
                      value={s.megjegyzes}
                      onChange={(e) => frissSor(i, { megjegyzes: e.target.value })}
                      onBlur={() => tartomanyKiegeszit(i)}
                      placeholder={tombAnyag(s.cikkId) ? "első szám, pl. 21001" : undefined}
                    />
                  </div>
                  <button type="button" tabIndex={-1} className="btn-icon btn-icon-danger kv-sor-torol" onClick={() => torolSor(i)} title="Sor eltávolítása (Alt+Delete)" aria-label="Sor eltávolítása">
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
            {urlap.id && <button type="button" className="btn btn-secondary" onClick={megse}>Mégse</button>}
            {!urlap.id && utolso && (
              <button type="button" className="btn btn-secondary" onClick={() => masol(utolso)} title="Az utolsó bizonylat partnere és sorai az űrlapba (Alt+M)">
                Előző megismétlése
              </button>
            )}
          </UrlapLab>
          <BillentyuSugo tovabbi={[["Alt+Delete", "sor törlése"], ["Alt+M", "előző megismétlése"], ["Esc", "mégse"]]} />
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
                    {!b.sztorno && <IkonGomb ikon={IconPrinter} cim={`${sz.irat} nyomtatása (két példány egy lapon)`} onClick={() => { kiseroNyomtat(gyulekezetNev, b); if (szerkeszthet) void megjelol(gyulekezetId, [bizonylatJel(b)]); }} />}
                    {szerkeszthet && !b.sztorno && <IkonGomb ikon={IconMasolas} cim="Hasonló bizonylat (a sorok az űrlapba kerülnek)" onClick={() => { masol(b); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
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
