import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../../lib/api";
import { datumRo, hibaSzoveg, lej, szamBol } from "../../lib/gyulEv";
import { IkonGomb, Pill, StatKartya, StatRacs, SzakaszCim, TablaKartya, UresSor, UrlapFej, UrlapLab, Uzenet } from "../../components/ui/Modul";
import { IconBox, IconHome, IconLeltar, IconPencil, IconScale, IconTrash, IconX } from "../../components/icons";
import { CSOPORTOK, KIS_ERTEK_HATAR, csoportNev, type Csoport, type LeltarValasz, type Targy } from "./common";
import { parsePenz } from "../konyveles/common";
import { BillentyuSugo } from "../../components/gyors/BillentyuSugo";
import { DatumMezo } from "../../components/gyors/DatumMezo";
import { Kombo, javaslatLista } from "../../components/gyors/Kombo";
import { IconMasolas } from "../../components/gyors/ikonok";
import { norm, urlapBillentyuk, useAutoKitoltes, useElsoMezo, useJavaslatok, useMentesZar } from "../../components/gyors/gyors";

interface Props {
  gyulekezetId: string;
  adat: LeltarValasz;
  szerkeszthet: boolean;
  betolt: () => void;
  selejtez: (targyId: string) => void;
}

const URES = {
  id: null as string | null,
  leltariSzam: "",
  csoport: "INGOSAG" as Csoport,
  megnevezes: "",
  leiras: "",
  mertekEgyseg: "db",
  mennyiseg: "1",
  egysegErtek: "",
  beszerzesDatuma: "",
  beszerzesModja: "",
  hely: "",
  megjegyzes: "",
  vedett: false,
};

const vesszos = (n: number) => String(n).replace(".", ",");

/** A korábbi tárgyakból levezetett javaslatok (GET /api/javaslatok?terulet=leltar). */
interface Elozmenyek {
  megnevezesek: { megnevezes: string; csoport: Csoport; mertekEgyseg: string; hely: string | null; beszerzesModja: string | null }[];
  helyek: string[];
  egysegek: string[];
  modok: string[];
}
const BESZERZES_MODOK = ["Vásárlás", "Adomány", "Örökség", "Saját készítés", "Visszaszolgáltatás"];

