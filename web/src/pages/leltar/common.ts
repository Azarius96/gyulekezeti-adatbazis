import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { hibaSzoveg } from "../../lib/gyulEv";

export type Csoport = "INGATLAN" | "INGOSAG" | "KIS_ERTEKU";

export const CSOPORTOK: { id: Csoport; nev: string }[] = [
  { id: "INGATLAN", nev: "Ingatlanok" },
  { id: "INGOSAG", nev: "Ingóságok" },
  { id: "KIS_ERTEKU", nev: "Kis értékű leltári tárgyak" },
];

export const csoportNev = (c: Csoport) => CSOPORTOK.find((x) => x.id === c)?.nev ?? c;

/** Az útmutató szerint az ennél kisebb egységértékű tárgy kis értékű leltári tárgy. */
export const KIS_ERTEK_HATAR = 2500;

export interface Selejtezes {
  id: string;
  mennyiseg: number;
  mennyisegSzoveg: string;
  ertek: number;
  hatarozatSzam: string;
  hatarozatDatuma: string;
  ok: string | null;
  sztorno: boolean;
  sztornoOk: string | null;
}

export interface Targy {
  id: string;
  leltariSzam: number;
  csoport: Csoport;
  megnevezes: string;
  leiras: string | null;
  mertekEgyseg: string;
  mennyiseg: number;
  mennyisegSzoveg: string;
  selejtezett: number;
  maradek: number;
  maradekSzoveg: string;
  egysegErtek: number;
  beszerzesiErtek: number;
  /** A még leltárban lévő mennyiség értéke. */
  ertek: number;
  beszerzesDatuma: string | null;
  beszerzesModja: string | null;
  hely: string | null;
  megjegyzes: string | null;
  vedett: boolean;
  selejtezesek: Selejtezes[];
}

export interface LeltarValasz {
  targyak: Targy[];
  kovetkezoSzam: number;
}

/** Egy presbiteri határozat (szám + dátum) érvényes selejtezései – ez egy jegyzőkönyv tartalma. */
export interface Hatarozat {
  kulcs: string;
  szam: string;
  datum: string;
  sorok: { targy: Targy; selejtezes: Selejtezes }[];
  ertek: number;
}

export function hatarozatok(targyak: Targy[]): Hatarozat[] {
  const m = new Map<string, Hatarozat>();
  for (const targy of targyak) {
    for (const s of targy.selejtezesek) {
      if (s.sztorno) continue;
      const kulcs = `${s.hatarozatDatuma}|${s.hatarozatSzam}`;
      const h = m.get(kulcs) ?? { kulcs, szam: s.hatarozatSzam, datum: s.hatarozatDatuma, sorok: [], ertek: 0 };
      h.sorok.push({ targy, selejtezes: s });
      h.ertek = Math.round((h.ertek + s.ertek) * 100) / 100;
      m.set(kulcs, h);
    }
  }
  return [...m.values()].sort((a, b) => b.kulcs.localeCompare(a.kulcs));
}

/** A gyülekezet leltára; az adat a gyülekezethez kötött, hogy választóváltáskor ne maradjon látható az előzőé. */
export function useLeltar(gyulekezetId: string) {
  const [tarolt, setTarolt] = useState<{ kulcs: string; adat: LeltarValasz } | null>(null);
  const adat = tarolt && tarolt.kulcs === gyulekezetId ? tarolt.adat : null;
  const [hiba, setHiba] = useState<string | null>(null);
  const [frissites, setFrissites] = useState(0);
  const betolt = useCallback(() => setFrissites((n) => n + 1), []);
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    setHiba(null);
    api
      .get<LeltarValasz>(`/api/leltar?gyulekezetId=${gyulekezetId}`)
      .then((r) => aktiv && setTarolt({ kulcs: gyulekezetId, adat: r }))
      .catch((e) => aktiv && setHiba(hibaSzoveg(e)));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, frissites]);
  return { adat, hiba, betolt };
}
