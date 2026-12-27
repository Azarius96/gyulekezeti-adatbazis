import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { nyugtaElkuldve, nyugtaVege } from "../lib/nyugtaValasztas";

/** A szerver nyugta-adata egy befizetés rögzítésekor. */
export interface NyugtaInfo {
  id: string;
  gyulekezetId: string;
  szam: string | null;
  szamlaId: string;
  konyvelendo: boolean;
  figyelmeztetes: string | null;
  /** A nyugtán lévő befizetések együtt. */
  osszesen: number;
}

/** A befizetést rögzítő végpontok válaszának könyvelési része. */
export interface BefizetesValasz {
  hivatkozas: { tipus: "JARULEK" | "ADOMANY" | "AJANDEK" | "SIRHELY" | "NYITO"; id: string };
  gyulekezetId: string;
  /** Nem (még egyszer) került a könyvelésbe: már benne volt, vagy a felhasználó döntésére vár. */
  ellenorzes?: { tetelId: string; allapot: "FEDEZETT" | "ELLENORZENDO"; ok: string } | null;
  nyugta: NyugtaInfo | null;
}

/** A felületen megadott nyugta (ld. NyugtaMezo). */
export interface NyugtaKeres {
  nyugtaszam?: string;
  szamlaId?: string;
  konyvelendo?: boolean;
}

/** Egy elküldendő befizetés. */
export interface Kuldendo {
  url: string;
  torzs: Record<string, unknown>;
  personId: string;
  nev: string;
  mi: string;
  osszeg: number;
}

export interface Sor {
  kulcs: string;
  nev: string;
  mi: string;
  osszeg: number;
}

/** Egy mentés állapota az eredménysávon: egy nyugta a tételeivel. */
export interface Kuldes {
  id: string;
  gyulekezetId: string;
  nyugta: NyugtaKeres;
  nyugtaId: string | null;
  szam: string | null;
  sorok: Sor[];
  osszesen: number | null;
  allapot: "kuld" | "kesz" | "hiba";
  hiba: string | null;
  figyelmeztetes: string | null;
  /** A kettőzés elleni ellenőrzés által visszatartott befizetések. */
  kiszurt: string[];
  hatralek: Kuldendo[];
}

interface PaymentSessionValue {
  /** Minden rögzített befizetés után nő - az oldalak ebből tudják, hogy frissíteniük kell az adataikat. */
  version: number;
  /** A legutóbb érintett személyek (a lista csak az ő háztartásukat olvassa újra). */
  utolso: { sorszam: number; personIds: string[] };
  kuldesek: Kuldes[];
  /** Háttérben elküldi a befizetéseket (az űrlap azonnal bezárható). Igaz, ha minden rögzült. */
  kuld: (gyulekezetId: string, nyugta: NyugtaKeres, tetelek: Kuldendo[]) => Promise<boolean>;
  /** Máshogy rögzített befizetés (ajándék) megjelenítése az eredménysávon. */
  jelez: (valasz: BefizetesValasz, sor: Omit<Sor, "kulcs"> & { personId: string }) => void;
  ujra: (id: string) => void;
  bezar: (id: string) => void;
  /** Egy nyugta számának javítása (a számozás onnan folytatódik). */
  atszamoz: (nyugtaId: string, szam: string) => Promise<NyugtaInfo>;
  /** A visszatartott befizetésről született döntés: könyvelték (nyugta) vagy elmaradt (null). */
  dontes: (id: string, hivatkozasId: string, nyugta: NyugtaInfo | null) => void;
  /** Törölt befizetés kivétele az eredménysávról. */
  removeBefizetes: (hivatkozasId: string) => void;
  /** Befizetés módosítása / törlése után: az oldalak újraolvassák az adatokat. */
  frissit: () => void;
}

const PaymentSessionContext = createContext<PaymentSessionValue | null>(null);

const ujAzonosito = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

type Valasz = BefizetesValasz | { befizetesek: (BefizetesValasz & { ev: number | null; osszeg: number })[] };

