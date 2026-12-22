import { useState, type ComponentType, type SVGProps } from "react";
import { useSearchParams } from "react-router-dom";
import { useGyulekezetek } from "../components/GyulekezetSelect";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { useAuth } from "../context/AuthContext";
import { canEditGyulekezet } from "./types";
import { EvMezo } from "../pages/konyveles/EvMezo";
import { TabSav, type FulDef, type Szin } from "../components/ui/Modul";
import { IconChevronRight, IconPrinter } from "../components/icons";

/**
 * A gyülekezet- és évválasztás, valamint a fül (az URL-ben is megőrizve) a Raktár és a Munkanapló oldalakhoz;
 * ugyanaz a minta, mint a Könyvelés és az Iktató oldalon.
 */
export function useGyulEv<F extends string>(fulek: readonly { id: F }[], alapFul: F) {
  const { user } = useAuth();
  const gyulekezetek = useGyulekezetek();
  const [kivalasztott, setKivalasztott] = useSelectedGyulekezet();
  const [params, setParams] = useSearchParams();
  const ful: F = fulek.some((f) => f.id === params.get("ful")) ? (params.get("ful") as F) : alapFul;
  const evParam = Number(params.get("ev"));
  const [ev, setEvAllapot] = useState(evParam >= 2000 && evParam <= 2100 ? evParam : new Date().getFullYear());
  const setEv = (v: number) => {
    if (!(v >= 2000 && v <= 2100)) return;
    setEvAllapot(v);
    const p = new URLSearchParams(params);
    p.set("ev", String(v));
    setParams(p, { replace: true });
  };
  const setFul = (f: F) => {
    const p = new URLSearchParams(params);
    p.set("ful", f);
    setParams(p, { replace: true });
  };
  const gyulekezet = gyulekezetek.find((g) => g.id === kivalasztott) ?? gyulekezetek[0];
  const gyulekezetId = gyulekezet?.id ?? "";
  return { gyulekezetek, gyulekezet, gyulekezetId, setKivalasztott, szerkeszthet: canEditGyulekezet(user, gyulekezetId), ev, setEv, ful, setFul };
}

/**
 * Az évválasztó: léptető nyilak és a begépelhető évmező (EvMezo). A nyilak csak az érvényes (2000-2100) tartományon belül lépnek;
 * a viselkedés (setEv) ugyanaz, mint a mezőbe írásnál.
 */
export function EvValaszto({ ev, setEv }: { ev: number; setEv: (v: number) => void }) {
  const lep = (d: number) => {
    const v = ev + d;
    if (v >= 2000 && v <= 2100) setEv(v);
  };
  return (
    <div className="kv-ev">
      <button type="button" className="btn-icon" onClick={() => lep(-1)} disabled={ev <= 2000} aria-label="Előző év" title="Előző év">
        <IconChevronRight className="kv-ev-lepteto-ba" />
      </button>
      <div className="field">
        <label>Év</label>
        <EvMezo ev={ev} setEv={setEv} />
      </div>
      <button type="button" className="btn-icon" onClick={() => lep(1)} disabled={ev >= 2100} aria-label="Következő év" title="Következő év">
        <IconChevronRight />
      </button>
    </div>
  );
}

/**
 * Oldalfej: ikon + cím + gyülekezet, gyülekezet-választó, évszám és a fülek. `evNelkul`: az évválasztó elrejtése.
 * A Könyvelés, Iktató, Raktár és Munkanapló oldal közös fejléce.
 */
export function OldalFej<F extends string>({
  cim, alcim, ikon, szin = "teal", gyulekezetek, gyulekezetId, setKivalasztott, ev, setEv, evNelkul, fulek, ful, setFul, fulCimke,
}: {
  cim: string;
  alcim?: string;
  ikon?: ComponentType<SVGProps<SVGSVGElement>>;
  szin?: Szin;
  gyulekezetek: { id: string; nev: string }[];
  gyulekezetId: string;
  setKivalasztott: (id: string) => void;
  ev: number;
  setEv: (v: number) => void;
  evNelkul?: boolean;
  fulek: readonly FulDef<F>[];
  ful: F;
  setFul: (f: F) => void;
  fulCimke?: string;
}) {
  const Ikon = ikon;
  return (
    <>
      <div className="kv-oldalfej">
        <div className="kv-oldalfej-cim">
          {Ikon && (
            <span className={`icon-tile icon-tile--${szin}`} style={{ width: 48, height: 48, borderRadius: 14 }}>
              <Ikon style={{ width: 24, height: 24 }} />
            </span>
          )}
          <div style={{ minWidth: 0 }}>
            <h1>{cim}</h1>
            {alcim && <div className="kv-oldalfej-alcim">{alcim}</div>}
          </div>
        </div>
        <div className="kv-oldalfej-vezerlok">
          {gyulekezetek.length > 1 && (
            <div className="field kv-oldalfej-gyulekezet">
              <label>Gyülekezet</label>
              <select value={gyulekezetId} onChange={(e) => setKivalasztott(e.target.value)}>
                {gyulekezetek.map((g) => (
                  <option key={g.id} value={g.id}>{g.nev}</option>
                ))}
              </select>
            </div>
          )}
          {!evNelkul && <EvValaszto ev={ev} setEv={setEv} />}
        </div>
      </div>
      <TabSav fulek={fulek} ful={ful} setFul={setFul} cimke={fulCimke ?? cim} />
    </>
  );
}

/** HTML-biztos szöveg a nyomtatványokhoz. */
export const esc = (s: string | null | undefined) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Lej összeg: 12 345,60 */
export const lej = (v: number) => v.toLocaleString("hu-HU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** ÉÉÉÉ-HH-NN -> NN.HH.ÉÉÉÉ */
export const datumRo = (iso: string) => {
  const [e, h, n] = iso.split("-");
  return `${n}.${h}.${e}`;
};

export const hibaSzoveg = (e: unknown) => (e instanceof Error ? e.message : "A művelet nem sikerült");

/** Szám beírása: tizedesvesszővel és ponttal is, üres = null. */
export function szamBol(s: string): number | null {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** A statikus kártya (cím + leírás + mezők és gomb) a nyomtatási központokhoz; a függvényen kívül, hogy beíráskor ne vesszen el a fókusz. */
export function Kartya({ cim, leiras, children }: { cim: string; leiras: string; children: React.ReactNode }) {
  return (
    <div className="card kv-nyomtat-kartya">
      <div className="kv-nyomtat-fej">
        <span className="icon-tile icon-tile--blue">
          <IconPrinter style={{ width: 20, height: 20 }} />
        </span>
        <div style={{ minWidth: 0 }}>
          <strong>{cim}</strong>
          <div className="kv-fej-leiras">{leiras}</div>
        </div>
      </div>
      <div className="kv-nyomtat-mezok">{children}</div>
    </div>
  );
}

/** Nyomtatás gomb a Kartya mezősorában: a mezők aljához igazodik. */
export function NyomtatGomb({ onClick, disabled, felirat = "Nyomtatás" }: { onClick: () => void; disabled?: boolean; felirat?: string }) {
  return (
    <button type="button" className="btn" onClick={onClick} disabled={disabled}>
      <IconPrinter style={{ width: 20, height: 20 }} />
      {felirat}
    </button>
  );
}
