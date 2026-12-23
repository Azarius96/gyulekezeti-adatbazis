import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { beallitHitelesites, nevKulcs } from "../lib/hitelesites";
import { useFejlec } from "../pages/konyveles/common";
import { IrasKepMezo, useIrasKep } from "./PecsetAlairas";

interface Valasztas {
  pecset: boolean;
  alairas: boolean;
  keszito: boolean;
}

const URES: Valasztas = { pecset: false, alairas: false, keszito: false };

function olvas(kulcs: string): Valasztas {
  try {
    return { ...URES, ...(JSON.parse(localStorage.getItem(kulcs) ?? "{}") as Partial<Valasztas>) };
  } catch {
    return URES;
  }
}

/**
 * A nyomtatványok fölötti sáv: rákerüljön-e a pecsét és az aláírás. Csak a gyülekezet lelkésze látja
 * (a pecsétet ő kérheti le, aláírást pedig mindenki csak a sajátját teheti az iratra).
 */
export function HitelesitesSav({ gyulekezetId }: { gyulekezetId: string }) {
  const { user } = useAuth();
  const lelkesze = !!user?.roles.some((r) => r.szerepKor === "LELKESZ" && r.gyulekezetId === gyulekezetId);
  return lelkesze ? <Sav key={gyulekezetId} gyulekezetId={gyulekezetId} nev={user!.nev} /> : null;
}

function Sav({ gyulekezetId, nev }: { gyulekezetId: string; nev: string }) {
  const fejlec = useFejlec(gyulekezetId);
  const pecsetUrl = `/api/gyulekezetek/${gyulekezetId}/pecset`;
  const [pecset, setPecset] = useIrasKep(pecsetUrl);
  const [alairas, setAlairas] = useIrasKep("/api/me/alairas");
  const kulcs = `hitelesites:${gyulekezetId}`;
  const [v, setV] = useState(() => olvas(kulcs));
  const [kepek, setKepek] = useState(false);

  function valt(resz: Partial<Valasztas>) {
    const uj = { ...v, ...resz };
    setV(uj);
    localStorage.setItem(kulcs, JSON.stringify(uj));
    // ha még nincs feltöltött kép, rögtön a feltöltőt mutatjuk
    if ((resz.pecset && !pecset) || (resz.alairas && !alairas)) setKepek(true);
  }

  useEffect(() => {
    beallitHitelesites(
      v.pecset || v.alairas ? { pecset: v.pecset ? pecset : null, alairas: v.alairas ? alairas : null, keszito: v.keszito, nev } : null,
    );
    return () => beallitHitelesites(null);
  }, [v, pecset, alairas, nev]);

  const lelkeszNev = fejlec?.lelkeszNev?.trim();
  const masNev = v.alairas && !!lelkeszNev && nevKulcs(lelkeszNev) !== nevKulcs(nev);

  return (
    <div className="card hitelesites-sav">
      <div className="hitelesites-sor">
        <strong>A nyomtatványokra:</strong>
        <label>
          <input type="checkbox" checked={v.pecset} onChange={(e) => valt({ pecset: e.target.checked })} /> pecsét
        </label>
        <label>
          <input type="checkbox" checked={v.alairas} onChange={(e) => valt({ alairas: e.target.checked })} /> aláírásom
        </label>
        {v.alairas && (
          <label>
            <input type="checkbox" checked={v.keszito} onChange={(e) => valt({ keszito: e.target.checked })} /> a „Készítette” sorokra is
          </label>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setKepek((x) => !x)} aria-expanded={kepek}>
          Képek {kepek ? "▴" : "▾"}
        </button>
      </div>
      {masNev && (
        <p className="hitelesites-megj">
          A nyomtatványokon lelkipásztorként „{lelkeszNev}” szerepel, a fiókod neve „{nev}”, ezért a névvel ellátott sorokra az aláírás nem kerül rá.
        </p>
      )}
      {kepek && (
        <div className="row" style={{ flexWrap: "wrap", gap: 16 }}>
          <IrasKepMezo cimke="Pecsét (a gyülekezeté)" url={pecsetUrl} kep={pecset} onValtozas={setPecset} />
          <IrasKepMezo cimke="Aláírásom (csak én érem el)" url="/api/me/alairas" kep={alairas} onValtozas={setAlairas} />
        </div>
      )}
    </div>
  );
}
