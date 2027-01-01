import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { maiNyugtaNap, nyitottBeallit, nyitottFiok, nyitottNyugta, nyugtaElkuldve, nyugtaVege } from "../lib/nyugtaValasztas";
import { useAuth } from "./AuthContext";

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
  /** Nem került be még egyszer: a beírt nyugtaszámmal már a könyvben volt. */
  ellenorzes?: { tetelId: string; allapot: "FEDEZETT"; ok: string } | null;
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

/** Egy mentés állapota. A sikeres mentés nyomtalanul eltűnik; csak a hiba vagy a figyelmeztetés marad a képernyőn. */
export interface Kuldes {
  id: string;
  gyulekezetId: string;
  nyugta: NyugtaKeres;
  allapot: "kuld" | "hiba" | "figyelem";
  uzenetek: string[];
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
  /** Máshogy rögzített befizetés (ajándék) eredménye. `uj`: most került a könyvbe (nem egy régi javítása). */
  jelez: (valasz: BefizetesValasz, tetel: { personId: string; nev: string; osszeg: number }, uj: boolean) => void;
  ujra: (id: string) => void;
  bezar: (id: string) => void;
  /** Egy nyugta számának javítása (a számozás onnan folytatódik). */
  atszamoz: (nyugtaId: string, szam: string) => Promise<NyugtaInfo>;
  /** Befizetés módosítása / törlése után: az oldalak újraolvassák az adatokat. */
  frissit: () => void;
}

const PaymentSessionContext = createContext<PaymentSessionValue | null>(null);

const ujAzonosito = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

type Valasz = BefizetesValasz | { befizetesek: (BefizetesValasz & { ev: number | null; osszeg: number })[] };

/** A mentés válaszából: melyik nyugtára került. Ha közben „Új nyugta” volt, nem nyitja meg újra. */
function nyitottFrissit(v: BefizetesValasz, kuldottSzam: string | undefined) {
  const n = v.nyugta;
  if (!n?.szam) return;
  const most = nyitottNyugta(n.gyulekezetId);
  if (kuldottSzam ? most?.szam !== kuldottSzam : false) return;
  nyitottBeallit(n.gyulekezetId, { szam: n.szam, id: n.id, nap: maiNyugtaNap() });
}

/** Amiről a felhasználónak tudnia kell (a sikeres, rendes mentésnél semmi). */
function uzenet(t: { nev: string; osszeg: number }, v: BefizetesValasz): string[] {
  if (v.ellenorzes) return [`${t.nev}, ${fmtLej(t.osszeg)}: nem írtam be még egyszer. ${v.ellenorzes.ok}.`];
  return v.nyugta?.figyelmeztetes ? [v.nyugta.figyelmeztetes] : [];
}

