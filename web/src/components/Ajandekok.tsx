import { useCimAllapot } from "../lib/useCimAllapot";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useNyugta, nyugtaVege } from "../lib/nyugtaValasztas";
import { NyugtaMezo } from "./NyugtaMezo";
import { usePaymentSession, type BefizetesValasz } from "../context/PaymentSessionContext";
import { canEditGyulekezet } from "../lib/types";
import { szemelyNev } from "../lib/nev";
import { type GyulekezetCimAdatok } from "../lib/gyulekezetCim";
import { FEJLEC_CSS, fejlecHtml, useGyulekezetLogo } from "../lib/gyulekezetLogo";
import { SzerkesztoSzekcio } from "./SzerkesztoSzekcio";
import { IconGift, IconUsers, IconHeart } from "./icons";
import { nyomtatDokumentum } from "../lib/nyomtatas";
import { maiNap } from "../lib/datum";

interface Osszesito {
  kijelolt: number;
  igenyelt: number;
  fizetett: number;
  befolyt: number;
}

interface Alkalom extends Osszesito {
  id: string;
  nev: string;
  datum: string;
  onresz: number;
}

interface Gyerek {
  id: string;
  nev: string;
  szuletesiDatum: string | null;
  kor: number | null;
  konfirmalt: boolean;
  konfirmaciosDatum: string | null;
  cim: string;
  utca: string;
  hazszam: string;
  kap: boolean;
  igenyelt: boolean;
  fizetett: boolean;
  fizetettOsszeg: number | null;
}

const ekezetnelkuli = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Egy háztartás azonosítója a listán: a cím (a cím nélkülieket külön kezeljük). */
const csaladKulcs = (g: Gyerek) => g.cim || g.id;
const huDatum = (iso: string) => new Date(iso).toLocaleDateString("hu-HU");

const HTML_ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => HTML_ESC[c]);

interface GyulekezetFejlec extends GyulekezetCimAdatok {
  codFiscal: string | null;
  egyhazmegye?: { nev: string; nevRo?: string | null } | null;
}

/** Háztartás szerinti sorrend: utca ABC, házszám számként, azonos háztartás egymás mellett (név szerint), cím nélküliek a végén. Ugyanaz, mint a szerveren. */
function haztartasSorrend(a: Gyerek, b: Gyerek): number {
  if (!a.utca !== !b.utca) return a.utca ? -1 : 1;
  const u = a.utca.localeCompare(b.utca, "hu");
  if (u !== 0) return u;
  const x = parseInt(a.hazszam, 10);
  const y = parseInt(b.hazszam, 10);
  if (!Number.isNaN(x) && !Number.isNaN(y) && x !== y) return x - y;
  return a.hazszam.localeCompare(b.hazszam, "hu", { numeric: true }) || a.nev.localeCompare(b.nev, "hu");
}

const lej = (n: number) => `${Math.round(n * 100) / 100} lej`;

/** A kijelölt gyerekek nyomtatható listája: igénylés, befizetett összeg, cím szerint rendezve, kézi "Átadva" rovattal. */
function nyomtat(alkalom: Alkalom & { onresz: number }, gyerekek: Gyerek[], gyulekezet: GyulekezetFejlec | null, logoUrl: string | null) {
  const rendezett = [...gyerekek].sort(haztartasSorrend);
  const igenyelt = gyerekek.filter((g) => g.igenyelt).length;
  const fizetett = gyerekek.filter((g) => g.fizetett);
  const befolyt = fizetett.reduce((sum, g) => sum + (g.fizetettOsszeg ?? 0), 0);
  nyomtatDokumentum({
    cim: `Ajándékok – ${alkalom.nev}`,
    oldal: "size: A4; margin: 14mm;",
    css: `
    .lap { font: 12px Arial, sans-serif; color: #111; }
    h1 { font-size: 18px; margin: 0 0 4px; } p { margin: 0 0 10px; color: #444; }
    table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #888; padding: 6px 8px; text-align: left; }
    th { background: #dfe6ee; } tr { page-break-inside: avoid; } .c { text-align: center; white-space: nowrap; } .r { text-align: right; white-space: nowrap; }
    .sum td { background: #f2f5f9; font-weight: bold; }
    ${FEJLEC_CSS}
    `,
    torzs: `
    ${fejlecHtml(gyulekezet, logoUrl)}
    <h1>Ajándékok – ${esc(alkalom.nev)}</h1>
    <p>${huDatum(alkalom.datum)} · önrész: ${lej(alkalom.onresz)} · ${gyerekek.length} gyerek · igényelt: ${igenyelt} · fizetett: ${fizetett.length} · befolyt: ${lej(befolyt)}</p>
    <table><thead><tr><th>#</th><th>Név</th><th>Kor</th><th>Cím</th><th class="c">Igényelt</th><th class="r">Fizetett</th><th class="c">Átadva</th></tr></thead><tbody>${rendezett
      .map(
        (g, i) =>
          `<tr><td>${i + 1}</td><td>${esc(g.nev)}</td><td>${g.kor ?? ""}</td><td>${esc(g.cim)}</td><td class="c">${g.igenyelt ? "✔" : "☐"}</td><td class="r">${g.fizetett ? lej(g.fizetettOsszeg ?? 0) : "–"}</td><td class="c">☐</td></tr>`
      )
      .join("")}<tr class="sum"><td></td><td>Összesen</td><td></td><td></td><td class="c">${igenyelt}</td><td class="r">${lej(befolyt)}</td><td></td></tr></tbody></table>`,
  });
}

