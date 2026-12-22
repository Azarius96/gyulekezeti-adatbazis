import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";

export type Irany = "ERKEZETT" | "KULDOTT";

/** Az iktatókönyv egy sora (a szerver adja: GET /api/iktato). */
export interface IktatoTetel {
  id: string;
  ev: number;
  sor: number;
  szam: number;
  datum: string;
  irany: Irany;
  kuldoIktatoszam: string | null;
  kuldoKelte: string | null;
  cim: string;
  targy: string;
  iratgyujto: string | null;
  iratgyujtoSzam: string | null;
  iratgyujtoNev: string | null;
  gyujtoSorszam: number | null;
  lapok: number;
  mellekletekSzama: number | null;
  elintezesDatuma: string | null;
  lapTartomany: string;
  valaszE: boolean;
  megjegyzes: string | null;
  hivatkozas: string | null;
  sztorno: boolean;
  sztornoOk: string | null;
}

export interface IktatoEv {
  ev: number;
  evek: number[];
  tetelek: IktatoTetel[];
  kovetkezo: { szam: number; valaszSzam: number | null; utolsoDatum: string | null; gyujto: Record<string, number> };
  szamozasHibak: string[];
}

export interface Iratgyujto {
  kulcs: string;
  rovid: string;
  szam: string;
  nev: string;
}
export interface Ugykor {
  szint: "B" | "A";
  szam: string;
  nev: string;
  megorzes: "EA" | "FA" | null;
}
export interface Ugykorok {
  ugykorok: Ugykor[];
  iratgyujtok: Iratgyujto[];
}

let ugykorCache: Promise<Ugykorok> | null = null;
/** Az ügykörjegyzék egyszer töltődik be. */
export function useUgykorok(): Ugykorok | null {
  const [adat, setAdat] = useState<Ugykorok | null>(null);
  useEffect(() => {
    ugykorCache ??= api.get<Ugykorok>("/api/iktato/ugykorok");
    ugykorCache.then(setAdat).catch(() => {
      ugykorCache = null;
    });
  }, []);
  return adat;
}

/** Egy gyülekezet egy évi iktatókönyve. */
export function useIktatoEv(gyulekezetId: string, ev: number) {
  // az adat mellé a (gyülekezet, év) kulcsot is tároljuk: évváltáskor a régi év iktatókönyve nem látszik tovább
  const [tarolt, setAdat] = useState<{ kulcs: string; adat: IktatoEv } | null>(null);
  const [hiba, setHiba] = useState<string | null>(null);
  const [frissites, setFrissites] = useState(0);
  const betolt = useCallback(() => setFrissites((n) => n + 1), []);
  const kulcs = `${gyulekezetId}|${ev}`;
  const adat = tarolt && tarolt.kulcs === kulcs ? tarolt.adat : null;
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    setHiba(null);
    api
      .get<IktatoEv>(`/api/iktato?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((a) => aktiv && setAdat({ kulcs, adat: a }))
      .catch((e) => aktiv && setHiba(e instanceof Error ? e.message : "Nem sikerült betölteni az iktatókönyvet"));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, frissites, kulcs]);
  return { adat, hiba, betolt };
}

export const iktatoszam = (t: Pick<IktatoTetel, "szam" | "ev">) => `${t.szam} - ${t.ev}`;

export function datumHu(iso: string): string {
  const [e, h, n] = iso.split("-");
  return `${e}. ${h}. ${n}.`;
}

/** Rövid magyar hónapnevek, mint az Excel nyomtatható iktatójának "mmm. d." formátuma. */
const HONAP_ROVID = ["jan.", "febr.", "márc.", "ápr.", "máj.", "jún.", "júl.", "aug.", "szept.", "okt.", "nov.", "dec."];
export function datumRovid(iso: string): string {
  const [, h, n] = iso.split("-");
  return `${HONAP_ROVID[Number(h) - 1]} ${Number(n)}.`;
}

/** "Beadvány száma és kelte": a küldő iktatószáma és keltezése, pl. "123-2027.3.5." (az Excel nyomtatható iktatója szerint). */
export function beadvanySzoveg(t: Pick<IktatoTetel, "kuldoIktatoszam" | "kuldoKelte">): string {
  const datum = t.kuldoKelte ? `${Number(t.kuldoKelte.slice(0, 4))}.${Number(t.kuldoKelte.slice(5, 7))}.${Number(t.kuldoKelte.slice(8, 10))}.` : "";
  if (!t.kuldoIktatoszam && !datum) return "";
  return `${t.kuldoIktatoszam ?? ""}-${datum}`.replace(/^-/, "");
}

export const irattariJel = (t: Pick<IktatoTetel, "iratgyujtoSzam" | "gyujtoSorszam">) =>
  t.iratgyujtoSzam && t.gyujtoSorszam !== null ? `${t.iratgyujtoSzam} / ${t.gyujtoSorszam}` : "";
