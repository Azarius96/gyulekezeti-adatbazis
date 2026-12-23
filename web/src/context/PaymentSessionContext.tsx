import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/** A szerver nyugta-adata egy befizetés rögzítésekor. */
export interface NyugtaInfo {
  id: string;
  gyulekezetId: string;
  szam: string | null;
  szamlaId: string;
  konyvelendo: boolean;
  figyelmeztetes: string | null;
}

/** A befizetést rögzítő végpontok válaszának könyvelési része. */
export interface BefizetesValasz {
  hivatkozas: { tipus: "JARULEK" | "ADOMANY" | "AJANDEK" | "SIRHELY" | "NYITO"; id: string };
  gyulekezetId: string;
  /** Nem (még egyszer) került a könyvelésbe: már benne volt, vagy a felhasználó döntésére vár. */
  ellenorzes?: { tetelId: string; allapot: "FEDEZETT" | "ELLENORZENDO"; ok: string } | null;
  /** Hamis: a gyülekezetben még nem adták meg az első nyugtaszámot. */
  szamozas: boolean;
  nyugta: NyugtaInfo | null;
}

export interface SessionPayment {
  key: string;
  personId: string;
  nev: string;
  /** egyházfenntartó, adomány, ajándék (önrész), sírhelymegváltás - a nyugtára mind a befizetett pénz kerül */
  kind: "dues" | "donation" | "gift" | "grave";
  /** null: a nyitó (korábbi) tartozás törlesztése - vagy nem évhez kötött befizetés (ajándék, sírhely). */
  ev: number | null;
  /** Rövid felirat a nyugta-összesítőben (pl. az ajándékozási alkalom neve). */
  cimke?: string;
  osszeg: number;
  gyulekezetId?: string;
  hivatkozas?: BefizetesValasz["hivatkozas"];
  /** A nyugta, amelyre a befizetés került; ha nincs, a befizetés nincs a könyvelésben. */
  nyugtaId?: string;
  /** A kettőzés elleni ellenőrzés kiszűrte (nem került be még egyszer a könyvelésbe). */
  kiszurve?: boolean;
}

type UjTetel = Omit<SessionPayment, "key" | "gyulekezetId" | "hivatkozas" | "nyugtaId" | "kiszurve"> & { key?: string; valasz?: BefizetesValasz };

interface PaymentSessionValue {
  entries: SessionPayment[];
  /** Minden rögzített befizetés után nő - az oldalak ebből tudják, hogy frissíteniük kell az adataikat. */
  version: number;
  /** A mostani nyugta(-munkamenet) azonosítója: a befizetésekkel együtt megy a szervernek. */
  munkamenet: string;
  /** Rögzít egy befizetést; ha "key" is meg van adva és már van ilyen bejegyzés, azt írja át (pl. módosított ajándék-befizetés). */
  record: (p: UjTetel) => void;
  remove: (key: string) => void;
  /** Törölt befizetés kivétele az összesítőből (a befizetés azonosítója alapján). */
  removeBefizetes: (hivatkozasId: string) => void;
  clear: () => void;
  /** Befizetés módosítása / törlése után: az összesítő és az oldalak újraolvassák az adatokat. */
  frissit: () => void;
  /** A szerver figyelmeztetése (pl. már használt nyugtaszám). */
  figyelmeztetes: string | null;
  setFigyelmeztetes: (s: string | null) => void;
}

const STORAGE_KEY = "befizetesek-munkamenet";
const AZONOSITO_KEY = "befizetesek-munkamenet-azonosito";
const PaymentSessionContext = createContext<PaymentSessionValue | null>(null);

function readStored(): SessionPayment[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SessionPayment[]) : [];
  } catch {
    return [];
  }
}

const ujAzonosito = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function readAzonosito(): string {
  try {
    return sessionStorage.getItem(AZONOSITO_KEY) || ujAzonosito();
  } catch {
    return ujAzonosito();
  }
}

/** Az aktuális munkamenetben rögzített befizetések összesítője (a nyugtára kerülő végösszeghez) és a frissítés-jelző. */
export function PaymentSessionProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<SessionPayment[]>(readStored);
  const [version, setVersion] = useState(0);
  const [munkamenet, setMunkamenet] = useState(readAzonosito);
  const [figyelmeztetes, setFigyelmeztetes] = useState<string | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
      sessionStorage.setItem(AZONOSITO_KEY, munkamenet);
    } catch {
      // tárolás nélkül is működik, csak oldalfrissítéskor elvész az összesítő
    }
  }, [entries, munkamenet]);

  const record = useCallback(({ valasz, ...p }: UjTetel) => {
    if (valasz?.nyugta?.figyelmeztetes) setFigyelmeztetes(valasz.nyugta.figyelmeztetes);
    setEntries((prev) => {
      const key = p.key ?? `${Date.now()}-${prev.length}-${Math.random().toString(36).slice(2, 7)}`;
      const regi = prev.find((e) => e.key === key);
      const uj: SessionPayment = {
        ...p,
        key,
        gyulekezetId: valasz?.gyulekezetId ?? regi?.gyulekezetId,
        hivatkozas: valasz?.hivatkozas ?? regi?.hivatkozas,
        nyugtaId: valasz?.nyugta?.id ?? regi?.nyugtaId,
        kiszurve: valasz?.ellenorzes ? true : valasz?.nyugta ? false : regi?.kiszurve,
      };
      // ha a szerver új nyugtát nyitott (pl. másnap), a gyülekezet előző nyugtájának tételei nem ehhez tartoznak
      const marad = valasz?.nyugta ? prev.filter((e) => e.key === key || e.gyulekezetId !== uj.gyulekezetId || !e.nyugtaId || e.nyugtaId === uj.nyugtaId) : prev;
      return regi ? marad.map((e) => (e.key === key ? uj : e)) : [...marad, uj];
    });
    setVersion((v) => v + 1);
  }, []);
  const frissit = useCallback(() => setVersion((v) => v + 1), []);
  const remove = useCallback(
    (key: string) => {
      setEntries((prev) => prev.filter((e) => e.key !== key));
      frissit();
    },
    [frissit],
  );
  const removeBefizetes = useCallback(
    (hivatkozasId: string) => {
      setEntries((prev) => prev.filter((e) => e.hivatkozas?.id !== hivatkozasId));
      frissit();
    },
    [frissit],
  );
  const clear = useCallback(() => {
    setEntries([]);
    setMunkamenet(ujAzonosito());
    setFigyelmeztetes(null);
  }, []);

  const value = useMemo(
    () => ({ entries, version, munkamenet, record, remove, removeBefizetes, clear, frissit, figyelmeztetes, setFigyelmeztetes }),
    [entries, version, munkamenet, record, remove, removeBefizetes, clear, frissit, figyelmeztetes],
  );
  return <PaymentSessionContext.Provider value={value}>{children}</PaymentSessionContext.Provider>;
}

export function usePaymentSession(): PaymentSessionValue {
  const ctx = useContext(PaymentSessionContext);
  if (!ctx) throw new Error("usePaymentSession a PaymentSessionProvider-en belül használható");
  return ctx;
}

/** Újratölti az oldal adatait, amint (bárhol) egy befizetés rögzítésre kerül - böngészőfrissítés nélkül. */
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
