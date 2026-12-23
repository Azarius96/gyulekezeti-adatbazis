import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../../lib/api";
import {
  beadvanySzoveg, datumHu, iktatoszam, irattariJel,
  type IktatoEv, type IktatoTetel, type Irany, type Iratgyujto,
} from "./common";
import { iktatoPecset } from "./nyomtatvanyok";
import { BillentyuSugo } from "../../components/gyors/BillentyuSugo";
import { DatumMezo } from "../../components/gyors/DatumMezo";
import { Kombo, javaslatLista } from "../../components/gyors/Kombo";
import { IconMasolas } from "../../components/gyors/ikonok";
import { emlek, emlekbe, norm, urlapBillentyuk, useAutoKitoltes, useElsoMezo, useJavaslatok, useMentesZar } from "../../components/gyors/gyors";
import { IkonGomb, Pill, StatKartya, StatRacs, SzakaszCim, TablaKartya, UresSor, UrlapFej, UrlapLab, Uzenet, Valto } from "../../components/ui/Modul";
import { IconClock, IconInbox, IconPencil, IconPlus, IconPrinter, IconX } from "../../components/icons";
import { maiNap } from "../../lib/datum";

interface Props {
  gyulekezetId: string;
  gyulekezetNev: string;
  ev: number;
  adat: IktatoEv;
  iratgyujtok: Iratgyujto[];
  szerkeszthet: boolean;
  betolt: () => void;
}

interface Urlap {
  id: string | null;
  datum: string;
  irany: Irany;
  valaszE: boolean;
  kuldoIktatoszam: string;
  kuldoKelte: string;
  cim: string;
  targy: string;
  iratgyujto: string;
  lapok: string;
  mellekletekSzama: string;
  elintezesDatuma: string;
  hivatkozas: string;
  megjegyzes: string;
}


/** Az új tétel alapdátuma: ma, ha az az évbe esik és nem korábbi az eddigi legkésőbbinél; különben a legkésőbbi nap (növekvő sorrend). */
function alapDatum(ev: number, utolso: string | null): string {
  const ma = maiNap();
  if (ma.startsWith(String(ev)) && (!utolso || ma >= utolso)) return ma;
  return utolso ?? `${ev}-01-01`;
}

const uresUrlap = (ev: number, utolso: string | null, irany: Irany = "ERKEZETT"): Urlap => ({
  id: null,
  datum: alapDatum(ev, utolso),
  irany,
  valaszE: false,
  kuldoIktatoszam: "",
  kuldoKelte: "",
  cim: "",
  targy: "",
  iratgyujto: "",
  lapok: "1",
  mellekletekSzama: "",
  elintezesDatuma: "",
  hivatkozas: "",
  megjegyzes: "",
});

const hibaSzoveg = (e: unknown) => (e instanceof Error ? e.message : "A mentés nem sikerült");

/** A korábbi iktatásokból levezetett javaslatok (GET /api/javaslatok?terulet=iktato). */
interface Elozmenyek {
  tagok: string[];
  cimek: { cim: string; iratgyujto: string | null }[];
  targyak: { targy: string; iratgyujto: string | null }[];
}

