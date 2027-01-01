import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "./api";
import { szamUtana } from "../pages/konyveles/common";
import type { NyugtaKeres } from "../context/PaymentSessionContext";

export interface NyugtaAllapot {
  kovetkezo: string | null;
  /** A mai készpénzes nyugták: szám, végösszeg, befizetők. */
  mai: { szam: string; osszesen: number; nevek: string[] }[];
  szamlak: { id: string; kod: string; nev: string; tipus: "KASSZA" | "BANK" }[];
}

// gyülekezetenként megjegyezve, hogy az űrlap várakozás nélkül nyíljon
const tar = new Map<string, NyugtaAllapot>();
const utolsoSzam = new Map<string, string>();
const uton = new Map<string, string>();
const figyelok = new Set<() => void>();
const ertesit = () => figyelok.forEach((f) => f());

/**
 * A NYITOTT NYUGTA: amíg az „Új nyugta” gombbal le nem zárják, minden készpénzes befizetés erre kerül, és az alsó ablak
 * mutatja. A böngészőben csak a száma és az azonosítója marad meg (fiókonként), a tartalmát mindig a szerver adja.
 */
export interface NyitottNyugta {
  szam: string;
  /** Null, amíg az első befizetés mentése folyamatban van. */
  id: string | null;
  /** A nyugta napja (román idő): más napon nyitott nyugtára nem kerül új befizetés. */
  nap: string;
  /** Az ablak kis sávra összecsukva; új számmal ismét teljes. */
  rejtve?: boolean;
}
type Nyitottak = Readonly<Record<string, NyitottNyugta>>;

const napFormazo = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit" });
export const maiNyugtaNap = () => napFormazo.format(new Date());

let fiok = "";
let nyitottak: Nyitottak = {};
const kulcs = () => `nyitott-nyugta:${fiok}`;

/** Bejelentkezéskor: a fiók nyitva hagyott nyugtái. */
export function nyitottFiok(id: string) {
  if (id === fiok) return;
  fiok = id;
  try {
    nyitottak = (id && (JSON.parse(localStorage.getItem(kulcs()) ?? "null") as Nyitottak | null)) || {};
  } catch {
    nyitottak = {};
  }
  ertesit();
}

export const nyitottNyugta = (gyulekezetId: string): NyitottNyugta | null => nyitottak[gyulekezetId] ?? null;

/** Nyitott nyugta megadása; null: lezárás („Új nyugta”). */
export function nyitottBeallit(gyulekezetId: string, n: NyitottNyugta | null) {
  const { [gyulekezetId]: regi, ...tobbi } = nyitottak;
  // ugyanannak a nyugtának az elrejtése megmarad a további befizetések után is
  nyitottak = n ? { ...tobbi, [gyulekezetId]: regi?.szam === n.szam ? { rejtve: regi.rejtve, ...n } : n } : tobbi;
  try {
    localStorage.setItem(kulcs(), JSON.stringify(nyitottak));
  } catch {
    // tárolás nélkül is működik, csak oldalfrissítéskor elvész
  }
  ertesit();
}

const feliratkozas = (f: () => void) => {
  figyelok.add(f);
  return () => {
    figyelok.delete(f);
  };
};
export const useNyitottNyugtak = () => useSyncExternalStore(feliratkozas, () => nyitottak);

async function beolvas(gyulekezetId: string) {
  const a = await api.get<NyugtaAllapot>(`/api/nyugtak/allapot?gyulekezetId=${gyulekezetId}`);
  // a még úton lévő mentés számát a szerver nem látja: ne ajánljuk fel újra
  const fuggo = uton.get(gyulekezetId);
  tar.set(gyulekezetId, fuggo ? { ...a, kovetkezo: szamUtana(fuggo) || a.kovetkezo } : a);
  ertesit();
}

/** A mentés indulásakor: a következő űrlap már a rákövetkező számot ajánlja. */
export function nyugtaElkuldve(gyulekezetId: string, szam: string) {
  utolsoSzam.set(gyulekezetId, szam);
  uton.set(gyulekezetId, szam);
  const a = tar.get(gyulekezetId);
  if (a) tar.set(gyulekezetId, { ...a, kovetkezo: szamUtana(szam) || a.kovetkezo });
  ertesit();
}

export function nyugtaVege(gyulekezetId: string) {
  uton.delete(gyulekezetId);
  void beolvas(gyulekezetId).catch(() => {});
}

/** Egy befizetési űrlap nyugta-mezői: a javasolt szám átírható; számla / könyvelésen kívül választható. */
export function useNyugta(gyulekezetId: string) {
  const [, setValtozas] = useState(0);
  const [beirt, setSzam] = useState<string | null>(null);
  // "" = készpénz, "nem" = nem kerül a könyvelésbe, különben bankszámla azonosítója
  const [cel, setCel] = useState("");

  useEffect(() => {
    const f = () => setValtozas((v) => v + 1);
    figyelok.add(f);
    if (gyulekezetId) void beolvas(gyulekezetId).catch(() => {});
    return () => {
      figyelok.delete(f);
    };
  }, [gyulekezetId]);

  const allapot = tar.get(gyulekezetId) ?? null;
  // a nyitott (mai) nyugta száma az alap, amíg az „Új nyugta” gombbal le nem zárják
  const nyitott = nyitottNyugta(gyulekezetId);
  const szam = beirt ?? (nyitott?.nap === maiNyugtaNap() ? nyitott.szam : null) ?? allapot?.kovetkezo ?? "";
  const bank = cel !== "" && cel !== "nem" && allapot?.szamlak.find((s) => s.id === cel)?.tipus === "BANK";
  const keszpenz = cel !== "nem" && !bank;
  const mai = allapot?.mai ?? [];
  const nyugtaSzerint = (n: string | null) => (n ? mai.find((m) => m.szam === n.trim()) ?? null : null);
  const elozo = utolsoSzam.get(gyulekezetId) ?? mai[mai.length - 1]?.szam ?? null;
  return {
    szam,
    setSzam: setSzam as (v: string | null) => void,
    cel,
    setCel,
    allapot,
    keszpenz,
    /** Az ugyanazon a lapon legutóbb használt szám (egy kattintással ugyanarra a nyugtára). */
    elozo,
    elozoNyugta: nyugtaSzerint(elozo),
    /** Ami a beírt számú mai nyugtán már rajta van. */
    rajta: keszpenz ? nyugtaSzerint(szam) : null,
    hiba: keszpenz && szam.trim() !== "" && !/\d$/.test(szam.trim()) ? "A nyugtaszám számjegyre végződjön" : null,
    keres(): NyugtaKeres {
      if (cel === "nem") return { konyvelendo: false };
      if (bank) return { szamlaId: cel };
      return { nyugtaszam: szam.trim() };
    },
    /** Mentés után: a mező ismét a következő számot ajánlja. */
    ujra() {
      setSzam(null);
    },
  };
}

export type Nyugta = ReturnType<typeof useNyugta>;
