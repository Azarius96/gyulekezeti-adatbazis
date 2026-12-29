/**
 * A munkanapló lelkészi statisztikája (a kötelező, Excel szerinti táblázatokon felül): igehelyek, énekek, jelenlét,
 * látogatások egy tetszőleges időszakra. Tiszta számítás.
 *
 * Az igéknél és az énekeknél a számolás egysége a NAP: ha ugyanaz az ige / ének egy napon két alkalommal (pl. a
 * leány- és az anyagyülekezetben) hangzik el, az egyszer számít; a részletekben minden alkalom látszik.
 */
import { KONYVEK, enekNev, enekSzamok, igehelyek, egyszerusit, type Igehely } from "./munkanaploHivatkozas.js";
import { kerekit } from "./munkanaploCalc.js";

export interface ElemzesSzolgalat {
  datum: string; // ÉÉÉÉ-HH-NN
  jelleg: string;
  alapige: string | null;
  olvasas: string | null;
  enekek: (string | null)[];
  ferfi: number | null;
  no: number | null;
  resztvevok?: number | null;
  szolgalt: string | null;
}
export interface ElemzesKatekezis { datum: string; jelleg: string; reszt: number | null }
export interface ElemzesLatogatas { datum: string; jelleg: string; csalad: string; szemelyId: string | null }

export interface Alkalom { datum: string; jelleg: string; szoveg?: string }
export type IgeMezo = "alapige" | "olvasas";

export interface KonyvSor {
  rov: string;
  nev: string;
  szovetseg: "O" | "U";
  /** mezőnként: hány napon szerepelt az időszakban, mikor utoljára (az időszak végéig, a korábbiakat is nézve) */
  alapige: { alkalmak: Alkalom[]; napok: number; utolso: string | null };
  olvasas: { alkalmak: Alkalom[]; napok: number; utolso: string | null };
}
export interface Ismetles { mezo: IgeMezo; cim: string; napok: number; legkisebbKoz: number; alkalmak: Alkalom[] }
export interface NemErtett { datum: string; jelleg: string; mezo: string; szoveg: string; ok: string }
export interface EnekSor { szam: number; nev: string; napok: number; utolso: string; alkalmak: Alkalom[] }
export interface RegiEnek { szam: number; nev: string; utolso: string; napja: number; osszes: number; alkalmak: Alkalom[] }

/** ennyi napja nem énekelt ének számít „régen éneklettnek” */
export const REGEN_NAP = 90;
/** az ismétlésekből kimarad: a betegúrvacsora természeténél fogva a vasárnapi igét viszi a házhoz */
const NEM_ISMETLES = ["Betegúrvacsora"];

const napKoz = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const egyEvvel = (d: string) => {
  const ev = Number(d.slice(0, 4)) - 1;
  return `${ev}-${d.slice(5) === "02-29" ? "02-28" : d.slice(5)}`;
};
const letszam = (s: ElemzesSzolgalat) => (s.ferfi === null && s.no === null ? (s.resztvevok ?? 0) : (s.ferfi ?? 0) + (s.no ?? 0));
const napok = (l: Alkalom[]) => new Set(l.map((a) => a.datum)).size;
const ujabbElol = (l: Alkalom[]) => [...l].sort((a, b) => b.datum.localeCompare(a.datum));

/* -------------------------------------------------------------------------------------------- igehelyek */

interface Hivatkozas extends Alkalom { hely: Igehely }

const atfed = (a: Igehely, b: Igehely) =>
  a.konyv === b.konyv && a.szakaszok.some((x) => b.szakaszok.some((y) => x.fejezet === y.fejezet && x.tol <= y.ig && y.tol <= x.ig));

/** Az egymást átfedő igeszakaszokból egy csoport (pl. „Mt 22,8-10” és „Mt 22,1-14”). */
function ismetlesek(mezo: IgeMezo, hivatkozasok: Hivatkozas[]): Ismetles[] {
  let csoportok: Hivatkozas[][] = [];
  for (const h of hivatkozasok) {
    if (!h.hely.szakaszok.length || NEM_ISMETLES.includes(h.jelleg)) continue;
    const erinti = csoportok.filter((cs) => cs.some((x) => atfed(x.hely, h.hely)));
    csoportok = [...csoportok.filter((cs) => !erinti.includes(cs)), [...erinti.flat(), h]];
  }
  return csoportok.flatMap((cs) => {
    const datumok = [...new Set(cs.map((h) => h.datum))].sort();
    if (datumok.length < 2) return [];
    const cimek = new Map<string, number>();
    for (const h of cs) cimek.set(h.hely.cim, (cimek.get(h.hely.cim) ?? 0) + 1);
    // ha minden alkalommal ugyanaz a hely állt, az a cím; különben a leggyakoribb + „és átfedői”
    const [fo] = [...cimek].sort((a, b) => b[1] - a[1])[0];
    const cim = cimek.size === 1 ? fo : `${fo} (és átfedő szakaszok)`;
    const legkisebbKoz = Math.min(...datumok.slice(1).map((d, i) => napKoz(datumok[i], d)));
    return [{ mezo, cim, napok: datumok.length, legkisebbKoz, alkalmak: ujabbElol(cs.map((h) => ({ datum: h.datum, jelleg: h.jelleg, szoveg: h.hely.cim }))) }];
  });
}

