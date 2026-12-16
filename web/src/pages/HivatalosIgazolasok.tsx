import { VisszaGomb } from "../components/VisszaGomb";
import { cimsor } from "../lib/gyulekezetCim";
import { useGyulekezetLogo } from "../lib/gyulekezetLogo";
import { useEffect, useState } from "react";
import { PageLoader } from "../components/Loading";
import { useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useMindenGyulekezet } from "../components/GyulekezetSelect";
import { useAuth } from "../context/AuthContext";
import { IrasKepMezo, useIrasKep } from "../components/PecsetAlairas";
import { burialHelye, type PersonDetail } from "../lib/types";
import { DateInput } from "../components/DateInput";
import { IconChevronDown, IconChevronRight } from "../components/icons";
import { age as computeAge } from "../lib/age";
import { szemelyNev } from "../lib/nev";
import { MezoLista, IGAZOLAS_SZEMELY_MEZOK, szulokBol, torzsBol, type Ertekek, type MezoDef } from "../components/AnyakonyviMezok";
import { igazolasSzoveg, bevezeto, nevBlokk, adatSorok, jogszabalyok, fmtDatum, teljesGyulekezetNev, masFelekezet, NYILATKOZAT_TIPUSOK, type IgazolasAdat, type Nyelv, type Tipus } from "../lib/igazolasSzoveg";

/**
 * Az egyházközség nevében kiadott bizonyítványokat a lelkipásztorral együtt a (fő)gondnok is aláírja (25–26. §).
 * Az anyakönyvi kivonatot a lelkipásztor egyedül állítja ki (18. § d).
 */
/** Ezeknek az iratoknak lehet címzettje (a nyomtatványok „Nagytiszteletű … Lelkipásztori Hivatala!” sora). */
const CIMZETTES: Tipus[] = ["egyhaztagsag", "atiratkozas", "megszunes", "ajanlolevel"];
const GONDNOK_IS_ALAIRJA: Tipus[] = ["egyhaztagsag", "atiratkozas", "megszunes"];

/** Azoknak az igazolásoknak a szülői (temetésnél házastársi) mezői, ahol az anyakönyvi bejegyzés is tartalmazza őket. */
const SZEMELY_MEZOK: Partial<Record<Tipus, MezoDef[]>> = {
  kereszteles: IGAZOLAS_SZEMELY_MEZOK.kereszteles,
  konfirmacio: IGAZOLAS_SZEMELY_MEZOK.konfirmacio,
  temetes: IGAZOLAS_SZEMELY_MEZOK.temetes,
};
/** Az állampolgársági igazolás a keresztelési bejegyzés szülőadatait használja. */
const mezoTipus = (t: Tipus): Tipus => (t === "allampolgarsag" ? "kereszteles" : t);

/**
 * A személy helyzetéhez illő igazolásfajták. Az átiratkozás, kiiratkozás és visszairatkozás csak a gyülekezetből
 * elköltözötteknél (illetve folyamatban lévő költözésnél) választható, egyháztagsági igazolást pedig csak tag kaphat.
 */
function valaszthatoTipusok(p: PersonDetail): Tipus[] {
  if (p.elhunyt) return ["temetes", "kereszteles", "konfirmacio", "hazassag", "allampolgarsag"];
  if (kilepett(p)) return ["atiratkozas", "kiiratkozas", "kiteres", "megszunes", "visszairatkozas", "kereszteles", "konfirmacio", "hazassag", "allampolgarsag"];
  return ["egyhaztagsag", "kereszteles", "konfirmacio", "hazassag", "ajanlolevel", "allampolgarsag"];
}

const kilepett = (p: PersonDetail) => p.elkoltozott || p.movingHistory.some((m) => m.status === "FUGGOBEN");
/** A legutóbbi (nem elutasított) kilépés - a lista a legfrissebbel kezdődik. */
const utolsoKoltozes = (p: PersonDetail) => (kilepett(p) ? p.movingHistory.find((m) => m.status !== "ELUTASITVA") : undefined);

/** Református gyülekezetnek a lelkészi hivatalához címzünk, más egyháznak a megadott néven. */
const hivatalCim = (fogado: string) => (/egyházközség|református/i.test(fogado) ? `${fogado} Lelkipásztori Hivatala` : fogado);

/** A fogadó közösség neve a rögzített költözésből. */
const fogadoNev = (m: PersonDetail["movingHistory"][number] | undefined) =>
  m?.celGyulekezet?.nev ? teljesGyulekezetNev(m.celGyulekezet.nev) : m?.celEgyhaz ?? "";

function alapTipus(p: PersonDetail, kert: string | null): Tipus {
  const lehet = valaszthatoTipusok(p);
  if (kert && lehet.includes(kert as Tipus)) return kert as Tipus;
  const m = utolsoKoltozes(p);
  // Más felekezetnél (bármilyen fajtaként rögzítették) kitérési nyilatkozat kell, nem átiratkozó irat
  if (m && lehet.includes("kiteres") && masFelekezet(fogadoNev(m))) return "kiteres";
  if (m?.fajta === "KIIRATKOZAS") return "kiiratkozas";
  return lehet[0];
}

interface GyulekezetFejlec {
  id: string;
  nev: string;
  nevRo?: string | null;
  telepulesHu?: string | null;
  telepulesRo?: string | null;
  cimRo?: string | null;
  publicAddress: string | null;
  publicContact: string | null;
  codFiscal: string | null;
  romanCim: string | null;
  postaiCim: string | null;
  megyeKod?: string | null;
  egyhazmegye?: { nev: string; nevRo?: string | null; kerulet?: { nev: string } | null } | null;
  lelkeszNev: string;
  gondnokNev: string;
  fogondnok: boolean;
}

const TIPUS_LABEL: Record<Tipus, string> = {
  kereszteles: "Keresztelési igazolás",
  konfirmacio: "Konfirmációi igazolás",
  hazassag: "Házasságkötési igazolás",
  egyhaztagsag: "Egyháztagsági igazolás",
  temetes: "Temetési igazolás",
  atiratkozas: "Átiratkozó irat",
  visszairatkozas: "Visszairatkozási kérelem",
  kiiratkozas: "Kiiratkozási nyilatkozat (lemondás a tagságról)",
  kiteres: "Kitérési nyilatkozat (más vallásra tér)",
  megszunes: "Igazolás a tagság megszűnéséről",
  allampolgarsag: "Állampolgársági igazolás",
  ajanlolevel: "Ajánlólevél",
};

