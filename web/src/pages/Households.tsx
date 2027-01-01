import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FizetesJelmagyarazat } from "../components/FizetesJelmagyarazat";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useGyulekezetek } from "../components/GyulekezetSelect";
import { lakcimSzoveg } from "../lib/gyulekezetCim";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { BefizetesGomb, CsaladiBefizetes } from "../components/CsaladiBefizetes";
import { usePaymentSession } from "../context/PaymentSessionContext";
import { IconDownload, IconUsers, IconMapPin, IconBook, IconWallet, IconSearch } from "../components/icons";
import { DateInput } from "../components/DateInput";
import { Kombo, javaslatLista } from "../components/gyors/Kombo";
import { BillentyuSugo } from "../components/gyors/BillentyuSugo";
import { norm, useElsoMezo, useJavaslatok, useMentesZar } from "../components/gyors/gyors";
import { PageLoader } from "../components/Loading";
import { memberHighlight, type FizetesSzin, reszfizetesSzoveg, CSALADI_ALLAPOT_NEVEK, type CsaladiAllapot, ownGyulekezetIds, canEditGyulekezet, tartozasSzoveg, type TartozasEv, type DuesResult, type Gyulekezet } from "../lib/types";
import { useAuth } from "../context/AuthContext";
import { age as calcAge } from "../lib/age";
import { VallasTipusGomb } from "../components/CsaladVallas";
import { SzerepKerdes, type SzerepKerdesAdat, type HaztartasiSzerep } from "../components/SzerepKerdes";
import { Csoport } from "../components/Csoport";
import { SzerkesztoSzekcio } from "../components/SzerkesztoSzekcio";
import { MezoLista, KERESZTELES_MEZOK, KONFIRMACIO_MEZOK, uresErtekek, torzsBol } from "../components/AnyakonyviMezok";
import { szemelyNev, szuletesiSorrend } from "../lib/nev";
import { RENDEZESEK, JARULEK_NEVEK, aktivSzemelySzuro, szurRendez, szemelyRangsor, type SzuroBeallitas, type Rendezes, type JarulekAllapot } from "../lib/haztartasSzuro";
import { HaztartasTablazat, HONAPOK, utcaLista } from "../components/HaztartasTablazat";
import { nyomtatDokumentum } from "../lib/nyomtatas";

interface HouseholdMemberTag {
  id: string;
  vezeteknev: string;
  csaladiAllapot?: CsaladiAllapot | null;
  keresztnev: string;
  vallas?: string | null;
  nem: "FERFI" | "NO";
  szerep: string;
  szuletesiDatum: string | null;
  elhunyt: boolean;
  egyhazfenntarto: DuesResult;
  fizetveIdenre: boolean;
  idenFizetett: number;
  reszbenFizetett: boolean;
  idenHianyzo: number;
  egyhazfenntartoBecsult?: boolean;
  tobbEveElmaradt: boolean;
  tartozasOsszeg: number;
  tartozasEvek: TartozasEv[];
  confirmation?: { id: string } | null;
  positions?: { tisztseg: string }[];
}

const TISZTSEG_NEVEK: Record<string, string> = {
  PRESBITER: "Presbiter",
  POTPRESBITER: "Pótpresbiter",
  GONDNOK: "Gondnok",
  FOGONDNOK: "Főgondnok",
  NOSZOVETSEGI_TAG: "Nőszövetségi tag",
  NOSZOVETSEGI_ELNOK: "Nőszövetség elnöke",
};

/** Egy személy idei járulékának állása a szűréshez és a táblázathoz - ugyanazok a szabályok, mint a sorok színezésénél. */
function jarulekAllapot(t: HouseholdMemberTag): JarulekAllapot | null {
  const szin = memberHighlight(t)?.szin;
  if (!szin) return null;
  if (szin === "baj") return t.tobbEveElmaradt ? "tartozas" : "nem";
  return szin;
}

interface HouseholdView {
  id: string;
  nev: string | null;
  gyulekezetId: string;
  address: { telepules: string; utca: string; hazszam: string; emeletAjto: string | null; iranyitoszam: string | null };
  tobbCsaladEzenACimen: boolean;
  vallasTipus: string;
  vallasForras?: string;
  vallasIndok?: string;
  tagok: HouseholdMemberTag[];
}

const FILTER_LABELS: Record<string, (v: string) => string> = {
  elhunyt: (v) => (v === "true" ? "Elhunytak" : "Élő tagok"),
  nem: (v) => (v === "FERFI" ? "Férfiak" : "Nők"),
  korTol: (v) => `${v} évtől`,
  korIg: (v) => `${v} évig`,
  tisztseg: (v) => `Tisztség: ${v}`,
  konfirmalt: () => "Konfirmált",
  rendez: (v) => `Rendezés: ${RENDEZESEK.find((r) => r.id === v)?.cimke ?? v}`,
  kisk: (v) => (v === "van" ? "Kiskorúak (18 év alatt)" : "Felnőttek (18 év felett)"),
  idos: () => "70 éves és idősebbek",
  vallas: (v) => `Vallás: ${v}`,
  csall: (v) => `Családi állapot: ${CSALADI_ALLAPOT_NEVEK[v as CsaladiAllapot] ?? v}`,
  hiany: () => "Nincs születési dátuma",
  csv: (v) => (v === "VEGYES" ? "Vegyes vallású családok" : "Egyező vallású családok"),
  neme: (v) => (v === "FERFI" ? "Férfiak" : "Nők"),
  utca: (v) => `Utca: ${v.split("|")[1] || v.split("|")[0]}`,
  jarulek: (v) => `Járulék: ${JARULEK_NEVEK[v as JarulekAllapot] ?? v}`,
  konf: (v) => (v === "igen" ? "Konfirmáltak" : "Nem konfirmáltak"),
  tiszt: (v) => `Tisztség: ${TISZTSEG_NEVEK[v] ?? v}`,
  honap: (v) => `Született: ${HONAPOK[Number(v) - 1] ?? v}`,
};

/** Ezek a szűrők a böngészőben, a már betöltött listán dolgoznak - nem kerülnek a szerver felé. */
const KLIENS_KULCSOK = ["rendez", "kisk", "idos", "csall", "vallas", "hiany", "csv", "neme", "utca", "jarulek", "konf", "tiszt", "honap"];
/** A megjelenítés módja (kártyák vagy táblázat, a táblázat rendezése): nem szűrő, és a szerver felé sem megy. */
const NEZET_KULCSOK = ["nezet", "tsor"];

function DuesBadge({ dues, becsult }: { dues: DuesResult; becsult?: boolean }) {
  if (dues.felmentve) {
    return <span style={{ color: "var(--color-success)", fontWeight: 600, fontSize: "var(--font-size-sm)" }}> · felmentve</span>;
  }
  if (dues.korsav === null) {
    if (!becsult || !dues.esedekesOsszeg) return null;
    return (
      <span style={{ color: "var(--color-primary-dark)", fontSize: "var(--font-size-sm)" }} title="Nincs születési dátum - az általános díjszabás szerinti összeg">
        {" "}
        · {dues.esedekesOsszeg} lej/év (általános díj)
      </span>
    );
  }
  if (dues.mentes) {
    return <span style={{ color: "var(--color-success)", fontWeight: 600, fontSize: "var(--font-size-sm)" }}> · mentes</span>;
  }
  if (dues.kedvezmenyes) {
    return (
      <span style={{ fontWeight: 600, fontSize: "var(--font-size-sm)" }}>
        {" "}
        · kedvezményes: {dues.esedekesOsszeg} lej/év
      </span>
    );
  }
  return (
    <span style={{ color: "var(--color-primary-dark)", fontSize: "var(--font-size-sm)" }}>
      {" "}
      · {dues.esedekesOsszeg} lej/év
    </span>
  );
}

const BETOLTES_IDOKORLAT_MS = 15000;

/** A kártyán látható két személy (családfő és házastárs, ezek híján a legidősebbek) és a többiek száma. */
function kartyaTagok(tagok: HouseholdMemberTag[]) {
  const elok = tagok.filter((t) => !t.elhunyt);
  const szamit = elok.length ? elok : tagok;
  const hely = (t: HouseholdMemberTag) => (t.szerep === "CSALADFO" ? 0 : t.szerep === "HAZASTARS" ? 1 : 2);
  // a rendezés stabil: azonos szerepen belül marad az életkor szerinti sorrend
  const sorban = szuletesiSorrend(szamit, (t) => t.szuletesiDatum, (t) => szemelyNev(t)).sort((x, y) => hely(x) - hely(y));
  return { elsok: sorban.slice(0, 2), tobbi: Math.max(0, sorban.length - 2), egyedul: sorban.length === 1 };
}