/** A sikeres válasz beírása a küldés állapotába. */
function beir(k: Kuldes, t: { nev: string; mi: string; osszeg: number }, v: BefizetesValasz): Kuldes {
  const kulcs = v.hivatkozas.id;
  const sor = { kulcs, nev: t.nev, mi: t.mi, osszeg: t.osszeg };
  return {
    ...k,
    nyugtaId: v.nyugta?.id ?? k.nyugtaId,
    szam: v.nyugta ? v.nyugta.szam : k.szam,
    osszesen: v.nyugta ? v.nyugta.osszesen : k.osszesen,
    figyelmeztetes: v.nyugta?.figyelmeztetes ?? k.figyelmeztetes,
    kiszurt: v.ellenorzes ? [...k.kiszurt, kulcs] : k.kiszurt,
    sorok: k.sorok.some((s) => s.kulcs === kulcs) ? k.sorok.map((s) => (s.kulcs === kulcs ? sor : s)) : [...k.sorok, sor],
  };
}

export function PaymentSessionProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const [utolso, setUtolso] = useState<{ sorszam: number; personIds: string[] }>({ sorszam: 0, personIds: [] });
  const [kuldesek, setKuldesek] = useState<Kuldes[]>([]);
  const tar = useRef(kuldesek);
  tar.current = kuldesek;

  const frissit = useCallback(() => setVersion((v) => v + 1), []);
  const erintett = useCallback((personIds: string[]) => {
    setUtolso((u) => ({ sorszam: u.sorszam + 1, personIds }));
    setVersion((v) => v + 1);
  }, []);

  /** A kész küldés marad egyedül a sávon (a hibásak és a folyamatban lévők mellett); azonos nyugta sorai összeolvadnak. */
  const lezar = useCallback((k: Kuldes) => {
    setKuldesek((elozo) => {
      const azonos = elozo.find((e) => e.id !== k.id && e.allapot === "kesz" && !!k.nyugtaId && e.nyugtaId === k.nyugtaId);
      const uj = azonos ? { ...k, sorok: [...azonos.sorok.filter((s) => !k.sorok.some((x) => x.kulcs === s.kulcs)), ...k.sorok], kiszurt: [...azonos.kiszurt, ...k.kiszurt] } : k;
      return [...elozo.filter((e) => e.id !== k.id && e.allapot !== "kesz"), uj];
    });
  }, []);

  const fut = useCallback(
    async (indulo: Kuldes): Promise<boolean> => {
      let k: Kuldes = { ...indulo, allapot: "kuld", hiba: null };
      const mutat = () => setKuldesek((elozo) => (elozo.some((e) => e.id === k.id) ? elozo.map((e) => (e.id === k.id ? k : e)) : [...elozo, k]));
      mutat();
      const personIds = [...new Set(k.hatralek.map((t) => t.personId))];
      const szam = k.nyugta.nyugtaszam;
      if (szam) nyugtaElkuldve(k.gyulekezetId, szam);
      try {
        while (k.hatralek.length) {
          const t = k.hatralek[0];
          // egy mentés = egy munkamenet: szám nélkül is egy nyugtára kerülnek
          const v = await api.post<Valasz>(t.url, { ...t.torzs, ...k.nyugta, munkamenet: k.id });
          if ("befizetesek" in v) for (const b of v.befizetesek) k = beir(k, { nev: t.nev, mi: b.ev === null ? "korábbi tartozás" : String(b.ev), osszeg: b.osszeg }, b);
          else k = beir(k, t, v);
          k = { ...k, hatralek: k.hatralek.slice(1) };
          mutat();
        }
        k = { ...k, allapot: "kesz" };
        lezar(k);
        return true;
      } catch (e) {
        k = { ...k, allapot: "hiba", hiba: e instanceof Error ? e.message : "A mentés nem sikerült" };
        mutat();
        return false;
      } finally {
        nyugtaVege(k.gyulekezetId);
        erintett(personIds);
      }
    },
    [erintett, lezar],
  );

  const kuld = useCallback<PaymentSessionValue["kuld"]>(
    (gyulekezetId, nyugta, tetelek) =>
      fut({
        id: ujAzonosito(),
        gyulekezetId,
        nyugta,
        nyugtaId: null,
        szam: nyugta.nyugtaszam || null,
        sorok: [],
        osszesen: null,
        allapot: "kuld",
        hiba: null,
        figyelmeztetes: null,
        kiszurt: [],
        hatralek: tetelek,
      }),
    [fut],
  );

  const jelez = useCallback<PaymentSessionValue["jelez"]>(
    (v, sor) => {
      if (v.nyugta || v.ellenorzes) {
        const ures: Kuldes = { id: ujAzonosito(), gyulekezetId: v.gyulekezetId, nyugta: {}, nyugtaId: null, szam: null, sorok: [], osszesen: null, allapot: "kesz", hiba: null, figyelmeztetes: null, kiszurt: [], hatralek: [] };
        lezar(beir(ures, sor, v));
      }
      erintett([sor.personId]);
    },
    [erintett, lezar],
  );

  const ujra = useCallback(
    (id: string) => {
      const k = tar.current.find((e) => e.id === id);
      if (k && k.allapot === "hiba") void fut(k);
    },
    [fut],
  );
  const bezar = useCallback((id: string) => setKuldesek((elozo) => elozo.filter((e) => e.id !== id)), []);

  const atszamoz = useCallback(
    async (nyugtaId: string, szam: string) => {
      const n = await api.patch<NyugtaInfo>(`/api/nyugtak/${nyugtaId}`, { szam });
      setKuldesek((elozo) =>
        elozo.map((e) => (e.nyugtaId === nyugtaId ? { ...e, szam: n.szam, figyelmeztetes: n.figyelmeztetes, nyugta: e.nyugta.nyugtaszam && n.szam ? { ...e.nyugta, nyugtaszam: n.szam } : e.nyugta } : e)),
      );
      if (n.szam) nyugtaElkuldve(n.gyulekezetId, n.szam);
      nyugtaVege(n.gyulekezetId);
      frissit();
      return n;
    },
    [frissit],
  );
  const dontes = useCallback<PaymentSessionValue["dontes"]>((id, hivatkozasId, nyugta) => {
    setKuldesek((elozo) =>
      elozo.map((k) => {
        if (k.id !== id) return k;
        const kiszurt = k.kiszurt.filter((x) => x !== hivatkozasId);
        return nyugta
          ? { ...k, kiszurt, nyugtaId: nyugta.id, szam: nyugta.szam, osszesen: nyugta.osszesen }
          : { ...k, kiszurt, sorok: k.sorok.filter((s) => s.kulcs !== hivatkozasId) };
      }),
    );
  }, []);

  const removeBefizetes = useCallback(
    (hivatkozasId: string) => {
      setKuldesek((elozo) =>
        elozo.flatMap((k) => {
          const marad = k.sorok.filter((s) => s.kulcs !== hivatkozasId);
          if (marad.length === k.sorok.length) return [k];
          return marad.length ? [{ ...k, sorok: marad, osszesen: null }] : [];
        }),
      );
      frissit();
    },
    [frissit],
  );

  // küldés közben a lap bezárása előtt rákérdez a böngésző
  const folyik = kuldesek.some((k) => k.allapot === "kuld");
  useEffect(() => {
    if (!folyik) return;
    const figyel = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", figyel);
    return () => window.removeEventListener("beforeunload", figyel);
  }, [folyik]);

  const value = useMemo(
    () => ({ version, utolso, kuldesek, kuld, jelez, ujra, bezar, atszamoz, dontes, removeBefizetes, frissit }),
    [version, utolso, kuldesek, kuld, jelez, ujra, bezar, atszamoz, dontes, removeBefizetes, frissit],
  );
  return <PaymentSessionContext.Provider value={value}>{children}</PaymentSessionContext.Provider>;
}

export function usePaymentSession(): PaymentSessionValue {
  const ctx = useContext(PaymentSessionContext);
  if (!ctx) throw new Error("usePaymentSession a PaymentSessionProvider-en belül használható");
  return ctx;
}

/** Újraolvassa az oldal adatait (a háttérben), amint bárhol egy befizetés rögzítésre kerül. */
export function useReloadOnPayment(load: () => void) {
  const { version } = usePaymentSession();
  const seen = useRef(version);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    if (version === seen.current) return;
    seen.current = version;
    latest.current();
  }, [version]);
}

export const fmtLej = (n: number) => `${Math.round(n * 100) / 100} lej`;