// A dokumentum középre igazított, félkövér főcíme - típus- és nyelvfüggő.
const TIPUS_CIM: Record<Nyelv, Record<Tipus, string>> = {
  hu: {
    kereszteles: "KERESZTELÉSI IGAZOLÁS", konfirmacio: "KONFIRMÁCIÓI IGAZOLÁS", hazassag: "HÁZASSÁGKÖTÉSI IGAZOLÁS",
    egyhaztagsag: "EGYHÁZTAGSÁGI IGAZOLÁS", temetes: "TEMETÉSI IGAZOLÁS", atiratkozas: "ÁTIRATKOZÓ IRAT",
    visszairatkozas: "VISSZAIRATKOZÓ KÉRELEM", kiiratkozas: "KIIRATKOZÁSI NYILATKOZAT", kiteres: "KITÉRÉSI NYILATKOZAT", megszunes: "IGAZOLÁS AZ EGYHÁZTAGSÁG MEGSZŰNÉSÉRŐL",
    allampolgarsag: "IGAZOLÓ IRAT", ajanlolevel: "AJÁNLÓLEVÉL",
  },
  ro: {
    kereszteles: "ADEVERINȚĂ DE BOTEZ", konfirmacio: "ADEVERINȚĂ DE CONFIRMARE", hazassag: "ADEVERINȚĂ DE CĂSĂTORIE",
    egyhaztagsag: "ADEVERINȚĂ DE APARTENENȚĂ", temetes: "ADEVERINȚĂ DE ÎNMORMÂNTARE", atiratkozas: "ACT DE TRANSFER",
    visszairatkozas: "CERERE DE REPRIMIRE", kiiratkozas: "DECLARAȚIE DE RETRAGERE", kiteres: "DECLARAȚIE DE TRECERE LA ALT CULT", megszunes: "ADEVERINȚĂ",
    allampolgarsag: "ADEVERINȚĂ PENTRU CETĂȚENIE", ajanlolevel: "SCRISOARE DE RECOMANDARE",
  },
  en: {
    kereszteles: "CERTIFICATE OF BAPTISM", konfirmacio: "CERTIFICATE OF CONFIRMATION", hazassag: "CERTIFICATE OF MARRIAGE",
    egyhaztagsag: "CERTIFICATE OF CHURCH MEMBERSHIP", temetes: "CERTIFICATE OF FUNERAL", atiratkozas: "TRANSFER DOCUMENT",
    visszairatkozas: "READMISSION REQUEST", kiiratkozas: "WITHDRAWAL DECLARATION", kiteres: "DECLARATION OF CHANGE OF DENOMINATION", megszunes: "CERTIFICATE OF TERMINATION OF MEMBERSHIP",
    allampolgarsag: "CITIZENSHIP CERTIFICATE", ajanlolevel: "LETTER OF RECOMMENDATION",
  },
};

const L: Record<Nyelv, {
  nyelvNev: string; hivatal: string; iktatoszam: string; adatok: string; cel: string; cimzett: string; kelt: string;
  tisztelettel: string; lelkeszCim: string; gondnokCim: string; fogondnokCim: string; nyomtatas: string; cuiLabel: string;
  alulirott: string; szul: string; lakcim: string; alairas: string; pecset: string; atvette: string; szuloAlairas: string; hivatalnak: string; jogalap: string; testveri: string; nagytiszteletu: string;
}> = {
  hu: {
    nyelvNev: "Magyar", hivatal: "Lelkészi Hivatala", iktatoszam: "Ikt. szám", adatok: "Nyilvántartott adatok", cel: "Cél", cimzett: "Címzett", kelt: "Kelt",
    tisztelettel: "Tisztelettel,", lelkeszCim: "lelkipásztor", gondnokCim: "gondnok", fogondnokCim: "főgondnok", nyomtatas: "Nyomtatás / PDF mentés", cuiLabel: "Adószám (C.U.I.)",
    alulirott: "Alulírott:", szul: "szül.", lakcim: "lakcím", alairas: "aláírás", pecset: "P. H.", atvette: "Átvettem:", szuloAlairas: "szülő / gyám aláírása", hivatalnak: "LELKIPÁSZTORI HIVATALA", jogalap: "Vonatkozó egyházi jogszabályok", testveri: "Testvéri tisztelettel,", nagytiszteletu: "Nagytiszteletű",
  },
  ro: {
    nyelvNev: "Română", hivatal: "Oficiul Parohial Reformat", iktatoszam: "Nr. Reg.", adatok: "Date din evidență", cel: "Scop", cimzett: "Destinatar", kelt: "Întocmit la",
    tisztelettel: "Cu respect,", lelkeszCim: "preot paroh", gondnokCim: "curator", fogondnokCim: "prim-curator", nyomtatas: "Tipărire / Salvare PDF", cuiLabel: "C.U.I.",
    alulirott: "Subsemnatul(a):", szul: "n.", lakcim: "adresa", alairas: "semnătura", pecset: "L. S.", atvette: "Am primit:", szuloAlairas: "semnătura părintelui / tutorelui", hivatalnak: "OFICIUL PAROHIAL", jogalap: "Dispoziții bisericești aplicabile", testveri: "Cu stimă frățească,", nagytiszteletu: "Onorat",
  },
  en: {
    nyelvNev: "English", hivatal: "Pastoral Office", iktatoszam: "Reg. No.", adatok: "Data on record", cel: "Purpose", cimzett: "Addressed to", kelt: "Issued at",
    tisztelettel: "Sincerely,", lelkeszCim: "minister", gondnokCim: "churchwarden", fogondnokCim: "chief churchwarden", nyomtatas: "Print / Save as PDF", cuiLabel: "Tax ID (C.U.I.)",
    alulirott: "The undersigned:", szul: "b.", lakcim: "address", alairas: "signature", pecset: "(seal)", atvette: "Received by:", szuloAlairas: "signature of parent / guardian", hivatalnak: "PASTORAL OFFICE", jogalap: "Applicable church regulations", testveri: "With fraternal regards,", nagytiszteletu: "To the Reverend",
  },
};

/** A gyülekezet nevének/településének nyelvfüggő alakja - románul a `romanCim` mező első
 * (vessző előtti) szakaszát használjuk település névként, ha az meg van adva. Enélkül a
 * dokumentum a magyar nevet mutatná románul is (pl. "Búzásbocsárd" "Bucerdea Grânoasă" helyett). */
function roTelepules(g: GyulekezetFejlec): string {
  return g.telepulesRo?.trim() || (g.romanCim ? g.romanCim.split(",")[0].trim() : "");
}

/** A gyülekezet neve a dokumentum nyelvén. */
function gyulekezetNevNyelv(g: GyulekezetFejlec, nyelv: Nyelv): string {
  if (nyelv === "ro") {
    if (g.nevRo?.trim()) return g.nevRo.trim();
    const telepules = roTelepules(g);
    return telepules ? `Parohia Reformată ${telepules}` : g.nev;
  }
  if (nyelv === "en") return `Reformed Congregation of ${g.telepulesHu?.trim() || g.nev.replace(/i Református Egyházközség$/, "")}`;
  return teljesGyulekezetNev(g.nev);
}

/** Az ajánlólevél fejlécének egyházkerület és egyházmegye sora (a be nem osztott gyülekezetnél nincs). */
function feljebbvalok(g: GyulekezetFejlec, nyelv: Nyelv): string[] {
  const kerulet = g.egyhazmegye?.kerulet?.nev ?? "";
  const megye = g.egyhazmegye?.nev ?? "";
  const reformatus = (n: string) => (/református/i.test(n) ? n : n.replace(/ (Egyház)/, " Református $1"));
  const sorok = {
    hu: [reformatus(kerulet), reformatus(megye)],
    ro: [/^Erdélyi/.test(kerulet) ? "Episcopia Reformată din Ardeal" : "", g.egyhazmegye?.nevRo?.trim() ?? ""],
    en: [/^Erdélyi/.test(kerulet) ? "Transylvanian Reformed Church District" : "", /i Egyházmegye$/.test(megye) ? `${megye.replace(/i Egyházmegye$/, "")} Reformed Deanery` : ""],
  }[nyelv];
  return sorok.filter((s) => s && !/beosztatlan/i.test(s));
}

