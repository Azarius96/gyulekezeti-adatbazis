import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { UrlapFej, UrlapLab, Uzenet } from "../../components/ui/Modul";

export interface Jovahagyas {
  gyulesDatuma: string | null;
  hatarozatSzam: string | null;
  iktatoszam: string | null;
  emeiIktatoszam: string | null;
}

/** A presbiteri gyűlés jóváhagyásának adatai (dátum, határozatszám, iktatószámok) a költségvetéshez és a számadáshoz. */
export function JovahagyasUrlap({
  gyulekezetId, ev, tipus, cim, kezdeti, szerkeszthet, mentve,
}: {
  gyulekezetId: string;
  ev: number;
  tipus: string;
  cim: string;
  kezdeti: Jovahagyas | null;
  szerkeszthet: boolean;
  mentve: (j: Jovahagyas) => void;
}) {
  const ures: Jovahagyas = { gyulesDatuma: null, hatarozatSzam: null, iktatoszam: null, emeiIktatoszam: null };
  const [j, setJ] = useState<Jovahagyas>(kezdeti ?? ures);
  const [uzenet, setUzenet] = useState<string | null>(null);
  useEffect(() => {
    setJ(kezdeti ?? ures);
    setUzenet(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kezdeti, tipus]);

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    if (!szerkeszthet) return;
    try {
      await api.put("/api/konyveles/jovahagyas", { gyulekezetId, ev, tipus, ...j });
      mentve(j);
      setUzenet("Mentve");
    } catch (e) {
      setUzenet(e instanceof Error ? e.message : "A mentés nem sikerült");
    }
  }

  const mezo = (kulcs: keyof Jovahagyas, cimke: string, tip = "text") => (
    <div className="field kv-s3">
      <label>{cimke}</label>
      <input type={tip} disabled={!szerkeszthet} value={j[kulcs] ?? ""} onChange={(e) => setJ({ ...j, [kulcs]: e.target.value || null })} />
    </div>
  );

  return (
    <form className="card stack kv-urlap" onSubmit={ment}>
      <UrlapFej cim={cim} />
      <div className="kv-racs">
        {mezo("gyulesDatuma", "Presbiteri gyűlés dátuma", "date")}
        {mezo("hatarozatSzam", "Határozat száma")}
        {mezo("iktatoszam", "Egyházközségi iktatószám")}
        {mezo("emeiIktatoszam", "Egyházmegyei iktatószám")}
      </div>
      {/* a mintafájlból örökölt, előző évi dátum különben a nyomtatott számadásra kerülne */}
      {tipus === "SZAMADAS" && j.gyulesDatuma && j.gyulesDatuma < `${ev}-12-01` && (
        <Uzenet tone="hiba">
          Ez a dátum korábbi, mint a(z) {ev}. év lezárása. A számadás jóváhagyása az év végén vagy a következő év elején történik – ellenőrizd a dátumot, a határozat számát és az iktatószámot.
        </Uzenet>
      )}
      {uzenet && <Uzenet tone={uzenet === "Mentve" ? "ok" : "hiba"}>{uzenet}</Uzenet>}
      {szerkeszthet && (
        <UrlapLab>
          <button type="submit" className="btn btn-secondary">Mentés</button>
        </UrlapLab>
      )}
    </form>
  );
}