export function PaymentSessionProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const [utolso, setUtolso] = useState<{ sorszam: number; personIds: string[] }>({ sorszam: 0, personIds: [] });
  const [kuldesek, setKuldesek] = useState<Kuldes[]>([]);
  const tar = useRef(kuldesek);
  tar.current = kuldesek;

  const { user } = useAuth();
  useEffect(() => nyitottFiok(user?.id ?? ""), [user?.id]);

  const frissit = useCallback(() => setVersion((v) => v + 1), []);
  const erintett = useCallback((personIds: string[]) => {
    setUtolso((u) => ({ sorszam: u.sorszam + 1, personIds }));
    setVersion((v) => v + 1);
  }, []);

  /** A küldés új állapota; a korábbi figyelmeztetések az új mentéskor eltűnnek, a hibásak megmaradnak. */
  const mutat = useCallback((k: Kuldes) => {
    setKuldesek((elozo) => {
      if (elozo.some((e) => e.id === k.id)) return elozo.map((e) => (e.id === k.id ? k : e));
      return [...elozo.filter((e) => e.allapot !== "figyelem"), k];
    });
  }, []);

  const fut = useCallback(
    async (indulo: Kuldes): Promise<boolean> => {
      let k: Kuldes = { ...indulo, allapot: "kuld" };
      mutat(k);
      const personIds = [...new Set(k.hatralek.map((t) => t.personId))];
      const szam = k.nyugta.nyugtaszam;
      if (szam) nyugtaElkuldve(k.gyulekezetId, szam);
      // a beírt számú (készpénzes) nyugta azonnal nyitott: a következő űrlap is ezt a számot kapja
      const elotte = nyitottNyugta(k.gyulekezetId);
      const nap = maiNyugtaNap();
      if (szam) nyitottBeallit(k.gyulekezetId, { szam, id: elotte?.szam === szam && elotte.nap === nap ? elotte.id : null, nap });
      try {
        while (k.hatralek.length) {
          const t = k.hatralek[0];
          // egy mentés = egy munkamenet: szám nélkül is egy nyugtára kerülnek
          const v = await api.post<Valasz>(t.url, { ...t.torzs, ...k.nyugta, munkamenet: k.id });
          const valaszok = "befizetesek" in v ? v.befizetesek : [v];
          for (const b of valaszok) nyitottFrissit(b, szam);
          const uj = "befizetesek" in v ? v.befizetesek.flatMap((b) => uzenet({ nev: t.nev, osszeg: b.osszeg }, b)) : uzenet(t, v);
          k = { ...k, uzenetek: [...new Set([...k.uzenetek, ...uj])], hatralek: k.hatralek.slice(1) };
          mutat(k);
        }
        if (k.uzenetek.length) mutat({ ...k, allapot: "figyelem" });
        else setKuldesek((elozo) => elozo.filter((e) => e.id !== k.id));
        return true;
      } catch (e) {
        mutat({ ...k, allapot: "hiba", uzenetek: [...k.uzenetek, e instanceof TypeError ? "Nincs kapcsolat a szerverrel." : e instanceof Error ? e.message : "A mentés nem sikerült"] });
        return false;
      } finally {
        // semmi sem került a nyugtára (hiba, vagy már a könyvben volt): marad az előző állapot
        const most = nyitottNyugta(k.gyulekezetId);
        if (szam && most?.szam === szam && !most.id) nyitottBeallit(k.gyulekezetId, elotte);
        nyugtaVege(k.gyulekezetId);
        erintett(personIds);
      }
    },
    [erintett, mutat],
  );

  const kuld = useCallback<PaymentSessionValue["kuld"]>(
    (gyulekezetId, nyugta, tetelek) => fut({ id: ujAzonosito(), gyulekezetId, nyugta, allapot: "kuld", uzenetek: [], hatralek: tetelek }),
    [fut],
  );

  const jelez = useCallback<PaymentSessionValue["jelez"]>(
    (v, t, ujBefizetes) => {
      if (ujBefizetes && v.nyugta?.szam) nyitottBeallit(v.gyulekezetId, { szam: v.nyugta.szam, id: v.nyugta.id, nap: maiNyugtaNap() });
      const uzenetek = uzenet(t, v);
      if (uzenetek.length) mutat({ id: ujAzonosito(), gyulekezetId: v.gyulekezetId, nyugta: {}, allapot: "figyelem", uzenetek, hatralek: [] });
      nyugtaVege(v.gyulekezetId);
      erintett([t.personId]);
    },
    [erintett, mutat],
  );

  const ujra = useCallback(
    (id: string) => {
      const k = tar.current.find((e) => e.id === id);
      if (k && k.allapot === "hiba") void fut({ ...k, uzenetek: [] });
    },
    [fut],
  );
  const bezar = useCallback((id: string) => setKuldesek((elozo) => elozo.filter((e) => e.id !== id)), []);

  const atszamoz = useCallback(
    async (nyugtaId: string, szam: string) => {
      const n = await api.patch<NyugtaInfo>(`/api/nyugtak/${nyugtaId}`, { szam });
      if (n.szam) nyugtaElkuldve(n.gyulekezetId, n.szam);
      nyugtaVege(n.gyulekezetId);
      frissit();
      return n;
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
    () => ({ version, utolso, kuldesek, kuld, jelez, ujra, bezar, atszamoz, frissit }),
    [version, utolso, kuldesek, kuld, jelez, ujra, bezar, atszamoz, frissit],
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