/** A nyomtatványok jobb oldali „Tárgy” sora; a kérelmező saját nyilatkozatain nincs. */
const TARGY: Record<Nyelv, Partial<Record<Tipus, string>>> = {
  hu: { kereszteles: "KERESZTELÉS", konfirmacio: "KONFIRMÁCIÓ", hazassag: "HÁZASSÁGKÖTÉS", egyhaztagsag: "EGYHÁZTAGSÁGI IGAZOLÁS", temetes: "TEMETÉS", atiratkozas: "ÁTIRATKOZÁS", megszunes: "EGYHÁZTAGSÁG MEGSZŰNÉSE", allampolgarsag: "MAGYAR ÁLLAMPOLGÁRSÁG", ajanlolevel: "LELKIPÁSZTORI AJÁNLÁS" },
  ro: { kereszteles: "BOTEZ", konfirmacio: "CONFIRMARE", hazassag: "CĂSĂTORIE", egyhaztagsag: "APARTENENȚĂ", temetes: "ÎNMORMÂNTARE", atiratkozas: "TRANSFER", megszunes: "ÎNCETAREA CALITĂȚII DE MEMBRU", allampolgarsag: "CETĂȚENIA MAGHIARĂ", ajanlolevel: "RECOMANDARE PASTORALĂ" },
  en: { kereszteles: "BAPTISM", konfirmacio: "CONFIRMATION", hazassag: "MARRIAGE", egyhaztagsag: "CHURCH MEMBERSHIP", temetes: "FUNERAL", atiratkozas: "TRANSFER", megszunes: "END OF MEMBERSHIP", allampolgarsag: "HUNGARIAN CITIZENSHIP", ajanlolevel: "PASTORAL RECOMMENDATION" },
};
const TARGY_SZO: Record<Nyelv, string> = { hu: "Tárgy", ro: "Subiect", en: "Subject" };

/** Szöveges mező kiolvasása egy (laza típusú) anyakönyvi rekordból. */
function rec(o: unknown, k: string): string {
  const v = o ? (o as Record<string, unknown>)[k] : null;
  return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
}

/** Az anyakönyvi bejegyzés száma ("1983/4" alakban, ha az év külön van rögzítve). */
function bejegyzesSzam(o: unknown): string {
  const szam = rec(o, "anyakonyviSzam");
  const ev = rec(o, "anyakonyviEv");
  return szam && ev && !szam.includes("/") ? `${szam}/${ev}` : szam;
}

interface HianyzoEv {
  ev: number;
  hianyzo: number;
}

/**
 * Melyik év december 31-ig mondható rendezettnek az egyházfenntartói járulék. Csak akkor állítunk bármit, ha a
 * személynek van befizetése és a hiányzó évek ismertek; folyó évnél régebbi elmaradás mellett semmit.
 */
function rendezveEvig(p: PersonDetail, hianyzo: HianyzoEv[] | null, ev: number): number | null {
  if (!hianyzo || p.duesPayments.length === 0) return null;
  if (hianyzo.length === 0) return p.fizetveIdenre ? ev : ev - 1;
  return Math.min(...hianyzo.map((h) => h.ev)) >= ev ? ev - 1 : null;
}

