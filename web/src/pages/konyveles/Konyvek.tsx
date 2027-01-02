import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { usePaymentSession } from "../../context/PaymentSessionContext";
import { szamlaNevRovid,
  HONAPOK, iratNev, iratValasztek, NYUGTA_TIPUS, nyugtaIratTipus, atvezetes, datumHu, elojeles, elsoNegativNap, kerek, parsePenz, penz, szamlaTetelei, tetelCsoportok, tetelNev, useFejlec,
  type EvAdat, type Szamla, type Tabla, type Tetel,
  devizaLej,
} from "./common";
import { kiseroivNap } from "./nyomtatvanyok";
import { kiseroivJelek, type Teendo } from "./nyomtatasiRend";
import { megjelol, teendok, tetelekValtoztak, useNyomtatasAllapot, useNyomtatasMuvelet } from "./useNyomtatas";
import { KiseroivSor, Visszajelzes } from "./NyomtatasEmlekezteto";
import { KONYVELESI_SZABALYOK, TETEL_SUGO } from "./szabalyok";
import { BillentyuSugo } from "../../components/gyors/BillentyuSugo";
import { DatumMezo } from "../../components/gyors/DatumMezo";
import { Kombo, javaslatLista } from "../../components/gyors/Kombo";
import { ListaValaszto } from "../../components/gyors/ListaValaszto";
import { IconMasolas } from "../../components/gyors/ikonok";
import { TetelRacs } from "./TetelRacs";
import { datumEmlekbe, emlek, emlekDatum, emlekbe, norm, urlapBillentyuk, useAutoKitoltes, useElsoMezo, useJavaslatok, useMentesZar } from "../../components/gyors/gyors";
import {
  IkonGomb, KisStat, Osszecsukhato, Pill, StatKartya, StatRacs, SzakaszCim, TablaKartya, TabSav, UresSor, Uzenet, UrlapFej, UrlapLab, Valto,
  type FulDef,
} from "../../components/ui/Modul";
import { IconAlertTriangle, IconCheck, IconInbox, IconInfo, IconLedger, IconPencil, IconPlus, IconPrinter, IconScale, IconTrendDown, IconTrash, IconTrendUp, IconWallet } from "../../components/icons";
import { maiNap } from "../../lib/datum";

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