/** A család idei díjának állása egy rövid jelzésben; a színe a kártya szélén is megjelenik. */
function befizetesAllapot(tagok: HouseholdMemberTag[]): { szin: FizetesSzin; szoveg: string } | null {
  const szinek = tagok.map((t) => ({ t, szin: memberHighlight(t)?.szin })).filter((x) => x.szin);
  if (szinek.some((x) => x.t.tobbEveElmaradt && x.szin === "baj")) return { szin: "baj", szoveg: "Tartozás" };
  // a kedvezményes (lila) is nem fizetett: a család addig nincs rendben
  const nem = szinek.filter((x) => x.szin === "baj" || x.szin === "kedvezmeny").length;
  if (nem > 0) return { szin: szinek.some((x) => x.szin === "baj") ? "baj" : "kedvezmeny", szoveg: `${nem} nem fizetett` };
  const reszben = szinek.filter((x) => x.szin === "reszben").length;
  if (reszben > 0) return { szin: "reszben", szoveg: `${reszben} részben` };
  return szinek.length > 0 ? { szin: "rendben", szoveg: "✓ Rendben" } : null;
}

const HTML_ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => HTML_ESC[c]);

/** A szűrt háztartások nyomtatható (PDF-be menthető) kimutatása: háztartásonként csoportosítva név, cím, születési dátum, életkor. */
function korosztalyPdf(households: HouseholdView[], cim: string, gyulekezetNev: string, cimSzoveg: (h: HouseholdView) => string) {
  const fmt = (iso: string | null) => (iso ? iso.slice(0, 10).replace(/-/g, ". ") + "." : "—");
  const sorok = households
    .map((h) => {
      const addr = cimSzoveg(h);
      const tagok = szuletesiSorrend(h.tagok, (t) => t.szuletesiDatum, (t) => szemelyNev(t))
        .map((t) => {
          const kor = calcAge(t.szuletesiDatum);
          return `<tr><td>${esc(`${szemelyNev(t)}`)}</td><td>${esc(addr)}</td><td>${fmt(t.szuletesiDatum)}</td><td class="r">${kor === null ? "—" : kor + " év"}</td></tr>`;
        })
        .join("");
      return `<tbody><tr class="hh"><td colspan="4">${esc(h.nev ? `${h.nev} — ${addr}` : addr)} · ${h.tagok.length} fő</td></tr>${tagok}</tbody>`;
    })
    .join("");
  const osszes = households.reduce((a, h) => a + h.tagok.length, 0);
  nyomtatDokumentum({
    cim: cim,
    oldal: "size: A4; margin: 14mm;",
    css: `
    .lap { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #000; }
    h1 { font-size: 16px; margin: 0 0 2px; } p { margin: 0 0 8px; color: #444; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; border-bottom: 1.5px solid #000; padding: 3px 4px; }
    td { padding: 2px 4px; border-bottom: 1px solid #ddd; vertical-align: top; } .r { text-align: right; white-space: nowrap; }
    tr.hh td { background: #eee; font-weight: bold; border-bottom: 1px solid #999; padding-top: 4px; }
    tbody { break-inside: avoid; }
    `,
    torzs: `
    <h1>${esc(cim)}</h1>
    <p>${gyulekezetNev ? esc(gyulekezetNev) + " · " : ""}${osszes} fő, ${households.length} háztartás · Kelt: ${fmt(new Date().toISOString())}</p>
    <table><thead><tr><th>Név</th><th>Cím</th><th>Születési dátum</th><th class="r">Életkor</th></tr></thead>${sorok}</table>`,
  });
}