type AjandekPatch = { igenyelt?: boolean; fizetett?: boolean; fizetettOsszeg?: number | null };

/**
 * Egy kijelölt gyerek igénylés / fizetés mezői. A pipák azonnal mentődnek. A befizetett összeg automatikusan mentődik (gépelés
 * után rövid szünettel, kilépéskor vagy Enterre), és mentés után szöveggé alakul (nem marad szerkeszthető mező); a "Módosít"
 * gombbal nyitható meg újra. Mentve ✓ jelzés mutatja, hogy az adat bekerült.
 */
function AjandekMezok({ g, szerkeszthet, onPatch }: { g: Gyerek; szerkeszthet: boolean; onPatch: (b: AjandekPatch) => Promise<boolean> }) {
  const eredeti = g.fizetettOsszeg === null ? "" : String(g.fizetettOsszeg);
  const [osszeg, setOsszeg] = useState(eredeti);
  const [szerk, setSzerk] = useState(false);
  const [jelzes, setJelzes] = useState<"" | "mentes" | "mentve" | "hiba">("");
  const ido = useRef<ReturnType<typeof setTimeout> | null>(null);
  const jelzesIdo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aktualis = useRef({ osszeg, eredeti });
  aktualis.current = { osszeg, eredeti };
  useEffect(() => setOsszeg(eredeti), [eredeti]);

  async function ment() {
    if (ido.current) clearTimeout(ido.current);
    ido.current = null;
    const { osszeg: ertek, eredeti: regi } = aktualis.current;
    const n = ertek.trim() === "" ? null : Number(ertek.replace(",", "."));
    if (n !== null && (Number.isNaN(n) || n < 0)) return setJelzes("hiba");
    if (n === (regi === "" ? null : Number(regi))) {
      setJelzes("");
      return setSzerk(false);
    }
    setJelzes("mentes");
    const ok = await onPatch({ fizetettOsszeg: n });
    setJelzes(ok ? "mentve" : "hiba");
    if (ok) {
      setSzerk(false);
      if (jelzesIdo.current) clearTimeout(jelzesIdo.current);
      jelzesIdo.current = setTimeout(() => setJelzes(""), 2000);
    }
  }
  function valtozas(ertek: string) {
    setOsszeg(ertek);
    setJelzes("");
    if (ido.current) clearTimeout(ido.current);
    ido.current = setTimeout(() => void ment(), 900);
  }
  // Kilépéskor (pl. másik alkalomra váltás) a még el nem mentett gépelés se vesszen el.
  useEffect(() => () => {
    if (ido.current) { clearTimeout(ido.current); void ment(); }
    if (jelzesIdo.current) clearTimeout(jelzesIdo.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const szerkesztoNyitva = szerkeszthet && (szerk || g.fizetettOsszeg === null);
  return (
    <div className="row" style={{ gap: 16, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
      <label className="row" style={{ gap: 6, alignItems: "center" }}>
        <input type="checkbox" checked={g.igenyelt} disabled={!szerkeszthet} onChange={(e) => void onPatch({ igenyelt: e.target.checked })} />
        Igényelt
      </label>
      <label className="row" style={{ gap: 6, alignItems: "center" }}>
        <input type="checkbox" checked={g.fizetett} disabled={!szerkeszthet} onChange={(e) => void onPatch({ fizetett: e.target.checked })} />
        Fizetett
      </label>
      {g.fizetett && (
        <span className="row" style={{ gap: 6, alignItems: "center" }}>
          {szerkesztoNyitva ? (
            <>
              <input
                type="text"
                inputMode="decimal"
                style={{ width: 90, ...(jelzes === "hiba" ? { borderColor: "var(--color-danger)" } : {}) }}
                value={osszeg}
                autoFocus={szerk}
                placeholder="összeg"
                onChange={(e) => valtozas(e.target.value)}
                onBlur={() => void ment()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
                  if (e.key === "Escape") { if (ido.current) clearTimeout(ido.current); setOsszeg(eredeti); setJelzes(""); setSzerk(false); }
                }}
              />
              lej
            </>
          ) : (
            <>
              <strong>{g.fizetettOsszeg} lej</strong>
              {szerkeszthet && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSzerk(true)}>
                  Módosít
                </button>
              )}
            </>
          )}
          {jelzes === "mentes" && <span className="ajandek-reszlet">Mentés…</span>}
          {jelzes === "mentve" && <span className="ajandek-reszlet" style={{ color: "var(--color-success)" }}>Mentve ✓</span>}
          {jelzes === "hiba" && <span className="ajandek-reszlet" style={{ color: "var(--color-danger)" }}>Érvénytelen összeg vagy a mentés nem sikerült</span>}
        </span>
      )}
    </div>
  );
}

interface Talalat {
  id: string;
  vezeteknev: string;
  keresztnev: string;
  leanykoriNev?: string | null;
  szuletesiDatum?: string | null;
  cim?: string | null;
}

/**
 * Ajándékok: egy alkalomhoz (pl. Karácsony 2026) tartozó gyerekek listája, amelyben gyerekenként nyilvántartjuk, hogy igényelte-e
 * és fizetett-e (az összeg alapértelmezetten az alkalom önrésze). A lista alapból szerkeszthető és nyomtatható; a "Hozzáadás"
 * szűrő szerint (alapból 15 évnél fiatalabb, még nem konfirmált gyerekek) vagy névkereséssel vesz fel valakit, a "Törlés" levesz.
 */
export function Ajandekok({ gyulekezetId }: { gyulekezetId: string }) {
  const { user } = useAuth();
  const szerkeszthet = canEditGyulekezet(user, gyulekezetId);

  const [alkalmak, setAlkalmak] = useState<Alkalom[] | null>(null);
  const [alkalomId, setAlkalomId] = useCimAllapot("alkalom", "");
  const [urlap, setUrlap] = useState<null | { id: string | null; nev: string; datum: string; onresz: string }>(null);
  const [hiba, setHiba] = useState<string | null>(null);
  const [sorok, setSorok] = useState<Gyerek[] | null>(null);
  // Azok a háztartások (cím szerint), ahol a lista betöltésekor már volt igénylés vagy befizetés: a képernyőn a lista alján állnak.
  // A sorrend betöltéskor számolódik, így szerkesztés közben a sor nem ugrál el; a nyomtatás mindig a teljes, címszerinti sorrendet használja.
  const [keszCimek, setKeszCimek] = useState<Set<string>>(new Set());
  const [fejlec, setFejlec] = useState<GyulekezetFejlec | null>(null);
  const logo = useGyulekezetLogo(gyulekezetId);

  // Hozzáadás
  const [hozzaad, setHozzaad] = useState(false);
  // A kor mindig az "év" előtti év december 31-én számít (sosem az alkalom napjához igazodik); alapértelmezés: az alkalom éve.
  const [ev, setEv] = useState(String(new Date().getFullYear()));
  const [maxEletkor, setMaxEletkor] = useState("15");
  const [konf, setKonf] = useState(false);
  const [jeloltek, setJeloltek] = useState<Gyerek[] | null>(null);
  const [kereses, setKereses] = useState("");
  const [talalatok, setTalalatok] = useState<Talalat[]>([]);
  // Kereső a listán: a már hozzáadott gyerekek közt szűr; aki nincs a listán, azt felkínálja hozzáadásra.
  const [listaKereses, setListaKereses] = useState("");
  const [listaTalalatok, setListaTalalatok] = useState<Talalat[]>([]);

  const alkalom = alkalmak?.find((a) => a.id === alkalomId) ?? null;
  const nyugtaFrissit = () => nyugtaVege(gyulekezetId);
  const { jelez, removeBefizetes } = usePaymentSession();
  const nyugta = useNyugta(gyulekezetId);
  // a testvérek ugyanarra a nyugtára kerülnek, amíg a számot nem írod át
  const elozoCsalad = useRef<{ csalad: string; szam: string } | null>(null);
  const [beirtSzam, setBeirtSzam] = useState(false);

  const alkalmakBetoltese = useCallback(
    (kivalaszt?: string) => {
      if (!gyulekezetId) return;
      api
        .get<Alkalom[]>(`/api/gift-occasions?gyulekezetId=${gyulekezetId}`)
        .then((rows) => {
          setAlkalmak(rows);
          const celpont = kivalaszt ?? new URLSearchParams(window.location.search).get("alkalom") ?? "";
          setAlkalomId(rows.some((r) => r.id === celpont) ? celpont : rows[0]?.id ?? "");
        })
        .catch(() => setHiba("Nem sikerült betölteni az alkalmakat"));
    },
    [gyulekezetId]
  );
  useEffect(() => alkalmakBetoltese(), [alkalmakBetoltese]);

  // Alkalom váltáskor a mérvadó év az alkalom éve lesz, a lista és a hozzáadás-panel újratöltődik.
  useEffect(() => {
    if (alkalom) setEv(alkalom.datum.slice(0, 4));
    setHozzaad(false);
    setKereses("");
    setListaKereses("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alkalomId]);

  // A nyomtatott lista fejléce a gyülekezet adatait (név, cím, elérhetőség, adószám) tartalmazza.
  useEffect(() => {
    if (!gyulekezetId) return;
    api
      .get<GyulekezetFejlec>(`/api/gyulekezetek/${gyulekezetId}`)
      .then(setFejlec)
      .catch(() => setFejlec(null));
  }, [gyulekezetId]);

  const sorokBetoltese = useCallback(() => {
    if (!alkalomId) return setSorok(null);
    api
      .get<{ gyerekek: Gyerek[] }>(`/api/gift-occasions/${alkalomId}/recipients`)
      .then((r) => {
        setSorok(r.gyerekek);
        setKeszCimek(new Set(r.gyerekek.filter((g) => g.igenyelt || g.fizetett).map(csaladKulcs)));
      })
      .catch(() => setHiba("Nem sikerült betölteni a listát"));
  }, [alkalomId]);
  useEffect(sorokBetoltese, [sorokBetoltese]);

  // Hozzáadás-panel: a szűrőnek megfelelő, még nem hozzáadott gyerekek.
  useEffect(() => {
    if (!hozzaad || !gyulekezetId || !alkalom || !/^\d{4}$/.test(ev)) return;
    const p = new URLSearchParams({ gyulekezetId, ev, datum: alkalom.datum, maxEletkor: maxEletkor || "15", konfirmaltIs: String(konf), occasionId: alkalom.id });
    const h = setTimeout(() => {
      api
        .get<{ gyerekek: Gyerek[] }>(`/api/gift-children?${p.toString()}`)
        .then((r) => setJeloltek(r.gyerekek.filter((g) => !g.kap)))
        .catch(() => setHiba("Nem sikerült betölteni a gyerekeket"));
    }, 200);
    return () => clearTimeout(h);
  }, [hozzaad, gyulekezetId, alkalom?.id, alkalom?.datum, alkalom?.kijelolt, ev, maxEletkor, konf]);

  // Névkeresés: bárki hozzáadható (nem csak a szűrőnek megfelelők).
  useEffect(() => {
    if (!hozzaad || !kereses.trim()) return setTalalatok([]);
    const h = setTimeout(() => {
      api
        .get<Talalat[]>(`/api/persons?q=${encodeURIComponent(kereses)}&elhunyt=false&gyulekezetId=${gyulekezetId}`)
        .then((rows) => setTalalatok(rows.slice(0, 8)))
        .catch(() => setTalalatok([]));
    }, 250);
    return () => clearTimeout(h);
  }, [kereses, hozzaad, gyulekezetId]);

  // A listakereső javaslatai: a gyülekezet élő tagjai közt név szerint keres (a már a listán lévők kimaradnak).
  useEffect(() => {
    if (listaKereses.trim().length < 2 || !gyulekezetId) return setListaTalalatok([]);
    const h = setTimeout(() => {
      api
        .get<Talalat[]>(`/api/persons?q=${encodeURIComponent(listaKereses)}&elhunyt=false&gyulekezetId=${gyulekezetId}`)
        .then((rows) => setListaTalalatok(rows))
        .catch(() => setListaTalalatok([]));
    }, 250);
    return () => clearTimeout(h);
  }, [listaKereses, gyulekezetId]);

  const bennevan = new Set((sorok ?? []).map((g) => g.id));
  const keresSzavak = ekezetnelkuli(listaKereses).split(/\s+/).filter(Boolean);
  const szurtSorok = sorok && keresSzavak.length ? sorok.filter((g) => keresSzavak.every((w) => ekezetnelkuli(`${g.nev} ${g.cim}`).includes(w))) : sorok;
  // A már igényelt / fizetett háztartások a végére kerülnek (a sorrend egyébként marad: utca ABC, házszám).
  const lathatoSorok = szurtSorok ? [...szurtSorok].sort((a, b) => Number(keszCimek.has(csaladKulcs(a))) - Number(keszCimek.has(csaladKulcs(b)))) : szurtSorok;
  const felajanlott = listaKereses.trim().length >= 2 ? listaTalalatok.filter((t) => !bennevan.has(t.id)).slice(0, 6) : [];

  function osszesitoFrissit(r: Osszesito) {
    setAlkalmak((cur) => cur?.map((a) => (a.id === alkalomId ? { ...a, ...r } : a)) ?? cur);
  }

  async function kijeloles(ids: string[], kap: boolean) {
    if (!alkalomId || ids.length === 0) return;
    try {
      const r = await api.put<Osszesito>(`/api/gift-occasions/${alkalomId}/recipients`, { personIds: ids, kap });
      osszesitoFrissit(r);
      sorokBetoltese();
      setHiba(null);
    } catch {
      setHiba(kap ? "A hozzáadás nem sikerült" : "A törlés nem sikerült");
    }
  }

  function torles(g: Gyerek) {
    if (!window.confirm(`Biztosan törli a listáról: ${g.nev}?`)) return;
    void kijeloles([g.id], false);
  }

  async function allapotMentes(personId: string, body: AjandekPatch): Promise<boolean> {
    try {
      const gyerek = sorok?.find((g) => g.id === personId);
      const csalad = gyerek ? csaladKulcs(gyerek) : personId;
      const elozo = elozoCsalad.current;
      const keres = nyugta.keres();
      if (keres.nyugtaszam !== undefined && !beirtSzam && elozo?.csalad === csalad) keres.nyugtaszam = elozo.szam;
      if (nyugta.hiba) {
        setHiba(nyugta.hiba);
        return false;
      }
      const r = await api.patch<{ allapot: { igenyelt: boolean; fizetett: boolean; fizetettOsszeg: number | null }; osszesito: Osszesito } & BefizetesValasz>(`/api/gift-occasions/${alkalomId}/recipients/${personId}`, { ...body, ...keres });
      setSorok((cur) => cur?.map((g) => (g.id === personId ? { ...g, ...r.allapot } : g)) ?? cur);
      // A befizetett ajándék-önrész az alsó sávon is megjelenik (kivételkor onnan is eltűnik)
      const fizetett = r.allapot.fizetett && (r.allapot.fizetettOsszeg ?? 0) > 0;
      if (fizetett) {
        if (r.nyugta?.szam) elozoCsalad.current = { csalad, szam: r.nyugta.szam };
        jelez(r, { personId, nev: gyerek?.nev ?? "", mi: `ajándék${alkalom ? `: ${alkalom.nev}` : ""}`, osszeg: Number(r.allapot.fizetettOsszeg) });
        setBeirtSzam(false);
        nyugta.ujra();
        if (r.nyugta?.szam && keres.nyugtaszam) nyugtaFrissit();
      } else if (r.hivatkozas) {
        removeBefizetes(r.hivatkozas.id);
      }
      osszesitoFrissit(r.osszesito);
      setHiba(null);
      return true;
    } catch {
      setHiba("A mentés nem sikerült");
      return false;
    }
  }

  async function urlapMentes() {
    const onresz = Number(urlap?.onresz.replace(",", "."));
    if (!urlap || !urlap.nev.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(urlap.datum) || Number.isNaN(onresz) || onresz < 0) return;
    try {
      if (urlap.id) {
        await api.put(`/api/gift-occasions/${urlap.id}`, { nev: urlap.nev.trim(), datum: urlap.datum, onresz });
        alkalmakBetoltese(urlap.id);
      } else {
        const uj = await api.post<Alkalom>("/api/gift-occasions", { gyulekezetId, nev: urlap.nev.trim(), datum: urlap.datum, onresz });
        alkalmakBetoltese(uj.id);
      }
      setUrlap(null);
    } catch {
      setHiba("Az alkalom mentése nem sikerült");
    }
  }

  async function alkalomTorles() {
    if (!alkalom) return;
    if (!window.confirm(`Biztosan törli a(z) „${alkalom.nev}” alkalmat és a ${alkalom.kijelolt} gyereket a listáról?`)) return;
    try {
      await api.delete(`/api/gift-occasions/${alkalom.id}`);
      setSorok(null);
      alkalmakBetoltese("");
    } catch {
      setHiba("A törlés nem sikerült");
    }
  }

  if (!gyulekezetId) return <p style={{ color: "var(--color-text-muted)" }}>Válasszon gyülekezetet.</p>;

  return (
    <div className="stack" style={{ gap: "var(--space-3)" }}>
      <SzerkesztoSzekcio cim="Alkalom" leiras="Az ajándékozási alkalom adatai: név, dátum, önrész" szin="kek" ikon={IconGift}>
        <div className="row" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
          <div className="field" style={{ minWidth: 220 }}>
            <label>Alkalom</label>
            <select value={alkalomId} onChange={(e) => setAlkalomId(e.target.value)} disabled={!alkalmak || alkalmak.length === 0}>
              {alkalmak?.length === 0 && <option value="">Még nincs alkalom</option>}
              {alkalmak?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nev} · {huDatum(a.datum)} ({a.kijelolt} gyerek)
                </option>
              ))}
            </select>
          </div>
          {szerkeszthet && (
            <>
              <div className="field">
                <label style={{ visibility: "hidden" }}>_</label>
                <button className="btn btn-sm" onClick={() => setUrlap({ id: null, nev: "", datum: maiNap(), onresz: "" })}>
                  + Új alkalom
                </button>
              </div>
              {alkalom && (
                <>
                  <div className="field">
                    <label style={{ visibility: "hidden" }}>_</label>
                    <button className="btn btn-secondary btn-sm" onClick={() => setUrlap({ id: alkalom.id, nev: alkalom.nev, datum: alkalom.datum, onresz: String(alkalom.onresz) })}>
                      Szerkesztés
                    </button>
                  </div>
                  <div className="field">
                    <label style={{ visibility: "hidden" }}>_</label>
                    <button className="btn btn-secondary btn-sm" onClick={alkalomTorles}>
                      Alkalom törlése
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {urlap && (
          <div className="ajandek-sor">
            <strong>{urlap.id ? "Alkalom szerkesztése" : "Új alkalom"}</strong>
            <div className="row" style={{ alignItems: "flex-end", flexWrap: "wrap", marginTop: 8 }}>
              <div className="field" style={{ minWidth: 220 }}>
                <label>Alkalom neve</label>
                <input value={urlap.nev} placeholder="pl. Karácsony 2026" onChange={(e) => setUrlap({ ...urlap, nev: e.target.value })} autoFocus />
              </div>
              <div className="field">
                <label>Dátum</label>
                <input type="date" value={urlap.datum} onChange={(e) => setUrlap({ ...urlap, datum: e.target.value })} />
              </div>
              <div className="field" style={{ width: 150 }}>
                <label>Önrész (lej / gyerek)</label>
                <input type="text" inputMode="decimal" placeholder="pl. 50" value={urlap.onresz} onChange={(e) => setUrlap({ ...urlap, onresz: e.target.value })} />
              </div>
              <div className="field">
                <label style={{ visibility: "hidden" }}>_</label>
                <button className="btn btn-sm" onClick={urlapMentes} disabled={!urlap.nev.trim() || urlap.onresz.trim() === "" || Number.isNaN(Number(urlap.onresz.replace(",", ".")))}>
                  Mentés
                </button>
              </div>
              <div className="field">
                <label style={{ visibility: "hidden" }}>_</label>
                <button className="btn btn-secondary btn-sm" onClick={() => setUrlap(null)}>
                  Mégse
                </button>
              </div>
            </div>
          </div>
        )}

        {alkalmak && alkalmak.length === 0 && !urlap && (
          <p style={{ color: "var(--color-text-muted)", margin: 0 }}>Hozzon létre egy alkalmat (pl. „Karácsony 2026”), majd adja hozzá a gyerekeket.</p>
        )}

        {alkalom && (
          <div className="ajandek-osszesito">
            <span><b>{alkalom.onresz} lej</b> önrész</span>
            <span><b>{alkalom.kijelolt}</b> gyerek</span>
            <span><b>{alkalom.igenyelt}</b> igényelt</span>
            <span><b>{alkalom.fizetett}</b> fizetett</span>
            <span><b>{alkalom.befolyt} lej</b> befolyt</span>
          </div>
        )}
      </SzerkesztoSzekcio>

      {alkalom && hozzaad && szerkeszthet && (
        <SzerkesztoSzekcio cim="Hozzáadás" leiras="Gyerekek felvétele a listára szűrő szerint vagy névvel" szin="zold" ikon={IconHeart}>
          <div className="row" style={{ alignItems: "flex-end", flexWrap: "wrap" }}>
            <div className="field" style={{ width: 150 }}>
              <label>Mérvadó év</label>
              <input type="number" min={1900} max={3000} value={ev} onChange={(e) => setEv(e.target.value)} />
            </div>
            <div className="field" style={{ width: 150 }}>
              <label>Életkor: kevesebb mint (év)</label>
              <input type="number" min={1} max={120} value={maxEletkor} onChange={(e) => setMaxEletkor(e.target.value)} />
            </div>
            <label className="row" style={{ gap: 8, alignItems: "center", paddingBottom: 10 }}>
              <input type="checkbox" checked={konf} onChange={(e) => setKonf(e.target.checked)} />
              Konfirmáltak is
            </label>
            <div className="field">
              <label style={{ visibility: "hidden" }}>_</label>
              <button className="btn btn-sm" disabled={!jeloltek || jeloltek.length === 0} onClick={() => jeloltek && void kijeloles(jeloltek.map((g) => g.id), true)}>
                Mind hozzáadása ({jeloltek?.length ?? 0})
              </button>
            </div>
          </div>
          <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
            Alapból a 15 évnél fiatalabb, még nem konfirmált gyerekek jelennek meg. Az életkor mindig a mérvadó évet megelőző év december 31-én számít ({Number(ev) - 1}. 12. 31.),
            nem az alkalom napján; a konfirmáltság az alkalom napján ({huDatum(alkalom.datum)}) érvényes állapot. A születési dátum nélküli személyek itt nem jelennek meg.
          </span>

          <h3 className="szekcio-alcim">Szűrőnek megfelelő gyerekek</h3>
          {jeloltek && jeloltek.length === 0 && <p style={{ color: "var(--color-text-muted)", margin: 0 }}>A szűrőnek megfelelő gyerek már mind a listán van.</p>}
          {jeloltek?.map((g) => (
            <div key={g.id} className="ajandek-sor row" style={{ justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <strong>{g.nev}</strong>
                <div className="ajandek-reszlet">
                  {g.kor !== null ? `${g.kor} éves` : ""}
                  {g.cim ? ` · ${g.cim}` : ""}
                  {g.konfirmalt ? " · konfirmált" : ""}
                </div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => void kijeloles([g.id], true)}>
                Hozzáadás
              </button>
            </div>
          ))}

          <h3 className="szekcio-alcim">Bárki hozzáadása névvel</h3>
          <div className="field">
            <input value={kereses} placeholder="Kezdje el beírni a nevet…" onChange={(e) => setKereses(e.target.value)} />
          </div>
          {talalatok.map((t) => (
            <div key={t.id} className="ajandek-sor row" style={{ justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <strong>{szemelyNev(t)}</strong>
                <div className="ajandek-reszlet">
                  {t.szuletesiDatum ? `${Number(ev) - 1 - Number(t.szuletesiDatum.slice(0, 4))} éves` : "nincs szül. dátum"}
                  {t.cim ? ` · ${t.cim}` : ""}
                </div>
              </div>
              {bennevan.has(t.id) ? (
                <span className="ajandek-reszlet">már a listán van</span>
              ) : (
                <button className="btn btn-secondary btn-sm" onClick={() => void kijeloles([t.id], true)}>
                  Hozzáadás
                </button>
              )}
            </div>
          ))}
        </SzerkesztoSzekcio>
      )}

      {alkalom && (
        <SzerkesztoSzekcio cim={`Gyerekek az alkalmon (${sorok?.length ?? alkalom.kijelolt})`} leiras="Igénylés és befizetés gyerekenként" szin="narancs" ikon={IconUsers}>
          <div className="row" style={{ flexWrap: "wrap" }}>
            {szerkeszthet && (
              <button className={hozzaad ? "btn btn-sm" : "btn btn-secondary btn-sm"} onClick={() => setHozzaad((v) => !v)}>
                {hozzaad ? "Hozzáadás bezárása" : "+ Hozzáadás"}
              </button>
            )}
            <button className="btn btn-sm ajandek-nyomtat" disabled={!sorok || sorok.length === 0} onClick={() => sorok && nyomtat(alkalom, sorok, fejlec, logo.url)}>
              🖨 Nyomtatás
            </button>
          </div>

          {hiba && <p style={{ color: "var(--color-danger)", fontWeight: 600, margin: 0 }}>{hiba}</p>}

          <div className="row" style={{ alignItems: "center", gap: 8 }}>
            <input
              type="search"
              style={{ flex: 1, minWidth: 220 }}
              value={listaKereses}
              placeholder="Gyerek keresése névvel vagy címmel…"
              onChange={(e) => setListaKereses(e.target.value)}
            />
            {listaKereses && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setListaKereses("")}>
                Törlés
              </button>
            )}
          </div>
          {listaKereses.trim() && lathatoSorok && (
            <span className="ajandek-reszlet">
              {lathatoSorok.length > 0 ? `${lathatoSorok.length} találat a listán` : "Nincs ilyen gyerek a listán."}
            </span>
          )}
          {szerkeszthet && !!sorok?.length && (
            <div className="row" style={{ alignItems: "center", gap: 10 }}>
              <NyugtaMezo
                nyugta={{
                  ...nyugta,
                  setSzam: (v: string | null) => {
                    setBeirtSzam(v !== null);
                    nyugta.setSzam(v);
                  },
                }}
              />
              <small style={{ color: "var(--color-text-muted)" }}>A testvérek egy nyugtára kerülnek.</small>
            </div>
          )}
          {sorok && sorok.length === 0 && <p style={{ color: "var(--color-text-muted)", margin: 0 }}>Még nincs gyerek a listán. A „+ Hozzáadás” gombbal vehet fel valakit.</p>}

          {lathatoSorok?.map((g, i) => (
            <div key={g.id} className="ajandek-csoport">
              {i > 0 && keszCimek.has(csaladKulcs(g)) && !keszCimek.has(csaladKulcs(lathatoSorok[i - 1])) && (
                <h3 className="szekcio-alcim">Már igényelt vagy fizetett háztartások</h3>
              )}
              {(i === 0 || lathatoSorok[i - 1].cim !== g.cim) && <div className="ajandek-cim">{g.cim || "Cím nélkül"}</div>}
            <div className="ajandek-sor">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <Link to={`/szemelyek/${g.id}`} style={{ fontWeight: 700 }}>
                    {g.nev}
                  </Link>
                  <div className="ajandek-reszlet">
                    {g.kor !== null ? `${g.kor} éves` : ""}
                    {g.konfirmalt ? `${g.kor !== null ? " · " : ""}konfirmált` : ""}
                  </div>
                </div>
                {szerkeszthet && (
                  <button className="btn btn-secondary btn-sm" onClick={() => torles(g)}>
                    Törlés
                  </button>
                )}
              </div>
              <AjandekMezok g={g} szerkeszthet={szerkeszthet} onPatch={(b) => allapotMentes(g.id, b)} />
            </div>
            </div>
          ))}
          {listaKereses.trim().length >= 2 && szerkeszthet && felajanlott.length > 0 && (
            <div className="stack" style={{ gap: 6 }}>
              <h3 className="szekcio-alcim">Nincs a listán, hozzáadja?</h3>
              {felajanlott.map((t) => (
                <div key={t.id} className="ajandek-sor row" style={{ justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <strong>{szemelyNev(t)}</strong>
                    <div className="ajandek-reszlet">
                      {t.szuletesiDatum ? `${Number(ev) - 1 - Number(t.szuletesiDatum.slice(0, 4))} éves` : "nincs szül. dátum"}
                      {t.cim ? ` · ${t.cim}` : ""}
                    </div>
                  </div>
                  <button className="btn btn-sm" onClick={() => void kijeloles([t.id], true)}>
                    Hozzáadom a listához
                  </button>
                </div>
              ))}
            </div>
          )}
        </SzerkesztoSzekcio>
      )}
    </div>
  );
}