const uresUrlap = (ev: number, datum?: string): Urlap => ({
  id: null,
  datum: datum ?? (maiNap().startsWith(String(ev)) ? maiNap() : `${ev}-01-01`),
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

/** A korábbi tételekből levezetett javaslatok (GET /api/javaslatok?terulet=konyveles). */
interface Elozmeny {
  irany: Urlap["irany"];
  nev: string | null;
  megjegyzes: string | null;
  tetelKod: string | null;
  iratTipus: string | null;
  magyarazat: string | null;
  osszeg: number;
}
interface Elozmenyek {
  tagok: string[];
  partnerek: Elozmeny[];
  megjegyzesek: Elozmeny[];
  kodok: { irany: Urlap["irany"]; tetelKod: string }[];
}
/** Gyülekezetenként megjegyzett beállítások: az utoljára használt számla, irány és a készpénzes kiadás irattípusa. */
interface KonyvEmlek {
  szamlaId: string;
  irany: Urlap["irany"];
  tipusKiadas: string;
}

/** A kassza és a bankszámlák könyve: tételek felvitele, szerkesztése, átvezetés és nyitóegyenleg. */
export function Konyvek({ gyulekezetId, gyulekezetNev, ev, adat, tabla, szerkeszthet, betolt, hibakraUgras, hibakSzama = null }: Props) {
  const [szamlaId, setSzamlaId] = useState<string>(() => {
    const megjegyzett = emlek<KonyvEmlek>(gyulekezetId, "konyv").szamlaId;
    return adat.szamlak.find((s) => s.id === megjegyzett)?.id ?? adat.szamlak[0]?.id ?? "";
  });
  const szamla = adat.szamlak.find((s) => s.id === szamlaId) ?? adat.szamlak[0];
  useEffect(() => {
    if (!adat.szamlak.some((s) => s.id === szamlaId) && adat.szamlak[0]) setSzamlaId(adat.szamlak[0].id);
  }, [adat, szamlaId]);

  // Az irattípus alapértéke: bankszámlán kivonat; kasszában a bevétel nyugta, a kiadás az utoljára használt (először bon fiscal)
  const emlekTipus = (irany: Urlap["irany"], tipus = szamla?.tipus) => {
    if (tipus === "BANK") return "extras";
    if (irany === "BEVETEL") return NYUGTA_TIPUS;
    return emlek<KonyvEmlek>(gyulekezetId, "konyv").tipusKiadas || "BF";
  };
  const [urlap, setUrlap] = useState<Urlap>(() => {
    const irany = emlek<KonyvEmlek>(gyulekezetId, "konyv").irany === "KIADAS" ? "KIADAS" : "BEVETEL";
    return { ...uresUrlap(ev, emlekDatum(gyulekezetId, "konyv", ev) ?? undefined), irany, iratTipus: emlekTipus(irany) };
  });
  /** Az űrlap alaphelyzete (benne az előző tételből átvett értékekkel): ezeket a javaslat még felülírhatja. */
  const kezdo = useRef(urlap);
  const urlapRef = useRef<HTMLFormElement>(null);
  const fokuszElso = useElsoMezo(urlapRef, szerkeszthet);
  const zar = useMentesZar();
  const [racsNyitva, setRacsNyitva] = useState(false);
  const [urlapKert, setUrlapKert] = useState(false);
  const autoNev = useAutoKitoltes<Urlap>();
  const autoSzoveg = useAutoKitoltes<Urlap>();
  const [javaslatok, javaslatokUjra] = useJavaslatok<Elozmenyek>(gyulekezetId, "konyveles", szerkeszthet);
  const [atvezetesNyitva, setAtvezetesNyitva] = useState(false);
  const [uzenet, setUzenet] = useState<string | null>(null);
  /** Sikeres mentés visszajelzése (a figyelmeztetés külön, hogy feltűnő legyen). */
  const [siker, setSiker] = useState<{ szoveg: string; figyelem: string | null } | null>(null);
  const [mentes, setMentes] = useState(false);
  // a szerver szerint ez a tétel már benne van a könyvben; `megis`: a felhasználó szerint külön tétel
  const [duplikat, setDuplikat] = useState<string | null>(null);
  const megis = useRef(false);
  useEffect(() => setDuplikat(null), [urlap]);
  const [nezet, setNezet] = useState<Nezet>("osszes");
  const [honap, setHonap] = useState(0); // 0 = egész év
  const [negHibak, setNegHibak] = useState<NegHiba[]>([]);
  const [ujSzamla, setUjSzamla] = useState<{ nev: string; bankNev: string; iban: string; valuta: string } | null>(null);
  const [deviza, setDeviza] = useState("");
  const [arfolyam, setArfolyam] = useState("");
  const [sugoNyitva, setSugoNyitva] = useState(false);
  const fejlec = useFejlec(gyulekezetId);
  // Kiadási kísérőív: ami még nincs kinyomtatva, a rögzítés helyén azonnal felajánljuk (a most felvitt napot elöl)
  const nyomtatas = useNyomtatasAllapot(gyulekezetId, ev);
  const nyomtatasMuvelet = useNyomtatasMuvelet(gyulekezetId);
  const [frissNapok, setFrissNapok] = useState<ReadonlySet<string>>(() => new Set());
  const ismertTetelek = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ismert = ismertTetelek.current;
    ismertTetelek.current = new Set(adat.tetelek.map((t) => t.id));
    if (!ismert) return;
    const uj = adat.tetelek.filter((t) => !ismert.has(t.id) && t.irany === "KIADAS" && t.tetelKod !== null);
    if (uj.length) setFrissNapok(new Set(uj.map((t) => `${t.datum}|${t.szamlaId}`)));
    tetelekValtoztak();
  }, [adat]);
  const kiserVar = useMemo(() => {
    if (!szerkeszthet || !nyomtatas?.szerkeszthet) return [];
    const friss = (t: Teendo) => Number(frissNapok.has(`${t.nap}|${t.szamlaId}`));
    return teendok(adat, nyomtatas).kiseroivek.reverse().sort((a, b) => friss(b) - friss(a));
  }, [adat, nyomtatas, frissNapok, szerkeszthet]);
  // befizetésből keletkezett sor javítása / törlése után az oldalak újraolvassák az adatokat
  const { frissit: nyugtaFrissit } = usePaymentSession();
  // Nyugtaszámozás (a befizetésekkel közös számláló): a következő javasolt szám, null = még nincs beállítva
  const [kovetkezo, setKovetkezo] = useState<string | null>(null);
  const [szamozasBetoltve, setSzamozasBetoltve] = useState(false);
  useEffect(() => {
    let aktiv = true;
    api
      .get<{ kovetkezo: string | null }>(`/api/nyugtak/allapot?gyulekezetId=${gyulekezetId}`)
      .then((r) => {
        if (!aktiv) return;
        setKovetkezo(r.kovetkezo);
        setSzamozasBetoltve(true);
      })
      .catch(() => {});
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, adat]);
  // Befizetésekből keletkezett tétel szerkesztése: csak a név, megjegyzés, nyugtaszám és a számla módosítható
  const [nyugtaSzamla, setNyugtaSzamla] = useState("");
  const szerkesztettBefizetes = urlap.id !== null ? adat.tetelek.find((t) => t.id === urlap.id && t.nyugtaId) ?? null : null;
  // Új nyugtás bevételnél az iratszám a javasolt következő szám (átírható: a számozás onnan folytatódik)
  const javasoltSzam = !urlap.id && urlap.irany === "BEVETEL" && nyugtaIratTipus(urlap.iratTipus) ? kovetkezo : null;
  const elozoJavaslat = useRef<string | null>(null);
  useEffect(() => {
    const elozo = elozoJavaslat.current;
    elozoJavaslat.current = javasoltSzam;
    setUrlap((u) => {
      if (javasoltSzam && (u.iratszam === "" || u.iratszam === elozo)) return { ...u, iratszam: javasoltSzam };
      if (!javasoltSzam && elozo && !u.id && u.iratszam === elozo) return { ...u, iratszam: "" };
      return u;
    });
  }, [javasoltSzam]);
  // Számlaváltáskor a még érintetlen irattípus a számlához igazodik
  useEffect(() => {
    if (!szamla || urlap.id || urlap.iratTipus !== kezdo.current.iratTipus) return;
    const iratTipus = emlekTipus(urlap.irany, szamla.tipus);
    if (iratTipus === urlap.iratTipus) return;
    kezdo.current = { ...kezdo.current, iratTipus };
    setUrlap((u) => ({ ...u, iratTipus }));
  }, [szamla?.id]);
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
  // A képernyőn a legfrissebb tétel van felül; a nyomtatványok (és az egyenleg számítása) a könyv időrendjét követik
  const megjelenitett = useMemo(() => [...lathato].reverse(), [lathato]);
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
  const valasztekIranyra = (irany: Urlap["irany"], cs = tetelCsoportok(tabla, irany, new Set(fejlec?.tiltott ?? []))) =>
    cs.flatMap((g) => g.tetelek.map((s) => ({ ertek: s.kod, felirat: `${s.kod} – ${s.hu}${s.egyhazmegyei ? " *" : ""}`, keres: s.ro, csoport: g.cim })));
  const szamlaNev = (id: string | null) => {
    const s = adat.szamlak.find((x) => x.id === id);
    return s ? `${s.kod} – ${szamlaNevRovid(s.nev)}` : "?";
  };

  if (!szamla) return <p style={{ color: "var(--color-text-muted)" }}>Nincs számla.</p>;

  // a nyugtás bevétel a javasolt következő számot kapja (ha az irat típusa nyugta marad, az effekt nem futna le újra)
  const nyugtaSzam = (irany: Urlap["irany"], iratTipus: string, szam = kovetkezo) => (irany === "BEVETEL" && nyugtaIratTipus(iratTipus) ? (szam ?? "") : "");
  const kezdoUrlap = (irany: Urlap["irany"], datum?: string): Urlap => {
    const iratTipus = emlekTipus(irany);
    return { ...uresUrlap(ev, datum), irany, iratTipus, iratszam: nyugtaSzam(irany, iratTipus) };
  };
  /** Az űrlap új alaphelyzetbe. */
  const kezd = (u: Urlap) => {
    autoNev.torol();
    autoSzoveg.torol();
    kezdo.current = u;
    setUrlap(u);
    setDeviza("");
    setArfolyam("");
  };
  // Üres űrlap a látható nézethez: a Bevételek / Kiadások nézetben az irány rögzített (nincs irányváltó), ezt kell megtartani
  const alapUrlap = () => kezdoUrlap(fixIrany ?? urlap.irany, urlap.datum);

  function megse() {
    kezd(alapUrlap());
    setUzenet(null);
    fokuszElso();
  }

  /** Irányváltás: a tétel a másik irányban nem érvényes; a még érintetlen irat típusa az irányhoz tartozó lesz. */
  function valtIrany(irany: Urlap["irany"]) {
    if (irany === urlap.irany) return;
    const iratTipus = !urlap.id && urlap.iratTipus === kezdo.current.iratTipus ? emlekTipus(irany) : urlap.iratTipus;
    autoNev.torol();
    autoSzoveg.torol();
    kezdo.current = { ...kezdo.current, irany, tetelKod: "", iratTipus };
    setUrlap((u) => ({ ...u, irany, tetelKod: "", iratTipus }));
  }

  /** Ismert név / megjegyzés: a legutóbbi tétel, irat típusa és román magyarázat az érintetlen mezőkbe. */
  function elozmenyKitolt(auto: typeof autoNev, e: Elozmeny | undefined): boolean {
    if (urlap.id) return false;
    const kod = e?.tetelKod && csoportok.some((g) => g.tetelek.some((s) => s.kod === e.tetelKod)) ? e.tetelKod : "";
    const valtozas = auto.kitoltes(urlap, e ? { tetelKod: kod, iratTipus: e.iratTipus ?? "", magyarazat: e.magyarazat ?? "" } : {}, kezdo.current);
    if (Object.keys(valtozas).length === 0) return false;
    setUrlap((u) => ({ ...u, ...valtozas }));
    return true;
  }
  const nevKesz = (nev: string) => elozmenyKitolt(autoNev, javaslatok?.partnerek.find((x) => x.irany === urlap.irany && norm(x.nev ?? "") === norm(nev)));
  const megjegyzesKesz = (szoveg: string) =>
    urlap.nev.trim() ? false : elozmenyKitolt(autoSzoveg, javaslatok?.megjegyzesek.find((x) => x.irany === urlap.irany && norm(x.megjegyzes ?? "") === norm(szoveg)));

  /** Egy korábbi tétel az űrlapba: a dátum marad, a nyugtaszám új; rögzítés csak Enterre / gombra. */
  function masol(t: Tetel) {
    setSiker(null);
    setUzenet(null);
    const irany = fixIrany ?? t.irany;
    const iratTipus = t.iratTipus ?? "";
    kezd({
      ...uresUrlap(ev, urlap.datum), irany, iratTipus, iratszam: nyugtaSzam(irany, iratTipus), osszeg: String(t.osszeg).replace(".", ","),
      tetelKod: t.tetelKod ?? "", nev: t.nev ?? "", megjegyzes: t.megjegyzes ?? "", magyarazat: t.magyarazat ?? "",
    });
    fokuszElso();
  }
  const masolhato = (t: Tetel) => !atvezetes(t) && !t.nyugtaId;
  // a legutóbb felvitt kézi tétel ezen a számlán (a felvitel sorrendjében)
  const utolsoTetel = tetelek.filter((t) => masolhato(t) && (!fixIrany || t.irany === fixIrany)).sort((a, b) => b.sor - a.sor)[0];

  function gyorsBillentyu(k: KeyboardEvent<HTMLFormElement>) {
    if (k.altKey && !urlap.id && !fixIrany && (k.code === "KeyB" || k.code === "KeyK")) {
      k.preventDefault();
      valtIrany(k.code === "KeyB" ? "BEVETEL" : "KIADAS");
    } else if (k.altKey && !urlap.id && k.code === "KeyM" && utolsoTetel) {
      k.preventDefault();
      masol(utolsoTetel);
    } else if (k.altKey && !fixIrany && k.code === "KeyA" && adat.szamlak.length > 1) {
      k.preventDefault();
      setAtvezetesNyitva(!atvezetesNyitva);
    } else urlapBillentyuk(k, urlap.id ? megse : undefined);
  }

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    await zar(mentes_);
  }

  async function mentes_() {
    setUzenet(null);
    setSiker(null);
    setDuplikat(null);
    const kulonTetel = megis.current;
    megis.current = false;
    const devizasBevitel = valutas && !urlap.id && deviza.trim() !== "";
    if (devizasBevitel && !Number.isFinite(devizaLejErtek)) return setUzenet("A devizaösszeg vagy az árfolyam érvénytelen (az árfolyam legfeljebb 4 tizedesjegyű, pl. 4,9760)");
    const osszeg = devizasBevitel ? devizaLejErtek : parsePenz(urlap.osszeg);
    if (!Number.isFinite(osszeg)) return setUzenet("Az összeg érvénytelen (legfeljebb két tizedesjegy, pl. 1234,50)");
    // tételnél (az Excelhez hasonlóan) negatív sztornó és 0 összeg is lehet; az átvezetés összege pozitív
    if (szerkesztettAtvezetes && !(osszeg > 0)) return setUzenet("Az összeg legyen nagyobb nullánál");
    // tétel nélkül csak a 0 összegű, érvénytelenített bizonylat rögzíthető
    if (!urlap.tetelKod && !szerkesztettAtvezetes && osszeg !== 0) return setUzenet("Válassz költségvetési tételt");
    if (!urlap.datum.startsWith(String(ev))) return setUzenet(`A dátum a(z) ${ev}. évre essen`);
    setMentes(true);
    try {
      const adatok = szerkesztettBefizetes
        ? {
            szamlaId: nyugtaSzamla,
            iratszam: urlap.iratszam,
            nev: urlap.nev,
            megjegyzes: urlap.megjegyzes,
            magyarazat: urlap.magyarazat.trim() && urlap.magyarazat.trim() !== tetelNev(tabla, urlap.tetelKod).ro ? urlap.magyarazat.trim() : null,
          }
        : szerkesztettAtvezetes
        ? { datum: urlap.datum, osszeg, iratszam: urlap.iratszam, iratTipus: urlap.iratTipus, nev: urlap.nev, megjegyzes: urlap.megjegyzes }
        : {
        szamlaId: szamla!.id,
        datum: urlap.datum,
        irany: urlap.irany,
        osszeg,
        tetelKod: urlap.tetelKod || null,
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
      type Valasz = { iratszam: string | null; figyelmeztetes?: string | null; kihagyva?: boolean; uzenet?: string; leltariSzamok?: number[] };
      const valasz: Valasz = urlap.id
        ? await api.patch<Valasz>(`/api/konyveles/tetelek/${urlap.id}`, adatok)
        : await api.post<Valasz>("/api/konyveles/tetelek", {
            gyulekezetId,
            ...adatok,
            ...(kulonTetel ? { megis: true } : {}),
            ...(javasoltSzam && urlap.iratszam.trim() === javasoltSzam ? { nyugtaAuto: true } : {}),
          });
      if (valasz.kihagyva) return setDuplikat(valasz.uzenet ?? "Már benne van a könyvben, nem írtam be újra.");
      if (szerkesztettBefizetes) nyugtaFrissit();
      // közben egy másik eszköz elvihette a javasolt számot: megmondjuk, melyiket kapta
      const kapottSzam = javasoltSzam && urlap.iratszam.trim() === javasoltSzam && valasz.iratszam !== javasoltSzam ? valasz.iratszam : null;
      setSiker({
        szoveg:
          `${urlap.id ? "Módosítva" : "Rögzítve"}: ${szerkesztettAtvezetes ? "átvezetés" : `${urlap.irany === "BEVETEL" ? "bevétel" : "kiadás"} ${urlap.tetelKod}`}, ${penz(osszeg)} lej – a(z) ${datumHu(urlap.datum)} dátum szerinti helyre került` +
          (kesobbi > 0 ? ` (utólagos pótlás: a későbbi ${kesobbi} tétel egyenlege újraszámolódott).` : ".") +
          (kapottSzam ? ` A nyugtaszám ${kapottSzam} lett (a javasoltat közben egy másik befizetés kapta).` : "") +
          (valasz.leltariSzamok?.length ? ` Leltári szám: ${valasz.leltariSzamok.join(", ")} (a tárgy nevét, darabszámát a Leltárban javíthatod).` : ""),
        figyelem:
          [
            valasz.figyelmeztetes,
            figyelem && utana
              ? `Figyelem: a(z) ${szamla!.kod === "K" ? "kassza" : `${szamla!.kod} számla`} egyenlege ${datumHu(utana)} napon negatívba megy. Ellenőrizd a dátumokat és az összegeket a Hibák fülön.`
              : null,
          ]
            .filter(Boolean)
            .join(" ") || null,
      });
      // a következő tétel gyakran ugyanarra a napra szól: a dátum, az irány, az irat típusa és a tétel megmarad (átírható)
      if (urlap.id) kezd(kezdoUrlap(fixIrany ?? urlap.irany, urlap.datum));
      else {
        datumEmlekbe(gyulekezetId, "konyv", urlap.datum);
        emlekbe<KonyvEmlek>(gyulekezetId, "konyv", { irany: urlap.irany, ...(urlap.irany === "KIADAS" && szamla!.tipus === "KASSZA" ? { tipusKiadas: urlap.iratTipus.trim() } : {}) });
        // a nyugtaszámot még az űrlap kiürítése előtt frissítjük, hogy a gyors következő Enter se mentsen szám nélkül
        let szam = kovetkezo;
        if (nyugtaSzam(urlap.irany, urlap.iratTipus)) {
          szam = await api.get<{ kovetkezo: string | null }>(`/api/nyugtak/allapot?gyulekezetId=${gyulekezetId}`).then((r) => r.kovetkezo, () => kovetkezo);
          setKovetkezo(szam);
        }
        kezd({ ...uresUrlap(ev, urlap.datum), irany: urlap.irany, iratTipus: urlap.iratTipus, tetelKod: urlap.tetelKod, iratszam: nyugtaSzam(urlap.irany, urlap.iratTipus, szam) });
      }
      fokuszElso();
      javaslatokUjra();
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
    if (f && urlap.irany !== f) kezd(kezdoUrlap(f, urlap.datum));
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
    setNyugtaSzamla(t.szamlaId);
    autoNev.torol();
    autoSzoveg.torol();
    fokuszElso();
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
    const kerdes = t.nyugtaId
      ? `Ez a tétel befizetésekből keletkezett. A törléssel a nyugta${t.iratszam ? ` (${t.iratszam})` : ""} minden sora kikerül a könyvelésből; a befizetések megmaradnak. A Papírkosárból visszaállítható. Törlöd?`
      : atvezetes(t)
      ? "Törlöd az átvezetést? Mindkét oldala a papírkosárba kerül (onnan visszaállítható)."
      : "Törlöd ezt a tételt? A papírkosárba kerül, onnan visszaállítható.";
    if (!window.confirm(kerdes)) return;
    try {
      await api.delete(`/api/konyveles/tetelek/${t.id}`);
      if (t.nyugtaId) nyugtaFrissit();
      if (urlap.id === t.id) megse();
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
  // Az egytételes űrlap csak kérésre látszik (devizaszámlán ez az egyetlen rögzítő)
  const urlapLatszik = urlapKert || !!urlap.id || valutas;
  const urlapraUgras = () => {
    setUrlapKert(true);
    setTimeout(() => {
    const mezo = document.querySelector<HTMLInputElement>("#kv-tetel-urlap [data-elso]");
    mezo?.scrollIntoView({ behavior: "smooth", block: "center" });
    mezo?.focus({ preventScroll: true });
    }, 0);
  };
  const szamlaFulek: FulDef<string>[] = adat.szamlak.map((s) => ({ id: s.id, cim: s.kod === "K" ? "Kassza" : `${s.kod} – ${szamlaNevRovid(s.nev)}` }));

  const nyomtatasSav = (kiserVar.length > 0 || nyomtatasMuvelet.utolso || nyomtatasMuvelet.hiba) && (
    <>
      <KiseroivSor
        teendok={kiserVar}
        szamlak={adat.szamlak}
        ev={ev}
        nyomtat={(t) => void nyomtatasMuvelet.nyomtat(t, { gyulekezetId, gyulekezetNev, fejlec, adat, tabla })}
      />
      <Visszajelzes muvelet={nyomtatasMuvelet} />
    </>
  );
  /** Egy sor nyomtató gombja: a nap kísérőíve, és meg is jegyezzük. */
  const kiseroivSorbol = (t: Tetel) => {
    if (kiseroivNap({ gyulekezetNev, fejlec, szamla, nap: t.datum, tetelek: adat.tetelek, szamlak: adat.szamlak, tabla }) && szerkeszthet) {
      void megjelol(gyulekezetId, kiseroivJelek(adat.tetelek, szamla.id, t.datum));
    }
  };

  /** Leltári szám egy leltári kiadáshoz, amelyiknek még nincs: meglévő tárgyé vagy új. */
  async function leltarbaVesz(t: Tetel) {
    const valasz = window.prompt("Ha a tárgy már szerepel a leltárban, írd be a leltári számát.\nHa új, hagyd üresen: a következő szabad számot kapja.", "");
    if (valasz === null) return;
    const szam = valasz.trim();
    if (szam && !/^\d+$/.test(szam)) return setUzenet("A leltári szám egész szám legyen");
    try {
      const r = await api.post<{ leltariSzamok: number[] }>(`/api/konyveles/tetelek/${t.id}/leltar`, { leltariSzam: szam ? Number(szam) : null });
      setSiker({ szoveg: `Leltári szám: ${r.leltariSzamok.join(", ")}.`, figyelem: null });
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  /** Az évi kiadási sorszám (a kiadási kísérőíven is ez szerepel) és a leltári szám – az összeg alatt, kis betűvel. */
  const kiadasiSorszam = (t: (typeof megjelenitett)[number]["t"]) =>
    t.irany === "KIADAS" && !atvezetes(t) ? (
      <>
        {t.kiadSzam != null && <div className="kv-halvany" title="Évi kiadási sorszám a számlán">{t.kiadSzam}. kiadás</div>}
        {t.leltariSzamok?.length ? (
          <div className="kv-halvany" title="Leltári szám">leltár: {t.leltariSzamok.join(", ")}</div>
        ) : szerkeszthet && (t.tetelKod === "201.12" || t.tetelKod === "205.01") ? (
          <div><button type="button" className="nyomt-link" onClick={() => void leltarbaVesz(t)}>leltári szám</button></div>
        ) : null}
      </>
    ) : null;

  return (
    <div className="stack">
      <div className="kv-szamlasor">
        <TabSav fulek={szamlaFulek} ful={szamla.id} setFul={(id) => { setSzamlaId(id); setSiker(null); emlekbe<KonyvEmlek>(gyulekezetId, "konyv", { szamlaId: id }); }} kicsi cimke="Számla" />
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

      <StatRacs>
        <StatKartya cim={`Bevétel (${ev})`} ertek={penz(bevetelOssz)} egyseg="lej" ikon={IconTrendUp} szin="green" />
        <StatKartya cim={`Kiadás (${ev})`} ertek={penz(kiadasOssz)} egyseg="lej" ikon={IconTrendDown} szin="orange" />
        <StatKartya cim="Egyenleg (dec. 31.)" ertek={penz(egyenlegVeg)} egyseg="lej" ikon={IconScale} szin="blue" veszely={egyenlegVeg < 0} alcim={`Nyitó: ${penz(szamla.kezdoEgyenleg)} lej`} />
        {!!hibakSzama && (
          <StatKartya
            cim="Hibák"
            ertek={hibakSzama === null ? "…" : hibakSzama === 0 ? "Nincs hiba" : hibakSzama}
            ikon={hibakSzama === 0 ? IconCheck : IconAlertTriangle}
            szin={hibakSzama === 0 ? "green" : hibakSzama === null ? "muted" : "red"}
            veszely={!!hibakSzama && hibakSzama > 0}
            alcim={hibakSzama ? "Megtekintés a Hibák fülön" : "Minden számla rendben"}
            onClick={hibakraUgras}
          />
        )}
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

      {szerkeszthet && (
        <div className="kv-rogzito-gombok">
          {!valutas && (
            <button type="button" className="btn" data-gyors="tetelek" aria-expanded={racsNyitva} onClick={() => setRacsNyitva(true)}>
              <IconPlus style={{ width: 18, height: 18 }} /> Tételek rögzítése
            </button>
          )}
          <button type="button" className="btn btn-secondary" aria-expanded={urlapLatszik} onClick={() => (urlapLatszik ? (megse(), setUrlapKert(false)) : urlapraUgras())} disabled={valutas}>
            {urlapLatszik && !valutas ? "Egytételes űrlap bezárása" : "Egy tétel / átvezetés"}
          </button>
        </div>
      )}

      {!urlapLatszik && !racsNyitva && nyomtatasSav}

      {racsNyitva && (
        <TetelRacs
          ertesites={nyomtatasSav}
          gyulekezetId={gyulekezetId}
          ev={ev}
          szamla={szamla}
          alapDatum={urlap.datum}
          kezdoIrany={fixIrany ?? "BEVETEL"}
          valasztek={{ BEVETEL: valasztekIranyra("BEVETEL"), KIADAS: valasztekIranyra("KIADAS") }}
          javaslatok={javaslatok}
          kovetkezo={kovetkezo}
          mentve={() => {
            javaslatokUjra();
            betolt();
          }}
          bezar={() => setRacsNyitva(false)}
        />
      )}

      {szerkeszthet && (
        <form hidden={!urlapLatszik} id="kv-tetel-urlap" ref={urlapRef} onKeyDown={gyorsBillentyu} className={`card stack kv-urlap ${urlapTone}${urlap.id ? " kv-urlap--szerk" : ""}`} onSubmit={ment}>
          <UrlapFej
            cim={urlap.id ? "Tétel módosítása" : nezet === "bevetel" ? "Új bevétel felvitele" : nezet === "kiadas" ? "Új kiadás felvitele" : "Új tétel felvitele"}
            szerkeszt={!!urlap.id}
          />
          <SzakaszCim>Összeg és tétel</SzakaszCim>
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Dátum</label>
              <DatumMezo value={urlap.datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(datum) => setUrlap((u) => ({ ...u, datum }))} required disabled={!!szerkesztettBefizetes} />
            </div>
            {!fixIrany && (
              <div className="field kv-s3">
                <label>Irány</label>
                <Valto cimke="Irány" ertek={urlap.irany} lehetosegek={IRANYOK} letiltva={szerkesztettAtvezetes || !!szerkesztettBefizetes} setErtek={valtIrany} />
              </div>
            )}
            <div className="field kv-s6">
              <label>Név (kitől / kinek)</label>
              <Kombo
                data-elso
                value={urlap.nev}
                onChange={(nev) => setUrlap((u) => ({ ...u, nev }))}
                onKesz={nevKesz}
                javaslatok={javaslatLista(
                  (javaslatok?.partnerek ?? []).filter((x) => x.irany === urlap.irany).map((x) => ({ ertek: x.nev ?? "", reszlet: `${x.tetelKod ?? ""} · ${penz(x.osszeg)}` })),
                  javaslatok?.tagok,
                )}
              />
            </div>
            {valutas && !urlap.id && (
              <>
                <div className="field kv-s2">
                  <label>Devizaösszeg ({szamla.valuta})</label>
                  <input autoComplete="off" value={deviza} onChange={(e) => setDeviza(e.target.value)} inputMode="decimal" placeholder="0,00" />
                </div>
                <div className="field kv-s2">
                  <label>Árfolyam (MNB/BNR)</label>
                  <input autoComplete="off" value={arfolyam} onChange={(e) => setArfolyam(e.target.value)} inputMode="decimal" placeholder="4,9760" />
                </div>
              </>
            )}
            <div className={`field ${valutas && !urlap.id ? "kv-s2" : "kv-s3"}`}>
              <label>Összeg (lej)</label>
              <input
                autoComplete="off"
                value={valutas && !urlap.id && deviza.trim() !== "" ? (Number.isFinite(devizaLejErtek) ? penz(devizaLejErtek) : "") : urlap.osszeg}
                readOnly={!!szerkesztettBefizetes || (valutas && !urlap.id && deviza.trim() !== "")}
                disabled={!!szerkesztettBefizetes}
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
            <div className={`field ${valutas && !urlap.id ? "kv-s6" : "kv-s8"}`}>
              <label>Költségvetési tétel</label>
              <ListaValaszto
                value={urlap.tetelKod}
                onChange={(tetelKod) => setUrlap((u) => ({ ...u, tetelKod }))}
                valasztek={valasztekIranyra(urlap.irany, csoportok)}
                elol={(javaslatok?.kodok ?? []).filter((k) => k.irany === urlap.irany).slice(0, 5).map((k) => k.tetelKod)}
                kotelezo={szerkesztettAtvezetes || parsePenz(urlap.osszeg) === 0 ? undefined : "Válassz költségvetési tételt"}
                disabled={szerkesztettAtvezetes || !!szerkesztettBefizetes}
                cimke="Költségvetési tétel"
              />
              {!urlap.id && urlap.tetelKod && urlap.tetelKod === kezdo.current.tetelKod && <span className="gy-mezojel">az előző tételből átvéve</span>}
            </div>
          </div>
          <SzakaszCim>Irat és megjegyzés</SzakaszCim>
          <div className="kv-racs">
            <div className="field kv-s3">
              <label>Irat típusa</label>
              <select value={urlap.iratTipus} onChange={(e) => setUrlap({ ...urlap, iratTipus: e.target.value })} disabled={!!szerkesztettBefizetes}>
                <option value="">–</option>
                {/* korábbi, a listán nem szereplő megnevezés szerkesztéskor megmarad */}
                {urlap.iratTipus && !iratValasztek(szamla.tipus === "BANK").some((x) => x.ertek === urlap.iratTipus) && <option value={urlap.iratTipus}>{iratNev(urlap.iratTipus)}</option>}
                {iratValasztek(szamla.tipus === "BANK").map((x) => (
                  <option key={x.ertek} value={x.ertek}>{x.nev}</option>
                ))}
              </select>
            </div>
            <div className="field kv-s3">
              <label>Iratszám</label>
              <input autoComplete="off" value={urlap.iratszam} onChange={(e) => setUrlap({ ...urlap, iratszam: e.target.value })} />
            </div>
            <div className="field kv-s6">
              <label>Megjegyzés</label>
              <Kombo
                value={urlap.megjegyzes}
                onChange={(megjegyzes) => setUrlap((u) => ({ ...u, megjegyzes }))}
                onKesz={megjegyzesKesz}
                javaslatok={javaslatLista((javaslatok?.megjegyzesek ?? []).filter((x) => x.irany === urlap.irany).map((x) => ({ ertek: x.megjegyzes ?? "" })))}
              />
            </div>
            {!szerkesztettAtvezetes && (
              <div className="field kv-s12">
                <label>Magyarázat (felülírható)</label>
                <input
                  autoComplete="off"
                  value={urlap.magyarazat}
                  onChange={(e) => setUrlap({ ...urlap, magyarazat: e.target.value })}
                  placeholder={tetelNev(tabla, urlap.tetelKod).ro || "a tétel román neve"}
                  title="A nyomtatott könyvekben a román magyarázat; üresen a költségvetési tétel román neve kerül oda."
                />
              </div>
            )}
          </div>
          {urlap.irany === "KIADAS" && urlap.iratTipus === "BF" && (
            <p className="kv-urlap-megj">A pénztárszalag csak az egyházközség adószámával számolható el; ha nincs rajta, kérj számlát is.</p>
          )}
          {!urlap.id && urlap.irany === "BEVETEL" && nyugtaIratTipus(urlap.iratTipus) && szamozasBetoltve && (
            <p className="kv-urlap-megj">
              {kovetkezo
                ? `A javasolt nyugtaszám ${kovetkezo}. Ha átírod, a számozás onnan folytatódik.`
                : "Az automatikus nyugtaszámozás még nincs bekapcsolva: az első számot a Nyugtaszámozás részben add meg."}
            </p>
          )}
          {szerkesztettBefizetes && (
            <Uzenet tone="info">
              <strong>Ez a tétel befizetésekből keletkezett.</strong> Az összeg, a tételszám és a dátum a befizetésnél módosítható; itt a név, a megjegyzés, a nyugtaszám és a számla.
              <ul style={{ margin: "6px 0" }}>
                {(adat.forrasok?.[szerkesztettBefizetes.nyugtaId!] ?? []).map((f, i) => (
                  <li key={i}>
                    {f.personId ? <Link to={`/szemelyek/${f.personId}`}>{f.nev}</Link> : f.nev}
                    {" – "}
                    {f.tipus === "JARULEK" ? `egyházfenntartói járulék ${f.ev ?? ""}` : f.tipus === "NYITO" ? "korábbi tartozás" : f.tipus === "ADOMANY" ? "adomány" : f.tipus === "AJANDEK" ? `ajándék önrész${f.leiras ? `: ${f.leiras}` : ""}` : "sírhelymegváltás"}
                    : {penz(f.osszeg)} lej
                  </li>
                ))}
              </ul>
              <label className="row" style={{ gap: 8, alignItems: "center" }}>
                Számla (a nyugta minden sorára)
                <select value={nyugtaSzamla} onChange={(e) => setNyugtaSzamla(e.target.value)}>
                  {adat.szamlak.filter((s) => s.valuta === "RON").map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.kod === "K" ? "Kassza" : `${s.kod} – ${szamlaNevRovid(s.nev)}`}
                    </option>
                  ))}
                </select>
              </label>
            </Uzenet>
          )}
          {szerkesztettAtvezetes && (
            <Uzenet tone="info">Az átvezetés számlái nem módosíthatók (törlés és új felvitel kell hozzá); az összeg, a dátum, az iratszám és a megjegyzés itt javítható – mindkét oldalon egyszerre.</Uzenet>
          )}
          {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
          {duplikat && (
            <Uzenet tone="figyelem">
              {duplikat}{" "}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  megis.current = true;
                  void zar(mentes_);
                }}
              >
                Ez külön tétel, írd be
              </button>
            </Uzenet>
          )}
          {siker && (
            <Uzenet tone="ok">
              {siker.szoveg}
              {siker.figyelem && <div style={{ color: "var(--color-danger)", fontWeight: 600, marginTop: 4 }}>{siker.figyelem}</div>}
            </Uzenet>
          )}
          {urlapLatszik && !racsNyitva && nyomtatasSav}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes}>
              {urlap.id ? "Módosítás mentése" : urlap.irany === "BEVETEL" ? "Bevétel felvitele" : "Kiadás felvitele"}
            </button>
            {urlap.id && (
              <button type="button" className="btn btn-secondary" onClick={megse}>
                Mégse
              </button>
            )}
            {!urlap.id && utolsoTetel && (
              <button type="button" className="btn btn-secondary" onClick={() => masol(utolsoTetel)} title={`Az utoljára felvitt tétel adatai az űrlapba (Alt+M): ${utolsoTetel.nev ?? ""} ${penz(utolsoTetel.osszeg)} lej`}>
                Előző megismétlése
              </button>
            )}
            {!fixIrany && (
              <button type="button" className="btn btn-secondary" onClick={() => setAtvezetesNyitva(!atvezetesNyitva)} disabled={adat.szamlak.length < 2} aria-expanded={atvezetesNyitva}>
                Átvezetés (készpénzfelvétel / -letét, átutalás)
              </button>
            )}
          </UrlapLab>
          <BillentyuSugo tovabbi={[["Alt+B / Alt+K", "bevétel / kiadás"], ["Alt+M", "előző megismétlése"], ["Alt+A", "átvezetés"], ["Esc", "mégse"]]} />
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

      {/* amíg nincs első nyugtaszám, a bekapcsolása itt elöl marad */}
      {szerkeszthet && szamozasBetoltve && kovetkezo === null && <Nyugtaszamozas key={kovetkezo ?? ""} gyulekezetId={gyulekezetId} kovetkezo={kovetkezo} setKovetkezo={setKovetkezo} />}

      <Osszecsukhato cim="Beállítások: nyitóegyenleg, nyugtaszám, szabályok" ikon={IconInfo} nyitva={sugoNyitva} valt={() => setSugoNyitva(!sugoNyitva)}>
        <div className="card kv-fej">
          <div className="kv-fej-szoveg kv-szamla-nev">
            <span className={`icon-tile icon-tile--${szamla.tipus === "KASSZA" ? "green" : "teal"}`}>
              {szamla.tipus === "KASSZA" ? <IconWallet style={{ width: 24, height: 24 }} /> : <IconLedger style={{ width: 24, height: 24 }} />}
            </span>
            <div style={{ minWidth: 0 }}>
              <strong className="kv-fej-cim">{szamla.kod === "K" ? "Kassza (készpénz)" : `${szamla.kod} – ${szamlaNevRovid(szamla.nev)}`}</strong>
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
        {szerkeszthet && szamozasBetoltve && kovetkezo !== null && <Nyugtaszamozas key={kovetkezo ?? ""} gyulekezetId={gyulekezetId} kovetkezo={kovetkezo} setKovetkezo={setKovetkezo} />}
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
            fokuszElso();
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
              <th>Irat</th>
              <th>Név / magyarázat</th>
              <th>Tétel</th>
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
            {lathato.length === 0 && (
              <UresSor
                colSpan={fixIrany ? 7 : 8}
                ikon={IconInbox}
                cim={
                  sorok.length === 0
                    ? "Még nincs tétel ebben az évben"
                    : `Nincs ${fixIrany === "BEVETEL" ? "bevétel" : fixIrany === "KIADAS" ? "kiadás" : "tétel"}${honap ? ` ${HONAPOK[honap - 1]} hónapban` : " ebben az évben"}`
                }
                leiras={szerkeszthet ? "A „Tételek rögzítése” gombbal vihető fel; a kifelejtett tétel a dátumától függetlenül utólag is pótolható." : undefined}
              >
                {szerkeszthet && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={urlapraUgras}>
                    <IconPlus style={{ width: 18, height: 18 }} /> {fixIrany === "BEVETEL" ? "Bevétel felvitele" : fixIrany === "KIADAS" ? "Kiadás felvitele" : "Tétel felvitele"}
                  </button>
                )}
              </UresSor>
            )}
            {megjelenitett.map(({ t, egyenleg }, i) => (
              <Fragment key={t.id}>
              {!honap && t.datum.slice(0, 7) !== megjelenitett[i - 1]?.t.datum.slice(0, 7) && (() => {
                const havi = lathato.filter((x) => x.t.datum.slice(0, 7) === t.datum.slice(0, 7));
                const o = (irany: Urlap["irany"]) => kerek(havi.filter((x) => x.t.irany === irany).reduce((a, x) => a + x.t.osszeg, 0));
                return (
                  <tr className="kv-honapsor">
                    <td colSpan={fixIrany ? 7 : 8} className="kv-lg">
                      <strong>{HONAPOK[Number(t.datum.slice(5, 7)) - 1]}</strong> · {havi.length} tétel
                      {fixIrany !== "KIADAS" && <span className="kv-bev"> +{penz(o("BEVETEL"))}</span>}
                      {fixIrany !== "BEVETEL" && <span className="kv-kia"> −{penz(o("KIADAS"))}</span>}
                    </td>
                  </tr>
                );
              })()}
              <tr className={urlap.id === t.id ? "kv-kijelolt" : undefined}>
                <td className="kv-lg kv-datum">{datumHu(t.datum)}</td>
                <td data-c="Irat">
                  {t.iratszam}
                  <div className="kv-halvany">{iratNev(t.iratTipus)}</div>
                </td>
                <td className="kv-tartalom kv-lg">
                  {atvezetes(t) ? <em>{t.magyarazat}</em> : t.nev}
                  {t.megjegyzes && <div className="kv-halvany">{t.megjegyzes}</div>}
                  {t.nyugtaId && (
                    <div>
                      <Pill tone="info" title="A befizetésekből automatikusan keletkezett tétel">befizetésből</Pill>
                    </div>
                  )}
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
                {fixIrany ? (
                  <td data-c={fixIrany === "BEVETEL" ? "Bevétel" : "Kiadás"} className={`r ${fixIrany === "BEVETEL" ? "kv-bev" : "kv-kia"}`}>
                    {penz(t.osszeg)}
                    {kiadasiSorszam(t)}
                  </td>
                ) : (
                  <>
                    <td data-c="Bevétel" className="r kv-bev">{t.irany === "BEVETEL" ? penz(t.osszeg) : ""}</td>
                    <td data-c="Kiadás" className="r kv-kia">
                      {t.irany === "KIADAS" ? penz(t.osszeg) : ""}
                      {kiadasiSorszam(t)}
                    </td>
                  </>
                )}
                <td data-c="Egyenleg" className={`r kv-egyenleg${egyenleg < 0 ? " kv-neg" : ""}`} title="Egyenleg a tétel után (a teljes könyv időrendjében)">
                  {penz(egyenleg)}
                </td>
                <td className="kv-lg">
                  <div className="kv-muveletek">
                    {t.irany === "KIADAS" && !atvezetes(t) && (
                      <IkonGomb ikon={IconPrinter} cim="Kiadási kísérőív nyomtatása (a nap kiadásai ezen a számlán)" onClick={() => kiseroivSorbol(t)} />
                    )}
                    {szerkeszthet && (
                      <>
                        {masolhato(t) && <IkonGomb ikon={IconMasolas} cim="Hasonló tétel felvitele (az adatok az űrlapba kerülnek)" onClick={() => { setUrlapKert(true); masol(t); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
                        <IkonGomb ikon={IconPencil} cim="Szerkesztés" onClick={() => szerkeszt(t)} />
                        <IkonGomb ikon={IconTrash} cim="Törlés (papírkosárba kerül)" onClick={() => torol(t)} veszely />
                      </>
                    )}
                  </div>
                </td>
              </tr>
              </Fragment>
            ))}
            {!fixIrany && (
              <tr className="kv-nyito">
                <td colSpan={6} className="kv-lg">{honap ? `Egyenleg ${HONAPOK[honap - 1]} elején` : "Nyitóegyenleg"}</td>
                <td className="r">{penz(honapNyito)}</td>
                <td />
              </tr>
            )}
          </tbody>
          {lathato.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4} className="kv-lg">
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

/** A befizetésekkel közös nyugtaszámláló: az első szám megadása bekapcsolja a könyvelést; a következő szám itt átírható. */
function Nyugtaszamozas({ gyulekezetId, kovetkezo, setKovetkezo }: { gyulekezetId: string; kovetkezo: string | null; setKovetkezo: (s: string) => void }) {
  const [szam, setSzam] = useState(kovetkezo ?? "");
  const [hiba, setHiba] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    setMentes(true);
    setHiba(null);
    try {
      const r = await api.put<{ kovetkezo: string }>("/api/nyugtak/szamozas", { gyulekezetId, kovetkezo: szam.trim() });
      setKovetkezo(r.kovetkezo);
    } catch (err) {
      setHiba(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  return (
    <form className="card stack" style={{ gap: 8 }} onSubmit={ment}>
      <strong>Nyugtaszámozás</strong>
      <span className="kv-halvany">
        {kovetkezo === null
          ? "Add meg az első (következő) nyugtaszámot. Ettől kezdve a befizetések (járulék, adomány, ajándék-önrész, sírhely) maguktól bekerülnek a könyvelésbe, és sorban kapják a számokat. A korábban rögzített befizetések nem kerülnek be."
          : "A befizetések és a kézzel felvitt nyugtás bevételek innen kapják a számot. Új nyugtatömbnél írd át."}
      </span>
      <div className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
        <div className="field" style={{ width: 200, margin: 0 }}>
          <label htmlFor="kv-nyugtaszam">{kovetkezo === null ? "Első nyugtaszám" : "Következő nyugtaszám"}</label>
          <input id="kv-nyugtaszam" value={szam} onChange={(e) => setSzam(e.target.value)} placeholder="pl. 105" />
        </div>
        <button className="btn" type="submit" disabled={mentes || !szam.trim() || szam.trim() === kovetkezo}>
          {kovetkezo === null ? "Bekapcsolás" : "Mentés"}
        </button>
      </div>
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
    </form>
  );
}

/** Átvezetés két számla között: az egyiken kiadás, a másikon bevétel, mindig együtt. */
function AtvezetesUrlap({ gyulekezetId, ev, szamlak, alapSzamlaId, kesz }: { gyulekezetId: string; ev: number; szamlak: Szamla[]; alapSzamlaId: string; kesz: () => void }) {
  const masik = szamlak.find((s) => s.id !== alapSzamlaId)?.id ?? "";
  const [honnan, setHonnan] = useState(alapSzamlaId);
  // az erről a számláról legutóbb választott célszámla az alap
  const [hova, setHova] = useState(() => {
    const megjegyzett = emlek<Record<string, string>>(gyulekezetId, "atvezetes")[alapSzamlaId];
    return megjegyzett !== alapSzamlaId && szamlak.some((s) => s.id === megjegyzett) ? megjegyzett! : masik;
  });
  const [datum, setDatum] = useState(() => emlekDatum(gyulekezetId, "konyv", ev) ?? (maiNap().startsWith(String(ev)) ? maiNap() : `${ev}-01-01`));
  const urlapRef = useRef<HTMLFormElement>(null);
  // gombnyomásra nyílik meg: az összegre ugrik (ide is görget)
  const fokuszElso = useElsoMezo(urlapRef, false);
  useEffect(() => fokuszElso(), [fokuszElso]);
  const zar = useMentesZar();
  const [osszeg, setOsszeg] = useState("");
  const [iratszam, setIratszam] = useState("");
  const [megjegyzes, setMegjegyzes] = useState("");
  const [hiba, setHiba] = useState<string | null>(null);
  const nev = (s: Szamla) => (s.kod === "K" ? "Kassza" : `${s.kod} – ${szamlaNevRovid(s.nev)}`);

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    await zar(mentes_);
  }

  async function mentes_() {
    const o = parsePenz(osszeg);
    if (!Number.isFinite(o)) return setHiba("Az összeg érvénytelen (legfeljebb két tizedesjegy, pl. 1234,50)");
    if (!(o > 0)) return setHiba("Az összeg legyen nagyobb nullánál");
    try {
      await api.post("/api/konyveles/atvezetes", { gyulekezetId, honnanId: honnan, hovaId: hova, datum, osszeg: o, iratszam, megjegyzes });
      emlekbe<Record<string, string>>(gyulekezetId, "atvezetes", { [honnan]: hova });
      datumEmlekbe(gyulekezetId, "konyv", datum);
      kesz();
    } catch (err) {
      setHiba(hibaSzoveg(err));
    }
  }

  return (
    <form ref={urlapRef} onKeyDown={(k) => urlapBillentyuk(k, kesz)} className="card stack kv-urlap" onSubmit={ment}>
      <UrlapFej cim="Átvezetés" />
      <p className="kv-urlap-megj">
        Készpénzfelvétel: bank → kassza; készpénzletét: kassza → bank. Mindkét számlán megjelenik (az egyiken kiadásként, a másikon bevételként), a számadásba nem számít bele.
      </p>
      <div className="kv-racs">
        <div className="field kv-s2">
          <label>Dátum</label>
          <DatumMezo value={datum} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={setDatum} required />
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
          <input data-elso autoComplete="off" value={osszeg} onChange={(e) => setOsszeg(e.target.value)} inputMode="decimal" placeholder="0,00" style={{ textAlign: "right" }} required />
        </div>
        <div className="field kv-s2">
          <label>Iratszám</label>
          <input autoComplete="off" value={iratszam} onChange={(e) => setIratszam(e.target.value)} />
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
      <BillentyuSugo mentes="átvezetés rögzítése" tovabbi={[["Esc", "bezárás"]]} />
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
