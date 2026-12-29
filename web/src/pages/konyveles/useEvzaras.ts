import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { maiNap } from "../../lib/datum";
import type { EvAdat } from "./common";
import { evNyomtatasai, type Fajta, type Jel } from "./nyomtatasiRend";
import { megjelol, useNyomtatasAllapot, useNyomtatasJelzes, visszavon } from "./useNyomtatas";

/** GET /api/teendok/evzaras egy tétele (server/src/modules/evzaras.ts). */
interface SzerverTetel {
  id: string;
  csoport: string;
  cim: string;
  forras: string;
  hatarido: string | null;
  link: string | null;
  nyomtatas: Fajta | null;
  pipalva: boolean;
  latja: boolean;
  reszlet: string | null;
}

interface Valasz {
  ev: number;
  szerkeszthet: boolean;
  csoportok: { id: string; cim: string }[];
  tetelek: SzerverTetel[];
}

export interface EvzarasSor extends SzerverTetel {
  kesz: boolean;
  /** A program látja, hogy kész: a pipa nem vehető ki. */
  magatol: boolean;
  /** Még nem pipálható (a nyomtatás az év zárása után). */
  korai: boolean;
  jelek: { mind: Jel[]; hianyzik: Jel[] } | null;
}

/** Az első év, amelyhez évzárási lista van. */
export const EVZARAS_ELSO_EV = 2026;

/** Novembertől március végéig emlékeztetünk az évzárásra; ilyenkor ez a lezárandó év, különben null. */
export function evzarasIdeje(ma = maiNap()): number | null {
  const ev = Number(ma.slice(0, 4));
  const honap = Number(ma.slice(5, 7));
  const zarando = honap >= 11 ? ev : honap <= 3 ? ev - 1 : null;
  return zarando !== null && zarando >= EVZARAS_ELSO_EV ? zarando : null;
}

const HIANY: Partial<Record<Fajta, string>> = {
  leltar: "nyomtatvány", leltarjkv: "nyomtatvány", anyagraktar: "nyomtatvány", kiseroiv: "kiadás", kasszakonyv: "hónap", fokonyv: "hónap", bankkivonat: "kivonat", banknaplo: "számla", csoportnaplo: "tétel",
};

/** Az `ev` évzárási listája; a nyomtatási tételek állapota a nyomtatási naplóból jön. `ev` = null: nem kér le semmit. */
export function useEvzaras(gyulekezetId: string, ev: number | null, adat: EvAdat | null) {
  const [tarolt, setTarolt] = useState<{ kulcs: string; valasz: Valasz } | null>(null);
  const [hiba, setHiba] = useState<string | null>(null);
  const [mentes, setMentes] = useState(0);
  const valtozas = useNyomtatasJelzes("tetel");
  const allapot = useNyomtatasAllapot(ev === null ? "" : gyulekezetId, ev ?? EVZARAS_ELSO_EV);
  const kulcs = `${gyulekezetId}|${ev}`;

  useEffect(() => {
    if (!gyulekezetId || ev === null) return;
    let aktiv = true;
    api
      .get<Valasz>(`/api/teendok/evzaras?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((valasz) => aktiv && setTarolt({ kulcs, valasz }))
      .catch(() => aktiv && setHiba("Nem sikerült betölteni az évzárási listát"));
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, kulcs, mentes, valtozas]);

  const valasz = tarolt?.kulcs === kulcs ? tarolt.valasz : null;
  const sorok = useMemo(() => {
    if (!valasz || !allapot || !adat || adat.ev !== valasz.ev) return null;
    const nyomtatasok = evNyomtatasai({ szamlak: adat.szamlak, tetelek: adat.tetelek, jelek: allapot.jelek }, valasz.ev);
    const lezarult = maiNap() > `${valasz.ev}-12-31`;
    // a leltározás decemberben esedékes, az nem várja meg az év zárását
    const leltarIdo = maiNap() >= `${valasz.ev}-12-01`;
    return valasz.tetelek.flatMap((t): EvzarasSor[] => {
      if (!t.nyomtatas) return [{ ...t, kesz: t.pipalva || t.latja, magatol: t.latja && !t.pipalva, korai: false, jelek: null }];
      const jelek = nyomtatasok[t.nyomtatas];
      // amihez nincs tétel az évben (pl. nincs bankszámla), azt nem kérjük
      if (!jelek) return [];
      const kesz = jelek.hianyzik.length === 0;
      const nyitva = t.nyomtatas === "leltarjkv" || t.nyomtatas === "anyagraktar" ? leltarIdo : lezarult;
      const reszlet = !nyitva ? "az év zárása után" : kesz ? null : `még ${jelek.hianyzik.length} ${HIANY[t.nyomtatas]}`;
      return [{ ...t, kesz: nyitva && kesz, magatol: false, korai: !nyitva, reszlet, jelek }];
    });
  }, [valasz, allapot, adat]);

  async function valt(sor: EvzarasSor, kesz: boolean) {
    setHiba(null);
    if (sor.jelek) return kesz ? megjelol(gyulekezetId, sor.jelek.hianyzik) : visszavon(gyulekezetId, sor.jelek.mind);
    try {
      await api.post("/api/teendok/evzaras", { gyulekezetId, ev, id: sor.id, kesz });
      setMentes((n) => n + 1);
    } catch {
      setHiba("Nem sikerült menteni a pipát");
    }
  }

  return { sorok, csoportok: valasz?.csoportok ?? [], szerkeszthet: valasz?.szerkeszthet ?? false, hiba, valt };
}
