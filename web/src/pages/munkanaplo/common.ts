import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { hibaSzoveg } from "../../lib/gyulEv";

export const ALKALMAK: { kulcs: string; felirat: string }[] = [
  { kulcs: "VASARNAPI", felirat: "Vasárnapi istentisztelet" },
  { kulcs: "UNNEPI", felirat: "Ünnepi istentisztelet" },
  { kulcs: "URVACSORA", felirat: "Úrvacsorai istentisztelet" },
  { kulcs: "BIBLIAORA", felirat: "Bibliaóra / hétközi alkalom" },
  { kulcs: "TEMETES", felirat: "Temetés" },
  { kulcs: "ESKUVO", felirat: "Esküvő" },
  { kulcs: "KERESZTELO", felirat: "Keresztelő" },
  { kulcs: "KONFIRMACIO", felirat: "Konfirmáció" },
  { kulcs: "GYERMEK_IFJUSAGI", felirat: "Gyermek- / ifjúsági alkalom" },
  { kulcs: "EGYEB", felirat: "Egyéb" },
];
export const alkalomFelirat = (k: string) => ALKALMAK.find((a) => a.kulcs === k)?.felirat ?? k;

export const HONAPOK = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];

export interface Istentisztelet {
  id: string; datum: string; ido: string | null; alkalom: string; szolgalo: string | null; hely: string | null; igehely: string | null; tema: string | null;
  resztvevok: number | null; urvacsorazok: number | null; adomany: number | null; megjegyzes: string | null;
}
export interface Katekezis { id: string; datum: string; csoport: string; szolgalo: string | null; tema: string | null; jelenlevok: number | null; megjegyzes: string | null }
export interface Csaladlatogatas { id: string; datum: string; csalad: string; szemelyId: string | null; cim: string | null; szolgalo: string | null; cel: string | null; megjegyzes: string | null }

export interface IstOssz { alkalmak: number; letszamosAlkalmak: number; resztvevok: number; atlag: number | null; urvacsorazok: number; adomanyBani: number }
export interface Osszesito {
  ev: number;
  istentisztelet: IstOssz;
  tipusonkent: { kulcs: string; felirat: string; osszesito: IstOssz }[];
  havonta: { honap: number; istentisztelet: IstOssz; katekezisAlkalom: number; katekezisJelenlevok: number; csaladlatogatas: number }[];
  katekezis: { alkalmak: number; jelenlevok: number; atlag: number | null; csoportok: { csoport: string; alkalmak: number; jelenlevok: number }[] };
  csaladlatogatas: { latogatasok: number; kulonbozoCsaladok: number };
}

export interface NaploAdat {
  ev: number;
  evek: number[];
  istentiszteletek: Istentisztelet[];
  katekezisek: Katekezis[];
  csaladlatogatasok: Csaladlatogatas[];
  osszesito: Osszesito;
}

export function useNaplo(gyulekezetId: string, ev: number) {
  const [tarolt, setTarolt] = useState<{ kulcs: string; adat: NaploAdat } | null>(null);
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
      .get<NaploAdat>(`/api/munkanaplo?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((a) => aktiv && setTarolt({ kulcs, adat: a }))
      .catch((e) => aktiv && setHiba(hibaSzoveg(e)));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, frissites, kulcs]);
  return { adat, hiba, betolt };
}

export const egeszBol = (s: string): number | null => (s.trim() === "" ? null : Math.round(Number(s)));
