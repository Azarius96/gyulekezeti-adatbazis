import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { NYOMTATAS_ALAP_CSS } from "../../lib/nyomtatas";
import { hibaSzoveg } from "../../lib/gyulEv";
import { SzakaszFej, Uzenet, Valto } from "../../components/ui/Modul";
import { IconPrinter } from "../../components/icons";
import { PageLoader } from "../../components/Loading";
import { useLekeres, type JelentesAdat, type OsszesitoAdat } from "./common";
import { JELENTES_CSS, jelentesNyomtat, jelentesOldalak, type JelentesBemenet } from "./jelentesNyomtatvany";

/** Az előnézet ugyanazt a lapokra bontott dokumentumot mutatja, ami nyomtatódik, a képernyő szélességéhez kicsinyítve. */
function Elonezet({ bemenet }: { bemenet: JelentesBemenet }) {
  const doboz = useRef<HTMLDivElement>(null);
  const gazda = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const d = doboz.current;
    const g = gazda.current;
    if (!d || !g) return;
    const arnyek = g.shadowRoot ?? g.attachShadow({ mode: "open" });
    arnyek.innerHTML = `<style>${NYOMTATAS_ALAP_CSS} ${JELENTES_CSS}
      .lap { background: transparent; }
      .lap > .oldal { width: 180mm; box-sizing: content-box; padding: 12mm 15mm; margin: 0 0 6mm; background: #fff; box-shadow: 0 1px 6px rgba(0,0,0,.35); }
    </style><div class="lap" lang="hu">${jelentesOldalak(bemenet)}</div>`;
    // 210 mm a lap szélessége (96 dpi: 1 mm = 3,7795 px)
    const meretez = () => (g.style.zoom = String(Math.min(1, d.clientWidth / (210 * 3.7795 + 4))));
    meretez();
    const figyelo = typeof ResizeObserver !== "undefined" ? new ResizeObserver(meretez) : null;
    figyelo?.observe(d);
    return () => figyelo?.disconnect();
  }, [bemenet]);
  return (
    <div ref={doboz} style={{ overflow: "hidden" }}>
      <div ref={gazda} data-testid="jelentes-elonezet" style={{ width: "210mm", margin: "0 auto" }} />
    </div>
  );
}

export function JelentesFul({ gyulekezetId, gyulekezetNev, ev }: { gyulekezetId: string; gyulekezetNev: string; ev: number }) {
  const [mod, setMod] = useState<"ev" | "ossz">("ev");
  const [tol, setTol] = useState(ev - 1);
  const osszTol = Math.min(Math.max(tol, ev - 9, 2000), ev);
  const egy = useLekeres<JelentesAdat>(mod === "ev" ? `/api/munkanaplo/jelentes?gyulekezetId=${gyulekezetId}&ev=${ev}` : null);
  const [ossz, setOssz] = useState<{ kulcs: string; adat: OsszesitoAdat } | null>(null);
  const [osszHiba, setOsszHiba] = useState<string | null>(null);
  const kulcs = `${gyulekezetId}|${osszTol}|${ev}`;
  useEffect(() => {
    if (mod !== "ossz") return;
    let aktiv = true;
    setOsszHiba(null);
    api
      .get<OsszesitoAdat>(`/api/munkanaplo/osszesito?gyulekezetId=${gyulekezetId}&tol=${osszTol}&ig=${ev}`)
      .then((a) => aktiv && setOssz({ kulcs: `${gyulekezetId}|${osszTol}|${ev}`, adat: a }))
      .catch((e) => aktiv && setOsszHiba(hibaSzoveg(e)));
    return () => {
      aktiv = false;
    };
  }, [mod, gyulekezetId, osszTol, ev]);

  const osszAdat = ossz && ossz.kulcs === kulcs ? ossz.adat : null;
  const forrasAdat = mod === "ev" ? egy.adat : osszAdat;
  // a lapozás mérése csak akkor fusson újra, ha az adat változik
  const [bemenet, setBemenet] = useState<JelentesBemenet | null>(null);
  useEffect(() => {
    setBemenet(forrasAdat ? { evFelirat: mod === "ev" ? String(ev) : "ÖSSZESÍTŐ", ertekek: forrasAdat.ertekek, d: forrasAdat.szarmaztatott } : null);
  }, [forrasAdat, mod, ev]);
  const hiba = mod === "ev" ? egy.hiba : osszHiba;

  return (
    <div className="stack">
      <SzakaszFej cim={`Lelkészi jelentés ${mod === "ev" ? ev : `– összesítő ${osszTol}–${ev}`}`} leiras="A hivatalos űrlap szövegével és sorrendjében, A4-es lapokon. Az értékeket az Adatlap fülön lehet beírni vagy javítani.">
        <button className="btn" disabled={!bemenet} onClick={() => bemenet && jelentesNyomtat(bemenet, `Lelkészi jelentés ${mod === "ev" ? ev : `${osszTol}-${ev}`} – ${gyulekezetNev}`)}>
          <IconPrinter style={{ width: 20, height: 20 }} />
          Nyomtatás
        </button>
      </SzakaszFej>
      <div className="card row" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <Valto cimke="A jelentés fajtája" ertek={mod} setErtek={setMod} lehetosegek={[{ id: "ev", cim: "Évi jelentés" }, { id: "ossz", cim: "Összesítő" }]} />
        {mod === "ossz" && (
          <div className="field" style={{ width: 140 }}>
            <label htmlFor="mn-ossz-tol">Kezdő év</label>
            <select id="mn-ossz-tol" value={osszTol} onChange={(e) => setTol(Number(e.target.value))}>
              {Array.from({ length: Math.min(10, ev - 1999) }, (_, i) => ev - i).map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>
        )}
      </div>
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
      {mod === "ev" && egy.adat?.figyelmeztetesek.map((f) => <Uzenet key={f} tone="figyelem">{f}</Uzenet>)}
      {!bemenet && !hiba && <PageLoader compact />}
      {bemenet && <Elonezet bemenet={bemenet} />}
    </div>
  );
}