/** A leltári tárgyak nyilvántartása: felvitel, módosítás, a három tárgycsoport értéke és a lista. */
export function TargyakFul({ gyulekezetId, adat, szerkeszthet, betolt, selejtez }: Props) {
  const [urlap, setUrlap] = useState(URES);
  const [hiba, setHiba] = useState<string | null>(null);
  const [siker, setSiker] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  const [keres, setKeres] = useState("");
  const [csoport, setCsoport] = useState<Csoport | "">("");
  const urlapRef = useRef<HTMLFormElement>(null);
  const fokuszElso = useElsoMezo(urlapRef, szerkeszthet);
  const zar = useMentesZar();
  const auto = useAutoKitoltes<typeof URES>();
  /** Az űrlap alaphelyzete (sorozatos felvitelnél az előző tételből átvett értékekkel): ezeket a javaslat felülírhatja. */
  const alap = useRef(URES);
  const [javaslatok, javaslatokUjra] = useJavaslatok<Elozmenyek>(gyulekezetId, "leltar", szerkeszthet);
  const uj = (ertekek: typeof URES = URES) => {
    auto.torol();
    alap.current = ertekek;
    setUrlap(ertekek);
  };

  const targyak = adat.targyak;
  const osszeg = (c?: Csoport) => targyak.filter((t) => !c || t.csoport === c).reduce((o, t) => o + Math.round(t.ertek * 100), 0) / 100;
  const darab = (c: Csoport) => targyak.filter((t) => t.csoport === c && t.maradek > 0).length;

  const lathato = useMemo(() => {
    const q = keres.trim().toLowerCase();
    return targyak.filter(
      (t) =>
        (!csoport || t.csoport === csoport) &&
        (!q || [String(t.leltariSzam), t.megnevezes, t.leiras, t.hely, t.megjegyzes, t.beszerzesModja].some((v) => (v ?? "").toLowerCase().includes(q))),
    );
  }, [targyak, keres, csoport]);

  const egysegPenz = parsePenz(urlap.egysegErtek);
  const egyseg = Number.isFinite(egysegPenz) ? egysegPenz : null;
  const mennyiseg = szamBol(urlap.mennyiseg);

  function megnevezesKesz(megnevezes: string): boolean {
    if (urlap.id) return false;
    const t = javaslatok?.megnevezesek.find((x) => norm(x.megnevezes) === norm(megnevezes));
    const valtozas = auto.kitoltes(
      urlap,
      t ? { csoport: t.csoport, mertekEgyseg: t.mertekEgyseg, hely: t.hely ?? "", beszerzesModja: t.beszerzesModja ?? "" } : {},
      alap.current,
    );
    if (Object.keys(valtozas).length === 0) return false;
    setUrlap((u) => ({ ...u, ...valtozas }));
    return true;
  }

  /** Hasonló tárgy felvitele: minden adat az űrlapba, a leltári szám kivételével (mentés csak Enterre / gombra). */
  function masol(t: Targy) {
    setHiba(null);
    setSiker(null);
    uj({
      ...URES, csoport: t.csoport, megnevezes: t.megnevezes, leiras: t.leiras ?? "", mertekEgyseg: t.mertekEgyseg, mennyiseg: vesszos(t.mennyiseg),
      egysegErtek: vesszos(t.egysegErtek), beszerzesDatuma: t.beszerzesDatuma ?? "", beszerzesModja: t.beszerzesModja ?? "", hely: t.hely ?? "",
      megjegyzes: t.megjegyzes ?? "", vedett: t.vedett,
    });
    fokuszElso();
  }
  const utolso = [...targyak].sort((a, b) => b.leltariSzam - a.leltariSzam)[0];

  function megse() {
    uj();
    setHiba(null);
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
    setHiba(null);
    setSiker(null);
    if (!urlap.megnevezes.trim()) return setHiba("A megnevezés kitöltése kötelező");
    if (mennyiseg === null || !(mennyiseg > 0)) return setHiba("A mennyiség legyen nullánál nagyobb szám");
    if (egyseg === null || egyseg < 0) return setHiba("Az egységérték nulla vagy pozitív szám legyen (lejben)");
    const szam = urlap.leltariSzam.trim() === "" ? null : Number(urlap.leltariSzam);
    const kozos = {
      ...(szam === null ? {} : { leltariSzam: szam }),
      csoport: urlap.csoport,
      megnevezes: urlap.megnevezes,
      leiras: urlap.leiras,
      mertekEgyseg: urlap.mertekEgyseg,
      mennyiseg,
      egysegErtek: egyseg,
      beszerzesDatuma: urlap.beszerzesDatuma,
      beszerzesModja: urlap.beszerzesModja,
      hely: urlap.hely,
      megjegyzes: urlap.megjegyzes,
      vedett: urlap.vedett,
    };
    setMentes(true);
    try {
      if (urlap.id) await api.patch(`/api/leltar/${urlap.id}`, kozos);
      else await api.post("/api/leltar", { gyulekezetId, ...kozos });
      setSiker(`${urlap.id ? "Módosítva" : "Leltárba véve"}: ${urlap.megnevezes}`);
      // sorozatos felvitelnél a csoport, a hely és a beszerzés adatai megmaradnak
      uj(
        urlap.id
          ? URES
          : { ...URES, csoport: urlap.csoport, hely: urlap.hely, beszerzesDatuma: urlap.beszerzesDatuma, beszerzesModja: urlap.beszerzesModja },
      );
      fokuszElso();
      javaslatokUjra();
      betolt();
    } catch (err) {
      setHiba(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function szerkeszt(t: Targy) {
    setHiba(null);
    setSiker(null);
    auto.torol();
    fokuszElso();
    setUrlap({
      id: t.id,
      leltariSzam: String(t.leltariSzam),
      csoport: t.csoport,
      megnevezes: t.megnevezes,
      leiras: t.leiras ?? "",
      mertekEgyseg: t.mertekEgyseg,
      mennyiseg: vesszos(t.mennyiseg),
      egysegErtek: vesszos(t.egysegErtek),
      beszerzesDatuma: t.beszerzesDatuma ?? "",
      beszerzesModja: t.beszerzesModja ?? "",
      hely: t.hely ?? "",
      megjegyzes: t.megjegyzes ?? "",
      vedett: t.vedett,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function torol(t: Targy) {
    if (
      !window.confirm(
        `Törlöd ezt a tételt: ${t.leltariSzam}. ${t.megnevezes}?\n\nCsak tévedésből felvett tételt törölj (a papírkosárba kerül, visszaállítható). Ami ténylegesen kikerült a leltárból, azt presbiteri határozattal selejtezni kell.`,
      )
    )
      return;
    setHiba(null);
    setSiker(null);
    try {
      await api.delete(`/api/leltar/${t.id}`);
      if (urlap.id === t.id) uj();
      betolt();
    } catch (err) {
      setHiba(hibaSzoveg(err));
      window.alert(hibaSzoveg(err)); // a lista alsó soránál az űrlapnál megjelenő hiba nem látszana
    }
  }

  return (
    <div className="stack">
      <StatRacs>
        <StatKartya cim="Ingatlanok" ertek={lej(osszeg("INGATLAN"))} egyseg="lej" ikon={IconHome} szin="blue" alcim={`${darab("INGATLAN")} tétel`} />
        <StatKartya cim="Ingóságok" ertek={lej(osszeg("INGOSAG"))} egyseg="lej" ikon={IconBox} szin="purple" alcim={`${darab("INGOSAG")} tétel`} />
        <StatKartya cim="Kis értékű tárgyak" ertek={lej(osszeg("KIS_ERTEKU"))} egyseg="lej" ikon={IconScale} szin="teal" alcim={`${darab("KIS_ERTEKU")} tétel`} />
        <StatKartya cim="Leltári érték összesen" ertek={lej(osszeg())} egyseg="lej" ikon={IconLeltar} szin="orange" alcim="a selejtezettek nélkül" />
      </StatRacs>

      {szerkeszthet && (
        <form ref={urlapRef} onKeyDown={gyorsBillentyu} className={`card stack kv-urlap${urlap.id ? " kv-urlap--szerk" : ""}`} onSubmit={ment}>
          <UrlapFej cim={urlap.id ? "Leltári tárgy módosítása" : "Új leltári tárgy"} szerkeszt={!!urlap.id} />
          <SzakaszCim>A tárgy</SzakaszCim>
          <div className="kv-racs">
            <div className="field kv-s6">
              <label>Megnevezés *</label>
              <Kombo
                data-elso
                value={urlap.megnevezes}
                onChange={(megnevezes) => setUrlap((u) => ({ ...u, megnevezes }))}
                onKesz={megnevezesKesz}
                javaslatok={javaslatLista((javaslatok?.megnevezesek ?? []).map((x) => ({ ertek: x.megnevezes, reszlet: x.hely ?? undefined })))}
                required
                maxLength={200}
              />
            </div>
            <div className="field kv-s3">
              <label>Mennyiség *</label>
              <input autoComplete="off" value={urlap.mennyiseg} onChange={(e) => setUrlap({ ...urlap, mennyiseg: e.target.value })} inputMode="decimal" style={{ textAlign: "right" }} required />
            </div>
            <div className="field kv-s3">
              <label>Mértékegység</label>
              <Kombo value={urlap.mertekEgyseg} onChange={(mertekEgyseg) => setUrlap((u) => ({ ...u, mertekEgyseg }))} javaslatok={javaslatLista([], [...(javaslatok?.egysegek ?? []), "db", "m", "m²", "kg"])} maxLength={20} />
            </div>
            <div className="field kv-s3">
              <label>Egységérték (lej) *</label>
              <input
                autoComplete="off"
                value={urlap.egysegErtek}
                onChange={(e) => setUrlap({ ...urlap, egysegErtek: e.target.value })}
                inputMode="decimal"
                placeholder="0,00"
                style={{ textAlign: "right" }}
                aria-invalid={(urlap.egysegErtek.trim() !== "" && egyseg === null) || undefined}
                required
              />
              {urlap.egysegErtek.trim() !== "" && egyseg === null && <span className="kv-mezohiba">Pl. 1234,50</span>}
            </div>
            <div className="field kv-s3">
              <label>Összérték (lej)</label>
              <input value={mennyiseg !== null && egyseg !== null ? lej(mennyiseg * egyseg) : ""} readOnly tabIndex={-1} style={{ textAlign: "right" }} />
            </div>
            <div className="field kv-s6">
              <label>Tárgycsoport</label>
              <select value={urlap.csoport} onChange={(e) => setUrlap({ ...urlap, csoport: e.target.value as Csoport })}>
                {CSOPORTOK.map((c) => (
                  <option key={c.id} value={c.id}>{c.nev}</option>
                ))}
              </select>
            </div>
            <div className="field kv-s8">
              <label>Leírás (anyag, méret, ismertetőjegyek)</label>
              <input autoComplete="off" value={urlap.leiras} onChange={(e) => setUrlap({ ...urlap, leiras: e.target.value })} maxLength={1000} />
            </div>
            <div className="field kv-s4">
              <label>Leltári szám (automatikus)</label>
              <input tabIndex={-1} autoComplete="off" value={urlap.leltariSzam} onChange={(e) => setUrlap({ ...urlap, leltariSzam: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder={String(adat.kovetkezoSzam)} title="Üresen hagyva a következő szabad számot kapja." />
            </div>
          </div>
          <SzakaszCim>Beszerzés és hely</SzakaszCim>
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Beszerzés dátuma</label>
              <DatumMezo value={urlap.beszerzesDatuma} onChange={(beszerzesDatuma) => setUrlap((u) => ({ ...u, beszerzesDatuma }))} title="Ha nem ismert, maradhat üresen: a tárgy a korábbi évek állományához számít. Pl. 12.5 vagy 2019.12.5" />
            </div>
            <div className="field kv-s3">
              <label>Beszerzés módja</label>
              <Kombo value={urlap.beszerzesModja} onChange={(beszerzesModja) => setUrlap((u) => ({ ...u, beszerzesModja }))} javaslatok={javaslatLista([], [...(javaslatok?.modok ?? []), ...BESZERZES_MODOK])} maxLength={100} />
            </div>
            <div className="field kv-s6">
              <label>Hol található</label>
              <Kombo value={urlap.hely} onChange={(hely) => setUrlap((u) => ({ ...u, hely }))} javaslatok={javaslatLista([], javaslatok?.helyek)} placeholder="pl. templom, parókia irodája" maxLength={200} />
            </div>
            <div className="field kv-s12">
              <label>Megjegyzés</label>
              <input autoComplete="off" value={urlap.megjegyzes} onChange={(e) => setUrlap({ ...urlap, megjegyzes: e.target.value })} maxLength={1000} />
            </div>
            <label className="kv-jelolo kv-s12" style={{ gridColumn: "1 / -1" }}>
              <input type="checkbox" checked={urlap.vedett} onChange={(e) => setUrlap({ ...urlap, vedett: e.target.checked })} />
              <span>Klenódium, textília vagy történeti értékű tárgy (nem selejtezhető)</span>
            </label>
          </div>
          {egyseg !== null && urlap.csoport === "INGOSAG" && egyseg < KIS_ERTEK_HATAR && egyseg > 0 && !urlap.vedett && (
            <Uzenet tone="info" gomb={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setUrlap((u) => ({ ...u, csoport: "KIS_ERTEKU" }))}>Átteszem</button>}>
              A {lej(KIS_ERTEK_HATAR)} lej alatti egységértékű tárgy általában a „Kis értékű leltári tárgyak” közé tartozik.
            </Uzenet>
          )}
          {egyseg !== null && urlap.csoport === "KIS_ERTEKU" && egyseg >= KIS_ERTEK_HATAR && (
            <Uzenet tone="figyelem">{lej(KIS_ERTEK_HATAR)} lejtől a tárgy nem kis értékű: válaszd az „Ingóságok” (vagy „Ingatlanok”) csoportot.</Uzenet>
          )}
          {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
          {siker && <Uzenet tone="ok">{siker}</Uzenet>}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes}>
              {urlap.id ? "Módosítás mentése" : "Leltárba vétel"}
            </button>
            {urlap.id && (
              <button type="button" className="btn btn-secondary" onClick={megse}>
                Mégse
              </button>
            )}
            {!urlap.id && utolso && (
              <button type="button" className="btn btn-secondary" onClick={() => masol(utolso)} title="A legutóbb felvett tárgy adatai az űrlapba (Alt+M)">
                Előző megismétlése
              </button>
            )}
          </UrlapLab>
          <BillentyuSugo tovabbi={[["Alt+M", "előző megismétlése"], ["Esc", "mégse"]]} />
        </form>
      )}

      <div className="kv-szuro">
        <div className="field" style={{ width: 300, maxWidth: "100%" }}>
          <label>Keresés a leltárban</label>
          <input type="search" value={keres} onChange={(e) => setKeres(e.target.value)} placeholder="szám, megnevezés, hely…" />
        </div>
        <div className="field" style={{ width: 260, maxWidth: "100%" }}>
          <label>Tárgycsoport</label>
          <select value={csoport} onChange={(e) => setCsoport(e.target.value as Csoport | "")}>
            <option value="">Mind</option>
            {CSOPORTOK.map((c) => (
              <option key={c.id} value={c.id}>{c.nev}</option>
            ))}
          </select>
        </div>
      </div>

      <TablaKartya szoveg="Leltári tárgyak">
        <table className="kv-tabla kv-tabla--lap">
          <thead>
            <tr>
              <th>Lelt. sz.</th>
              <th>Megnevezés</th>
              <th>Tárgycsoport</th>
              <th className="r">Mennyiség</th>
              <th className="r">Egységérték</th>
              <th className="r">Érték</th>
              <th>Beszerzés</th>
              <th>Hely</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lathato.length === 0 && (
              <UresSor
                colSpan={9}
                ikon={IconLeltar}
                cim={targyak.length === 0 ? "Még üres a leltár" : "Nincs a keresésnek megfelelő tárgy"}
                leiras={targyak.length === 0 && szerkeszthet ? "Az első tárgy a fenti űrlappal vehető leltárba; a leltári számot automatikusan kapja." : undefined}
              />
            )}
            {lathato.map((t) => (
              <tr key={t.id} className={urlap.id === t.id ? "kv-kijelolt" : t.maradek <= 0 ? "kv-halvany" : undefined}>
                <td className="kv-datum" style={{ fontWeight: 700 }}>{t.leltariSzam}.</td>
                <td data-c="Megnevezés" className="kv-tartalom kv-lg">
                  <strong>{t.megnevezes}</strong>
                  {t.leiras && <div className="kv-halvany">{t.leiras}</div>}
                  {t.megjegyzes && <div className="kv-halvany">{t.megjegyzes}</div>}
                  {t.vedett && <div><Pill tone="info">nem selejtezhető</Pill></div>}
                </td>
                <td data-c="Tárgycsoport">{csoportNev(t.csoport)}</td>
                <td data-c="Mennyiség" className="r" style={{ whiteSpace: "nowrap" }}>
                  {t.maradekSzoveg} {t.mertekEgyseg}
                  {t.selejtezett > 0 && <div><Pill tone="figyelem">{t.maradek <= 0 ? "selejtezve" : `${vesszos(t.selejtezett)} selejtezve`}</Pill></div>}
                </td>
                <td data-c="Egységérték" className="r" style={{ whiteSpace: "nowrap" }}>{lej(t.egysegErtek)}</td>
                <td data-c="Érték" className="r" style={{ whiteSpace: "nowrap", fontWeight: 700 }}>{lej(t.ertek)}</td>
                <td data-c="Beszerzés">
                  {[t.beszerzesDatuma && datumRo(t.beszerzesDatuma), t.beszerzesModja].filter(Boolean).join(" · ")}
                </td>
                <td data-c="Hely" className="kv-tartalom">{t.hely}</td>
                <td className="kv-lg">
                  {szerkeszthet && (
                    <div className="kv-muveletek">
                      <IkonGomb ikon={IconMasolas} cim="Hasonló tárgy felvitele" onClick={() => { masol(t); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
                      <IkonGomb ikon={IconPencil} cim="Szerkesztés" onClick={() => szerkeszt(t)} />
                      {!t.vedett && t.maradek > 0 && <IkonGomb ikon={IconX} cim="Selejtezés (presbiteri határozattal)" onClick={() => selejtez(t.id)} />}
                      <IkonGomb ikon={IconTrash} cim="Tévedésből felvett tétel törlése (papírkosár)" onClick={() => torol(t)} veszely />
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablaKartya>
      {!szerkeszthet && hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
    </div>
  );
}
