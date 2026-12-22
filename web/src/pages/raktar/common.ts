import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { hibaSzoveg } from "../../lib/gyulEv";

export type Irany = "BEVETEL" | "KIADAS";

export interface Cikk {
  id: string;
  nev: string;
  megjegyzes: string | null;
  mertekEgyseg: string;
  egysegar: number;
  targycsoport: string | null;
  megnevezes: string;
  keszlet: number;
  keszletSzoveg: string;
  ertek: number;
  mozgasokSzama: number;
}

export interface BizonylatSor {
  id: string;
  sor: number;
  cikkId: string;
  megnevezes: string;
  mertekEgyseg: string;
  mennyiseg: number;
  mennyisegSzoveg: string;
  egysegar: number;
  ertek: number;
  megjegyzes: string | null;
}

export interface KiseroLap {
  oldal: number;
  oldalDb: number;
  sorok: { sz: number; megnevezes: string; mennyiseg: string; egysegar: number; osszesen: number }[];
}

export interface Bizonylat {
  id: string;
  ev: number;
  irany: Irany;
  sorszam: number;
  irat: string;
  datum: string;
  partner: string | null;
  megjegyzes: string | null;
  sztorno: boolean;
  sztornoOk: string | null;
  sorok: BizonylatSor[];
  vegosszeg: number;
  kisero: { lapok: KiseroLap[]; vegosszeg: number };
}

export interface BizonylatAdat {
  ev: number;
  evek: number[];
  bizonylatok: Bizonylat[];
  kovetkezo: Record<Irany, number>;
}

/** A gyülekezet készletlapja (cikkek, készlettel és értékkel). */
export function useCikkek(gyulekezetId: string) {
  // az adatot a gyülekezethez kötve tartjuk: választóváltáskor ne maradjon látható (és ne legyen választható) az előző gyülekezet anyaga
  const [tarolt, setTarolt] = useState<{ kulcs: string; adat: Cikk[] } | null>(null);
  const cikkek = tarolt && tarolt.kulcs === gyulekezetId ? tarolt.adat : null;
  const [hiba, setHiba] = useState<string | null>(null);
  const [frissites, setFrissites] = useState(0);
  const betolt = useCallback(() => setFrissites((n) => n + 1), []);
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    setHiba(null);
    api
      .get<{ cikkek: Cikk[] }>(`/api/raktar/cikkek?gyulekezetId=${gyulekezetId}`)
      .then((r) => aktiv && setTarolt({ kulcs: gyulekezetId, adat: r.cikkek }))
      .catch((e) => aktiv && setHiba(hibaSzoveg(e)));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, frissites]);
  return { cikkek, hiba, betolt };
}

/** Egy gyülekezet egy évi bizonylatai (bevételezés és kiadás együtt). */
export function useBizonylatok(gyulekezetId: string, ev: number) {
  const [tarolt, setTarolt] = useState<{ kulcs: string; adat: BizonylatAdat } | null>(null);
  const kulcs = `${gyulekezetId}|${ev}`;
  const adat = tarolt && tarolt.kulcs === kulcs ? tarolt.adat : null;
  const [hiba, setHiba] = useState<string | null>(null);
  const [frissites, setFrissites] = useState(0);
  const betolt = useCallback(() => setFrissites((n) => n + 1), []);
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    setHiba(null);
    api
      .get<BizonylatAdat>(`/api/raktar/bizonylatok?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((r) => aktiv && setTarolt({ kulcs, adat: r }))
      .catch((e) => aktiv && setHiba(hibaSzoveg(e)));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, frissites, kulcs]);
  return { adat, hiba, betolt };
}
