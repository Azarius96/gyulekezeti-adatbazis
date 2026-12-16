import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { irasKepFeldolgoz, irasKepLetolt } from "../lib/irasKep";

/** Feltöltött kép (pecsét vagy aláírás) a megadott végpontról; `null`, ha nincs vagy nem érhető el. */
export function useIrasKep(url: string | null): [string | null, (v: string | null) => void] {
  const [kep, setKep] = useState<string | null>(null);
  useEffect(() => {
    let aktiv = true;
    setKep(null);
    if (url) irasKepLetolt(url).then((v) => aktiv && setKep(v));
    return () => { aktiv = false; };
  }, [url]);
  return [kep, setKep];
}

interface Props {
  cimke: string;
  url: string;
  kep: string | null;
  onValtozas: (kep: string | null) => void;
}

/** Egy kép feltöltése, cseréje, törlése. */
export function IrasKepMezo({ cimke, url, kep, onValtozas }: Props) {
  const [hiba, setHiba] = useState<string | null>(null);
  const [foglalt, setFoglalt] = useState(false);
  const bemenet = useRef<HTMLInputElement>(null);

  async function fut(muvelet: () => Promise<void>) {
    setHiba(null);
    setFoglalt(true);
    try {
      await muvelet();
    } catch (e) {
      setHiba(e instanceof Error ? e.message : "A művelet nem sikerült");
    } finally {
      setFoglalt(false);
      if (bemenet.current) bemenet.current.value = "";
    }
  }

  const feltolt = (file: File) =>
    fut(async () => {
      const adat = await irasKepFeldolgoz(file);
      await api.put(url, { adat });
      onValtozas(adat);
    });
  const torol = () =>
    fut(async () => {
      await api.delete(url);
      onValtozas(null);
    });

  return (
    <div className="field" style={{ flex: 1 }}>
      <label>{cimke}</label>
      <div className="row" style={{ gap: 10, alignItems: "center" }}>
        {kep ? (
          <img src={kep} alt={cimke} style={{ width: 90, height: 60, objectFit: "contain", background: "#fff", borderRadius: 8, padding: 4 }} />
        ) : (
          <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>nincs feltöltve</span>
        )}
        <button type="button" className="btn btn-secondary btn-sm" disabled={foglalt} onClick={() => bemenet.current?.click()}>
          {kep ? "Csere" : "Feltöltés"}
        </button>
        {kep && (
          <button type="button" className="btn btn-secondary btn-sm" disabled={foglalt} onClick={torol}>
            Törlés
          </button>
        )}
      </div>
      {hiba && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{hiba}</span>}
      <input ref={bemenet} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files?.[0] && feltolt(e.target.files[0])} />
    </div>
  );
}
