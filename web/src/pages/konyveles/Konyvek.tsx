import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import {
  HONAPOK, IRAT_TIPUSOK, atvezetes, datumHu, elojeles, elsoNegativNap, kerek, parsePenz, penz, szamlaTetelei, tetelCsoportok, tetelNev, useFejlec,
  type EvAdat, type Szamla, type Tabla, type Tetel,
  devizaLej,
} from "./common";
import { kiseroivNap } from "./nyomtatvanyok";
import { KONYVELESI_SZABALYOK, TETEL_SUGO } from "./szabalyok";
import {
  IkonGomb, KisStat, Osszecsukhato, Pill, StatKartya, StatRacs, SzakaszCim, TablaKartya, TabSav, UresSor, Uzenet, UrlapFej, UrlapLab, Valto,
  type FulDef,
} from "../../components/ui/Modul";
import { IconAlertTriangle, IconCheck, IconInbox, IconInfo, IconLedger, IconPencil, IconPlus, IconPrinter, IconScale, IconTrendDown, IconTrash, IconTrendUp, IconWallet } from "../../components/icons";

interface Props {
  gyulekezetId: string;
  gyulekezetNev: string;
  ev: number;
  adat: EvAdat;
  tabla: Tabla;
  szerkeszthet: boolean;
  betolt: () => void;
  /** A Hibák fülre ugrik (a negatív egyenleg figyelmeztetéséhez). */
  hibakraUgras?: () => void;
  /** Az évi ellenőrzés összes találata (az összegző kártyához); null = még nem töltődött be. */
  hibakSzama?: number | null;
}

type Nezet = "osszes" | "bevetel" | "kiadas";
const NEZETEK: FulDef<Nezet>[] = [
  { id: "osszes", cim: "Összes tétel" },
  { id: "bevetel", cim: "Bevételek", szin: "bevetel" },
  { id: "kiadas", cim: "Kiadások", szin: "kiadas" },
];

const IRANYOK = [
  { id: "BEVETEL", cim: "Bevétel", szin: "bevetel" },
  { id: "KIADAS", cim: "Kiadás", szin: "kiadas" },
] as const;

/** A „Hibák" végpont negatív egyenleg-hibája (csak a használt mezők). */
interface NegHiba {
  kod: string;
  szamlaId?: string;
  datum?: string;
  uzenet: string;
}

interface Urlap {
  id: string | null;
  datum: string;
  irany: "BEVETEL" | "KIADAS";
  osszeg: string;
  tetelKod: string;
  iratszam: string;
  iratTipus: string;
  nev: string;
  megjegyzes: string;
  /** A román magyarázat felülírása; üresen a költségvetési tétel román neve kerül a nyomtatott könyvekbe. */
  magyarazat: string;
}

const MA = () => new Date().toISOString().slice(0, 10);
const uresUrlap = (ev: number, datum?: string): Urlap => ({
  id: null,
  datum: datum ?? (MA().startsWith(String(ev)) ? MA() : `${ev}-01-01`),
  irany: "BEVETEL",
  osszeg: "",
  tetelKod: "",
  iratszam: "",
  iratTipus: "",
  nev: "",
  megjegyzes: "",
  magyarazat: "",
});

const hibaSzoveg = (e: unknown) => (e instanceof Error ? e.message : "A mentés nem sikerült");

