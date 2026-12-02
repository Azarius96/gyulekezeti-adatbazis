import { MEGYEK } from "../lib/megyek";

/** A gyülekezet kétnyelvű alapadatai: név, település és cím magyarul és románul; a postacím (irányítószám) és az adószám csak egy-egy. */
export interface AlapadatErtekek {
  nev: string;
  nevRo: string;
  telepulesHu: string;
  telepulesRo: string;
  cimHu: string;
  cimRo: string;
  postaiCim: string;
  megyeKod: string;
  codFiscal: string;
  /** A vegyes vallású családok a román hangzású nevekből is következtethetők-e (gyülekezetenként kapcsolható). */
  vegyesNevekbol: boolean;
}

export const URES_ALAPADAT: AlapadatErtekek = { nev: "", nevRo: "", telepulesHu: "", telepulesRo: "", cimHu: "", cimRo: "", postaiCim: "", megyeKod: "", codFiscal: "", vegyesNevekbol: false };

interface GyulekezetAdatok {
  nev: string;
  nevRo?: string | null;
  telepulesHu?: string | null;
  telepulesRo?: string | null;
  publicAddress?: string | null;
  cimRo?: string | null;
  postaiCim?: string | null;
  megyeKod?: string | null;
  codFiscal?: string | null;
  vegyesNevekbol?: boolean;
}

export function alapadatBetoltes(g: GyulekezetAdatok): AlapadatErtekek {
  return {
    nev: g.nev,
    nevRo: g.nevRo ?? "",
    telepulesHu: g.telepulesHu ?? "",
    telepulesRo: g.telepulesRo ?? "",
    cimHu: g.publicAddress ?? "",
    cimRo: g.cimRo ?? "",
    postaiCim: g.postaiCim ?? "",
    megyeKod: g.megyeKod ?? "",
    codFiscal: g.codFiscal ?? "",
    vegyesNevekbol: g.vegyesNevekbol ?? false,
  };
}

/** A szerver által várt mező-nevekre képezi le az űrlap értékeit (az üres szöveg null). */
export function alapadatKuldes(a: AlapadatErtekek) {
  const v = (s: string) => s.trim() || null;
  return {
    nev: a.nev.trim(),
    nevRo: v(a.nevRo),
    telepulesHu: v(a.telepulesHu),
    telepulesRo: v(a.telepulesRo),
    publicAddress: v(a.cimHu),
    cimRo: v(a.cimRo),
    postaiCim: v(a.postaiCim),
    megyeKod: v(a.megyeKod),
    codFiscal: v(a.codFiscal),
    vegyesNevekbol: a.vegyesNevekbol,
  };
}

/**
 * Az alapadatok egyszerűsített űrlapja: egymás mellett a magyar és a román oszlop (név, település, cím), alatta a nyelvfüggetlen
 * postacím és adószám.
 */
export function AlapadatMezok({ ertek, onChange }: { ertek: AlapadatErtekek; onChange: (a: AlapadatErtekek) => void }) {
  const set = (k: keyof AlapadatErtekek) => (e: { target: { value: string } }) => onChange({ ...ertek, [k]: e.target.value });
  return (
    <div className="stack">
      <div className="row" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="stack" style={{ flex: "1 1 280px" }}>
          <h3 style={{ margin: 0, fontSize: "var(--font-size-sm)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Magyarul</h3>
          <div className="field">
            <label>Gyülekezet neve</label>
            <input required value={ertek.nev} onChange={set("nev")} placeholder="pl. Búzásbocsárdi Református Egyházközség" />
          </div>
          <div className="field">
            <label>Település</label>
            <input value={ertek.telepulesHu} onChange={set("telepulesHu")} placeholder="pl. Búzásbocsárd" />
          </div>
          <div className="field">
            <label>Cím</label>
            <input value={ertek.cimHu} onChange={set("cimHu")} placeholder="pl. Petőfi Sándor 4" />
          </div>
        </div>
        <div className="stack" style={{ flex: "1 1 280px" }}>
          <h3 style={{ margin: 0, fontSize: "var(--font-size-sm)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Románul</h3>
          <div className="field">
            <label>Gyülekezet neve</label>
            <input value={ertek.nevRo} onChange={set("nevRo")} placeholder="pl. Parohia Reformată Bucerdea Grânoasă" />
          </div>
          <div className="field">
            <label>Település</label>
            <input value={ertek.telepulesRo} onChange={set("telepulesRo")} placeholder="pl. Bucerdea Grânoasă" />
          </div>
          <div className="field">
            <label>Cím</label>
            <input value={ertek.cimRo} onChange={set("cimRo")} placeholder="pl. str. Petőfi Sándor nr. 4" />
          </div>
        </div>
      </div>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <div className="field" style={{ flex: "1 1 200px" }}>
          <label>Megye (județ)</label>
          <select value={ertek.megyeKod} onChange={set("megyeKod")}>
            <option value="">— nincs kiválasztva —</option>
            {MEGYEK.map((m) => (
              <option key={m.kod} value={m.kod}>{m.hu} / {m.ro} ({m.kod})</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ flex: "1 1 200px" }}>
          <label>Postacím (irányítószám)</label>
          <input value={ertek.postaiCim} onChange={set("postaiCim")} placeholder="pl. 517261" />
        </div>
        <div className="field" style={{ flex: "1 1 200px" }}>
          <label>Adószám (Cod fiscal / C.U.I.)</label>
          <input value={ertek.codFiscal} onChange={set("codFiscal")} placeholder="pl. 10341226" />
        </div>
      </div>
      <label className="row" style={{ gap: 8, alignItems: "flex-start" }}>
        <input type="checkbox" checked={ertek.vegyesNevekbol} onChange={(e) => onChange({ ...ertek, vegyesNevekbol: e.target.checked })} style={{ marginTop: 4 }} />
        <span>
          Vegyes vallású családok következtetése román hangzású nevekből
          <span style={{ display: "block", color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
            Ahol nincs rögzítve a vallás, a család vegyesnek számít, ha a magyar nevek mellett román hangzású név is szerepel. A családnál kézzel bármikor felülírható.
          </span>
        </span>
      </label>
    </div>
  );
}