/** Nevek összevetése ékezetek és kis-/nagybetű nélkül ("Szabo Laszlo" = "Szabó László"). */
const nevKulcs = (nev: string) => nev.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/** Aláírásvonal a névvel; ha van aláíráskép, a vonal fölé kerül. */
function Alairasvonal({ nev, cim, kep }: { nev: string; cim: string; kep?: string | null }) {
  return (
    <div style={{ display: "inline-block", textAlign: "center", width: 220, breakInside: "avoid" }}>
      <div style={{ height: "14mm", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
        {kep && <img src={kep} alt="" style={{ maxHeight: "16mm", maxWidth: "100%", marginBottom: "-2mm" }} />}
      </div>
      <div style={{ borderTop: "1px solid #000", paddingTop: 4, minHeight: "1.4em" }}>{nev}</div>
      <div style={{ fontStyle: "italic" }}>{cim}</div>
    </div>
  );
}

/** A pecsét képe (kb. 34 mm, mint a valódi), ennek hiányában a helyét jelölő betűk. */
function Pecset({ kep, felirat }: { kep: string | null; felirat: string }) {
  return kep ? <img src={kep} alt="" style={{ width: "34mm", height: "34mm", objectFit: "contain", mixBlendMode: "multiply" }} /> : <div>{felirat}</div>;
}

export function HivatalosIgazolasok() {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const [person, setPerson] = useState<PersonDetail | null>(null);
  const [gyulekezet, setGyulekezet] = useState<GyulekezetFejlec | null>(null);
  const logo = useGyulekezetLogo(gyulekezet?.id);
  // Pecsétet és aláírást csak a gyülekezet lelkésze tehet az iratra
  const lelkesze = !!gyulekezet && !!user?.roles.some((r) => r.szerepKor === "LELKESZ" && r.gyulekezetId === gyulekezet.id);
  const [pecset, setPecset] = useIrasKep(lelkesze ? `/api/gyulekezetek/${gyulekezet!.id}/pecset` : null);
  const [alairas, setAlairas] = useIrasKep(lelkesze ? "/api/me/alairas" : null);
  const [hitelesitve, setHitelesitve] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tipus, setTipus] = useState<Tipus>("egyhaztagsag");
  const [nyelv, setNyelv] = useState<Nyelv>("hu");
  const [cel, setCel] = useState("");
  const [indoklas, setIndoklas] = useState("");
  const [iktatoszam, setIktatoszam] = useState("");
  const [cimzett, setCimzett] = useState("");
  const [fogado, setFogado] = useState("");
  const mindenGyulekezet = useMindenGyulekezet();
  const [egyuttIds, setEgyuttIds] = useState<string[]>([]);
  const [keltHely, setKeltHely] = useState("");
  const [keltDatum, setKeltDatum] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  });
  const [lelkeszNev, setLelkeszNev] = useState("");
  const [gondnokNev, setGondnokNev] = useState("");
  const [gondnokIs, setGondnokIs] = useState(false);
  const [alapadatokLathato, setAlapadatokLathato] = useState(true);
  const [anyakonyviSzam, setAnyakonyviSzam] = useState("");
  // Amíg a felhasználó nem írt bele, az anyakönyvi szám a kiválasztott igazolástípusnak megfelelő rögzített bejegyzésből töltődik elő.
  const [anyakonyviKezzel, setAnyakonyviKezzel] = useState(false);
  // A szöveg a fenti adatokból áll elő; amint a felhasználó belenyúl, onnantól semmi nem írja felül (kivéve a
  // fajta- vagy nyelvváltást és a "Szöveg frissítése" gombot).
  const [kezi, setKezi] = useState<string | null>(null);
  const [keziZaras, setKeziZaras] = useState<string | null>(null);
  /** A táblázatból kikapcsolt adatsorok. */
  const [kihagyott, setKihagyott] = useState<string[]>([]);
  const [mentesAllapot, setMentesAllapot] = useState<"" | "mentes" | "mentve" | "hiba">("");

  // Szabadon szerkeszthető tények - a rendszerből előtöltve, ha van rögzített adat, de ha nincs,
  // üresen maradnak és utólag beírhatók (pl. régi, még nem digitalizált keresztelés/konfirmáció).
  const [keresztDatum, setKeresztDatum] = useState("");
  const [keresztHely, setKeresztHely] = useState("");
  const [konfDatum, setKonfDatum] = useState("");
  const [konfHely, setKonfHely] = useState("");
  const [hazassagDatum, setHazassagDatum] = useState("");
  const [hazassagHelye, setHazassagHelye] = useState("");
  const [hazastarsNev, setHazastarsNev] = useState("");
  /** A házastárs saját adatlapjáról: a házasságkötési igazoláson mindkét fél adatai szerepelnek. */
  const [hazastars, setHazastars] = useState<{ szulDatum: string; vallas: string; szulok: string }>({ szulDatum: "", vallas: "", szulok: "" });
  const [elhalalozasDatum, setElhalalozasDatum] = useState("");
  const [temetesDatum, setTemetesDatum] = useState("");
  const [temetoNev, setTemetoNev] = useState("");
  // Az apa, anya (és temetésnél a házastárs) adatai igazolástípusonként, a megfelelő anyakönyvi bejegyzésből előtöltve
  const [szemelyek, setSzemelyek] = useState<Partial<Record<Tipus, Ertekek>>>({});
  // Az egyházfenntartó évenkénti hiányzó összegei - `null`, amíg be nem töltődött, vagy ha a felhasználónak csak
  // megtekintési joga van.
  const [hianyzoEvek, setHianyzoEvek] = useState<HianyzoEv[] | null>(null);

  useEffect(() => {
    setKezi(null);
    setKeziZaras(null);
  }, [tipus, nyelv]);

  useEffect(() => {
    if (!person || anyakonyviKezzel) return;
    let szam = "";
    if (tipus === "kereszteles" || tipus === "allampolgarsag") szam = bejegyzesSzam(person.baptism);
    else if (tipus === "konfirmacio") szam = bejegyzesSzam(person.confirmation);
    else if (tipus === "hazassag") szam = person.csalad.hazastarsak[person.csalad.hazastarsak.length - 1]?.anyakonyviSzam ?? "";
    else if (tipus === "temetes") szam = rec(person.burial, "sorszam");
    setAnyakonyviSzam(szam);
  }, [tipus, person, anyakonyviKezzel]);

  useEffect(() => {
    if (!id) return;
    api
      .get<PersonDetail>(`/api/persons/${id}`)
      .then((p) => {
        setPerson(p);
        setTipus(alapTipus(p, params.get("tipus")));
        // Kilépőnél a fogadó gyülekezet, a címzett és az indok a rögzített költözésből
        const koltozes = utolsoKoltozes(p);
        const cel = fogadoNev(koltozes);
        setFogado(cel);
        setCimzett(hivatalCim(cel));
        if (koltozes && koltozes.fajta !== "ELKOLTOZES") setIndoklas(koltozes.indoklas ?? "");
        // Külön, önálló hívás - ha nincs szerkesztési jog (pl. esperesként csak megtekinti), ez a
        // hívás 403-at ad, de ettől a fő adatbetöltés még sikeresen lezajlik.
        api
          .get<{ evek: HianyzoEv[] }>(`/api/persons/${id}/hianyzo-evek`)
          .then((res) => setHianyzoEvek(res.evek))
          .catch(() => setHianyzoEvek(null));
        setKeresztDatum(p.baptism?.datuma.slice(0, 10) ?? "");
        setKeresztHely(p.baptism?.helye ?? "");
        setKonfDatum(p.confirmation?.datuma.slice(0, 10) ?? "");
        setKonfHely(p.confirmation?.helye ?? "");
        // csak a rögzített házasság számít, a háztartásból következtetett kapcsolat nem
        const rogzitett = p.csalad.hazastarsak.filter((h) => !h.haztartasbol);
        const utolsoHazassag = rogzitett[rogzitett.length - 1];
        setHazastars({ szulDatum: utolsoHazassag?.szuletesiDatum ?? "", vallas: "", szulok: "" });
        if (utolsoHazassag && !utolsoHazassag.kulso) {
          api
            .get<PersonDetail>(`/api/persons/${utolsoHazassag.id}`)
            .then((h) =>
              setHazastars({
                szulDatum: h.szuletesiDatum ?? "",
                vallas: h.vallas ?? "",
                szulok: h.csalad.szulok.map((sz) => szemelyNev(sz)).join(" – "),
              }),
            )
            .catch(() => {});
        }
        setHazassagDatum(utolsoHazassag?.datuma?.slice(0, 10) ?? "");
        setHazassagHelye(utolsoHazassag?.helye ?? "");
        setHazastarsNev(utolsoHazassag ? `${szemelyNev(utolsoHazassag)}` : "");
        setElhalalozasDatum(p.elhunytDatuma?.slice(0, 10) ?? "");
        setTemetesDatum(p.burial?.datuma?.slice(0, 10) ?? "");
        setTemetoNev(p.burial ? burialHelye(p.burial).temeto : "");
        // Ami az adott bejegyzésben üres, azt a szülőknél a másik bejegyzésekből vesszük (egy apa, egy anya)
        const temetes = p.burial as unknown as Record<string, unknown> | null;
        setSzemelyek({
          kereszteles: szulokBol(SZEMELY_MEZOK.kereszteles!, p.baptism, p.confirmation),
          konfirmacio: szulokBol(SZEMELY_MEZOK.konfirmacio!, p.confirmation, p.baptism),
          temetes: szulokBol(SZEMELY_MEZOK.temetes!, temetes, p.baptism && { ...p.baptism, hazastarsNeve: null }, p.confirmation),
        });
        return api.get<GyulekezetFejlec>(`/api/gyulekezetek/${p.gyulekezetId}`);
      })
      .then((g) => {
        setGyulekezet(g);
        setLelkeszNev(g.lelkeszNev);
        setGondnokNev(g.gondnokNev);
        setKeltHely(g.telepulesHu?.trim() || g.nev.replace(/i Református Egyházközség$/, ""));
      })
      .catch(() => setError("Nem sikerült betölteni a személy adatait"));
  }, [id]);

  // Ha a bejelentkezett felhasználó a gyülekezet lelkésze, ő írja alá
  useEffect(() => {
    // a saját (ékezetes) névalak maradjon, ha a fiók neve csak ékezetekben tér el
    if (lelkesze && user && gyulekezet && nevKulcs(gyulekezet.lelkeszNev) !== nevKulcs(user.nev)) setLelkeszNev(user.nev);
  }, [lelkesze, gyulekezet?.id]);

  if (error) return <p style={{ color: "var(--color-danger)" }}>{error}</p>;
  if (!person || !gyulekezet) return <PageLoader />;

  const lehetsegesTipusok = valaszthatoTipusok(person);
  const isNyilatkozat = NYILATKOZAT_TIPUSOK.includes(tipus);
  const isAjanlas = tipus === "ajanlolevel";
  const labels = L[nyelv];
  const mezoKulcs = mezoTipus(tipus);
  const szemelyMezok = SZEMELY_MEZOK[mezoKulcs];
  const szemelyErt = szemelyek[mezoKulcs];

  // a szülők: az igazoláson szerkeszthető mezőkből, ennek hiányában a családi kapcsolatokból
  const szulo = (elotag: "szuloApa" | "szuloAnya", nem: "FERFI" | "NO") => {
    const e = szemelyErt ?? szemelyek.kereszteles;
    const rokon = person.csalad.szulok.find((s) => s.nem === nem);
    return {
      nev: e?.[`${elotag}Nev`]?.trim() || (rokon ? szemelyNev(rokon) : ""),
      vallas: e?.[`${elotag}Vallasa`]?.trim() ?? "",
      foglalkozas: e?.[`${elotag}Foglalkozasa`]?.trim() ?? "",
    };
  };

  // átiratkozásnál vele együtt menő családtagok (házastárs, gyermekek) közül választhatók
  const csaladtagok = [
    ...person.csalad.hazastarsak.filter((h) => !h.vege).map((h) => ({ id: h.id ?? h.marriageId, nev: szemelyNev(h), kapcsolat: "hazastars" as const, no: person.nem === "FERFI" })),
    ...person.csalad.gyermekek.map((g) => ({ id: g.id, nev: szemelyNev(g), kapcsolat: "gyermek" as const, no: g.nem === "NO" })),
  ];

  const hm = person.householdMemberships[0];
  const eletkor = computeAge(person.szuletesiDatum);
  const rendezve = eletkor === null || eletkor >= 18 ? rendezveEvig(person, hianyzoEvek, Number(keltDatum.slice(0, 4)) || new Date().getFullYear()) : null;
  const keltEv = Number(keltDatum.slice(0, 4)) || new Date().getFullYear();
  // Utolsó befizetés: a legutóbbi évre rögzített befizetések összege
  const utolsoEv = Math.max(0, ...person.duesPayments.map((p) => p.ev));
  const utolsoFizetesek = person.duesPayments.filter((p) => p.ev === utolsoEv);
  const utolsoBefizetes = utolsoFizetesek.length
    ? { ev: utolsoEv, osszeg: Math.round(utolsoFizetesek.reduce((sum, p) => sum + Number(p.osszeg), 0) * 100) / 100 }
    : null;
  // Tartozás: tagnál az adatlapon is látható összeg; elköltözöttnél a kilépés évéig; elhunytnál nem tüntetjük fel
  const tartozas = (() => {
    if (person.elhunyt) return null;
    const nyito = Number(person.nyitoTartozas) || 0;
    if (!kilepett(person)) {
      if (!person.tartozasOsszeg || person.tartozasOsszeg <= 0.01) return null;
      const evek = person.tartozasEvek.map((e) => ({ ev: e.ev, hianyzo: e.hianyzo }));
      return { osszeg: person.tartozasOsszeg, nyito: Math.round((person.tartozasOsszeg - evek.reduce((sum, e) => sum + e.hianyzo, 0)) * 100) / 100, evek };
    }
    const kilepesEve = Number(utolsoKoltozes(person)?.kezdemenyezve?.slice(0, 4)) || keltEv;
    const evek = (hianyzoEvek ?? []).filter((e) => e.ev <= kilepesEve).map((e) => ({ ev: e.ev, hianyzo: e.hianyzo }));
    const osszeg = Math.round((nyito + evek.reduce((sum, e) => sum + e.hianyzo, 0)) * 100) / 100;
    return osszeg > 0.01 ? { osszeg, nyito, evek } : null;
  })();
  // a rögzített házasságok (a háztartásból csak következtetett kapcsolat nem házassági adat)
  const hazassagok = person.csalad.hazastarsak.filter((h) => !h.haztartasbol);
  const utolsoHazas = hazassagok[hazassagok.length - 1];
  const temetesBejegyzes = person.burial as unknown as Record<string, unknown> | null;
  const adat: IgazolasAdat = {
    nev: szemelyNev(person),
    no: person.nem === "NO",
    szulHely: person.szuletesiHely ?? "",
    szulDatum: person.szuletesiDatum ?? "",
    cim: hm ? `${hm.household.address.telepules}, ${hm.household.address.utca} ${hm.household.address.hazszam}` : "",
    gyulekezet: gyulekezetNevNyelv(gyulekezet, nyelv),
    apa: szulo("szuloApa", "FERFI"),
    anya: szulo("szuloAnya", "NO"),
    hazastars: tipus === "temetes" ? szemelyErt?.hazastarsNeve?.trim() || hazastarsNev : hazastarsNev,
    anyakonyviSzam,
    keresztDatum,
    keresztHely,
    keresztLelkesz: rec(person.baptism, "lelkeszNeve"),
    keresztszulok: rec(person.baptism, "keresztszulok"),
    konfDatum,
    konfHely,
    hazassagDatum,
    hazassagHely: hazassagHelye,
    halalDatum: elhalalozasDatum,
    temetesDatum,
    temeto: temetoNev,
    cel,
    indoklas,
    // tartozás mellett nem állítjuk, hogy a kötelezettségét teljesítette
    rendezveEvig: tartozas ? null : rendezve,
    vallas: person.vallas ?? "",
    foglalkozas: person.foglalkozas ?? "",
    tisztsegek: person.positions.filter((p) => !p.vege).map((p) => p.tisztseg),
    gyermekek: person.csalad.gyermekek.map((g) => ({ nev: szemelyNev(g), szulEv: g.szuletesiDatum?.slice(0, 4) ?? "" })),
    utolsoBefizetes,
    tartozas,
    lelkesz: lelkeszNev,
    keresztSzam: bejegyzesSzam(person.baptism),
    konfSzam: bejegyzesSzam(person.confirmation),
    konfLelkesz: rec(person.confirmation, "lelkeszNeve"),
    hazassagSzam: utolsoHazas?.anyakonyviSzam ?? "",
    hazassagLelkesz: utolsoHazas?.lelkeszNeve ?? "",
    tanuk: utolsoHazas?.tanuk ?? "",
    hazassagVege: utolsoHazas?.vege?.slice(0, 10) ?? "",
    korabbiHazassagok: hazassagok.slice(0, -1).map((h) => ({ nev: szemelyNev(h), hely: h.helye ?? "", datum: h.datuma ?? "", vege: h.vege ?? "" })),
    telefon: person.telefon ?? "",
    csaladiAllapot: person.csaladiAllapot ?? "",
    iskolaiVegzettseg: rec(person.confirmation, "iskolaiVegzettseg"),
    korabbiTisztsegek: person.positions.filter((p) => p.vege).map((p) => p.tisztseg),
    testverek: person.csalad.testverek.map((t) => szemelyNev(t)),
    koltozesek: person.movingHistory
      .filter((m) => m.status !== "ELUTASITVA")
      .map((m) => ({ datum: m.kezdemenyezve, regiCim: m.regiCim, ujCim: m.ujCim }))
      .reverse(),
    adomanyok: person.donations.map((d) => ({ ev: d.ev, osszeg: Number(d.osszeg), celja: d.celja ?? "" })),
    halalOka: rec(temetesBejegyzes, "halalOka"),
    hazastarsSzulDatum: hazastars.szulDatum,
    hazastarsVallas: hazastars.vallas,
    hazastarsSzulok: hazastars.szulok,
    sirhely: person.burial?.sirhely ? `${person.burial.sirhely.parcella.jelzes}/${person.burial.sirhely.jelzes}` : "",
    egyutt: csaladtagok.filter((c) => egyuttIds.includes(c.id)),
    fogado,
  };
  // az aláírás csak a saját név fölé kerülhet
  const pecsetKep = hitelesitve ? pecset : null;
  const alairasKep = hitelesitve && user && nevKulcs(lelkeszNev) === nevKulcs(user.nev) ? alairas : null;
  const gondnokSor = gondnokIs && GONDNOK_IS_ALAIRJA.includes(tipus);
  const javasolt = igazolasSzoveg(tipus, nyelv, adat);
  const leiras = kezi ?? javasolt.torzs;
  const zaras = keziZaras ?? javasolt.zaras;
  const sorok = adatSorok(tipus, nyelv, adat);
  const latszoSorok = sorok.filter((s) => !kihagyott.includes(s.kulcs));

  const keltHelySzoveg = nyelv === "ro" && roTelepules(gyulekezet) ? roTelepules(gyulekezet) : keltHely;
  const keltSzoveg = `${labels.kelt}: ${keltHelySzoveg}${keltHelySzoveg && keltDatum ? ", " : ""}${fmtDatum(keltDatum, nyelv)}`;
  const ev = keltDatum ? keltDatum.slice(0, 4) : String(new Date().getFullYear());
  const iktatoszamSzoveg = iktatoszam ? `${iktatoszam}/${ev}` : "";
  const cimSora = TIPUS_CIM[nyelv][tipus];
  async function mentesSzemelyhez() {
    if (!person) return;
    setMentesAllapot("mentes");
    try {
      const szulok = (t: "kereszteles" | "konfirmacio") => (tipus === t && szemelyek[t] ? torzsBol(SZEMELY_MEZOK[t]!, szemelyek[t]!) : {});
      await api.put(`/api/persons/${person.id}`, {
        ...(keresztDatum ? { kereszteles: { datuma: keresztDatum, helye: keresztHely || null, ...szulok("kereszteles") } } : {}),
        ...(konfDatum ? { konfirmacio: { datuma: konfDatum, helye: konfHely || null, ...szulok("konfirmacio") } } : {}),
      });
      setMentesAllapot("mentve");
    } catch {
      setMentesAllapot("hiba");
    }
  }

  return (
    <div className="stack">
      <div className="no-print stack">
        <VisszaGomb alap={`/szemelyek/${id}`} />
        <h1 style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>
          Hivatalos igazolás — {szemelyNev(person)}
        </h1>

        <div className="card stack">
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label>Igazolás fajtája</label>
              <select value={tipus} onChange={(e) => setTipus(e.target.value as Tipus)}>
                {lehetsegesTipusok.map((t) => (
                  <option key={t} value={t}>
                    {TIPUS_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Nyelv</label>
              <select value={nyelv} onChange={(e) => setNyelv(e.target.value as Nyelv)}>
                {(Object.keys(L) as Nyelv[]).map((nv) => (
                  <option key={nv} value={nv}>
                    {L[nv].nyelvNev}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>{labels.iktatoszam}</label>
              <input value={iktatoszam} onChange={(e) => setIktatoszam(e.target.value)} placeholder="pl. 42" />
            </div>
          </div>

          {!isNyilatkozat && tipus !== "atiratkozas" && tipus !== "megszunes" && (
            <div className="row">
              <div className="field" style={{ flex: 1 }}>
                <label>{labels.cel} (mire kéri az igazoltatott)</label>
                <input value={cel} onChange={(e) => setCel(e.target.value)} placeholder="pl. iskolába beiratkozás" />
              </div>
              {(tipus === "kereszteles" || tipus === "konfirmacio" || tipus === "hazassag" || tipus === "temetes" || tipus === "allampolgarsag") && (
                <div className="field" style={{ flex: 1 }}>
                  <label>Anyakönyvi szám (a helyi anyakönyv bejegyzése)</label>
                  <input value={anyakonyviSzam} onChange={(e) => { setAnyakonyviSzam(e.target.value); setAnyakonyviKezzel(true); }} placeholder="pl. 1/2008" />
                </div>
              )}
            </div>
          )}

          {(tipus === "atiratkozas" || tipus === "kiteres" || tipus === "megszunes") && (
            <>
              <div className="field">
                <label>{tipus === "atiratkozas" ? "Fogadó gyülekezet" : "Az egyház / felekezet, amelyhez csatlakozik"}</label>
                <input
                  list={tipus === "atiratkozas" ? "fogado-gyulekezetek" : undefined}
                  value={fogado}
                  onChange={(e) => {
                    setFogado(e.target.value);
                    setCimzett(hivatalCim(e.target.value));
                  }}
                  placeholder={tipus === "atiratkozas" ? "pl. Kolozsvári Belvárosi Református Egyházközség" : "pl. Ortodox egyház, Gyulafehérvár"}
                />
                <datalist id="fogado-gyulekezetek">
                  {mindenGyulekezet.filter((g) => g.id !== person.gyulekezetId).map((g) => (
                    <option key={g.id} value={teljesGyulekezetNev(g.nev)} />
                  ))}
                </datalist>
              </div>
              {tipus === "atiratkozas" && masFelekezet(fogado) && (
                <p style={{ margin: 0, color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>
                  Más felekezetbe nem átiratkozás történik, hanem kitérés: válassza a „Kitérési nyilatkozat” vagy az „Igazolás a tagság megszűnéséről” fajtát.
                </p>
              )}
              {tipus === "atiratkozas" && csaladtagok.length > 0 && (
                <div className="field">
                  <label>Vele együtt átiratkozik</label>
                  <div className="row" style={{ gap: 16 }}>
                    {csaladtagok.map((c) => (
                      <label key={c.id} className="row" style={{ alignItems: "center", gap: 6, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          style={{ width: 18, height: 18 }}
                          checked={egyuttIds.includes(c.id)}
                          onChange={(e) => setEgyuttIds((elozo) => (e.target.checked ? [...elozo, c.id] : elozo.filter((x) => x !== c.id)))}
                        />
                        <span>{c.nev}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {isNyilatkozat && eletkor !== null && eletkor < 18 && (
            <p style={{ margin: 0, color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>
              Kiskorú ({eletkor} éves): 16 év alatt az iratra szülői aláírás is kerül.
            </p>
          )}

          {isNyilatkozat && (
            <div className="field">
              <label>Indoklás</label>
              <input
                value={indoklas}
                onChange={(e) => setIndoklas(e.target.value)}
                placeholder={tipus === "kiiratkozas" ? "pl. más felekezetbe tér át" : "pl. házasságkötés alkalmával más felekezetbe tért, ezt most megbánta"}
              />
            </div>
          )}

          <div className="field">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <label style={{ margin: 0 }}>Leírás szövege (szabadon szerkeszthető, ez kerül a nyomtatott szövegbe)</label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setKezi(null); setKeziZaras(null); }}>
                Szöveg frissítése a fenti adatok alapján
              </button>
            </div>
            <textarea
              rows={10}
              value={leiras}
              onChange={(e) => setKezi(e.target.value)}
              style={{ fontFamily: "inherit" }}
            />
            {!isNyilatkozat && (
              <>
                <label style={{ marginTop: 8 }}>Záró rész (a kiállítás célja, áldás)</label>
                <textarea rows={3} value={zaras} onChange={(e) => setKeziZaras(e.target.value)} style={{ fontFamily: "inherit" }} />
              </>
            )}
            <p style={{ margin: "4px 0 0", fontSize: "var(--font-size-sm)", color: "var(--color-text-muted)" }}>
              {kezi !== null || keziZaras !== null
                ? "Kézzel szerkesztve - a fenti mezők módosítása innentől nem írja felül. A \"Szöveg frissítése\" gomb visszaállítja az automatikus követést."
                : "A fenti mezők módosítása automatikusan frissíti ezt a szöveget, amíg kézzel nem szerkeszti."}
            </p>
            {leiras.includes("……") && (
              <p style={{ margin: "4px 0 0", color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>
                Hiányzó adat: a pontsorok helyére írja be (a fenti mezőkben vagy közvetlenül a szövegben).
              </p>
            )}
            {(tipus === "egyhaztagsag" || tipus === "atiratkozas" || tipus === "megszunes") && hianyzoEvek && hianyzoEvek.length > 0 && (
              <p style={{ margin: "4px 0 0", color: "var(--color-accent)", fontSize: "var(--font-size-sm)" }}>
                Egyházfenntartói hátralék: {hianyzoEvek.map((h) => `${h.ev}: ${h.hianyzo} lej`).join(", ")}
                {rendezve ? "" : " - a szöveg nem állítja, hogy a kötelezettségét teljesítette."}
              </p>
            )}
          </div>

          {sorok.length > 0 && (
            <div className="field">
              <label>Ezek az adatok kerülnek az iratra</label>
              <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
                {sorok.map((s) => (
                  <label key={s.kulcs} className="row" style={{ alignItems: "center", gap: 6, cursor: "pointer" }} title={s.ertek}>
                    <input
                      type="checkbox"
                      style={{ width: 18, height: 18 }}
                      checked={!kihagyott.includes(s.kulcs)}
                      onChange={(e) => setKihagyott((elozo) => (e.target.checked ? elozo.filter((x) => x !== s.kulcs) : [...elozo, s.kulcs]))}
                    />
                    <span>{s.felirat}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="stack" style={{ gap: 8, padding: "var(--space-2)", borderRadius: "var(--radius-sm)", background: "var(--color-surface-alt)" }}>
            <button
              type="button"
              className="row"
              style={{ background: "none", border: "none", padding: 0, cursor: "pointer", alignItems: "center", gap: 6, color: "inherit" }}
              onClick={() => setAlapadatokLathato((v) => !v)}
            >
              {alapadatokLathato ? <IconChevronDown style={{ width: 16, height: 16 }} /> : <IconChevronRight style={{ width: 16, height: 16 }} />}
              <strong>Alapadatok (a rendszerből előtöltve, szükség esetén felülírható)</strong>
            </button>
            {alapadatokLathato && (
              <div className="row">
                <div className="field">
                  <label>Keresztelés dátuma</label>
                  <DateInput value={keresztDatum} onChange={(e) => setKeresztDatum(e.target.value)} />
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <label>Keresztelés helye</label>
                  <input value={keresztHely} onChange={(e) => setKeresztHely(e.target.value)} placeholder={gyulekezet.nev} />
                </div>
                <div className="field">
                  <label>Konfirmáció dátuma</label>
                  <DateInput value={konfDatum} onChange={(e) => setKonfDatum(e.target.value)} />
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <label>Konfirmáció helye</label>
                  <input value={konfHely} onChange={(e) => setKonfHely(e.target.value)} placeholder={gyulekezet.nev} />
                </div>
              </div>
            )}
            {alapadatokLathato && szemelyMezok && szemelyErt && (
              <MezoLista key={mezoKulcs} defs={szemelyMezok} ertekek={szemelyErt} onChange={(e) => setSzemelyek((elozo) => ({ ...elozo, [mezoKulcs]: e }))} />
            )}
            {alapadatokLathato && (keresztDatum || konfDatum) && (
              <div className="row" style={{ alignItems: "center" }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={mentesSzemelyhez} disabled={mentesAllapot === "mentes"}>
                  {mentesAllapot === "mentes" ? "Mentés..." : "Mentés a személy adataihoz is"}
                </button>
                <span style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-muted)" }}>
                  {mentesAllapot === "mentve" && "Mentve ✓ - legközelebb már innen töltődik be."}
                  {mentesAllapot === "hiba" && <span style={{ color: "var(--color-danger)" }}>Nem sikerült menteni.</span>}
                  {mentesAllapot === "" && "Ez a dokumentumon túl a személy tényleges keresztelés/konfirmáció adatait is frissíti."}
                </span>
              </div>
            )}
          </div>

          {tipus === "hazassag" && (
            <div className="row">
              <div className="field" style={{ flex: 1 }}>
                <label>Házastárs neve</label>
                <input value={hazastarsNev} onChange={(e) => setHazastarsNev(e.target.value)} />
              </div>
              <div className="field">
                <label>Házasságkötés dátuma</label>
                <DateInput value={hazassagDatum} onChange={(e) => setHazassagDatum(e.target.value)} />
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label>Házasságkötés helye</label>
                <input value={hazassagHelye} onChange={(e) => setHazassagHelye(e.target.value)} placeholder={gyulekezet.nev} />
              </div>
            </div>
          )}

          {tipus === "temetes" && (
            <div className="row">
              <div className="field">
                <label>Elhalálozás dátuma</label>
                <DateInput value={elhalalozasDatum} onChange={(e) => setElhalalozasDatum(e.target.value)} />
              </div>
              <div className="field">
                <label>Temetés dátuma</label>
                <DateInput value={temetesDatum} onChange={(e) => setTemetesDatum(e.target.value)} />
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label>Temető neve</label>
                <input value={temetoNev} onChange={(e) => setTemetoNev(e.target.value)} />
              </div>
            </div>
          )}

          {tipus === "egyhaztagsag" && csaladtagok.length > 0 && (
            <div className="field">
              <label>Vele együtt szerepel az igazoláson</label>
              <div className="row" style={{ gap: 16 }}>
                {csaladtagok.map((c) => (
                  <label key={c.id} className="row" style={{ alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      style={{ width: 18, height: 18 }}
                      checked={egyuttIds.includes(c.id)}
                      onChange={(e) => setEgyuttIds((elozo) => (e.target.checked ? [...elozo, c.id] : elozo.filter((x) => x !== c.id)))}
                    />
                    <span>{c.nev}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {CIMZETTES.includes(tipus) && (
            <div className="field">
              <label>{labels.cimzett} (üresen hagyható)</label>
              <input
                value={cimzett}
                onChange={(e) => setCimzett(e.target.value)}
                placeholder="pl. Kolozsvári Református Egyházközség Lelkipásztori Hivatalának"
              />
            </div>
          )}
          {lelkesze && (
            <div className="stack" style={{ gap: 8 }}>
              <label className="row" style={{ alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" style={{ width: 18, height: 18 }} checked={hitelesitve} onChange={(e) => setHitelesitve(e.target.checked)} />
                <span>Pecsét és aláírás rákerül az iratra</span>
              </label>
              <div className="row">
                <IrasKepMezo cimke="Pecsét (a gyülekezeté)" url={`/api/gyulekezetek/${gyulekezet.id}/pecset`} kep={pecset} onValtozas={setPecset} />
                <IrasKepMezo cimke="Aláírásom (csak én érem el)" url="/api/me/alairas" kep={alairas} onValtozas={setAlairas} />
              </div>
            </div>
          )}
          {GONDNOK_IS_ALAIRJA.includes(tipus) && (
            <label className="row" style={{ alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input type="checkbox" style={{ width: 18, height: 18 }} checked={gondnokIs} onChange={(e) => setGondnokIs(e.target.checked)} />
              <span>A (fő)gondnok aláírássora is rákerül (egyházközségi törvény 25–26. §)</span>
            </label>
          )}
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label>Kelt hely</label>
              <input value={keltHely} onChange={(e) => setKeltHely(e.target.value)} />
            </div>
            <div className="field">
              <label>Kelt dátuma</label>
              <DateInput value={keltDatum} onChange={(e) => setKeltDatum(e.target.value)} />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Lelkész neve</label>
              <input value={lelkeszNev} onChange={(e) => setLelkeszNev(e.target.value)} />
            </div>
            {gondnokSor && (
              <div className="field" style={{ flex: 1 }}>
                <label>{gyulekezet.fogondnok ? "Főgondnok neve" : "Gondnok neve"}</label>
                <input value={gondnokNev} onChange={(e) => setGondnokNev(e.target.value)} />
              </div>
            )}
          </div>
          <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => window.print()}>
            {labels.nyomtatas}
          </button>
        </div>
      </div>

      <div className="print-document" style={{ padding: 24, fontSize: 14 }}>
        {/* fejléc a nyomtatványok szerint; a visszairatkozó kérelem a kérelmező saját levele, azon nincs */}
        {tipus !== "visszairatkozas" && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
            <div style={{ fontSize: 12.5, lineHeight: 1.35 }}>
              {feljebbvalok(gyulekezet, nyelv).map((sor) => (
                <div key={sor}>{sor}</div>
              ))}
              <div style={{ fontSize: 14.5, fontWeight: 700 }}>{gyulekezetNevNyelv(gyulekezet, nyelv).toUpperCase()}</div>
              {gyulekezetNevNyelv(gyulekezet, nyelv === "ro" ? "hu" : "ro") !== gyulekezetNevNyelv(gyulekezet, nyelv) && (
                <div>{gyulekezetNevNyelv(gyulekezet, nyelv === "ro" ? "hu" : "ro")}</div>
              )}
              <div>{(nyelv === "hu" ? "Lelkipásztori Hivatala" : labels.hivatal).toUpperCase()}</div>
              <div>{cimsor(gyulekezet, nyelv) || gyulekezet.postaiCim || gyulekezet.publicAddress}</div>
              {gyulekezet.codFiscal && <div>{labels.cuiLabel}: {gyulekezet.codFiscal}</div>}
              {gyulekezet.publicContact && <div>{gyulekezet.publicContact}</div>}
            </div>
            {logo.url && <img src={logo.url} alt="" style={{ width: "22mm", height: "22mm", objectFit: "contain" }} />}
          </div>
        )}
        <div style={{ marginTop: 8, minHeight: "1.4em" }}>{iktatoszamSzoveg && `${labels.iktatoszam}: ${iktatoszamSzoveg}`}</div>

        {TARGY[nyelv][tipus] && (
          <div style={{ textAlign: "right", fontStyle: "italic", lineHeight: 1.35 }}>
            <div>{TARGY_SZO[nyelv]}:</div>
            <div>{TARGY[nyelv][tipus]}</div>
            {isAjanlas && cel && <div>{cel}</div>}
          </div>
        )}

        {tipus === "visszairatkozas" ? (
          <div style={{ fontWeight: 700, lineHeight: 1.4 }}>
            <div>{labels.nagytiszteletu}</div>
            <div>{adat.gyulekezet.toUpperCase()}</div>
            <div>{labels.hivatalnak}!</div>
          </div>
        ) : (
          CIMZETTES.includes(tipus) &&
          cimzett && (
            <div style={{ fontWeight: 700, lineHeight: 1.4, whiteSpace: "pre-wrap" }}>
              {/református|reformat/i.test(cimzett) && <div>{labels.nagytiszteletu}</div>}
              <div>{cimzett}!</div>
            </div>
          )
        )}

        <h2 style={{ textAlign: "center", margin: "14px 0 8px" }}>{cimSora}</h2>

        <p style={{ margin: 0, textAlign: "justify", textIndent: isNyilatkozat ? 0 : 40 }}>{bevezeto(tipus, nyelv, adat)}</p>
        <div style={{ textAlign: "center", lineHeight: 1.45, marginTop: 4 }}>
          {nevBlokk(tipus, nyelv, adat).map((sor, i) =>
            sor.nev ? (
              <div key={i} style={{ fontWeight: 700, fontSize: 17, margin: "3px 0 1px" }}>{sor.szoveg}</div>
            ) : (
              <div key={i}>{sor.szoveg}</div>
            ),
          )}
        </div>

        <div style={{ lineHeight: 1.45 }}>
          {leiras.split("\n\n").map((sor, i) => (
            <p key={i} style={{ margin: "7px 0 0", whiteSpace: "pre-wrap", textAlign: "justify" }}>
              {sor}
            </p>
          ))}
        </div>

        {latszoSorok.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>{labels.adatok}:</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, lineHeight: 1.25 }}>
              <tbody>
                {latszoSorok.map((s) => (
                  <tr key={s.kulcs} style={{ breakInside: "avoid" }}>
                    <td style={{ border: "1px solid #999", padding: "1px 8px", width: "28%", verticalAlign: "top" }}>{s.felirat}</td>
                    <td style={{ border: "1px solid #999", padding: "1px 8px" }}>{s.ertek}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ marginTop: 10, fontSize: 10.5, lineHeight: 1.3, breakInside: "avoid" }}>
          <div style={{ fontWeight: 700 }}>{labels.jogalap}:</div>
          {jogszabalyok(tipus, nyelv).map((sor) => (
            <div key={sor}>• {sor}</div>
          ))}
        </div>

        {zaras.split("\n\n").filter(Boolean).map((sor, i) => (
          <p key={i} style={{ margin: "8px 0 0", whiteSpace: "pre-wrap", textAlign: "justify" }}>
            {sor}
          </p>
        ))}

        <div style={{ marginTop: 12, breakInside: "avoid" }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <p style={{ margin: 0 }}>{keltSzoveg}</p>
            <p style={{ margin: 0 }}>{tipus === "megszunes" ? labels.testveri : labels.tisztelettel}</p>
          </div>
          {isNyilatkozat ? (
            <>
              <div className="row" style={{ justifyContent: "flex-end", gap: 24, marginTop: 2 }}>
                {eletkor !== null && eletkor < 16 && <Alairasvonal nev="" cim={labels.szuloAlairas} />}
                <Alairasvonal nev={adat.nev} cim={labels.alairas} />
              </div>
              {/* a lelkész az átvételt igazolja */}
              <p style={{ margin: "4px 0 0" }}>{labels.atvette}</p>
              <div className="row" style={{ justifyContent: "flex-start", alignItems: "flex-end", gap: 24 }}>
                <Alairasvonal nev={lelkeszNev} cim={labels.lelkeszCim} kep={alairasKep} />
                <Pecset kep={pecsetKep} felirat={labels.pecset} />
              </div>
            </>
          ) : (
            <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end", marginTop: 4 }}>
              {gondnokSor ? <Alairasvonal nev={gondnokNev} cim={gyulekezet.fogondnok ? labels.fogondnokCim : labels.gondnokCim} /> : <div style={{ width: 120 }} />}
              <Pecset kep={pecsetKep} felirat={labels.pecset} />
              <Alairasvonal nev={lelkeszNev} cim={labels.lelkeszCim} kep={alairasKep} />
            </div>
          )}
        </div>
      </div>

      <div className="no-print">
        <VisszaGomb alap={`/szemelyek/${id}`} />
      </div>
    </div>
  );
}