/** A kassza és a bankszámlák könyve: tételek felvitele, szerkesztése, átvezetés és nyitóegyenleg. */
export function Konyvek({ gyulekezetId, gyulekezetNev, ev, adat, tabla, szerkeszthet, betolt, hibakraUgras, hibakSzama = null }: Props) {
  const [szamlaId, setSzamlaId] = useState<string>(adat.szamlak[0]?.id ?? "");
  const szamla = adat.szamlak.find((s) => s.id === szamlaId) ?? adat.szamlak[0];
  useEffect(() => {
    if (!adat.szamlak.some((s) => s.id === szamlaId) && adat.szamlak[0]) setSzamlaId(adat.szamlak[0].id);
  }, [adat, szamlaId]);

  const [urlap, setUrlap] = useState<Urlap>(() => uresUrlap(ev));
  const [atvezetesNyitva, setAtvezetesNyitva] = useState(false);
  const [uzenet, setUzenet] = useState<string | null>(null);
  /** Sikeres mentés visszajelzése (a figyelmeztetés külön, hogy feltűnő legyen). */
  const [siker, setSiker] = useState<{ szoveg: string; figyelem: string | null } | null>(null);
  const [mentes, setMentes] = useState(false);
  const [nezet, setNezet] = useState<Nezet>("osszes");
  const [honap, setHonap] = useState(0); // 0 = egész év
  const [negHibak, setNegHibak] = useState<NegHiba[]>([]);
  const [ujSzamla, setUjSzamla] = useState<{ nev: string; bankNev: string; iban: string; valuta: string } | null>(null);
  const [deviza, setDeviza] = useState("");
  const [arfolyam, setArfolyam] = useState("");
  const [sugoNyitva, setSugoNyitva] = useState(false);
  const fejlec = useFejlec(gyulekezetId);
  const valutas = !!szamla && szamla.tipus === "BANK" && szamla.valuta.toUpperCase() !== "RON";

  const tetelek = useMemo(() => (szamla ? szamlaTetelei(adat.tetelek, szamla.id) : []), [adat, szamla]);
  const sorok = useMemo(() => {
    let futo = szamla?.kezdoEgyenleg ?? 0;
    return tetelek.map((t) => {
      futo = kerek(futo + elojeles(t));
      return { t, egyenleg: futo };
    });
  }, [tetelek, szamla]);
  // Utólag pótolt tétel: később vitték fel (nagyobb sorszám), mint egy nála későbbi dátumú tételt (jelvény a listában)
  const utolagos = useMemo(() => {
    const ki = new Set<string>();
    let legkesobbi = "";
    for (const t of [...tetelek].sort((a, b) => a.sor - b.sor)) {
      if (legkesobbi && t.datum < legkesobbi) ki.add(t.id);
      if (t.datum > legkesobbi) legkesobbi = t.datum;
    }
    return ki;
  }, [tetelek]);
  const bevetelOssz = kerek(tetelek.filter((t) => t.irany === "BEVETEL").reduce((s, t) => s + t.osszeg, 0));
  const kiadasOssz = kerek(tetelek.filter((t) => t.irany === "KIADAS").reduce((s, t) => s + t.osszeg, 0));
  const fixIrany: Urlap["irany"] | null = nezet === "bevetel" ? "BEVETEL" : nezet === "kiadas" ? "KIADAS" : null;
  // az egyházmegye részére fenntartott tételek nem választhatók (szerkesztéskor a tétel meglévő kódja marad)
  const csoportok = useMemo(
    () => tetelCsoportok(tabla, urlap.irany, new Set((fejlec?.tiltott ?? []).filter((k) => k !== urlap.tetelKod))),
    [tabla, urlap.irany, fejlec, urlap.tetelKod],
  );
  const devizaSzam = deviza.trim() === "" ? Number.NaN : parsePenz(deviza);
  const devizaLejErtek = valutas ? devizaLej(devizaSzam, arfolyam) : Number.NaN;
  // Átvezetés szerkesztésekor a számlák, az irány és a költségvetési tétel nem módosítható (csak az összeg, a dátum, az iratszám, az irat típusa, a megjegyzés)
  const szerkesztettAtvezetes = urlap.id !== null && adat.tetelek.some((t) => t.id === urlap.id && atvezetes(t));
  // A megjelenített sorok: irány és hónap szerint szűrve. Az egyenleg mindig a TELJES könyvből számolt (a tétel utáni egyenleg).
  const lathato = useMemo(
    () => sorok.filter(({ t }) => (!fixIrany || t.irany === fixIrany) && (!honap || Number(t.datum.slice(5, 7)) === honap)),
    [sorok, fixIrany, honap],
  );
  const listaBevetel = kerek(lathato.filter(({ t }) => t.irany === "BEVETEL").reduce((o, { t }) => o + t.osszeg, 0));
  const listaKiadas = kerek(lathato.filter(({ t }) => t.irany === "KIADAS").reduce((o, { t }) => o + t.osszeg, 0));
  const listaAtvezetes = kerek(lathato.filter(({ t }) => atvezetes(t)).reduce((o, { t }) => o + t.osszeg, 0));
  // a hónap nyitóegyenlege: az egyenleg az előző hónapok végén
  const honapNyito = useMemo(() => {
    if (!honap || !szamla) return szamla?.kezdoEgyenleg ?? 0;
    const hatar = `${ev}-${String(honap).padStart(2, "0")}-01`;
    let e = szamla.kezdoEgyenleg;
    for (const s of sorok) if (s.t.datum < hatar) e = s.egyenleg;
    return e;
  }, [sorok, honap, szamla, ev]);

  // A negatív egyenleg a szerver „Hibák" ellenőrzéséből: utólagos tétel is okozhat ilyet a későbbi napokon.
  useEffect(() => {
    let aktiv = true;
    api
      .get<{ hibak: NegHiba[] }>(`/api/konyveles/hibak?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((r) => aktiv && setNegHibak(r.hibak.filter((h) => h.kod === "NEGATIV_EGYENLEG")))
      .catch(() => aktiv && setNegHibak([]));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, adat]);
  const negSzamla = negHibak.filter((h) => h.szamlaId === szamlaId);
  const negMasik = negHibak.length - negSzamla.length;
  const szamlaNev = (id: string | null) => {
    const s = adat.szamlak.find((x) => x.id === id);
    return s ? `${s.kod} – ${s.nev}` : "?";
  };

  if (!szamla) return <p style={{ color: "var(--color-text-muted)" }}>Nincs számla.</p>;

  // Üres űrlap a látható nézethez: a Bevételek / Kiadások nézetben az irány rögzített (nincs irányváltó), ezt kell megtartani
  const alapUrlap = (datum?: string): Urlap => ({ ...uresUrlap(ev, datum), irany: fixIrany ?? "BEVETEL" });

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    setUzenet(null);
    setSiker(null);
    const devizasBevitel = valutas && !urlap.id && deviza.trim() !== "";
    if (devizasBevitel && !Number.isFinite(devizaLejErtek)) return setUzenet("A devizaösszeg vagy az árfolyam érvénytelen (az árfolyam legfeljebb 4 tizedesjegyű, pl. 4,9760)");
    const osszeg = devizasBevitel ? devizaLejErtek : parsePenz(urlap.osszeg);
    if (!Number.isFinite(osszeg)) return setUzenet("Az összeg érvénytelen (legfeljebb két tizedesjegy, pl. 1234,50)");
    if (!(osszeg > 0)) return setUzenet("Az összeg legyen nagyobb nullánál");
    if (!urlap.tetelKod && !szerkesztettAtvezetes) return setUzenet("Válassz költségvetési tételt");
    if (!urlap.datum.startsWith(String(ev))) return setUzenet(`A dátum a(z) ${ev}. évre essen`);
    setMentes(true);
    try {
      const adatok = szerkesztettAtvezetes
        ? { datum: urlap.datum, osszeg, iratszam: urlap.iratszam, iratTipus: urlap.iratTipus, nev: urlap.nev, megjegyzes: urlap.megjegyzes }
        : {
        szamlaId: szamla!.id,
        datum: urlap.datum,
        irany: urlap.irany,
        osszeg,
        tetelKod: urlap.tetelKod,
        iratszam: urlap.iratszam,
        iratTipus: urlap.iratTipus,
        nev: urlap.nev,
        megjegyzes: devizasBevitel ? [urlap.megjegyzes.trim(), `${penz(devizaSzam)} ${szamla!.valuta} × ${arfolyam.trim().replace(".", ",")}`].filter(Boolean).join(" · ") : urlap.megjegyzes,
        // üresen (vagy a tétel román nevével egyezően) nincs felülírás: a nyomtatás a tétel mindenkori román nevét használja
        magyarazat: urlap.magyarazat.trim() && urlap.magyarazat.trim() !== tetelNev(tabla, urlap.tetelKod).ro ? urlap.magyarazat.trim() : null,
      };
      // Az utólagos (visszadátumozott) tétel hatása még mentés előtt: hány későbbi tétel egyenlege változik, és negatívba megy-e a számla.
      const masikak = tetelek.filter((t) => t.id !== urlap.id);
      const kesobbi = masikak.filter((t) => t.datum > urlap.datum).length;
      const regi = urlap.id ? tetelek.find((t) => t.id === urlap.id) : undefined;
      const ujSor = regi?.sor ?? Math.max(0, ...tetelek.map((t) => t.sor)) + 1;
      const elotte = elsoNegativNap(tetelek, szamla!.kezdoEgyenleg);
      const utana = elsoNegativNap([...masikak, { datum: urlap.datum, sor: ujSor, irany: urlap.irany, osszeg }], szamla!.kezdoEgyenleg);
      const figyelem = utana && (!elotte || utana < elotte) ? utana : null;
      if (urlap.id) await api.patch(`/api/konyveles/tetelek/${urlap.id}`, adatok);
      else await api.post("/api/konyveles/tetelek", { gyulekezetId, ...adatok });
      setSiker({
        szoveg:
          `${urlap.id ? "Módosítva" : "Rögzítve"}: ${szerkesztettAtvezetes ? "átvezetés" : `${urlap.irany === "BEVETEL" ? "bevétel" : "kiadás"} ${urlap.tetelKod}`}, ${penz(osszeg)} lej – a(z) ${datumHu(urlap.datum)} dátum szerinti helyre került` +
          (kesobbi > 0 ? ` (utólagos pótlás: a későbbi ${kesobbi} tétel egyenlege újraszámolódott).` : "."),
        figyelem:
          figyelem && utana
            ? `Figyelem: a(z) ${szamla!.kod === "K" ? "kassza" : `${szamla!.kod} számla`} egyenlege ${datumHu(utana)} napon negatívba megy. Ellenőrizd a dátumokat és az összegeket a Hibák fülön.`
            : null,
      });
      // a következő tétel gyakran ugyanarra a napra szól: a dátum és az irány megmarad, de szabadon átírható
      setUrlap({ ...uresUrlap(ev, urlap.datum), irany: urlap.irany });
      setDeviza("");
      setArfolyam("");
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function valtNezet(n: Nezet) {
    setNezet(n);
    setSiker(null);
    setUzenet(null);
    const f = n === "bevetel" ? "BEVETEL" : n === "kiadas" ? "KIADAS" : null;
    // a bevételi / kiadási nézetben az irány rögzített; az ellenkező irányú szerkesztés megszakad
    if (f && urlap.irany !== f) setUrlap({ ...uresUrlap(ev, urlap.datum), irany: f });
  }

  function valtHonap(m: number) {
    setHonap(m);
    // pótláskor kényelmes: az új tétel dátuma a megnézett hónapra ugrik (szabadon átírható)
    if (m && !urlap.id) {
      const eleje = `${ev}-${String(m).padStart(2, "0")}-`;
      if (!urlap.datum.startsWith(eleje)) setUrlap({ ...urlap, datum: `${eleje}01` });
    }
  }

  function szerkeszt(t: Tetel) {
    // az előző mentés visszajelzése és hibaüzenete nem ehhez a tételhez tartozik
    setSiker(null);
    setUzenet(null);
    setUrlap({
      id: t.id,
      datum: t.datum,
      irany: t.irany,
      osszeg: String(t.osszeg).replace(".", ","),
      tetelKod: t.tetelKod ?? "",
      iratszam: t.iratszam ?? "",
      iratTipus: t.iratTipus ?? "",
      nev: t.nev ?? "",
      megjegyzes: t.megjegyzes ?? "",
      magyarazat: atvezetes(t) ? "" : (t.magyarazat ?? ""),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function torol(t: Tetel) {
    const kerdes = atvezetes(t)
      ? "Törlöd az átvezetést? Mindkét oldala a papírkosárba kerül (onnan visszaállítható)."
      : "Törlöd ezt a tételt? A papírkosárba kerül, onnan visszaállítható.";
    if (!window.confirm(kerdes)) return;
    try {
      await api.delete(`/api/konyveles/tetelek/${t.id}`);
      if (urlap.id === t.id) setUrlap(alapUrlap());
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  async function kezdoMent(szoveg: string) {
    const v = szoveg.trim() === "" ? null : parsePenz(szoveg);
    if (v !== null && !Number.isFinite(v)) return setUzenet("A nyitóegyenleg érvénytelen (legfeljebb két tizedesjegy, pl. 1234,50)");
    try {
      await api.put(`/api/konyveles/szamlak/${szamla!.id}/kezdo`, { ev, osszeg: v });
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  async function ujSzamlaMent() {
    if (!ujSzamla || !ujSzamla.nev.trim()) return;
    try {
      const sz = await api.post<Szamla>("/api/konyveles/szamlak", { gyulekezetId, ...ujSzamla });
      setUjSzamla(null);
      setSzamlaId(sz.id);
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  const egyenlegVeg = kerek(szamla.kezdoEgyenleg + bevetelOssz - kiadasOssz);
  const osszegHibas = urlap.osszeg.trim() !== "" && !Number.isFinite(parsePenz(urlap.osszeg));
  const urlapTone = urlap.irany === "BEVETEL" ? "kv-urlap--bevetel" : "kv-urlap--kiadas";
  const urlapraUgras = () => {
    const mezo = document.querySelector<HTMLInputElement>("#kv-tetel-urlap input[type=date]");
    mezo?.scrollIntoView({ behavior: "smooth", block: "center" });
    mezo?.focus({ preventScroll: true });
  };
  const szamlaFulek: FulDef<string>[] = adat.szamlak.map((s) => ({ id: s.id, cim: s.kod === "K" ? "Kassza" : `${s.kod} – ${s.nev}` }));

  return (
    <div className="stack">
      <div className="kv-szamlasor">
        <TabSav fulek={szamlaFulek} ful={szamla.id} setFul={(id) => { setSzamlaId(id); setSiker(null); }} kicsi cimke="Számla" />
        {szerkeszthet && (
          <button className="btn btn-secondary btn-sm" onClick={() => setUjSzamla(ujSzamla ? null : { nev: "", bankNev: "", iban: "", valuta: "RON" })} title="Új bankszámla felvétele" aria-expanded={!!ujSzamla}>
            <IconPlus style={{ width: 18, height: 18 }} /> Bankszámla
          </button>
        )}
      </div>

      {ujSzamla && (
        <div className="card stack kv-urlap">
          <UrlapFej cim="Új bankszámla felvétele" />
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Számla megnevezése</label>
              <input value={ujSzamla.nev} onChange={(e) => setUjSzamla({ ...ujSzamla, nev: e.target.value })} placeholder="pl. Folyószámla" />
            </div>
            <div className="field kv-s3">
              <label>Bank</label>
              <input value={ujSzamla.bankNev} onChange={(e) => setUjSzamla({ ...ujSzamla, bankNev: e.target.value })} />
            </div>
            <div className="field kv-s4">
              <label>IBAN</label>
              <input value={ujSzamla.iban} onChange={(e) => setUjSzamla({ ...ujSzamla, iban: e.target.value })} />
            </div>
            <div className="field kv-s2">
              <label>Pénznem</label>
              <input list="kv-valutak" value={ujSzamla.valuta} maxLength={3} onChange={(e) => setUjSzamla({ ...ujSzamla, valuta: e.target.value.toUpperCase() })} title="Háromjegyű devizakód: RON (lej), EUR, USD, HUF…" />
              <datalist id="kv-valutak">
                {["RON", "EUR", "USD", "HUF", "GBP", "CHF"].map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>
          </div>
          <UrlapLab>
            <button className="btn" onClick={ujSzamlaMent} disabled={!ujSzamla.nev.trim() || !/^[A-Za-z]{3}$/.test(ujSzamla.valuta)}>Felvétel</button>
            <button type="button" className="btn btn-secondary" onClick={() => setUjSzamla(null)}>Mégse</button>
          </UrlapLab>
        </div>
      )}

      <div className="card kv-fej">
        <div className="kv-fej-szoveg kv-szamla-nev">
          <span className={`icon-tile icon-tile--${szamla.tipus === "KASSZA" ? "green" : "teal"}`}>
            {szamla.tipus === "KASSZA" ? <IconWallet style={{ width: 24, height: 24 }} /> : <IconLedger style={{ width: 24, height: 24 }} />}
          </span>
          <div style={{ minWidth: 0 }}>
            <strong className="kv-fej-cim">{szamla.kod === "K" ? "Kassza (készpénz)" : `${szamla.kod} – ${szamla.nev}`}</strong>
            {szamla.iban && <div className="kv-fej-leiras">{szamla.bankNev ? `${szamla.bankNev} · ` : ""}{szamla.iban}</div>}
            {valutas && (
              <div className="kv-fej-leiras">
                Devizaszámla ({szamla.valuta}): a könyvelés lejben történik, a napi (MNB/BNR) árfolyamon átszámolva, a beérkezés napján; év végén átértékelés kell.
              </div>
            )}
          </div>
        </div>
        <div className="kv-fej-jobb">
          <div className="field" style={{ width: 220 }}>
            <label>Nyitóegyenleg ({ev}. jan. 1.)</label>
            <input
              key={`${szamla.id}-${ev}-${szamla.kezdoEgyenleg}-${szamla.kezdoSzarmaztatott}`}
              defaultValue={String(szamla.kezdoEgyenleg).replace(".", ",")}
              disabled={!szerkeszthet}
              inputMode="decimal"
              style={{ textAlign: "right" }}
              onBlur={(e) => {
                const mostani = String(szamla.kezdoEgyenleg).replace(".", ",");
                if (e.target.value !== mostani) void kezdoMent(e.target.value);
              }}
              title="Az előző év leadott számadásának záró egyenlege. Ha nem írsz be semmit, az előző évek könyveléséből számoljuk."
            />
            {szamla.kezdoSzarmaztatott && <span className="kv-mezosugo">az előző évek könyveléséből számolva</span>}
          </div>
        </div>
      </div>

      <StatRacs>
        <StatKartya cim={`Bevétel (${ev})`} ertek={penz(bevetelOssz)} egyseg="lej" ikon={IconTrendUp} szin="green" />
        <StatKartya cim={`Kiadás (${ev})`} ertek={penz(kiadasOssz)} egyseg="lej" ikon={IconTrendDown} szin="orange" />
        <StatKartya cim="Egyenleg (dec. 31.)" ertek={penz(egyenlegVeg)} egyseg="lej" ikon={IconScale} szin="blue" veszely={egyenlegVeg < 0} alcim={`Nyitó: ${penz(szamla.kezdoEgyenleg)} lej`} />
        <StatKartya
          cim="Hibák"
          ertek={hibakSzama === null ? "…" : hibakSzama === 0 ? "Nincs hiba" : hibakSzama}
          ikon={hibakSzama === 0 ? IconCheck : IconAlertTriangle}
          szin={hibakSzama === 0 ? "green" : hibakSzama === null ? "muted" : "red"}
          veszely={!!hibakSzama && hibakSzama > 0}
          alcim={hibakSzama ? "Megtekintés a Hibák fülön" : "Minden számla rendben"}
          onClick={hibakraUgras}
        />
      </StatRacs>

      {(negSzamla.length > 0 || negMasik > 0) && (
        <Uzenet
          tone="hiba"
          gomb={hibakraUgras && <button className="btn btn-secondary btn-sm" onClick={hibakraUgras}>Hibák megtekintése</button>}
        >
          <strong>Negatív egyenleg!</strong>{" "}
          {negSzamla.length > 0
            ? `Ezen a számlán ${negSzamla.length} alkalommal negatívba megy az egyenleg (először: ${datumHu(negSzamla.map((h) => h.datum ?? "").sort()[0])}).`
            : "Ezen a számlán nincs negatív egyenleg."}
          {negMasik > 0 && ` Más számlákon további ${negMasik} ilyen hiba van.`} Utólag pótolt tétel is okozhat ilyet a későbbi napokon.
        </Uzenet>
      )}

      <Osszecsukhato cim="Könyvelési szabályok (átvezetés, lekötött összegek, valuta)" ikon={IconInfo} nyitva={sugoNyitva} valt={() => setSugoNyitva(!sugoNyitva)}>
        {KONYVELESI_SZABALYOK.map((g) => (
          <div key={g.cim}>
            <strong>{g.cim}</strong>
            <ul>
              {g.pontok.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        ))}
      </Osszecsukhato>

      {valutas && szerkeszthet && <Atertekeles gyulekezetId={gyulekezetId} ev={ev} szamla={szamla} betolt={betolt} />}

      {szerkeszthet && (
        <form id="kv-tetel-urlap" className={`card stack kv-urlap ${urlapTone}${urlap.id ? " kv-urlap--szerk" : ""}`} onSubmit={ment}>
          <UrlapFej
            cim={urlap.id ? "Tétel módosítása" : nezet === "bevetel" ? "Új bevétel felvitele" : nezet === "kiadas" ? "Új kiadás felvitele" : "Új tétel felvitele"}
            szerkeszt={!!urlap.id}
          />
          <SzakaszCim>Összeg és tétel</SzakaszCim>
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Dátum</label>
              <input type="date" value={urlap.datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => setUrlap({ ...urlap, datum: e.target.value })} required />
            </div>
            {!fixIrany && (
              <div className="field kv-s3">
                <label>Irány</label>
                <Valto cimke="Irány" ertek={urlap.irany} lehetosegek={IRANYOK} letiltva={szerkesztettAtvezetes} setErtek={(v) => setUrlap({ ...urlap, irany: v, tetelKod: "" })} />
              </div>
            )}
            {valutas && !urlap.id && (
              <>
                <div className="field kv-s2">
                  <label>Devizaösszeg ({szamla.valuta})</label>
                  <input value={deviza} onChange={(e) => setDeviza(e.target.value)} inputMode="decimal" placeholder="0,00" />
                </div>
                <div className="field kv-s2">
                  <label>Árfolyam (MNB/BNR)</label>
                  <input value={arfolyam} onChange={(e) => setArfolyam(e.target.value)} inputMode="decimal" placeholder="4,9760" />
                </div>
              </>
            )}
            <div className="field kv-s2">
              <label>Összeg (lej)</label>
              <input
                value={valutas && !urlap.id && deviza.trim() !== "" ? (Number.isFinite(devizaLejErtek) ? penz(devizaLejErtek) : "") : urlap.osszeg}
                readOnly={valutas && !urlap.id && deviza.trim() !== ""}
                onChange={(e) => setUrlap({ ...urlap, osszeg: e.target.value })}
                inputMode="decimal"
                placeholder="0,00"
                aria-invalid={osszegHibas || undefined}
                style={{ textAlign: "right" }}
                required={!(valutas && !urlap.id && deviza.trim() !== "")}
                title={valutas ? "Devizaszámlán a devizaösszeg × árfolyam adja a lej összeget" : undefined}
              />
              {osszegHibas && <span className="kv-mezohiba">Legfeljebb két tizedesjegy, pl. 1234,50</span>}
            </div>
            <div className="field kv-s4">
              <label>Költségvetési tétel</label>
              <select value={urlap.tetelKod} onChange={(e) => setUrlap({ ...urlap, tetelKod: e.target.value })} required={!szerkesztettAtvezetes} disabled={szerkesztettAtvezetes}>
                <option value="">— válassz —</option>
                {csoportok.map((g) => (
                  <optgroup key={g.cim} label={g.cim}>
                    {g.tetelek.map((s) => (
                      <option key={s.kod} value={s.kod}>
                        {s.kod} – {s.hu}
                        {s.egyhazmegyei ? " *" : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>
          <SzakaszCim>Irat és megjegyzés</SzakaszCim>
          <div className="kv-racs">
            <div className="field kv-s2">
              <label>Iratszám</label>
              <input value={urlap.iratszam} onChange={(e) => setUrlap({ ...urlap, iratszam: e.target.value })} />
            </div>
            <div className="field kv-s2">
              <label>Irat típusa</label>
              <input list="kv-irat-tipusok" value={urlap.iratTipus} onChange={(e) => setUrlap({ ...urlap, iratTipus: e.target.value })} />
              <datalist id="kv-irat-tipusok">
                {IRAT_TIPUSOK.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
            <div className="field kv-s4">
              <label>Név (kitől / kinek)</label>
              <input value={urlap.nev} onChange={(e) => setUrlap({ ...urlap, nev: e.target.value })} />
            </div>
            <div className="field kv-s4">
              <label>Megjegyzés</label>
              <input value={urlap.megjegyzes} onChange={(e) => setUrlap({ ...urlap, megjegyzes: e.target.value })} />
            </div>
            {!szerkesztettAtvezetes && (
              <div className="field kv-s12">
                <label>Magyarázat (felülírható)</label>
                <input
                  value={urlap.magyarazat}
                  onChange={(e) => setUrlap({ ...urlap, magyarazat: e.target.value })}
                  placeholder={tetelNev(tabla, urlap.tetelKod).ro || "a tétel román neve"}
                  title="A nyomtatott könyvekben a román magyarázat; üresen a költségvetési tétel román neve kerül oda."
                />
              </div>
            )}
          </div>
          {szerkesztettAtvezetes && (
            <Uzenet tone="info">Az átvezetés számlái nem módosíthatók (törlés és új felvitel kell hozzá); az összeg, a dátum, az iratszám és a megjegyzés itt javítható – mindkét oldalon egyszerre.</Uzenet>
          )}
          {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
          {siker && (
            <Uzenet tone="ok">
              {siker.szoveg}
              {siker.figyelem && <div style={{ color: "var(--color-danger)", fontWeight: 600, marginTop: 4 }}>{siker.figyelem}</div>}
            </Uzenet>
          )}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes}>
              {urlap.id ? "Módosítás mentése" : urlap.irany === "BEVETEL" ? "Bevétel felvitele" : "Kiadás felvitele"}
            </button>
            {urlap.id && (
              <button type="button" className="btn btn-secondary" onClick={() => { setUrlap(alapUrlap()); setUzenet(null); }}>
                Mégse
              </button>
            )}
            {!fixIrany && (
              <button type="button" className="btn btn-secondary" onClick={() => setAtvezetesNyitva(!atvezetesNyitva)} disabled={adat.szamlak.length < 2} aria-expanded={atvezetesNyitva}>
                Átvezetés (készpénzfelvétel / -letét, átutalás)
              </button>
            )}
          </UrlapLab>
          <p className="kv-urlap-megj">
            Utólagos pótlás: a dátum a(z) {ev}. év bármelyik napja lehet (a legutóbbi tételnél korábbi is) – a tétel a dátuma szerinti helyre kerül, az egyenlegek újraszámolódnak.
          </p>
          {urlap.tetelKod && TETEL_SUGO[urlap.tetelKod] && (
            <Uzenet tone="info">{urlap.tetelKod}: {TETEL_SUGO[urlap.tetelKod]}</Uzenet>
          )}
          {urlap.tetelKod && tabla.sorok.find((s) => s.kod === urlap.tetelKod)?.egyhazmegyei && (
            <p className="kv-urlap-megj">
              * Az útmutató szerint ez a tétel az egyházmegye számára fenntartott; az egyházközség csak kivételesen könyvelhet rá.
            </p>
          )}
        </form>
      )}

      {atvezetesNyitva && szerkeszthet && (
        <AtvezetesUrlap
          // számla- vagy évváltáskor az űrlap elölről indul (a „Honnan” a most megnyitott számla)
          key={`${szamla.id}-${ev}`}
          gyulekezetId={gyulekezetId}
          ev={ev}
          szamlak={adat.szamlak}
          alapSzamlaId={szamla.id}
          kesz={() => {
            setAtvezetesNyitva(false);
            betolt();
          }}
        />
      )}

      <div className="kv-szuro">
        <TabSav fulek={NEZETEK} ful={nezet} setFul={valtNezet} kicsi cimke="Nézet" />
        <div className="field" style={{ width: 200 }}>
          <label>Hónap szerinti szűrés</label>
          <select value={honap} onChange={(e) => valtHonap(Number(e.target.value))}>
            <option value={0}>Egész év</option>
            {HONAPOK.map((h, i) => (
              <option key={h} value={i + 1}>
                {h}
              </option>
            ))}
          </select>
        </div>
      </div>

      <TablaKartya szoveg="Tételek">
        <table className="kv-tabla kv-tabla--lap">
          <thead>
            <tr>
              <th>Dátum</th>
              <th>Iratszám</th>
              <th>Irat</th>
              <th>Név / magyarázat</th>
              <th>Tétel</th>
              {fixIrany !== "BEVETEL" && <th className="r" title="Évi kiadási sorszám a számlán (a kiadási kísérőíven is ez szerepel)">Kiad. sz.</th>}
              {fixIrany ? (
                <th className={`r ${fixIrany === "BEVETEL" ? "kv-bev" : "kv-kia"}`}>{fixIrany === "BEVETEL" ? "Bevétel" : "Kiadás"}</th>
              ) : (
                <>
                  <th className="r kv-bev">Bevétel</th>
                  <th className="r kv-kia">Kiadás</th>
                </>
              )}
              <th className="r">Egyenleg</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {!fixIrany && (
              <tr className="kv-nyito">
                <td colSpan={8} className="kv-lg">{honap ? `Egyenleg ${HONAPOK[honap - 1]} elején` : "Nyitóegyenleg"}</td>
                <td className="r">{penz(honapNyito)}</td>
                <td />
              </tr>
            )}
            {lathato.length === 0 && (
              <UresSor
                colSpan={(fixIrany ? 8 : 9) + (fixIrany === "BEVETEL" ? 0 : 1)}
                ikon={IconInbox}
                cim={
                  sorok.length === 0
                    ? "Még nincs tétel ebben az évben"
                    : `Nincs ${fixIrany === "BEVETEL" ? "bevétel" : fixIrany === "KIADAS" ? "kiadás" : "tétel"}${honap ? ` ${HONAPOK[honap - 1]} hónapban` : " ebben az évben"}`
                }
                leiras={szerkeszthet ? "A fenti űrlappal vihető fel; a kifelejtett tétel a dátumától függetlenül utólag is pótolható." : undefined}
              >
                {szerkeszthet && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={urlapraUgras}>
                    <IconPlus style={{ width: 18, height: 18 }} /> {fixIrany === "BEVETEL" ? "Bevétel felvitele" : fixIrany === "KIADAS" ? "Kiadás felvitele" : "Tétel felvitele"}
                  </button>
                )}
              </UresSor>
            )}
            {lathato.map(({ t, egyenleg }) => (
              <tr key={t.id} className={urlap.id === t.id ? "kv-kijelolt" : undefined}>
                <td className="kv-lg kv-datum">{datumHu(t.datum)}</td>
                <td data-c="Iratszám">{t.iratszam}</td>
                <td data-c="Irat">{t.iratTipus}</td>
                <td className="kv-tartalom kv-lg">
                  {atvezetes(t) ? <em>{t.magyarazat}</em> : t.nev}
                  {t.megjegyzes && <div className="kv-halvany">{t.megjegyzes}</div>}
                  {utolagos.has(t.id) && (
                    <div>
                      <Pill tone="figyelem" title="Utólag pótolt tétel: a dátuma korábbi, mint egy már korábban felvitt tételé">utólagos pótlás</Pill>
                    </div>
                  )}
                </td>
                <td data-c="Tétel" title={tetelNev(tabla, t.tetelKod).hu}>
                  {atvezetes(t) ? (
                    <>
                      <Pill tone="info">átvezetés</Pill> <span className="kv-halvany">{szamlaNev(t.partnerSzamlaId)}</span>
                    </>
                  ) : (
                    t.tetelKod
                  )}
                </td>
                {fixIrany !== "BEVETEL" && <td data-c="Kiad. sz." className="r">{t.irany === "KIADAS" && !atvezetes(t) ? (t.kiadSzam ?? "") : ""}</td>}
                {fixIrany ? (
                  <td data-c={fixIrany === "BEVETEL" ? "Bevétel" : "Kiadás"} className={`r ${fixIrany === "BEVETEL" ? "kv-bev" : "kv-kia"}`}>{penz(t.osszeg)}</td>
                ) : (
                  <>
                    <td data-c="Bevétel" className="r kv-bev">{t.irany === "BEVETEL" ? penz(t.osszeg) : ""}</td>
                    <td data-c="Kiadás" className="r kv-kia">{t.irany === "KIADAS" ? penz(t.osszeg) : ""}</td>
                  </>
                )}
                <td data-c="Egyenleg" className={`r kv-egyenleg${egyenleg < 0 ? " kv-neg" : ""}`} title="Egyenleg a tétel után (a teljes könyv időrendjében)">
                  {penz(egyenleg)}
                </td>
                <td className="kv-lg">
                  <div className="kv-muveletek">
                    {t.irany === "KIADAS" && !atvezetes(t) && (
                      <IkonGomb ikon={IconPrinter} cim="Kiadási kísérőív nyomtatása (a nap kiadásai ezen a számlán)" onClick={() => kiseroivNap({ gyulekezetNev, fejlec, szamla, nap: t.datum, tetelek: adat.tetelek, szamlak: adat.szamlak, tabla })} />
                    )}
                    {szerkeszthet && (
                      <>
                        <IkonGomb ikon={IconPencil} cim="Szerkesztés" onClick={() => szerkeszt(t)} />
                        <IkonGomb ikon={IconTrash} cim="Törlés (papírkosárba kerül)" onClick={() => torol(t)} veszely />
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          {lathato.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={fixIrany === "BEVETEL" ? 5 : 6} className="kv-lg">
                  Összesen{honap ? ` (${HONAPOK[honap - 1]})` : ""} – {lathato.length} tétel
                  {listaAtvezetes > 0 && <span className="kv-halvany"> (ebből átvezetés: {penz(listaAtvezetes)} lej, a számadásba nem számít)</span>}
                </td>
                {fixIrany ? (
                  <td data-c={fixIrany === "BEVETEL" ? "Bevétel" : "Kiadás"} className={`r ${fixIrany === "BEVETEL" ? "kv-bev" : "kv-kia"}`}>{penz(fixIrany === "BEVETEL" ? listaBevetel : listaKiadas)}</td>
                ) : (
                  <>
                    <td data-c="Bevétel" className="r kv-bev">{penz(listaBevetel)}</td>
                    <td data-c="Kiadás" className="r kv-kia">{penz(listaKiadas)}</td>
                  </>
                )}
                <td />
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </TablaKartya>
      {szamla.tipus === "KASSZA" && <Monetar egyenleg={egyenlegVeg} />}
    </div>
  );
}

/** Átvezetés két számla között: az egyiken kiadás, a másikon bevétel, mindig együtt. */
function AtvezetesUrlap({ gyulekezetId, ev, szamlak, alapSzamlaId, kesz }: { gyulekezetId: string; ev: number; szamlak: Szamla[]; alapSzamlaId: string; kesz: () => void }) {
  const masik = szamlak.find((s) => s.id !== alapSzamlaId)?.id ?? "";
  const [honnan, setHonnan] = useState(alapSzamlaId);
  const [hova, setHova] = useState(masik);
  const [datum, setDatum] = useState(MA().startsWith(String(ev)) ? MA() : `${ev}-01-01`);
  const [osszeg, setOsszeg] = useState("");
  const [iratszam, setIratszam] = useState("");
  const [megjegyzes, setMegjegyzes] = useState("");
  const [hiba, setHiba] = useState<string | null>(null);
  const nev = (s: Szamla) => (s.kod === "K" ? "Kassza" : `${s.kod} – ${s.nev}`);

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    const o = parsePenz(osszeg);
    if (!Number.isFinite(o)) return setHiba("Az összeg érvénytelen (legfeljebb két tizedesjegy, pl. 1234,50)");
    if (!(o > 0)) return setHiba("Az összeg legyen nagyobb nullánál");
    try {
      await api.post("/api/konyveles/atvezetes", { gyulekezetId, honnanId: honnan, hovaId: hova, datum, osszeg: o, iratszam, megjegyzes });
      kesz();
    } catch (err) {
      setHiba(hibaSzoveg(err));
    }
  }

  return (
    <form className="card stack kv-urlap" onSubmit={ment}>
      <UrlapFej cim="Átvezetés" />
      <p className="kv-urlap-megj">
        Készpénzfelvétel: bank → kassza; készpénzletét: kassza → bank. Mindkét számlán megjelenik (az egyiken kiadásként, a másikon bevételként), a számadásba nem számít bele.
      </p>
      <div className="kv-racs">
        <div className="field kv-s2">
          <label>Dátum</label>
          <input type="date" value={datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => setDatum(e.target.value)} required />
        </div>
        <div className="field kv-s3">
          <label>Honnan</label>
          <select value={honnan} onChange={(e) => setHonnan(e.target.value)}>
            {szamlak.map((s) => (
              <option key={s.id} value={s.id}>{nev(s)}</option>
            ))}
          </select>
        </div>
        <div className="field kv-s3">
          <label>Hová</label>
          <select value={hova} onChange={(e) => setHova(e.target.value)}>
            {szamlak.map((s) => (
              <option key={s.id} value={s.id}>{nev(s)}</option>
            ))}
          </select>
        </div>
        <div className="field kv-s2">
          <label>Összeg (lej)</label>
          <input value={osszeg} onChange={(e) => setOsszeg(e.target.value)} inputMode="decimal" style={{ textAlign: "right" }} required />
        </div>
        <div className="field kv-s2">
          <label>Iratszám</label>
          <input value={iratszam} onChange={(e) => setIratszam(e.target.value)} />
        </div>
        <div className="field kv-s12">
          <label>Megjegyzés</label>
          <input value={megjegyzes} onChange={(e) => setMegjegyzes(e.target.value)} />
        </div>
      </div>
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
      <UrlapLab>
        <button className="btn" type="submit" disabled={honnan === hova}>Átvezetés rögzítése</button>
        {honnan === hova && <span className="kv-halvany">A két számla ne egyezzen meg.</span>}
      </UrlapLab>
    </form>
  );
}

/** Devizaszámla év végi átértékelése: a valutaegyenleg lejben számolt értéke és a könyvelt egyenleg különbsége (103.04 nyereség / 203.03 veszteség). */
function Atertekeles({ gyulekezetId, ev, szamla, betolt }: { gyulekezetId: string; ev: number; szamla: Szamla; betolt: () => void }) {
  const [nyitva, setNyitva] = useState(false);
  const [arfolyam, setArfolyam] = useState("");
  const [egyenleg, setEgyenleg] = useState("");
  const [javaslat, setJavaslat] = useState<{ ertek: number; konyvEgyenleg: number; kulonbseg: number; irany: "BEVETEL" | "KIADAS" | null; tetelKod: string | null; osszeg: number; valuta: string; rogzitve: boolean } | null>(null);
  const [uzenet, setUzenet] = useState<string | null>(null);

  async function kuld(rogzit: boolean) {
    setUzenet(null);
    const arf = Number(arfolyam.trim().replace(",", "."));
    const dev = parsePenz(egyenleg);
    if (!Number.isFinite(arf) || arf <= 0 || !/^\d+([.,]\d{1,4})?$/.test(arfolyam.trim())) return setUzenet("Az árfolyam érvénytelen (legfeljebb 4 tizedesjegy, pl. 4,9760)");
    if (!Number.isFinite(dev)) return setUzenet("A devizaegyenleg érvénytelen (legfeljebb két tizedesjegy)");
    try {
      const r = await api.post<NonNullable<typeof javaslat>>("/api/konyveles/atertekeles", { gyulekezetId, szamlaId: szamla.id, ev, arfolyam: arf, devizaEgyenleg: dev, rogzit });
      setJavaslat(r);
      if (rogzit) {
        setUzenet("Az átértékelés tétele rögzítve (dec. 31.).");
        betolt();
      }
    } catch (e) {
      setUzenet(hibaSzoveg(e));
    }
  }

  return (
    <Osszecsukhato cim={`Év végi átértékelés (${szamla.valuta})`} ikon={IconScale} nyitva={nyitva} valt={() => setNyitva(!nyitva)}>
      <p className="kv-urlap-megj">
        Dec. 31-i nemzeti banki árfolyamon újraszámoljuk a számlán lévő devizát; a különbözet bevétel (103.04 árfolyam-nyereség) vagy kiadás (203.03 árfolyam-veszteség) lesz, dec. 31-i dátummal.
      </p>
      <div className="kv-racs">
        <div className="field kv-s4">
          <label>Devizaegyenleg ({szamla.valuta}) dec. 31-én</label>
          <input value={egyenleg} onChange={(e) => setEgyenleg(e.target.value)} inputMode="decimal" style={{ textAlign: "right" }} />
        </div>
        <div className="field kv-s3">
          <label>Árfolyam dec. 31.</label>
          <input value={arfolyam} onChange={(e) => setArfolyam(e.target.value)} inputMode="decimal" placeholder="4,9760" style={{ textAlign: "right" }} />
        </div>
      </div>
      <UrlapLab>
        <button type="button" className="btn btn-secondary" onClick={() => void kuld(false)}>Számítás</button>
      </UrlapLab>
      {javaslat && (
        <div className="stack">
          <div>
            Érték lejben: <strong>{penz(javaslat.ertek)}</strong> · könyvelt egyenleg: <strong>{penz(javaslat.konyvEgyenleg)}</strong> · különbség: <strong>{penz(javaslat.kulonbseg)}</strong> lej
          </div>
          {javaslat.irany && javaslat.tetelKod ? (
            <div className="row" style={{ alignItems: "center", flexWrap: "wrap" }}>
              <span>
                Javasolt tétel: {javaslat.irany === "BEVETEL" ? "bevétel" : "kiadás"} {javaslat.tetelKod}, {penz(javaslat.osszeg)} lej
              </span>
              {!javaslat.rogzitve && (
                <button type="button" className="btn" onClick={() => void kuld(true)}>Rögzítés</button>
              )}
            </div>
          ) : (
            <div>Nincs különbség, nincs teendő.</div>
          )}
        </div>
      )}
      {uzenet && <Uzenet tone={uzenet.startsWith("Az átértékelés tétele rögzítve") ? "ok" : "hiba"}>{uzenet}</Uzenet>}
    </Osszecsukhato>
  );
}

const CIMLETEK = [500, 200, 100, 50, 20, 10, 5, 1, 0.5, 0.1, 0.05, 0.01];

/** Pénztárellenőrzés (Monetár): a megszámolt készpénz összevetése a kasszakönyv egyenlegével. */
function Monetar({ egyenleg }: { egyenleg: number }) {
  const [nyitva, setNyitva] = useState(false);
  const [db, setDb] = useState<Record<string, string>>({});
  const osszeg = kerek(CIMLETEK.reduce((s, c) => s + c * (Number(db[String(c)]) || 0), 0));
  const kulonbseg = kerek(osszeg - egyenleg);
  return (
    <Osszecsukhato cim="Pénztárellenőrzés (készpénz megszámolása)" ikon={IconWallet} nyitva={nyitva} valt={() => setNyitva(!nyitva)}>
      <div className="kv-cimlet-racs">
        {CIMLETEK.map((c) => (
          <div className="field" key={c}>
            <label>{c >= 1 ? `${c} lej` : `${Math.round(c * 100)} bani`}</label>
            <input inputMode="numeric" value={db[String(c)] ?? ""} onChange={(e) => setDb({ ...db, [String(c)]: e.target.value.replace(/\D/g, "") })} placeholder="db" />
          </div>
        ))}
      </div>
      <div className="row" style={{ gap: 28, flexWrap: "wrap" }}>
        <KisStat cim="Megszámolt készpénz" ertek={`${penz(osszeg)} lej`} />
        <KisStat cim="Kasszakönyv egyenlege" ertek={`${penz(egyenleg)} lej`} veszely={egyenleg < 0} />
        <div className="kv-kisstat">
          <div className="kv-kisstat-cim">Különbség</div>
          <div className={`kv-kisstat-ertek kv-kisstat-ertek--nagy ${kulonbseg === 0 ? "kv-poz" : "kv-neg"}`}>
            {kulonbseg === 0 ? "Egyezik" : `${penz(kulonbseg)} lej`}
          </div>
        </div>
      </div>
    </Osszecsukhato>
  );
}