export function Households({ fulek }: { fulek?: ReactNode }) {
  const { user } = useAuth();
  const [households, setHouseholds] = useState<HouseholdView[]>([]);
  // Betöltés közben vázlat (skeleton) látszik; "Nincs találat" csak akkor, ha a betöltés lefutott üresen, vagy ha
  // BETOLTES_IDOKORLAT_MS alatt nem érkezett válasz.
  const [betolt, setBetolt] = useState(true);
  const gyulekezetek = useGyulekezetek();
  const haztartasCime = (h: HouseholdView) => lakcimSzoveg(h.address, gyulekezetek.find((g) => g.id === h.gyulekezetId));
  // Csak azok a gyülekezetek, amelyekhez a felhasználónak ténylegesen szerkesztési joga van
  // (nem csak esperesként/püspökként látja) - új személy létrehozásakor csak ezek választhatók.
  const editableGyulekezetek = gyulekezetek.filter((g) => canEditGyulekezet(user, g.id));
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useSelectedGyulekezet();
  const urlGyulekezetId = searchParams.get("gyulekezetId");
  // Az URL-ben megadott gyülekezet (pl. mélylinkből) elsőbbséget élvez és átveszi a globális
  // választást; ha nincs az URL-ben, a globálisan kiválasztott gyülekezet érvényes.
  const gyulekezetId = selectedId || urlGyulekezetId || "";
  // Ha egy konkrét gyülekezetre van szűrve, az "Új személy hozzáadása" gomb csak akkor
  // jelenjen meg, ha AHHOZ a gyülekezethez van szerkesztési joga (pl. egy esperes, aki csak
  // megtekintésre jogosult egyházmegyei gyülekezeteket böngész, ne kapjon hozzáadás lehetőséget).
  const canAddHere = gyulekezetId ? canEditGyulekezet(user, gyulekezetId) : editableGyulekezetek.length > 0;

  const extraFilterEntries = Array.from(searchParams.entries()).filter(([k]) => k !== "gyulekezetId" && k !== "q" && !NEZET_KULCSOK.includes(k));

  const loadRequestId = useRef(0);

  function load() {
    const effectiveParams = new URLSearchParams(searchParams);
    if (gyulekezetId) effectiveParams.set("gyulekezetId", gyulekezetId);
    else effectiveParams.delete("gyulekezetId");
    for (const k of [...KLIENS_KULCSOK, ...NEZET_KULCSOK]) effectiveParams.delete(k);
    const qs = effectiveParams.toString();
    const requestId = ++loadRequestId.current;
    setBetolt(true);
    const idokorlat = window.setTimeout(() => {
      if (requestId === loadRequestId.current) setBetolt(false);
    }, BETOLTES_IDOKORLAT_MS);
    api
      .get<HouseholdView[]>(`/api/households${qs ? `?${qs}` : ""}`)
      .then((rows) => requestId === loadRequestId.current && setHouseholds(rows))
      .catch(() => requestId === loadRequestId.current && setHouseholds([]))
      .finally(() => {
        window.clearTimeout(idokorlat);
        if (requestId === loadRequestId.current) setBetolt(false);
      });
  }

  // Csak a szervert érintő paraméterek változása tölti újra a listát (a kliensoldali szűrők/rendezés azonnal érvényesül).
  const szerverParamKulcs = (() => {
    const p = new URLSearchParams(searchParams);
    for (const k of [...KLIENS_KULCSOK, ...NEZET_KULCSOK]) p.delete(k);
    return p.toString();
  })();

  // Befizetés után NEM töltődik újra a lista: csak az érintett háztartás adatai frissülnek a helyükön.
  const { version, utolso } = usePaymentSession();
  const latott = useRef({ version, sorszam: utolso.sorszam });
  useEffect(() => {
    if (version === latott.current.version) return;
    const befizetes = utolso.sorszam !== latott.current.sorszam;
    latott.current = { version, sorszam: utolso.sorszam };
    if (!befizetes) return load();
    for (const h of households.filter((h) => h.tagok.some((t) => utolso.personIds.includes(t.id)))) {
      const p = new URLSearchParams(szerverParamKulcs);
      if (gyulekezetId) p.set("gyulekezetId", gyulekezetId);
      p.set("id", h.id);
      api
        .get<HouseholdView[]>(`/api/households?${p.toString()}`)
        .then(([uj]) => uj && setHouseholds((lista) => lista.map((x) => (x.id === uj.id ? { ...uj, tobbCsaladEzenACimen: x.tobbCsaladEzenACimen } : x))))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  useEffect(() => {
    setQuery(searchParams.get("q") ?? "");
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [szerverParamKulcs, selectedId]);

  // A bal oldali gyülekezet-választó váltása azonnal átírja az URL-t (és a listát); egy másik oldalról
  // érkező mélylink (URL-ben megadott gyülekezet) viszont átveszi a globális választást.
  const prevSelected = useRef(selectedId);
  const firstSync = useRef(true);
  useEffect(() => {
    const selectionChanged = prevSelected.current !== selectedId;
    prevSelected.current = selectedId;
    const first = firstSync.current;
    firstSync.current = false;
    if (selectionChanged && !first) {
      if ((urlGyulekezetId ?? "") !== selectedId) {
        const params = new URLSearchParams(searchParams);
        if (selectedId) params.set("gyulekezetId", selectedId);
        else params.delete("gyulekezetId");
        setSearchParams(params, { replace: true });
      }
    } else if (urlGyulekezetId !== null) {
      if (urlGyulekezetId !== selectedId) setSelectedId(urlGyulekezetId);
    } else if (selectedId) {
      const params = new URLSearchParams(searchParams);
      params.set("gyulekezetId", selectedId);
      setSearchParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlGyulekezetId, selectedId]);

  function setQ(q: string) {
    setQuery(q);
    const params = new URLSearchParams(searchParams);
    if (q) params.set("q", q);
    else params.delete("q");
    setSearchParams(params);
  }

  // Korosztály szerinti szűrő: a megadott életkor-tartomány (évtől-évig) szerinti élő tagok; a találatot meg is számoljuk.
  const korTol = searchParams.get("korTol") ?? "";
  const korIg = searchParams.get("korIg") ?? "";
  function setKor(kulcs: "korTol" | "korIg", ertek: string) {
    const params = new URLSearchParams(searchParams);
    if (ertek.trim() === "" || Number.isNaN(Number(ertek))) params.delete(kulcs);
    else params.set(kulcs, String(Math.max(0, Math.round(Number(ertek)))));
    // Korosztály szerinti szűrésnél csak az élő tagokat listázzuk
    if (params.has("korTol") || params.has("korIg")) {
      if (!params.has("elhunyt")) params.set("elhunyt", "false");
    } else if (params.get("elhunyt") === "false") {
      params.delete("elhunyt");
    }
    setSearchParams(params);
  }
  const szuro: SzuroBeallitas = {
    rendez: (RENDEZESEK.some((r) => r.id === searchParams.get("rendez")) ? searchParams.get("rendez") : "cim") as Rendezes,
    kisk: (searchParams.get("kisk") ?? "") as SzuroBeallitas["kisk"],
    idos: (searchParams.get("idos") ?? "") as SzuroBeallitas["idos"],
    csall: searchParams.get("csall") ?? "",
    vallas: searchParams.get("vallas") ?? "",
    hiany: (searchParams.get("hiany") ?? "") as SzuroBeallitas["hiany"],
    csv: (searchParams.get("csv") ?? "") as SzuroBeallitas["csv"],
    neme: (searchParams.get("neme") ?? "") as SzuroBeallitas["neme"],
    utca: searchParams.get("utca") ?? "",
    jarulek: (searchParams.get("jarulek") ?? "") as SzuroBeallitas["jarulek"],
    konf: (searchParams.get("konf") ?? "") as SzuroBeallitas["konf"],
    tiszt: searchParams.get("tiszt") ?? "",
    honap: searchParams.get("honap") ?? "",
  };
  const tablazat = searchParams.get("nezet") === "tabla";
  function setNezet(kulcs: "nezet" | "tsor", ertek: string) {
    const params = new URLSearchParams(searchParams);
    if (ertek) params.set(kulcs, ertek);
    else params.delete(kulcs);
    setSearchParams(params, { replace: true });
  }
  function setSzuro(kulcs: keyof SzuroBeallitas, ertek: string) {
    const params = new URLSearchParams(searchParams);
    if (!ertek || (kulcs === "rendez" && ertek === "cim")) params.delete(kulcs);
    else params.set(kulcs, ertek);
    setSearchParams(params, { replace: true });
  }
  // táblázatban az oszlopfej rendez, a lista alaprendje a cím
  const lathatoHaztartasok = szurRendez(households, tablazat ? { ...szuro, rendez: "cim" } : szuro, (t) => calcAge(t.szuletesiDatum), jarulekAllapot);
  const tablaSorok = tablazat
    ? lathatoHaztartasok.flatMap((h) => h.tagok.filter((t) => searchParams.get("elhunyt") === "true" || !t.elhunyt).map((t) => ({ t, h })))
    : [];
  // a vallás lenyílója: egy felekezet csak egyszer szerepel, akárhogy írták be
  const vallasok = [...new Map(households.flatMap((h) => h.tagok.map((t) => (t.vallas ?? "").trim()).filter(Boolean)).map((v) => [v.toLowerCase(), v.toLowerCase() === "jehova tanúja" ? v : v.toLowerCase()])).values()].sort((a, b) => a.localeCompare(b, "hu"));
  // személyre szűrt listában a kártyán csak a találatok látszanak: az egy látszó tag nem jelenti, hogy egyedül él
  const szurtTagok = aktivSzemelySzuro(szuro) || ["q", "elhunyt", "nem", "korTol", "korIg", "tisztseg", "konfirmalt"].some((k) => searchParams.get(k));
  const talalatTagok = lathatoHaztartasok.reduce((sum, h) => sum + h.tagok.length, 0);
  // a szűrők alapból csukva; ha a megnyitott címben már van aktív szűrő, nyitva
  const [szuroNyitva, setSzuroNyitva] = useState(() => KLIENS_KULCSOK.some((k) => searchParams.has(k)));
  // Legidősebb/legfiatalabb rendezésnél személyek rangsora (háztartásokon átívelően), nem háztartás-kártyák.
  const rangsorMod = !tablazat && (szuro.rendez === "legidosebb" || szuro.rendez === "legfiatalabb");
  const rangsor = rangsorMod ? szemelyRangsor<HouseholdMemberTag, HouseholdView>(lathatoHaztartasok, szuro.rendez === "legidosebb") : [];
  // cím szerinti rendezésnél utcánként egy tömb (a lista már utca, azon belül házszám szerint jön), különben egyetlen
  const cimRend = szuro.rendez === "cim";
  const utcak = new Map<string, HouseholdView[]>();
  for (const h of lathatoHaztartasok) {
    const kulcs = cimRend ? `${h.address.telepules}|${h.address.utca}` : "";
    const lista = utcak.get(kulcs);
    if (lista) lista.push(h);
    else utcak.set(kulcs, [h]);
  }
  const utcaCsoportok = [...utcak];
  const [nyitottId, setNyitottId] = useState<string | null>(null);
  // a nyitott ablakban: melyik tag gombjával nyílt a családi befizetés űrlapja
  const [fizet, setFizet] = useState<string | null>(null);
  useEffect(() => setFizet(null), [nyitottId]);
  const nyitott = households.find((h) => h.id === nyitottId);
  const ablakRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!nyitottId) return;
    // a fókusz az első még nem rendezett befizetés gombjára kerül, hogy Enterrel folytatható legyen
    const ablak = ablakRef.current;
    (ablak?.querySelector<HTMLElement>(".haz-tagok button:not(.btn-kesz)") ?? ablak)?.focus();
  }, [nyitottId]);
  const tobbTelepules = new Set(lathatoHaztartasok.map((h) => h.address.telepules)).size > 1;
  const datumNelkuliek = rangsorMod ? lathatoHaztartasok.reduce((n, h) => n + h.tagok.filter((t) => !t.elhunyt && !t.szuletesiDatum).length, 0) : 0;
  const kliensSzuroAktiv = KLIENS_KULCSOK.some((k) => searchParams.has(k));

  function clearExtraFilters() {
    const params = new URLSearchParams();
    if (tablazat) params.set("nezet", "tabla");
    if (gyulekezetId) params.set("gyulekezetId", gyulekezetId);
    if (query) params.set("q", query);
    setSearchParams(params);
  }

  return (
    <div className="stack">
      <div className="row haz-fej" style={{ justifyContent: "space-between" }}>
        <h1 style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>Háztartások</h1>
        <div className="row haz-fej-gombok">
          <Link className="btn btn-secondary" to="/dokumentumok" title="Excel export, választói névjegyzék, személyi adatlapok">
            <IconDownload style={{ width: 18, height: 18 }} /> Dokumentumok
          </Link>
          {canAddHere && (
            <button data-gyors="uj-szemely" aria-expanded={showForm} className="btn" onClick={() => setShowForm((v) => !v)}>
              {showForm ? "Mégse" : "+ Új személy"}
            </button>
          )}
        </div>
      </div>

      {fulek}

      {extraFilterEntries.length > 0 && (
        <div className="row" style={{ alignItems: "center" }}>
          <span style={{ color: "var(--color-text-muted)" }}>Aktív szűrők:</span>
          {extraFilterEntries.map(([k, v]) => (
            <span key={k} className="badge">
              {(FILTER_LABELS[k] ?? ((val: string) => `${k}: ${val}`))(v)}
            </span>
          ))}
          <button className="btn btn-secondary btn-sm" onClick={clearExtraFilters}>
            Szűrők törlése
          </button>
        </div>
      )}

      {showForm && (
        <NewPersonForm
          gyulekezetek={editableGyulekezetek}
          defaultGyulekezetId={(gyulekezetId && editableGyulekezetek.some((g) => g.id === gyulekezetId) ? gyulekezetId : "") || (ownGyulekezetIds(user)[0] ?? editableGyulekezetek[0]?.id ?? "")}
          cimJavaslatok={{
            telepulesek: Array.from(new Set(households.map((h) => h.address.telepules))).sort(),
            utcak: Array.from(new Set(households.map((h) => h.address.utca))).sort(),
          }}
          onCreated={() => {
            setShowForm(false);
            load();
          }}
          onFelveve={load}
        />
      )}

      <div className="eszkozsav haz-eszkozsav">
        <div className="eszkozsav-kereso">
          <IconSearch aria-hidden="true" />
          <input
            id="search"
            value={query}
            onChange={(e) => setQ(e.target.value)}
            // Enter: az első találat családja nyílik meg
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !query.trim() || betolt || !lathatoHaztartasok.length) return;
              e.preventDefault();
              setNyitottId(lathatoHaztartasok[0].id);
            }} placeholder="Keresés név vagy cím szerint" aria-label="Keresés név vagy cím szerint" />
        </div>
        <div className="eszkozsav-kor">
          Kor
          <input type="number" min="0" inputMode="numeric" value={korTol} onChange={(e) => setKor("korTol", e.target.value)} placeholder="tól" aria-label="Életkor-tól (év)" />
          –
          <input type="number" min="0" inputMode="numeric" value={korIg} onChange={(e) => setKor("korIg", e.target.value)} placeholder="ig" aria-label="Életkor-ig (év)" />
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setNezet("nezet", tablazat ? "" : "tabla")}>
          {tablazat ? "Kártyák" : "Táblázat"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setSzuroNyitva((v) => !v)} aria-expanded={szuroNyitva}>
          Szűrők<span className="csak-szeles">&nbsp;és rendezés</span> {szuroNyitva ? "▴" : "▾"}
          {kliensSzuroAktiv && (
            <span className="badge-sm" style={{ background: "var(--color-primary)", color: "#fff" }}>
              {KLIENS_KULCSOK.filter((k) => searchParams.has(k)).length}
            </span>
          )}
        </button>
      </div>

      {szuroNyitva && (
      <div className="card" style={{ padding: "14px 16px" }}>
        <div className="row" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
          {!tablazat && (
          <div className="field" style={{ minWidth: "min(260px, 100%)" }}>
            <label htmlFor="rendez">Rendezés</label>
            <select id="rendez" value={szuro.rendez} onChange={(e) => setSzuro("rendez", e.target.value)}>
              {RENDEZESEK.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.cimke}
                </option>
              ))}
            </select>
          </div>
          )}
          <div className="field" style={{ minWidth: "min(170px, 100%)" }}>
            <label htmlFor="kisk">Életkor szerint</label>
            <select id="kisk" value={szuro.kisk} onChange={(e) => setSzuro("kisk", e.target.value)}>
              <option value="">Mind</option>
              <option value="van">Csak a kiskorúak (18 év alatt)</option>
              <option value="nincs">Csak a felnőttek (18 év felett)</option>
            </select>
          </div>
          <div className="field" style={{ minWidth: "min(170px, 100%)" }}>
            <label htmlFor="idos">Idősek</label>
            <select id="idos" value={szuro.idos} onChange={(e) => setSzuro("idos", e.target.value)}>
              <option value="">Mind</option>
              <option value="van">Csak a 70 éves és idősebbek</option>
            </select>
          </div>
          {!tablazat && (
          <>
          <div className="field" style={{ minWidth: "min(130px, 100%)" }}>
            <label htmlFor="neme">Nem</label>
            <select id="neme" value={szuro.neme} onChange={(e) => setSzuro("neme", e.target.value)}>
              <option value="">Mind</option>
              <option value="FERFI">Férfi</option>
              <option value="NO">Nő</option>
            </select>
          </div>
          <div className="field" style={{ minWidth: "min(190px, 100%)" }}>
            <label htmlFor="utca">Utca</label>
            <select id="utca" value={szuro.utca} onChange={(e) => setSzuro("utca", e.target.value)}>
              <option value="">Mind</option>
              {utcaLista(households).map((u) => (
                <option key={u.kulcs} value={u.kulcs}>{u.cimke}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ minWidth: "min(220px, 100%)" }}>
            <label htmlFor="jarulek">Idei járulék</label>
            <select id="jarulek" value={szuro.jarulek} onChange={(e) => setSzuro("jarulek", e.target.value)}>
              <option value="">Mind</option>
              {Object.entries(JARULEK_NEVEK).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ minWidth: "min(190px, 100%)" }}>
            <label htmlFor="vallas">Vallás</label>
            <select id="vallas" value={szuro.vallas} onChange={(e) => setSzuro("vallas", e.target.value)}>
              <option value="">Mind</option>
              {vallasok.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ minWidth: "min(190px, 100%)" }}>
            <label htmlFor="csall">Családi állapot</label>
            <select id="csall" value={szuro.csall} onChange={(e) => setSzuro("csall", e.target.value)}>
              <option value="">Mind</option>
              {(Object.keys(CSALADI_ALLAPOT_NEVEK) as CsaladiAllapot[]).map((k) => (
                <option key={k} value={k}>
                  {CSALADI_ALLAPOT_NEVEK[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ minWidth: "min(150px, 100%)" }}>
            <label htmlFor="honap">Születési hónap</label>
            <select id="honap" value={szuro.honap} onChange={(e) => setSzuro("honap", e.target.value)}>
              <option value="">Mind</option>
              {HONAPOK.map((h, i) => (
                <option key={h} value={String(i + 1).padStart(2, "0")}>{h}</option>
              ))}
            </select>
          </div>
          </>
          )}
          <div className="field" style={{ minWidth: "min(160px, 100%)" }}>
            <label htmlFor="konf">Konfirmáció</label>
            <select id="konf" value={szuro.konf} onChange={(e) => setSzuro("konf", e.target.value)}>
              <option value="">Mind</option>
              <option value="igen">Konfirmált</option>
              <option value="nem">Nem konfirmált</option>
            </select>
          </div>
          <div className="field" style={{ minWidth: "min(170px, 100%)" }}>
            <label htmlFor="tiszt">Tisztség</label>
            <select id="tiszt" value={szuro.tiszt} onChange={(e) => setSzuro("tiszt", e.target.value)}>
              <option value="">Mind</option>
              {Object.entries(TISZTSEG_NEVEK).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ minWidth: "min(200px, 100%)" }}>
            <label htmlFor="hiany">Adathiány</label>
            <select id="hiany" value={szuro.hiany} onChange={(e) => setSzuro("hiany", e.target.value)}>
              <option value="">Mind</option>
              <option value="van">Csak akiknek hiányzik a születési dátuma</option>
            </select>
          </div>
          {kliensSzuroAktiv && (
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => {
                const params = new URLSearchParams(searchParams);
                for (const k of [...KLIENS_KULCSOK, "tsor"]) params.delete(k);
                setSearchParams(params, { replace: true });
              }}
            >
              Alaphelyzet
            </button>
          )}
        </div>
      </div>
      )}

      {(korTol !== "" || korIg !== "") && (
        <div className="row" style={{ alignItems: "center" }}>
          <p style={{ margin: 0, fontWeight: 600 }}>
            {korTol !== "" ? korTol : "0"}–{korIg !== "" ? korIg : "…"} éves élő tagok: {talalatTagok} fő, {lathatoHaztartasok.length} háztartásban
          </p>
          {lathatoHaztartasok.length > 0 && (
            <button
              className="btn btn-secondary btn-sm"
              title="Megnyílik a nyomtatási ablak - válassza a Mentés PDF-ként lehetőséget"
              onClick={() =>
                korosztalyPdf(
                  lathatoHaztartasok,
                  `${korTol !== "" ? korTol : "0"}–${korIg !== "" ? korIg : "…"} éves tagok`,
                  gyulekezetek.find((g) => g.id === gyulekezetId)?.nev ?? "",
                  haztartasCime
                )
              }
            >
              <IconDownload style={{ width: 16, height: 16 }} /> Letöltés PDF-ben
            </button>
          )}
        </div>
      )}

      {betolt && households.length === 0 && <PageLoader compact />}
      {!betolt && !tablazat && lathatoHaztartasok.length === 0 && <p>Nincs találat.</p>}
      {tablazat && !betolt && (
        <>
          <p style={{ margin: 0, fontWeight: 600 }}>{tablaSorok.length} személy, {lathatoHaztartasok.length} háztartásban</p>
          <HaztartasTablazat
            sorok={tablaSorok}
            rendezes={searchParams.get("tsor") ?? ""}
            setRendezes={(v) => setNezet("tsor", v)}
            szuro={szuro}
            setSzuro={setSzuro}
            utcak={utcaLista(households)}
            vallasok={vallasok}
            jarulek={jarulekAllapot}
          />
        </>
      )}
      {!tablazat && kliensSzuroAktiv && lathatoHaztartasok.length > 0 && (
        <p style={{ margin: 0, fontWeight: 600 }}>
          {lathatoHaztartasok.length} háztartásban {talalatTagok} személy a szűrők szerint (összesen {households.length} háztartásból)
        </p>
      )}
      {rangsorMod && lathatoHaztartasok.length > 0 && (
        <div className="card stack" style={{ gap: 0, padding: 0 }}>
          <div style={{ padding: "12px 16px", fontWeight: 700, borderBottom: "1px solid var(--color-border)" }}>
            {szuro.rendez === "legidosebb" ? "Legidősebbek rangsora" : "Legfiatalabbak rangsora"} – {rangsor.length} személy
            {datumNelkuliek > 0 && (
              <span style={{ fontWeight: 400, color: "var(--color-text-muted)" }}> (születési dátum nélkül, kihagyva: {datumNelkuliek})</span>
            )}
          </div>
          {rangsor.map(({ tag, haztartas }, i) => (
            <div key={tag.id} className="row" style={{ justifyContent: "space-between", alignItems: "center", padding: "10px 16px", borderBottom: "1px solid var(--color-border)" }}>
              <span>
                <span style={{ display: "inline-block", minWidth: 40, color: "var(--color-text-muted)", fontWeight: 700 }}>{i + 1}.</span>
                <Link to={`/szemelyek/${tag.id}`} style={{ fontWeight: i === 0 ? 800 : 600 }}>
                  {szemelyNev(tag)}
                </Link>{" "}
                <strong>({calcAge(tag.szuletesiDatum)} év)</strong>
                <span style={{ color: "var(--color-text-muted)" }}>
                  {" "}
                  — {haztartas.address.utca} {haztartas.address.hazszam}
                </span>
              </span>
              <Link to={`/haztartasok/${haztartas.id}`} className="btn btn-secondary btn-sm">
                Háztartás →
              </Link>
            </div>
          ))}
        </div>
      )}
      {!rangsorMod && !tablazat && (
      <div className="haz-lista">
        <FizetesJelmagyarazat />
        {utcaCsoportok.map(([kulcs, lista]) => (
          <section key={kulcs}>
            {cimRend && (
              <h2 className="haz-utca">
                {lista[0].address.utca || lista[0].address.telepules || "Cím nélkül"}
                {tobbTelepules && lista[0].address.utca !== lista[0].address.telepules && ` · ${lista[0].address.telepules}`}
                <span>{lista.length} cím</span>
              </h2>
            )}
            <div className="haz-racs">
              {lista.map((h) => {
                const { elsok, tobbi, egyedul } = kartyaTagok(h.tagok);
                const allapot = befizetesAllapot(h.tagok);
                return (
                  <button key={h.id} type="button" className={allapot ? `haz-kartya haz-kartya--${allapot.szin}` : "haz-kartya"} title={haztartasCime(h)} aria-haspopup="dialog" onClick={() => setNyitottId(h.id)}>
                    <span className="haz-kartya-fej">
                      <b className="haz-szam">
                        {cimRend ? [h.address.hazszam, h.address.emeletAjto].filter(Boolean).join(", ") || "–" : `${h.address.utca} ${h.address.hazszam}`}
                      </b>
                      {allapot && <span className={`haz-allapot haz-allapot--${allapot.szin}`}>{allapot.szoveg}</span>}
                    </span>
                    {elsok.map((t) => {
                      const kor = calcAge(t.szuletesiDatum);
                      const szin = memberHighlight(t)?.szin;
                      return (
                        <span key={t.id} className={szin ? `haz-nev haz-nev--${szin}` : "haz-nev"}>
                          <span title={szemelyNev(t)}>{szemelyNev(t)}</span>
                          <small>{kor !== null ? `${kor} év` : "–"}</small>
                        </span>
                      );
                    })}
                    {/* egy személynél a második sor helye megmarad, hogy minden kártya egyforma legyen */}
                    {elsok.length < 2 && <span className="haz-nev" aria-hidden="true">&nbsp;</span>}
                    <span className="haz-tobbi">{tobbi > 0 ? `+ ${tobbi} személy` : egyedul && !szurtTagok ? "egyedül" : "\u00a0"}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      )}

      {nyitott &&
        (() => {
          const h = nyitott;
          const canEdit = canEditGyulekezet(user, h.gyulekezetId);
          return (
            <div className="kv-racs-hatter haz-hatter" onClick={(e) => e.target === e.currentTarget && setNyitottId(null)}>
              <div
                ref={ablakRef}
                className="card stack haz-ablak"
                role="dialog"
                aria-modal="true"
                aria-label={haztartasCime(h)}
                tabIndex={-1}
                onKeyDown={(e) => {
                  // beviteli mezőben az Esc csak a befizetés űrlapját zárja
                  if (e.key === "Escape" && !["INPUT", "SELECT"].includes((e.target as HTMLElement).tagName)) setNyitottId(null);
                }}
              >
                <div className="haz-ablak-fej">
                  <div>
                    <strong>{haztartasCime(h)}</strong>
                    {h.nev && <small>{h.nev}</small>}
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setNyitottId(null)}>
                    Bezárás
                  </button>
                </div>
                <div className="row" style={{ gap: 6 }}>
                    {/* A család vallása (egyező/vegyes) csak a statisztikából nyitott listán állítható */}
                    {szuro.csv && (
                      <>
                        <VallasTipusGomb
                          householdId={h.id}
                          tipus={h.vallasTipus}
                          forras={h.vallasForras}
                          indok={h.vallasIndok}
                          canEdit={canEdit}
                          onChanged={(tipus, forras, indok) =>
                            setHouseholds((lista) => lista.map((x) => (x.id === h.id ? { ...x, vallasTipus: tipus, vallasForras: forras, vallasIndok: indok } : x)))
                          }
                        />{" "}
                      </>
                    )}
                  {h.tobbCsaladEzenACimen && <span className="badge-sm">Több család ezen a címen</span>}
                </div>
              {fizet && (
                <CsaladiBefizetes
                  gyulekezetId={h.gyulekezetId}
                  kezdoId={fizet}
                  onClose={() => setFizet(null)}
                  tagok={szuletesiSorrend(h.tagok, (t) => t.szuletesiDatum, (t) => szemelyNev(t))
                    .filter((t) => !t.elhunyt)
                    .map((t) => ({
                      id: t.id,
                      nev: szemelyNev(t),
                      esedekes: t.egyhazfenntarto.esedekesOsszeg,
                      idenHianyzo: t.idenHianyzo,
                      reszbenFizetett: t.reszbenFizetett,
                      fizetveIdenre: t.fizetveIdenre,
                    }))}
                />
              )}
              <div className="haz-tagok" hidden={!!fizet}>
                {szuletesiSorrend(h.tagok, (t) => t.szuletesiDatum, (t) => szemelyNev(t)).map((t) => {
                  const age = calcAge(t.szuletesiDatum);
                  const color = memberHighlight(t);
                  return (
                    <div key={t.id} className="row tag-sor" style={color ? { background: color.bg, boxShadow: `inset 6px 0 0 ${color.el}` } : undefined}>
                      <span className="tag-avatar" aria-hidden="true" style={color ? { background: color.el, color: "#fff" } : undefined}>
                        {szemelyNev(t).replace(/^(id\.|ifj\.|özv\.|ozv\.|dr\.)\s*/i, "").split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}
                      </span>
                      <Link to={`/szemelyek/${t.id}`} className="tag-torzs">
                        <span className="tag-nev" style={color ? { color: color.fg } : undefined}>
                          {szemelyNev(t)}
                        </span>
                        <span className="tag-meta">
                        {age !== null && <span>{age} év </span>}
                        {t.elhunyt && <span style={{ color: "var(--color-danger)" }}>(elhunyt) </span>}
                        {t.csaladiAllapot && <span>· {CSALADI_ALLAPOT_NEVEK[t.csaladiAllapot]}</span>}
                        {(!t.fizetveIdenre || t.egyhazfenntarto.kedvezmenyes || t.egyhazfenntarto.felmentve || t.egyhazfenntarto.mentes) && (
                          <DuesBadge dues={t.egyhazfenntarto} becsult={t.egyhazfenntartoBecsult} />
                        )}
                        {t.tobbEveElmaradt && (
                          <span style={{ color: "var(--color-danger)", fontWeight: 700, fontSize: "var(--font-size-sm)" }}>
                            {" "}
                            · tartozás: {tartozasSzoveg(t.tartozasOsszeg, t.tartozasEvek)}
                          </span>
                        )}
                        {t.reszbenFizetett && (
                          <span style={{ color: "var(--color-accent)", fontWeight: 700, fontSize: "var(--font-size-sm)" }}>
                            {" "}
                            · {reszfizetesSzoveg(t.idenFizetett, t.egyhazfenntarto.esedekesOsszeg, t.idenHianyzo)}
                          </span>
                        )}
                        </span>
                      </Link>
                      {!t.elhunyt && canEdit && (
                        <BefizetesGomb fizetveIdenre={t.fizetveIdenre} reszbenFizetett={t.reszbenFizetett} onClick={() => setFizet(t.id)} />
                      )}
                      {!t.elhunyt && !canEdit && t.fizetveIdenre && (
                        <span className="badge-sm" style={{ borderColor: "var(--color-primary)", color: "var(--color-primary-dark)" }}>
                          ✓ Befizetve
                        </span>
                      )}
                      {!t.elhunyt && !canEdit && t.reszbenFizetett && (
                        <span className="badge-sm" style={{ borderColor: "var(--color-accent)", color: "var(--color-accent)" }}>
                          Részben fizetve
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
                <Link to={`/haztartasok/${h.id}`} className="btn btn-secondary">
                  A család adatlapja →
                </Link>
              </div>
            </div>
          );
        })()}
    </div>
  );
}

/** A "következő családtag" felvitelénél megmaradó mezők. */
type MegtartottMezok = { vezeteknev: string; vallas: string; gyulekezetId: string; telepules: string; utca: string; hazszam: string; emeletAjto: string; felveve: string };

/** A korábbi adatlapokból levezetett javaslatok (GET /api/javaslatok?terulet=szemely). */
type SzemelyJavaslatok = { vezeteknevek: string[]; keresztnevek: { nev: string; nem: "FERFI" | "NO" | null }[]; szuletesiHelyek: string[]; vallasok: string[]; foglalkozasok: string[] };

const LEPESEK = ["Személy", "Lakcím", "Anyakönyv, szülők", "Egyéb"];

/** Új személy űrlapja; "Mentés és következő családtag" után a család közös adataival indul újra. */
export function NewPersonForm(props: Omit<Parameters<typeof SzemelyUrlap>[0], "alap" | "onKovetkezo"> & {
  /** Ha megadod, az űrlapon sorozatban is lehet felvinni: a lista itt frissül, az űrlap nyitva marad. */
  onFelveve?: () => void;
}) {
  const { onFelveve, ...tobbi } = props;
  const [sorozat, setSorozat] = useState<{ n: number; alap?: MegtartottMezok }>({ n: 0 });
  return (
    <SzemelyUrlap
      key={sorozat.n}
      {...tobbi}
      alap={sorozat.alap}
      onKovetkezo={
        onFelveve &&
        ((alap) => {
          setSorozat((s) => ({ n: s.n + 1, alap }));
          onFelveve();
        })
      }
    />
  );
}

function SzemelyUrlap({
  gyulekezetek,
  defaultGyulekezetId,
  cimJavaslatok,
  haztartas,
  onCreated,
  alap,
  onKovetkezo,
}: {
  alap?: MegtartottMezok;
  onKovetkezo?: (alap: MegtartottMezok) => void;
  gyulekezetek: Gyulekezet[];
  defaultGyulekezetId: string;
  /** Ha egy adott háztartás oldaláról vesszük fel: az új tag ebbe a háztartásba kerül, a címe a háztartás címe (nem módosítható). */
  haztartas?: { id: string; address: { telepules: string; utca: string; hazszam: string; emeletAjto: string | null } };
  /** A már ismert települések és utcák - az űrlap ezeket ajánlja fel a lakcím beírásakor. */
  cimJavaslatok: { telepulesek: string[]; utcak: string[] };
  onCreated: () => void;
}) {
  const [vezeteknev, setVezeteknev] = useState(alap?.vezeteknev ?? "");
  const [keresztnev, setKeresztnev] = useState("");
  const [nem, setNem] = useState<"FERFI" | "NO">("FERFI");
  // a kézzel választott nemet a keresztnév alapján már nem írjuk át
  const nemKezzel = useRef(false);
  const [szuletesiDatum, setSzuletesiDatum] = useState("");
  const [szuletesiHely, setSzuletesiHely] = useState("");
  const [vallas, setVallas] = useState(alap?.vallas ?? "");
  const [gyulekezetId, setGyulekezetId] = useState(alap?.gyulekezetId ?? defaultGyulekezetId);
  const [javaslatok] = useJavaslatok<SzemelyJavaslatok>(gyulekezetId, "szemely", true);
  const urlapRef = useRef<HTMLFormElement>(null);
  useElsoMezo(urlapRef);
  const zar = useMentesZar();
  const kovetkezotKer = useRef(false);

  function keresztnevValt(ertek: string) {
    setKeresztnev(ertek);
    if (nemKezzel.current) return;
    const keres = (n: string) => javaslatok?.keresztnevek.find((x) => norm(x.nev) === norm(n))?.nem;
    const talalt = keres(ertek.trim()) ?? keres(ertek.trim().split(/[\s-]+/)[0] ?? "");
    if (talalt) setNem(talalt);
  }

  const [foglalkozas, setFoglalkozas] = useState("");
  const [telefon, setTelefon] = useState("");
  // Anyakönyvi bejegyzések: a papír anyakönyv összes mezője (ld. components/AnyakonyviMezok.tsx)
  const [vanKereszteles, setVanKereszteles] = useState(false);
  const [keresztelesErt, setKeresztelesErt] = useState(() => uresErtekek(KERESZTELES_MEZOK));
  const [vanKonfirmacio, setVanKonfirmacio] = useState(false);
  const [konfirmacioErt, setKonfirmacioErt] = useState(() => uresErtekek(KONFIRMACIO_MEZOK));
  const [szuloApaNeve, setSzuloApaNeve] = useState("");
  const [szuloAnyaNeve, setSzuloAnyaNeve] = useState("");

  const [vanKoltozes, setVanKoltozes] = useState(false);
  const [koltozottHonnan, setKoltozottHonnan] = useState("");

  const [vanTisztseg, setVanTisztseg] = useState(false);
  const [tisztseg, setTisztseg] = useState("PRESBITER");

  // Lakcím: ha megadod, a személy rögtön a címhez tartozó családba kerül, a szerepét (apa/anya/gyermek...) a rendszer próbálja felismerni
  const [telepules, setTelepules] = useState(haztartas?.address.telepules ?? alap?.telepules ?? (cimJavaslatok.telepulesek.length === 1 ? cimJavaslatok.telepulesek[0] : ""));
  const [utca, setUtca] = useState(haztartas?.address.utca ?? alap?.utca ?? "");
  const [hazszam, setHazszam] = useState(haztartas?.address.hazszam ?? alap?.hazszam ?? "");
  const [emeletAjto, setEmeletAjto] = useState(haztartas?.address.emeletAjto ?? alap?.emeletAjto ?? "");

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Ha a személy már létrejött, de a címét még nem sikerült rögzíteni (hiba vagy szerep-kérdés), ne hozzuk létre újra
  const [letrehozottId, setLetrehozottId] = useState<string | null>(null);
  const [szerepKerdes, setSzerepKerdes] = useState<{ adat: SzerepKerdesAdat; body: Record<string, unknown> } | null>(null);

  /** A személy elkészült: bezárás, vagy (kérésre) üres űrlap a következő családtagnak. */
  function kesz() {
    if (!kovetkezotKer.current || !onKovetkezo) return onCreated();
    onKovetkezo({ vezeteknev, vallas, gyulekezetId, telepules, utca, hazszam, emeletAjto, felveve: `${vezeteknev} ${keresztnev}` });
  }

  async function cimRogzites(personId: string, body: Record<string, unknown>, szerep?: HaztartasiSzerep) {
    setSaving(true);
    setError(null);
    try {
      const res = await api.post<{ szerepKerdes?: boolean; indok?: string; tagok?: SzerepKerdesAdat["tagok"] }>(`/api/persons/${personId}/cim`, {
        ...body,
        ...(szerep ? { szerep } : {}),
      });
      if (res.szerepKerdes) {
        setSzerepKerdes({ adat: { indok: res.indok ?? "", tagok: res.tagok ?? [] }, body });
        return;
      }
      kesz();
    } catch {
      setError("A személy létrejött, de a lakcímét nem sikerült rögzíteni - a személy adatlapján pótolható.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await zar(mentes);
  }

  // lépésenkénti felvitel: egyszerre csak egy rész látszik, a többi a helyén marad (nem vész el belőle semmi)
  const [lepes, setLepes] = useState(0);
  const lepesRefek = useRef<(HTMLDivElement | null)[]>([]);
  const fokuszKell = useRef(false);
  const utolsoLepes = lepes === LEPESEK.length - 1;
  function lepj(uj: number) {
    // a kötelező mezőket még a továbblépés előtt jelezzük
    const hianyzik = uj > lepes && [...(lepesRefek.current[lepes]?.querySelectorAll("input") ?? [])].find((m) => !m.checkValidity());
    if (hianyzik) return void hianyzik.reportValidity();
    fokuszKell.current = true;
    setLepes(uj);
  }
  useEffect(() => {
    if (!fokuszKell.current) return;
    fokuszKell.current = false;
    const mezo = lepesRefek.current[lepes]?.querySelector<HTMLElement>("input, select, textarea");
    (mezo ?? urlapRef.current?.querySelector<HTMLElement>("[data-tovabb]"))?.focus();
  }, [lepes]);
  const osszegzes = [
    `${vezeteknev} ${keresztnev}`.trim(),
    szuletesiDatum && `született: ${szuletesiDatum.replace(/-/g, ". ")}.`,
    lepes > 1 && [telepules, utca, hazszam].filter(Boolean).join(" "),
  ].filter(Boolean);

  async function mentes() {
    setError(null);
    const teljesCim = telepules.trim() && utca.trim() && hazszam.trim();
    const cimBody = { telepules: telepules.trim(), utca: utca.trim(), hazszam: hazszam.trim(), emeletAjto: emeletAjto.trim() || null, koltozott: false, ...(haztartas ? { householdId: haztartas.id } : {}) };
    if (letrehozottId) {
      if (teljesCim) await cimRogzites(letrehozottId, cimBody);
      return;
    }
    setSaving(true);
    try {
      const created = await api.post<{ id: string }>("/api/persons", {
        vezeteknev,
        keresztnev,
        nem,
        szuletesiDatum: szuletesiDatum || null,
        szuletesiHely: szuletesiHely || null,
        vallas: vallas || null,
        gyulekezetId,
        foglalkozas: foglalkozas.trim() || null,
        telefon: telefon.trim() || null,
        ...(vanKereszteles && keresztelesErt.datuma ? { kereszteles: torzsBol(KERESZTELES_MEZOK, keresztelesErt) } : {}),
        ...(vanKonfirmacio && konfirmacioErt.datuma ? { konfirmacio: torzsBol(KONFIRMACIO_MEZOK, konfirmacioErt) } : {}),
        // a szülők neve egyetlen helyen, a személyen tárolódik; ha már szerepelnek a nyilvántartásban, automatikusan összekapcsoljuk őket
        szuloApaNeve: szuloApaNeve.trim() || null,
        szuloAnyaNeve: szuloAnyaNeve.trim() || null,
        ...(vanKoltozes && koltozottHonnan ? { koltozottHonnan } : {}),
        ...(vanTisztseg ? { tisztseg } : {}),
      });
      setLetrehozottId(created.id);
      if (teljesCim) {
        setSaving(false);
        await cimRogzites(created.id, cimBody);
        return;
      }
      kesz();
    } catch {
      setError("Nem sikerült létrehozni a személyt");
    } finally {
      setSaving(false);
    }
  }

  if (szerepKerdes && letrehozottId) {
    return (
      <div className="card stack">
        <p style={{ margin: 0 }}>
          <strong>{vezeteknev} {keresztnev}</strong> létrejött, a lakcíme: {utca} {hazszam}, {telepules}.
        </p>
        <SzerepKerdes
          nev={`${vezeteknev} ${keresztnev}`}
          nem={nem}
          adat={szerepKerdes.adat}
          foglalt={saving}
          onChoose={(szerep) => cimRogzites(letrehozottId, szerepKerdes.body, szerep)}
          onSkip={kesz}
          skipFelirat="Később, cím nélkül"
        />
        {error && <p style={{ color: "var(--color-danger)", margin: 0 }}>{error}</p>}
      </div>
    );
  }

  return (
    <form
      ref={urlapRef}
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.defaultPrevented) return;
        if (!(e.ctrlKey || e.metaKey)) {
          // Enter a mezőben: következő lépés (az utolsón a szokásos mentés)
          const cel = e.target as HTMLElement;
          if (utolsoLepes || !(cel instanceof HTMLInputElement || cel instanceof HTMLSelectElement)) return;
          e.preventDefault();
          if (!e.repeat) lepj(lepes + 1);
          return;
        }
        e.preventDefault();
        if (e.repeat) return;
        kovetkezotKer.current = !!onKovetkezo;
        e.currentTarget.requestSubmit();
        // érvénytelen űrlapnál ne ragadjon be a kérés
        if (!e.currentTarget.checkValidity()) kovetkezotKer.current = false;
      }}
      // rejtett lépésen lévő hiányos mezőhöz visszaugrunk
      onInvalidCapture={() => setLepes(0)}
      className="card stack"
    >
      <ol className="lepesek">
        {LEPESEK.map((cim, i) => (
          <li key={cim}>
            <button type="button" className={`lepes${i < lepes ? " lepes--kesz" : ""}`} aria-current={i === lepes ? "step" : undefined} onClick={() => lepj(i)}>
              <b>{i + 1}</b>
              <span>{cim}</span>
            </button>
          </li>
        ))}
      </ol>
      {lepes > 0 && osszegzes.length > 0 && <p className="lepes-osszegzes">{osszegzes.join(" · ")}</p>}
      {alap && <p role="status" style={{ margin: 0, color: "var(--color-text-muted)" }}><strong>{alap.felveve}</strong> felvéve. Jöhet a következő családtag.</p>}
      <div ref={(el) => void (lepesRefek.current[0] = el)} hidden={lepes !== 0}>
      <SzerkesztoSzekcio cim="Személyes adatok" leiras="Név, születés, vallás, foglalkozás" szin="kek" ikon={IconUsers}>
      <div className="anyakonyv-mezok">
        <Csoport cim="Név">
          <div className="field">
            <label>Vezetéknév</label>
            <Kombo data-elso={alap ? undefined : true} required value={vezeteknev} onChange={setVezeteknev} javaslatok={javaslatLista([], javaslatok?.vezeteknevek)} />
          </div>
          <div className="field">
            <label>Keresztnév</label>
            <Kombo data-elso={alap ? true : undefined} required value={keresztnev} onChange={keresztnevValt} javaslatok={javaslatLista([], javaslatok?.keresztnevek.map((x) => x.nev))} />
          </div>
          <div className="field">
            <label>Nem</label>
            <select
              value={nem}
              onChange={(e) => {
                nemKezzel.current = true;
                setNem(e.target.value as "FERFI" | "NO");
              }}
            >
              <option value="FERFI">Férfi</option>
              <option value="NO">Nő</option>
            </select>
          </div>
        </Csoport>
        <Csoport cim="Születés">
          <div className="field">
            <label>Születési dátum</label>
            <DateInput value={szuletesiDatum} onChange={(e) => setSzuletesiDatum(e.target.value)} />
          </div>
          <div className="field">
            <label>Születési hely</label>
            <Kombo value={szuletesiHely} onChange={setSzuletesiHely} javaslatok={javaslatLista([], javaslatok?.szuletesiHelyek)} />
          </div>
        </Csoport>
        <Csoport cim="Vallás, foglalkozás, gyülekezet">
          <div className="field">
            <label>Vallás</label>
            <Kombo value={vallas} onChange={setVallas} javaslatok={javaslatLista([], javaslatok?.vallasok)} placeholder="pl. református" />
          </div>
          <div className="field">
            <label>Foglalkozás</label>
            <Kombo value={foglalkozas} onChange={setFoglalkozas} javaslatok={javaslatLista([], javaslatok?.foglalkozasok)} />
          </div>
          <div className="field">
            <label>Telefonszám</label>
            <input type="tel" value={telefon} onChange={(e) => setTelefon(e.target.value)} placeholder="pl. 0740 123 456" />
          </div>
          <div className="field">
            <label>Gyülekezet</label>
            <select value={gyulekezetId} onChange={(e) => setGyulekezetId(e.target.value)} disabled={!!haztartas}>
              {gyulekezetek.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nev}
                </option>
              ))}
            </select>
          </div>
        </Csoport>
      </div>
      </SzerkesztoSzekcio>
      </div>

      <div ref={(el) => void (lepesRefek.current[1] = el)} hidden={lepes !== 1}>
      <SzerkesztoSzekcio cim="Lakcím" leiras="A címhez tartozó családba kerül; cím nélkül később is hozzárendelhető" szin="turkiz" ikon={IconMapPin}>
      <p style={{ color: "var(--color-text-muted)", margin: 0, fontSize: "var(--font-size-sm)" }}>
        A rendszer felismeri, hogy apa, anya vagy gyerek (ha nem tudja, megkérdezi).
      </p>
      {haztartas ? (
        <p style={{ margin: 0 }}>
          Ebbe a háztartásba kerül: <strong>{utca} {hazszam}{emeletAjto ? `, ${emeletAjto}` : ""}, {telepules}</strong>
        </p>
      ) : (
      <div className="row">
        <div className="field" style={{ flex: 1, minWidth: "min(160px, 100%)" }}>
          <label>Település</label>
          <Kombo value={telepules} onChange={setTelepules} javaslatok={javaslatLista([], cimJavaslatok.telepulesek)} />
        </div>
        <div className="field" style={{ flex: 2, minWidth: "min(200px, 100%)" }}>
          <label>Utca</label>
          <Kombo value={utca} onChange={setUtca} javaslatok={javaslatLista([], cimJavaslatok.utcak)} />
        </div>
        <div className="field" style={{ width: 110 }}>
          <label>Házszám</label>
          <input value={hazszam} onChange={(e) => setHazszam(e.target.value)} />
        </div>
        <div className="field" style={{ width: 130 }}>
          <label>Emelet/ajtó</label>
          <input value={emeletAjto} onChange={(e) => setEmeletAjto(e.target.value)} />
        </div>
      </div>
      )}
      </SzerkesztoSzekcio>
      </div>

      <div ref={(el) => void (lepesRefek.current[2] = el)} hidden={lepes !== 2}>
      <SzerkesztoSzekcio cim="Anyakönyvi adatok" leiras="Jelöld be, amit rögzíteni szeretnél" szin="narancs" ikon={IconBook}>
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={vanKereszteles} onChange={(e) => setVanKereszteles(e.target.checked)} />
        Keresztelés rögzítése (keresztelési anyakönyv)
      </label>
      {vanKereszteles && <MezoLista defs={KERESZTELES_MEZOK} ertekek={keresztelesErt} datumKell onChange={setKeresztelesErt} />}

      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={vanKonfirmacio} onChange={(e) => setVanKonfirmacio(e.target.checked)} />
        Konfirmáció rögzítése (konfirmáltak anyakönyve)
      </label>
      {vanKonfirmacio && <MezoLista defs={KONFIRMACIO_MEZOK} ertekek={konfirmacioErt} datumKell onChange={setKonfirmacioErt} />}

      <h3 className="szekcio-alcim">Szülők</h3>
      <div className="row">
        <div className="field" style={{ flex: 1, minWidth: "min(220px, 100%)" }}>
          <label>Apja neve</label>
          <input value={szuloApaNeve} onChange={(e) => setSzuloApaNeve(e.target.value)} />
        </div>
        <div className="field" style={{ flex: 1, minWidth: "min(220px, 100%)" }}>
          <label>Anyja neve</label>
          <input value={szuloAnyaNeve} onChange={(e) => setSzuloAnyaNeve(e.target.value)} />
        </div>
      </div>
      <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
        Ha a szülő már szerepel a nyilvántartásban, a rendszer automatikusan összekapcsolja; ha nem, a neve a személynél marad.
      </span>
      </SzerkesztoSzekcio>
      </div>

      <div ref={(el) => void (lepesRefek.current[3] = el)} hidden={lepes !== 3}>
      <SzerkesztoSzekcio cim="Egyéb" leiras="Beköltözés, tisztség" szin="lila" ikon={IconWallet}>
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={vanKoltozes} onChange={(e) => setVanKoltozes(e.target.checked)} />
        Más gyülekezetből költözött ide
      </label>
      {vanKoltozes && (
        <div className="field">
          <label>Honnan költözött</label>
          <input
            value={koltozottHonnan}
            onChange={(e) => setKoltozottHonnan(e.target.value)}
            placeholder="pl. Kolozsvári Református Egyházközség"
          />
        </div>
      )}

      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={vanTisztseg} onChange={(e) => setVanTisztseg(e.target.checked)} />
        Tisztség hozzárendelése
      </label>
      {vanTisztseg && (
        <div className="field" style={{ maxWidth: 300 }}>
          <label>Tisztség</label>
          <select value={tisztseg} onChange={(e) => setTisztseg(e.target.value)}>
            <option value="PRESBITER">Presbiter</option>
            <option value="POTPRESBITER">Pótpresbiter</option>
            <option value="GONDNOK">Gondnok</option>
            <option value="FOGONDNOK">Főgondnok</option>
            <option value="NOSZOVETSEGI_TAG">Nőszövetségi tag</option>
            <option value="NOSZOVETSEGI_ELNOK">Nőszövetség elnöke</option>
          </select>
        </div>
      )}
      </SzerkesztoSzekcio>
      </div>

      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}
      <div className="szerkeszto-muveletek">
        {!utolsoLepes && (
          <button key="tovabb" data-tovabb className="btn" type="button" onClick={() => lepj(lepes + 1)}>
            Tovább: {LEPESEK[lepes + 1]}
          </button>
        )}
        {lepes > 0 && (
          <button key="vissza" className="btn btn-secondary" type="button" onClick={() => lepj(lepes - 1)}>
            Vissza
          </button>
        )}
        <button key="mentes" className={`btn${utolsoLepes ? "" : " btn-secondary"}`} type="submit" disabled={saving} onClick={() => (kovetkezotKer.current = false)}>
          {saving ? "Mentés..." : letrehozottId ? "Lakcím mentése újra" : "Mentés"}
        </button>
        {onKovetkezo && (
          <button key="kovetkezo" className="btn btn-secondary" type="submit" disabled={saving} onClick={() => (kovetkezotKer.current = true)}>
            Mentés és következő családtag
          </button>
        )}
      </div>
      <BillentyuSugo mentes={utolsoLepes ? "mentés" : "következő lépés"} tovabbi={[["Ctrl+Enter", onKovetkezo ? "mentés és következő családtag" : "mentés"]]} />
    </form>
  );
}
