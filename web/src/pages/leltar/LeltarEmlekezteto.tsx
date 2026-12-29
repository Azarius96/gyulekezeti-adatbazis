import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { maiNap } from "../../lib/datum";
import { IconPrinter } from "../../components/icons";
import { Visszajelzes } from "../konyveles/NyomtatasEmlekezteto";
import { megjelol, useNyomtatasAllapot, useNyomtatasMuvelet } from "../konyveles/useNyomtatas";
import { kiseroNyomtat } from "../raktar/nyomtatvanyok";
import type { Bizonylat, BizonylatAdat, Cikk } from "../raktar/common";
import { hatarozatok, type Targy } from "./common";
import { alapeszkozLapok, selejtezesiJegyzokonyv } from "./nyomtatvanyok";
import { LELTAR_REND, leltarTeendok, type LeltarTeendo, type Resz } from "./leltarRend";
import "../konyveles/nyomtatas.css";

/** Az idei és a tavalyi bizonylatok és az anyagok száma; a `frissit` változásakor újraolvas. */
function useRaktarAdat(gyulekezetId: string, kell: boolean, frissit: string) {
  const [adat, setAdat] = useState<{ id: string; bizonylatok: Bizonylat[]; cikkDb: number } | null>(null);
  useEffect(() => {
    if (!kell || !gyulekezetId) return;
    let aktiv = true;
    const ev = Number(maiNap().slice(0, 4));
    const biz = (e: number) => api.get<BizonylatAdat>(`/api/raktar/bizonylatok?gyulekezetId=${gyulekezetId}&ev=${e}`);
    Promise.all([biz(ev), biz(ev - 1), api.get<{ cikkek: Cikk[] }>(`/api/raktar/cikkek?gyulekezetId=${gyulekezetId}`)])
      .then(([a, b, c]) => aktiv && setAdat({ id: gyulekezetId, bizonylatok: [...a.bizonylatok, ...b.bizonylatok], cikkDb: c.cikkek.length }))
      // az emlékeztető nem akadályozhatja a munkát
      .catch(() => {});
    return () => {
      aktiv = false;
    };
  }, [gyulekezetId, kell, frissit]);
  return adat?.id === gyulekezetId ? adat : null;
}

/** Mi vár nyomtatásra a leltárban vagy az anyagraktárban. Ha nincs teendő, nem jelenik meg. */
export function LeltarEmlekezteto({ gyulekezetId, gyulekezetNev, resz, targyak, frissit = "" }: {
  gyulekezetId: string;
  gyulekezetNev: string;
  resz: Resz;
  targyak?: Targy[];
  frissit?: string;
}) {
  const ev = Number(maiNap().slice(0, 4));
  const allapot = useNyomtatasAllapot(gyulekezetId, ev);
  const muvelet = useNyomtatasMuvelet(gyulekezetId);
  const raktar = useRaktarAdat(gyulekezetId, resz === "raktar", frissit);
  if (!allapot?.szerkeszthet || (resz === "leltar" ? !targyak : !raktar)) return null;

  const lista = hatarozatok(targyak ?? []);
  const teendok = leltarTeendok({
    resz, jelek: allapot.jelek, ma: maiNap(), bevezetve: allapot.bevezetve, targyak, hatarozatok: lista,
    bizonylatok: raktar?.bizonylatok, cikkDb: raktar?.cikkDb,
  });
  const azonnali = teendok.filter((t) => LELTAR_REND.find((r) => r.fajta === t.fajta)!.mikor === "azonnal");
  const eves = teendok.filter((t) => !azonnali.includes(t));
  if (teendok.length === 0 && !muvelet.utolso && !muvelet.hiba) return null;

  function nyomtat(t: LeltarTeendo) {
    if (t.fajta === "raktarbizonylat") {
      const b = raktar?.bizonylatok.find((x) => x.id === t.id);
      if (b) kiseroNyomtat(gyulekezetNev, b);
    } else if (t.fajta === "selejtezes") {
      const h = lista.find((x) => x.kulcs === t.id);
      if (h) selejtezesiJegyzokonyv(gyulekezetNev, h);
    } else if (t.fajta === "eszkozlap") {
      const targy = targyak?.find((x) => x.id === t.id);
      if (targy) alapeszkozLapok(gyulekezetNev, [targy], null);
    }
    void megjelol(gyulekezetId, [t.jel]);
  }

  return (
    <div className="card nyomt-emlek">
      {teendok.length > 0 && <div className="nyomt-cim">Nyomtatásra vár</div>}
      {azonnali.slice(0, 3).map((t) => (
        <div key={t.jel.fajta + t.jel.kulcs} className="nyomt-sor" role="status">
          <span><strong>{t.cim}</strong>{t.modosult ? " (módosult)" : ""}</span>
          <button type="button" className="btn btn-sm" onClick={() => nyomtat(t)}>
            <IconPrinter aria-hidden="true" style={{ width: 16, height: 16 }} /> Nyomtatás
          </button>
          <button type="button" className="nyomt-link" onClick={() => muvelet.elrejt(t.cim, [t.jel])}>elrejtés</button>
        </div>
      ))}
      {azonnali.length > 3 && <div>+{azonnali.length - 3} további</div>}
      {eves.length > 0 && (
        <div className="nyomt-sor">
          <strong className="nyomt-idoszak">{eves[0].ev}. évi leltározás</strong>
          {eves.map((t) => (
            <span key={t.fajta} className="nyomt-csoport">
              {t.cim}
              <button type="button" className="nyomt-link" title="Kinyomtatva vagy nem kell: lekerül a listáról" onClick={() => muvelet.elrejt(`${t.cim} · ${t.ev}`, [t.jel])}>
                megvan
              </button>
            </span>
          ))}
          <Link className="btn btn-sm" to={`/${resz}?ful=nyomtatas&ev=${eves[0].ev}`}>
            <IconPrinter aria-hidden="true" style={{ width: 16, height: 16 }} /> Nyomtatás
          </Link>
        </div>
      )}
      <Visszajelzes muvelet={muvelet} />
    </div>
  );
}

/** A „mit mikor kell nyomtatni” lista a Nyomtatás fülön. */
export function LeltarRendLista({ resz }: { resz: Resz }) {
  return (
    <details className="card nyomt-emlek">
      <summary><strong>Mit mikor kell nyomtatni?</strong></summary>
      {([["azonnal", "Azonnal, a művelet után"], ["evvege", "Év végén (decemberben)"]] as const).map(([mikor, cim]) => (
        <div key={mikor}>
          <div className="nyomt-cim">{cim}</div>
          <ul>
            {LELTAR_REND.filter((r) => r.resz === resz && r.mikor === mikor).map((r) => (
              <li key={r.fajta}><strong>{r.cim}</strong> – {r.leiras}</li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  );
}