/** Az iktatókönyv: új irat iktatása (automatikus szám) és az év iratainak listája az Excel színeivel. */
export function Iktatokonyv({ gyulekezetId, gyulekezetNev, ev, adat, iratgyujtok, szerkeszthet, betolt }: Props) {
  const utolsoDatum = adat.kovetkezo.utolsoDatum;
  const alapIrany = (): Irany => (emlek<{ irany: Irany }>(gyulekezetId, "iktato").irany === "KULDOTT" ? "KULDOTT" : "ERKEZETT");
  const [urlap, setUrlap] = useState<Urlap>(() => uresUrlap(ev, utolsoDatum, alapIrany()));
  const urlapRef = useRef<HTMLFormElement>(null);
  const fokuszElso = useElsoMezo(urlapRef, szerkeszthet);
  const zar = useMentesZar();
  const autoCim = useAutoKitoltes<Urlap>();
  const autoTargy = useAutoKitoltes<Urlap>();
  const autoValasz = useAutoKitoltes<Urlap>();
  const autoTorol = () => {
    autoCim.torol();
    autoTargy.torol();
    autoValasz.torol();
  };
  const [javaslatok, javaslatokUjra] = useJavaslatok<Elozmenyek>(gyulekezetId, "iktato", szerkeszthet);
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [siker, setSiker] = useState<{ szoveg: string; figyelmeztetesek: string[] } | null>(null);
  const [mentes, setMentes] = useState(false);
  const [szuro, setSzuro] = useState("");

  const gyujtoSzerint = useMemo(() => new Map(iratgyujtok.map((g) => [g.kulcs, g])), [iratgyujtok]);
  const tetelek = adat.tetelek;
  const utolso = tetelek[tetelek.length - 1];
  const valaszLehet = !!utolso && !utolso.sztorno;
  const szerkesztett = urlap.id ? tetelek.find((t) => t.id === urlap.id) : undefined;

  const lathato = useMemo(() => {
    const q = szuro.trim().toLowerCase();
    if (!q) return tetelek;
    return tetelek.filter((t) =>
      [iktatoszam(t), t.cim, t.targy, t.kuldoIktatoszam, t.megjegyzes, t.hivatkozas, t.iratgyujtoNev].some((v) => (v ?? "").toLowerCase().includes(q)),
    );
  }, [tetelek, szuro]);

  // az előnézet: milyen számot kap a most felvitt irat
  const elonezetSzam = urlap.id ? szerkesztett?.szam : urlap.valaszE ? adat.kovetkezo.valaszSzam : adat.kovetkezo.szam;
  const elonezetGyujto = urlap.iratgyujto && !urlap.id ? adat.kovetkezo.gyujto[urlap.iratgyujto] : null;

  /** Az ismert cím / tárgy a legutóbb használt iratgyűjtőt adja (csak üres vagy így kitöltött mezőbe). */
  function gyujtoJavaslat(auto: typeof autoCim, iratgyujto: string | null | undefined): boolean {
    if (urlap.id) return false;
    const valtozas = auto.kitoltes(urlap, { iratgyujto: iratgyujto ?? "" }, uresUrlap(ev, utolsoDatum));
    if (Object.keys(valtozas).length === 0) return false;
    setUrlap((u) => ({ ...u, ...valtozas }));
    return true;
  }

  /** Válasz: a cím és az iratgyűjtő az előző iratból (amíg nincs kézzel kitöltve). */
  function valaszValt(valaszE: boolean) {
    const valtozas = autoValasz.kitoltes(urlap, valaszE && utolso ? { cim: utolso.cim, iratgyujto: utolso.iratgyujto ?? "" } : {}, uresUrlap(ev, utolsoDatum));
    setUrlap((u) => ({ ...u, ...valtozas, valaszE }));
  }

  /** Hasonló irat iktatása: az irány, cím, tárgy és iratgyűjtő az űrlapba kerül (iktatás csak Enterre / gombra). */
  function masol(t: IktatoTetel) {
    setSiker(null);
    setUzenet(null);
    autoTorol();
    setUrlap((u) => ({
      ...uresUrlap(ev, utolsoDatum, t.irany), datum: u.id ? alapDatum(ev, utolsoDatum) : u.datum,
      cim: t.cim, targy: t.targy, iratgyujto: t.iratgyujto ?? "", lapok: String(t.lapok),
    }));
    fokuszElso();
  }
  const utolsoErvenyes = [...tetelek].reverse().find((t) => !t.sztorno);

  function megse() {
    autoTorol();
    setUrlap(uresUrlap(ev, utolsoDatum, alapIrany()));
    setUzenet(null);
    fokuszElso();
  }

  function gyorsBillentyu(e: KeyboardEvent<HTMLFormElement>) {
    if (e.altKey && (e.code === "KeyE" || e.code === "KeyK")) {
      e.preventDefault();
      setUrlap((u) => ({ ...u, irany: e.code === "KeyE" ? "ERKEZETT" : "KULDOTT" }));
    } else if (e.altKey && e.code === "KeyV" && !urlap.id && valaszLehet) {
      e.preventDefault();
      valaszValt(!urlap.valaszE);
    } else if (e.altKey && e.code === "KeyM" && !urlap.id && utolsoErvenyes) {
      e.preventDefault();
      masol(utolsoErvenyes);
    } else urlapBillentyuk(e, urlap.id ? megse : undefined);
  }

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    await zar(mentes_);
  }

  async function mentes_() {
    setUzenet(null);
    setSiker(null);
    const lapok = urlap.lapok.trim() === "" ? 1 : Number(urlap.lapok);
    if (!Number.isInteger(lapok) || lapok < 0) return setUzenet("A lapok száma csak 0 vagy annál nagyobb egész szám lehet");
    if (!urlap.cim.trim()) return setUzenet("A Cím (kitől/kinek) kitöltése kötelező");
    if (!urlap.targy.trim()) return setUzenet("A Tárgykivonat kitöltése kötelező");
    setMentes(true);
    try {
      const kozos = {
        datum: urlap.datum,
        irany: urlap.irany,
        kuldoIktatoszam: urlap.kuldoIktatoszam,
        kuldoKelte: urlap.kuldoKelte,
        cim: urlap.cim,
        targy: urlap.targy,
        iratgyujto: urlap.iratgyujto || null,
        lapok,
        mellekletekSzama: urlap.mellekletekSzama === "" ? null : Number(urlap.mellekletekSzama),
        elintezesDatuma: urlap.elintezesDatuma,
        hivatkozas: urlap.hivatkozas,
        megjegyzes: urlap.megjegyzes,
      };
      if (urlap.id) {
        await api.patch(`/api/iktato/${urlap.id}`, kozos);
        setSiker({ szoveg: `Módosítva: ${elonezetSzam} - ${ev}`, figyelmeztetesek: [] });
      } else {
        const r = await api.post<{ tetel: IktatoTetel; figyelmeztetesek: string[] }>("/api/iktato", { gyulekezetId, valaszE: urlap.valaszE, ...kozos });
        const t = r.tetel;
        setSiker({
          szoveg: `Iktatva: ${iktatoszam(t)}${t.valaszE ? " (válasz)" : ""}${irattariJel(t) ? ` – irattári jel: ${irattariJel(t)}` : ""}`,
          figyelmeztetesek: r.figyelmeztetesek,
        });
      }
      // a következő irat gyakran ugyanarra a napra szól: a dátum és az irány megmarad
      emlekbe(gyulekezetId, "iktato", { irany: urlap.irany });
      autoTorol();
      setUrlap({ ...uresUrlap(ev, utolsoDatum, urlap.irany), datum: urlap.datum });
      fokuszElso();
      javaslatokUjra();
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function szerkeszt(t: IktatoTetel) {
    setSiker(null);
    setUzenet(null);
    autoTorol();
    fokuszElso();
    setUrlap({
      id: t.id,
      datum: t.datum,
      irany: t.irany,
      valaszE: t.valaszE,
      kuldoIktatoszam: t.kuldoIktatoszam ?? "",
      kuldoKelte: t.kuldoKelte ?? "",
      cim: t.cim,
      targy: t.targy,
      iratgyujto: t.iratgyujto ?? "",
      lapok: String(t.lapok),
      mellekletekSzama: t.mellekletekSzama === null ? "" : String(t.mellekletekSzama),
      elintezesDatuma: t.elintezesDatuma ?? "",
      hivatkozas: t.hivatkozas ?? "",
      megjegyzes: t.megjegyzes ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function sztornozas(t: IktatoTetel) {
    const ok = window.prompt(
      `A(z) ${iktatoszam(t)} iktatószámú tétel nem törölhető (a számozásban nem lehet lyuk), de sztornózható: a száma megmarad, „SZTORNÓ” jelzéssel.\n\nMiért sztornózod?`,
    );
    if (ok === null) return;
    try {
      await api.post(`/api/iktato/${t.id}/sztorno`, { ok });
      if (urlap.id === t.id) megse();
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  async function visszaallitas(t: IktatoTetel) {
    try {
      await api.post(`/api/iktato/${t.id}/sztorno-vissza`);
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  const sorOsztaly = (t: IktatoTetel) =>
    [t.sztorno ? "ik-sztorno" : "", urlap.id === t.id ? "kv-kijelolt" : "", t.sor === 1 ? "ik-ujev" : t.valaszE ? "ik-valasz" : t.irany === "ERKEZETT" ? "ik-erkezett" : ""]
      .filter(Boolean)
      .join(" ");

  return (
    <div className="stack">
      <StatRacs>
        <StatKartya cim="Iktatott tételek" ertek={tetelek.length} ikon={IconInbox} szin="indigo" alcim={`Iktatókönyv ${ev}`} />
        <StatKartya cim="Legutóbbi dátum" ertek={utolsoDatum ? datumHu(utolsoDatum) : "–"} ikon={IconClock} szin="muted" />
        <StatKartya cim="Következő iktatószám" ertek={`${adat.kovetkezo.szam} - ${ev}`} ikon={IconPlus} szin="blue" />
        <StatKartya cim="Sztornózott" ertek={tetelek.filter((t) => t.sztorno).length} ikon={IconX} szin="muted" alcim="a számuk megmarad" />
      </StatRacs>
      <p className="kv-urlap-megj">
        Évente újrakezdődő számozás (1-től); a válasz az előző irat számát kapja; a dátumok növekvő sorrendben vihetők fel; tétel nem törölhető, csak sztornózható.
      </p>

      {adat.szamozasHibak.length > 0 && (
        <Uzenet tone="hiba">
          <strong>A számozás ellenőrzése hibát jelez:</strong>
          <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>
            {adat.szamozasHibak.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </Uzenet>
      )}

      {szerkeszthet && (
        <form ref={urlapRef} onKeyDown={gyorsBillentyu} className={`card stack kv-urlap${urlap.irany === "KULDOTT" ? " kv-urlap--kiadas" : ""}${urlap.id ? " kv-urlap--szerk" : ""}`} onSubmit={ment}>
          <UrlapFej
            cim={
              <>
                {urlap.id ? `Tétel módosítása (${iktatoszam({ szam: szerkesztett?.szam ?? 0, ev })})` : "Új irat iktatása"}
                <small>
                  {" "}– iktatószám: <strong style={{ color: "var(--color-text)" }}>{elonezetSzam ?? "?"} - {ev}</strong>
                  {urlap.valaszE && !urlap.id && " (válasz: az előző irat száma)"}
                  {elonezetGyujto ? ` · irattári jel: ${gyujtoSzerint.get(urlap.iratgyujto)?.szam} / ${elonezetGyujto}` : ""}
                </small>
              </>
            }
            szerkeszt={!!urlap.id}
          />
          <SzakaszCim>Az irat</SzakaszCim>
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Irány</label>
              <Valto
                cimke="Irány"
                ertek={urlap.irany}
                setErtek={(v) => setUrlap({ ...urlap, irany: v })}
                lehetosegek={[{ id: "ERKEZETT", cim: "Érkezett" }, { id: "KULDOTT", cim: "Kimenő" }]}
              />
            </div>
            <div className="field kv-s3">
              <label>Érkezés / küldés dátuma</label>
              <DatumMezo value={urlap.datum} min={urlap.id ? `${ev}-01-01` : (utolsoDatum ?? `${ev}-01-01`)} max={`${ev}-12-31`} onChange={(datum) => setUrlap((u) => ({ ...u, datum }))} required />
            </div>
            <div className="field kv-s6">
              <label>Cím (kitől / kinek) *</label>
              <Kombo
                data-elso
                value={urlap.cim}
                onChange={(cim) => setUrlap((u) => ({ ...u, cim }))}
                onKesz={(cim) => gyujtoJavaslat(autoCim, javaslatok?.cimek.find((x) => norm(x.cim) === norm(cim))?.iratgyujto)}
                javaslatok={javaslatLista((javaslatok?.cimek ?? []).map((x) => ({ ertek: x.cim })), javaslatok?.tagok)}
                required
              />
            </div>
            <div className="field kv-s12">
              <label>Tárgykivonat *</label>
              <Kombo
                value={urlap.targy}
                onChange={(targy) => setUrlap((u) => ({ ...u, targy }))}
                onKesz={(targy) => gyujtoJavaslat(autoTargy, javaslatok?.targyak.find((x) => norm(x.targy) === norm(targy))?.iratgyujto)}
                javaslatok={javaslatLista((javaslatok?.targyak ?? []).map((x) => ({ ertek: x.targy })))}
                required
              />
            </div>
            <div className="field kv-s3">
              <label>Küldő iktatószáma</label>
              <input autoComplete="off" value={urlap.kuldoIktatoszam} onChange={(e) => setUrlap({ ...urlap, kuldoIktatoszam: e.target.value })} placeholder="pl. 479/2027" />
            </div>
            <div className="field kv-s3">
              <label>Küldő keltezése</label>
              <DatumMezo value={urlap.kuldoKelte} alap={urlap.datum} onChange={(kuldoKelte) => setUrlap((u) => ({ ...u, kuldoKelte }))} title="Ha üresen hagyod, de a küldő iktatószáma ki van töltve, az érkezés napja lesz." />
            </div>
            {!urlap.id && (
              <label className="kv-jelolo kv-s12" title="A válasz nem kap külön iktatószámot: az előző sor számát viseli (Alt+V)." style={{ gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={urlap.valaszE} disabled={!valaszLehet} onChange={(e) => valaszValt(e.target.checked)} />
                <span>Válasz {valaszLehet ? `(az előző irat száma: ${adat.kovetkezo.valaszSzam})` : utolso ? "(nem lehetséges: az utolsó tétel sztornózott)" : "(nem lehetséges: még nincs előző irat)"}</span>
              </label>
            )}
          </div>
          <SzakaszCim>Irattározás</SzakaszCim>
          <div className="kv-racs">
            <div className="field kv-s5">
              <label>Iratgyűjtő</label>
              <select value={urlap.iratgyujto} onChange={(e) => setUrlap({ ...urlap, iratgyujto: e.target.value })}>
                <option value="">— nincs iratgyűjtő —</option>
                {iratgyujtok.map((g) => (
                  <option key={g.kulcs} value={g.kulcs}>
                    {g.szam} – {g.rovid}
                  </option>
                ))}
              </select>
            </div>
            <div className="field kv-s2">
              <label>Lapok száma</label>
              <input value={urlap.lapok} onChange={(e) => setUrlap({ ...urlap, lapok: e.target.value.replace(/\D/g, "") })} inputMode="numeric" style={{ textAlign: "right" }} />
            </div>
            <div className="field kv-s2">
              <label>Mellékletek száma</label>
              <input value={urlap.mellekletekSzama} onChange={(e) => setUrlap({ ...urlap, mellekletekSzama: e.target.value.replace(/\D/g, "") })} inputMode="numeric" style={{ textAlign: "right" }} placeholder="nem kötelező" />
            </div>
            <div className="field kv-s3">
              <label>Elintézés dátuma</label>
              <DatumMezo value={urlap.elintezesDatuma} min={urlap.datum} alap={urlap.datum} onChange={(elintezesDatuma) => setUrlap((u) => ({ ...u, elintezesDatuma }))} title="Nem kötelező; akkor töltsd ki, amikor az ügyet elintézted." />
            </div>
            <div className="field kv-s12">
              <label>Hivatkozás címe</label>
              <input value={urlap.hivatkozas} onChange={(e) => setUrlap({ ...urlap, hivatkozas: e.target.value })} title="Kimenő iratnál a válaszlevélre felírt iktatószám („lásd …”)." />
            </div>
            <div className="field kv-s12">
              <label>Megjegyzés</label>
              <input value={urlap.megjegyzes} onChange={(e) => setUrlap({ ...urlap, megjegyzes: e.target.value })} />
            </div>
          </div>
          {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
          {siker && (
            <Uzenet tone="ok">
              {siker.szoveg}
              {siker.figyelmeztetesek.map((f) => (
                <div key={f} style={{ color: "var(--color-accent)", marginTop: 4 }}>⚠ {f}</div>
              ))}
            </Uzenet>
          )}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes}>
              {urlap.id ? "Módosítás mentése" : "Iktatás"}
            </button>
            {urlap.id && (
              <button type="button" className="btn btn-secondary" onClick={megse}>
                Mégse
              </button>
            )}
            {!urlap.id && utolsoErvenyes && (
              <button type="button" className="btn btn-secondary" onClick={() => masol(utolsoErvenyes)} title="Az utolsó irat címe, tárgya és iratgyűjtője az űrlapba (Alt+M)">
                Előző megismétlése
              </button>
            )}
          </UrlapLab>
          <BillentyuSugo mentes="iktatás és következő" tovabbi={[["Alt+E / Alt+K", "érkezett / kimenő"], ["Alt+V", "válasz"], ["Alt+M", "előző megismétlése"], ["Esc", "mégse"]]} />
        </form>
      )}

      <div className="kv-szuro">
        <div className="field" style={{ width: 320, maxWidth: "100%" }}>
          <label>Keresés az iktatóban</label>
          <input value={szuro} onChange={(e) => setSzuro(e.target.value)} placeholder="szám, cím, tárgy…" type="search" />
        </div>
        <div className="kv-jelmagyarazat">
          <span><i className="kv-jel kv-jel--erkezett" /> kapott irat</span>
          <span><i className="kv-jel kv-jel--valasz" /> válasz (az előző sor száma)</span>
          <span><i className="kv-jel kv-jel--ujev" /> az év első sora</span>
        </div>
      </div>

      <TablaKartya szoveg="Iktatókönyv">
        <table className="kv-tabla kv-tabla--lap">
          <thead>
            <tr>
              <th>Ikt. sz.</th>
              <th>Dátum</th>
              <th>Beadvány száma és kelte</th>
              <th>Cím (kitől / kinek)</th>
              <th>Tárgykivonat</th>
              <th>Irattári jel</th>
              <th className="r">Lap</th>
              <th className="r">Mell.</th>
              <th>Elintézve</th>
              <th>Megjegyzés</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lathato.length === 0 && (
              <UresSor
                colSpan={11}
                ikon={IconInbox}
                cim={tetelek.length === 0 ? `Még nincs iktatott irat a(z) ${ev}. évben` : "Nincs a keresésnek megfelelő tétel"}
                leiras={tetelek.length === 0 && szerkeszthet ? "Az első irat iktatása a fenti űrlappal történik; a szám automatikusan 1-től indul." : undefined}
              />
            )}
            {lathato.map((t) => (
              <tr key={t.id} className={sorOsztaly(t)}>
                <td className="kv-datum" style={{ fontWeight: 700 }}>{iktatoszam(t)}</td>
                <td data-c="Dátum" style={{ whiteSpace: "nowrap" }}>{datumHu(t.datum)}</td>
                <td data-c="Beadvány száma és kelte">{beadvanySzoveg(t)}</td>
                <td data-c="Cím (kitől / kinek)" className="kv-tartalom kv-lg">
                  {t.cim}
                  {t.irany === "KULDOTT" && <div><Pill tone="info">kimenő irat</Pill></div>}
                  {t.valaszE && !t.sztorno && <div><Pill tone="info">válasz</Pill></div>}
                </td>
                <td data-c="Tárgykivonat" className="kv-tartalom kv-lg">
                  {t.sztorno ? <><Pill tone="veszely">Sztornó</Pill> <strong>{t.sztornoOk}</strong></> : t.targy}
                  {t.hivatkozas && <div className="kv-halvany">lásd: {t.hivatkozas}</div>}
                </td>
                <td data-c="Irattári jel" title={t.iratgyujtoNev ?? undefined}>{irattariJel(t)}</td>
                <td data-c="Lap" className="r">{t.sztorno ? 0 : t.lapok}</td>
                <td data-c="Mellékletek" className="r">{t.mellekletekSzama}</td>
                <td data-c="Elintézve" style={{ whiteSpace: "nowrap" }}>{t.elintezesDatuma && datumHu(t.elintezesDatuma)}</td>
                <td data-c="Megjegyzés" className="kv-tartalom kv-lg">{t.megjegyzes}</td>
                <td className="kv-lg">
                  <div className="kv-muveletek">
                    {!t.sztorno && (
                      <IkonGomb ikon={IconPrinter} cim={t.irany === "ERKEZETT" ? "Iktatópecsét nyomtatása" : "Kimenő irat fejlécének nyomtatása"} onClick={() => iktatoPecset(gyulekezetNev, t)} />
                    )}
                    {szerkeszthet && !t.sztorno && (
                      <>
                        <IkonGomb ikon={IconMasolas} cim="Hasonló irat iktatása (az adatok az űrlapba kerülnek)" onClick={() => { masol(t); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
                        <IkonGomb ikon={IconPencil} cim="Szerkesztés" onClick={() => szerkeszt(t)} />
                        <IkonGomb ikon={IconX} cim="Sztornó (törlés helyett: a szám megmarad, a tétel érvénytelen lesz)" onClick={() => sztornozas(t)} veszely />
                      </>
                    )}
                    {szerkeszthet && t.sztorno && (
                      <button className="btn btn-secondary btn-sm" onClick={() => visszaallitas(t)}>
                        Visszaállítás
                      </button>
                    )}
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
