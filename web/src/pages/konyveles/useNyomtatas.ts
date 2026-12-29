import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { HONAPOK, datumHu, type EvAdat, type Fejlec, type Szamla, type Tabla } from "./common";
import { csoportNaploNyomtat, foKonyv, kiseroivNap, szamlaNaplo, type CsoportSor } from "./nyomtatvanyok";
import { NYOMTATASI_REND, idoszakTeendok, idoszakonkent, kiseroivTeendok, type Jel, type Teendo } from "./nyomtatasiRend";
import { maiNap } from "../../lib/datum";

/** GET /api/nyomtatas: a megjegyzett nyomtatások és a bevezetés óta felvitt tételek. */
export interface NyomtatasAllapot {
  bevezetve: string;
  szerkeszthet: boolean;
  jelek: Jel[];
  ujTetelek: string[];
}

/** A könyv adataiból és a megjelölésekből a még nyomtatandó lapok. */
export function teendok(adat: EvAdat, allapot: NyomtatasAllapot) {
  const b = { szamlak: adat.szamlak, tetelek: adat.tetelek, jelek: allapot.jelek, ujTetelek: new Set(allapot.ujTetelek), ma: maiNap(), bevezetve: allapot.bevezetve };
  return { kiseroivek: kiseroivTeendok(b), idoszakok: idoszakonkent(idoszakTeendok(b)) };
}

const jelzo = new EventTarget();
/** "jel": megjelölés változott; "tetel": a könyv tételei változtak. */
type Jelzes = "jel" | "tetel";
const szol = (j: Jelzes) => void jelzo.dispatchEvent(new Event(j));
/** A könyv tételei változtak: a nyitott emlékeztetők újraolvasnak. */
export const tetelekValtoztak = () => {
  szol("tetel");
  szol("jel");
};

/** Minden adott fajtájú jelzésre nő. */
export function useNyomtatasJelzes(tipus: Jelzes): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const figyel = () => setN((x) => x + 1);
    jelzo.addEventListener(tipus, figyel);
    return () => jelzo.removeEventListener(tipus, figyel);
  }, [tipus]);
  return n;
}

