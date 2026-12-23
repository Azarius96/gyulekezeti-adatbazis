import { useEffect, useState } from "react";
import { api } from "./api";

/** Egy nyugtatömb 50 lapos. */
export const TOMB_LAP = 50;

export const nyugtatombNev = (nev: string) => /nyugtat|nyugta tomb|chitant/.test(nev.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());

export interface Tomb {
  tol: number;
  ig: number;
  cikkId: string;
  sajat: boolean; enyem: boolean;
  raktar: string;
  vetel: { datum: string; partner: string | null } | null;
  kiadas: { datum: string; partner: string | null } | null;
  hasznalt: number;
  utolsoSzam: number | null;
  allapot: "RAKTARON" | "KIADVA" | "HASZNALATBAN" | "BETELT" | "LEZARVA";
}

export interface NyugtatombAdat {
  raktaron: number | null;
  vasarolni: boolean;
  kovetkezoSzam: string | null;
  ugras: { elozo: number; tol: number; ig: number; kiadva: boolean } | null;
  tombok: Tomb[];
}

/** A gyülekezet nyugtatömbjei; a `frissit` változásakor újratölt. Hiba esetén null (a jelzés nem akadályozhat mást). */
export function useNyugtatombok(gyulekezetId: string, frissit: unknown = null): NyugtatombAdat | null {
  const [tarolt, setTarolt] = useState<{ kulcs: string; adat: NyugtatombAdat } | null>(null);
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    api
      .get<NyugtatombAdat>(`/api/raktar/nyugtatombok?gyulekezetId=${gyulekezetId}`)
      .then((adat) => aktiv && setTarolt({ kulcs: gyulekezetId, adat }))
      .catch(() => aktiv && setTarolt(null));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, frissit]);
  return tarolt && tarolt.kulcs === gyulekezetId ? tarolt.adat : null;
}