/* -------------------------------------------------------------------------------------------- összeállítás */

export function elemez(
  adat: { szolgalatok: ElemzesSzolgalat[]; katekezisek: ElemzesKatekezis[]; latogatasok: ElemzesLatogatas[] },
  { tol, ig, ma }: { tol: string; ig: string; ma: string },
) {
  /** az időszak vége, de legfeljebb a mai nap: ehhez mérjük, mi volt „régen” */
  const referencia = ig < ma ? ig : ma;
  const idoszakban = (d: string) => d >= tol && d <= ig;
  const osszes = adat.szolgalatok.filter((s) => s.datum <= ig);
  const sz = osszes.filter((s) => idoszakban(s.datum));

  // --- igehelyek
  const konyvek = new Map<string, KonyvSor>(
    KONYVEK.map((k) => [k.rov, { rov: k.rov, nev: k.nev, szovetseg: k.szovetseg, alapige: { alkalmak: [], napok: 0, utolso: null }, olvasas: { alkalmak: [], napok: 0, utolso: null } }]),
  );
  const hivatkozasok: Record<IgeMezo, Hivatkozas[]> = { alapige: [], olvasas: [] };
  const nemErtettIge: NemErtett[] = [];
  const kitoltott = { alapige: 0, olvasas: 0 };
  for (const s of [...osszes].sort((a, b) => a.datum.localeCompare(b.datum))) {
    for (const [mezo, szoveg] of [["alapige", s.alapige], ["olvasas", s.olvasas]] as const) {
      const e = igehelyek(szoveg);
      const benne = idoszakban(s.datum);
      if (benne && szoveg?.trim()) kitoltott[mezo]++;
      if (benne && e.hiba) nemErtettIge.push({ datum: s.datum, jelleg: s.jelleg, mezo: mezo === "alapige" ? "Alapige" : "Bibliaolvasás", szoveg: szoveg!.trim(), ok: e.hiba });
      for (const hely of e.helyek) {
        const sor = konyvek.get(hely.konyv.rov)![mezo];
        sor.utolso = s.datum;
        if (!benne) continue;
        sor.alkalmak.push({ datum: s.datum, jelleg: s.jelleg, szoveg: hely.cim });
        hivatkozasok[mezo].push({ datum: s.datum, jelleg: s.jelleg, hely });
      }
    }
  }
  for (const k of konyvek.values()) {
    for (const m of [k.alapige, k.olvasas]) {
      m.napok = napok(m.alkalmak);
      m.alkalmak = ujabbElol(m.alkalmak);
    }
  }
  const ismetlodo = (["alapige", "olvasas"] as const)
    .flatMap((m) => ismetlesek(m, hivatkozasok[m]))
    .sort((a, b) => b.napok - a.napok || b.alkalmak[0].datum.localeCompare(a.alkalmak[0].datum));

  // --- énekek
  const enekMind = new Map<number, Alkalom[]>();
  const nemErtettEnek: NemErtett[] = [];
  let enekesAlkalom = 0;
  for (const s of osszes) {
    const itt = new Set<number>();
    s.enekek.forEach((szoveg, i) => {
      const e = enekSzamok(szoveg);
      e.szamok.forEach((n) => itt.add(n));
      if (e.hiba && idoszakban(s.datum)) nemErtettEnek.push({ datum: s.datum, jelleg: s.jelleg, mezo: `${i + 1}. ének`, szoveg: szoveg!.trim(), ok: e.hiba });
    });
    if (itt.size && idoszakban(s.datum)) enekesAlkalom++;
    for (const n of itt) {
      let l = enekMind.get(n);
      if (!l) enekMind.set(n, (l = []));
      l.push({ datum: s.datum, jelleg: s.jelleg });
    }
  }
  const enekek: EnekSor[] = [];
  const regen: RegiEnek[] = [];
  for (const [szam, mind] of enekMind) {
    const utolso = mind.reduce((a, b) => (b.datum > a ? b.datum : a), "");
    const itt = mind.filter((a) => idoszakban(a.datum));
    if (itt.length) enekek.push({ szam, nev: enekNev(szam), napok: napok(itt), utolso: ujabbElol(itt)[0].datum, alkalmak: ujabbElol(itt) });
    const napja = napKoz(utolso, referencia);
    if (napja > REGEN_NAP) regen.push({ szam, nev: enekNev(szam), utolso, napja, osszes: napok(mind), alkalmak: ujabbElol(mind) });
  }
  enekek.sort((a, b) => b.napok - a.napok || a.szam - b.szam);
  regen.sort((a, b) => b.napja - a.napja || b.osszes - a.osszes || a.szam - b.szam);
  const elsoEnek = [...enekMind.values()].flat().reduce<string | null>((a, b) => (a === null || b.datum < a ? b.datum : a), null);

  // --- jelenlét
  const vasarnapi = (lista: ElemzesSzolgalat[]) => lista.filter((s) => s.jelleg === "Vasárnapi i.t." && letszam(s) > 0);
  const atlag = (lista: ElemzesSzolgalat[]) => (lista.length ? kerekit(lista.reduce((n, s) => n + letszam(s), 0) / lista.length, 1) : null);
  const vas = vasarnapi(sz);
  // előző év azonos időszaka, csak legfeljebb egyéves időszaknál értelmes
  const rovid = napKoz(tol, ig) <= 366;
  const elozo = rovid ? vasarnapi(osszes.filter((s) => s.datum >= egyEvvel(tol) && s.datum <= egyEvvel(referencia))) : [];
  const honapok = [...new Set(vas.map((s) => s.datum.slice(0, 7)))].sort();
  const havi = honapok.map((honap) => {
    const l = vas.filter((s) => s.datum.startsWith(honap));
    return { honap, alkalom: l.length, atlag: atlag(l)! };
  });
  const urvNapok = new Map<string, { datum: string; ferfi: number; no: number; osszes: number }>();
  let betegAlkalom = 0;
  let betegResztvevo = 0;
  for (const s of sz) {
    if (s.jelleg === "Betegúrvacsora") {
      betegAlkalom++;
      betegResztvevo += letszam(s);
    }
    if (s.jelleg !== "Úrvacsora templomban") continue;
    const u = urvNapok.get(s.datum) ?? { datum: s.datum, ferfi: 0, no: 0, osszes: 0 };
    u.ferfi += s.ferfi ?? 0;
    u.no += s.no ?? 0;
    u.osszes += letszam(s);
    urvNapok.set(s.datum, u);
  }
  const szolgalt = new Map<string, number>();
  for (const s of sz) {
    const nev = s.szolgalt?.trim();
    if (nev) szolgalt.set(nev, (szolgalt.get(nev) ?? 0) + 1);
  }
  const kat = adat.katekezisek.filter((k) => idoszakban(k.datum));
  const katekezis = [...new Set(kat.map((k) => k.jelleg))].sort((a, b) => a.localeCompare(b, "hu")).map((jelleg) => {
    const l = kat.filter((k) => k.jelleg === jelleg);
    const letszamos = l.filter((k) => k.reszt !== null);
    return { jelleg, alkalom: l.length, atlag: letszamos.length ? kerekit(letszamos.reduce((n, k) => n + k.reszt!, 0) / letszamos.length, 1) : null };
  });

  // --- látogatás
  const lat = adat.latogatasok.filter((l) => l.datum <= ig);
  const csaladok = new Map<string, { nev: string; alkalmak: Alkalom[] }>();
  for (const l of [...lat].sort((a, b) => a.datum.localeCompare(b.datum))) {
    const kulcs = l.szemelyId ?? egyszerusit(l.csalad);
    const c = csaladok.get(kulcs) ?? { nev: l.csalad, alkalmak: [] };
    c.nev = l.csalad;
    c.alkalmak.push({ datum: l.datum, jelleg: l.jelleg === "BL" ? "beteglátogatás" : "családlátogatás" });
    csaladok.set(kulcs, c);
  }
  const csaladSorok = [...csaladok.values()].map((c) => {
    const itt = c.alkalmak.filter((a) => idoszakban(a.datum));
    const utolso = c.alkalmak[c.alkalmak.length - 1].datum;
    return { nev: c.nev, db: itt.length, utolso, napja: napKoz(utolso, referencia), alkalmak: ujabbElol(itt) };
  });
  const latIdoszak = lat.filter((l) => idoszakban(l.datum));

  return {
    tol,
    ig,
    referencia,
    alkalmak: sz.length,
    ige: { kitoltott, konyvek: [...konyvek.values()], ismetlodo, nemErtett: ujabbElol(nemErtettIge) as NemErtett[] },
    enek: { alkalom: enekesAlkalom, lista: enekek, regen, regenNap: REGEN_NAP, elsoAdat: elsoEnek, nemErtett: ujabbElol(nemErtettEnek) as NemErtett[] },
    jelenlet: {
      vasarnap: { atlag: atlag(vas), alkalom: vas.length },
      elozoEv: elozo.length ? { atlag: atlag(elozo)!, alkalom: elozo.length } : null,
      havi,
      urvacsora: [...urvNapok.values()].sort((a, b) => b.datum.localeCompare(a.datum)),
      betegUrvacsora: { alkalom: betegAlkalom, resztvevo: betegResztvevo },
      szolgalt: [...szolgalt].map(([nev, db]) => ({ nev, db })).sort((a, b) => b.db - a.db),
      katekezis,
    },
    latogatas: {
      csl: latIdoszak.filter((l) => l.jelleg === "CsL").length,
      bl: latIdoszak.filter((l) => l.jelleg === "BL").length,
      csaladok: csaladSorok.filter((c) => c.db > 0).sort((a, b) => b.db - a.db || b.utolso.localeCompare(a.utolso)),
      regen: csaladSorok.filter((c) => c.napja > 180).sort((a, b) => b.napja - a.napja).map(({ nev, utolso, napja }) => ({ nev, utolso, napja })),
    },
  };
}

export type Elemzes = ReturnType<typeof elemez>;