export function useNyomtatasAllapot(gyulekezetId: string, ev: number): NyomtatasAllapot | null {
  const [tarolt, setTarolt] = useState<{ id: string; adat: NyomtatasAllapot } | null>(null);
  const jelzes = useNyomtatasJelzes("jel");
  useEffect(() => {
    if (!gyulekezetId) return;
    let aktiv = true;
    api
      .get<NyomtatasAllapot>(`/api/nyomtatas?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((adat) => aktiv && setTarolt({ id: gyulekezetId, adat }))
      // az emlékeztető nem létszükséglet: hiba esetén egyszerűen nem jelenik meg
      .catch(() => {});
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, jelzes]);
  return tarolt && tarolt.id === gyulekezetId ? tarolt.adat : null;
}

async function kotegben(utvonal: string, gyulekezetId: string, jelek: unknown[]) {
  try {
    for (let i = 0; i < jelek.length; i += 500) await api.post(utvonal, { gyulekezetId, jelek: jelek.slice(i, i + 500) });
  } finally {
    szol("jel");
  }
}

/** Kinyomtatva / elrejtve. Ha a mentés nem sikerül, a teendő egyszerűen a listán marad. */
export const megjelol = (gyulekezetId: string, jelek: Jel[]) => kotegben("/api/nyomtatas", gyulekezetId, jelek).catch(() => {});

export const visszavon = (gyulekezetId: string, jelek: Jel[]) =>
  kotegben("/api/nyomtatas/visszavon", gyulekezetId, jelek.map(({ fajta, kulcs }) => ({ fajta, kulcs }))).catch(() => {});

export const szamlaRovid = (szamlak: Pick<Szamla, "id" | "kod">[], id: string | null) => {
  const s = szamlak.find((x) => x.id === id);
  return !s ? "" : s.kod === "K" ? "Kassza" : s.kod;
};

export const idoszakNev = (ev: number, honap: number | null) => (honap ? `${ev}. ${HONAPOK[honap - 1]}` : `${ev}. év`);

export function teendoNev(t: Teendo, szamlak: Pick<Szamla, "id" | "kod">[]): string {
  const cim = NYOMTATASI_REND[t.fajta].cim;
  if (t.fajta === "kiseroiv") return `${cim} · ${datumHu(t.nap!)} · ${szamlaRovid(szamlak, t.szamlaId)}`;
  if (t.fajta === "banknaplo" || t.fajta === "bankkivonat") return `${cim} (${szamlaRovid(szamlak, t.szamlaId)})`;
  if (t.fajta === "csoportnaplo") return `${cim} ${t.tetelKod}`;
  if (t.fajta === "fokonyv") return "Főkönyv";
  return cim;
}

export interface NyomtatasKornyezet {
  gyulekezetId: string;
  gyulekezetNev: string;
  fejlec: Fejlec | null;
  adat: EvAdat;
  tabla: Tabla;
}

/** A teendő nyomtatványa a meglévő nyomtató függvényekkel; false, ha ehhez nincs mit nyomtatni. */
export async function teendoNyomtat(t: Teendo, k: NyomtatasKornyezet): Promise<boolean> {
  const { adat, tabla, gyulekezetNev } = k;
  const szamla = adat.szamlak.find((s) => s.id === t.szamlaId);
  switch (t.fajta) {
    case "kiseroiv":
      return !!szamla && kiseroivNap({ gyulekezetNev, fejlec: k.fejlec, szamla, nap: t.nap!, tetelek: adat.tetelek, szamlak: adat.szamlak, tabla });
    case "kasszakonyv":
    case "banknaplo":
      if (!szamla) return false;
      szamlaNaplo(gyulekezetNev, szamla, adat.tetelek, adat.szamlak, tabla, t.ev, t.honap);
      return true;
    case "fokonyv":
      foKonyv(gyulekezetNev, adat.szamlak, adat.tetelek, tabla, t.ev, t.honap!);
      return true;
    case "csoportnaplo": {
      const r = await api.get<{ sorok: CsoportSor[] }>(`/api/konyveles/csoportnaplo?gyulekezetId=${k.gyulekezetId}&ev=${t.ev}&tetel=${encodeURIComponent(t.tetelKod!)}&szuro=`);
      csoportNaploNyomtat({ gyulekezetNev, ev: t.ev, tetel: t.tetelKod!, szuro: "", sorok: r.sorok, tabla });
      return true;
    }
    default:
      return false;
  }
}

export interface NyomtatasMuvelet {
  /** A legutóbb kinyomtatott vagy elrejtett teendő (visszatehető). */
  utolso: { szoveg: string; jelek: Jel[] } | null;
  hiba: string | null;
  nyomtat: (t: Teendo, k: NyomtatasKornyezet) => Promise<void>;
  elrejt: (nev: string, jelek: Jel[]) => void;
  visszatesz: () => void;
}

export function useNyomtatasMuvelet(gyulekezetId: string): NyomtatasMuvelet {
  const [utolso, setUtolso] = useState<NyomtatasMuvelet["utolso"]>(null);
  const [hiba, setHiba] = useState<string | null>(null);
  useEffect(() => {
    setUtolso(null);
    setHiba(null);
  }, [gyulekezetId]);
  return {
    utolso,
    hiba,
    async nyomtat(t, k) {
      setHiba(null);
      try {
        if (!(await teendoNyomtat(t, k))) return;
        setUtolso({ szoveg: `Kinyomtatva: ${teendoNev(t, k.adat.szamlak)}`, jelek: t.jelek });
        await megjelol(gyulekezetId, t.jelek);
      } catch (e) {
        setHiba(e instanceof Error ? e.message : "A nyomtatvány nem készült el");
      }
    },
    elrejt(nev, jelek) {
      setUtolso({ szoveg: `Rendben: ${nev}`, jelek });
      void megjelol(gyulekezetId, jelek);
    },
    visszatesz() {
      if (!utolso) return;
      void visszavon(gyulekezetId, utolso.jelek);
      setUtolso(null);
    },
  };
}

/** Egy év könyve az emlékeztetőkhöz (null év: nincs lekérés). Hiba esetén üres: az emlékeztető nem akadályozhatja a munkát. */
export function useKonyv(gyulekezetId: string, ev: number | null, frissit: number): EvAdat | null {
  const [tarolt, setTarolt] = useState<{ kulcs: string; adat: EvAdat } | null>(null);
  const kulcs = `${gyulekezetId}|${ev}`;
  useEffect(() => {
    if (!gyulekezetId || ev === null) return;
    let aktiv = true;
    api
      .get<EvAdat>(`/api/konyveles/tetelek?gyulekezetId=${gyulekezetId}&ev=${ev}`)
      .then((adat) => aktiv && setTarolt({ kulcs, adat }))
      .catch(() => {});
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, ev, kulcs, frissit]);
  return tarolt?.kulcs === kulcs ? tarolt.adat : null;
}
