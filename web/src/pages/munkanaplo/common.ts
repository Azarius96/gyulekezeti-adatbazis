import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { hibaSzoveg } from "../../lib/gyulEv";

export interface Szolgalat {
  id: string; sorszam: number; datum: string; jelleg: string; napszak: string; ferfi: number | null; no: number | null;
  bibliaolvasas: string | null; alapige: string | null;
  enek1: string | null; enek2: string | null; enek3: string | null; enek4: string | null; enek5: string | null; enek6: string | null;
  szolgalt: string | null; persely: number | null; megjegyzes: string | null;
  /** a korábbi változat mezőinek tartalma */
  regi: string | null;
}
export interface Katekezis {
  id: string; sorszam: number; datum: string; jelleg: string; reszt: number | null; tananyag: string | null; persely: number | null; tartotta: string | null; megjegyzes: string | null;
}
export interface Latogatas {
  id: string; sorszam: number; datum: string; jelleg: string; csalad: string; szemelyId: string | null; cim: string | null; jelenVolt: string | null; jegyzet: string | null; regi: string | null;
}
export interface TipusSor { jelleg: string; deDb: number; duDb: number; ferfi: number; no: number; osszes: number; atlag: number | null; perselyBani: number }

export interface NaploAdat {
  ev: number;
  evek: number[];
  szolgalatok: Szolgalat[];
  katekezisek: Katekezis[];
  latogatasok: Latogatas[];
  statisztika: TipusSor[];
  listak: { szolgalat: string[]; napszak: string[]; katekezis: string[]; latogatas: string[] };
}

export type Forras = "kezi" | "atvitt" | "naplo" | "nyilvantartas" | "konyveles";
export const FORRAS_NEV: Record<Forras, string> = {
  kezi: "kézi",
  atvitt: "előző évből",
  naplo: "munkanaplóból",
  nyilvantartas: "nyilvántartásból",
  konyveles: "könyvelésből",
};

export interface Meghatarozas {
  kulcs: string; fej: number; pont?: string; cimke: string; tipus: "egesz" | "tizedes" | "penz" | "szoveg" | "valaszto" | "datum";
  lehetosegek?: string[]; max?: number; sugo?: string; negativ?: boolean;
}
export interface MezoAllapot {
  ertek: number | string | null;
  forras: Forras | null;
  kezi: number | string | null;
  auto: { ertek: number | string; forras: Forras } | null;
  javaslatok?: { cimke: string; ertek: number | string }[];
}
export interface ParAtlag { egyutt: number; deSzazalek: number; duSzazalek: number; egyuttSzazalek: number }
export interface Szarmaztatott {
  termSzaporulat: number | null; termApadas: number | null; kerEgyutt: number; eltEgyutt: number; tertEgyutt: number; kitEgyutt: number; beEgyutt: number; kiEgyutt: number; kulEgyutt: number;
  elozoEgyutt: number; altSzaporulat: number | null; altApadas: number | null; lelekF: number; lelekN: number; lelek: number; nemzetisegOsszes: number; csaladOsszes: number; hazasOsszes: number;
  szolgalatOsszes: number; vasEgyutt: number; unnEgyutt: number; hetEgyutt: number; bunEgyutt: number;
  atlVas: ParAtlag; atlUnn: ParAtlag; atlHet: ParAtlag; atlBun: ParAtlag; satoros: Record<string, ParAtlag>;
  urvEgyutt: number; urvSzazalek: number; bibliaoraOsszes: number; imahetSzazalek: number; konfEgyutt: number;
  fenntartasLelkenkent: number; perselyLelkenkent: number; egyenleg: number; zaras: number; ingatlanOsszes: number;
}
export type Ertekek = Record<string, number | string | undefined>;
export interface JelentesAdat {
  ev: number;
  mezok: Record<string, MezoAllapot>;
  ertekek: Ertekek;
  szarmaztatott: Szarmaztatott;
  figyelmeztetesek: string[];
  fejezetek: string[];
  meghatarozasok: Meghatarozas[];
}
export interface OsszesitoAdat { tol: number; ig: number; ertekek: Ertekek; szarmaztatott: Szarmaztatott }

/** Egy lekérés eredménye, a kulcs (gyülekezet + év) váltásakor az előző adat nem látszik; `betolt` újratölt. */
export function useLekeres<T>(url: string | null) {
  const [tarolt, setTarolt] = useState<{ url: string; adat: T } | null>(null);
  const adat = tarolt && tarolt.url === url ? tarolt.adat : null;
  const [hiba, setHiba] = useState<string | null>(null);
  const [frissites, setFrissites] = useState(0);
  const betolt = useCallback(() => setFrissites((n) => n + 1), []);
  useEffect(() => {
    if (!url) return;
    let aktiv = true;
    setHiba(null);
    api
      .get<T>(url)
      .then((a) => aktiv && setTarolt({ url, adat: a }))
      .catch((e) => aktiv && setHiba(hibaSzoveg(e)));
    return () => {
      aktiv = false;
    };
  }, [url, frissites]);
  return { adat, hiba, betolt };
}

export const egeszBol = (s: string): number | null => (s.trim() === "" ? null : Math.round(Number(s)));

/** Szám magyarosan, tizedesvesszővel (legfeljebb két tizedes). */
export const szam = (v: number) => v.toLocaleString("hu-HU", { maximumFractionDigits: 2 });

export const napszakFelirat = (n: string) => (n === "" ? "de." : n);
export const enekek = (s: Szolgalat) => [s.enek1, s.enek2, s.enek3, s.enek4, s.enek5, s.enek6].filter(Boolean).join("; ");
