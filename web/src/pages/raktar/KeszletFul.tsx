import { useState } from "react";
import { api } from "../../lib/api";
import { hibaSzoveg, lej, szamBol } from "../../lib/gyulEv";
import type { Cikk } from "./common";
import { IkonGomb, Pill, SzakaszFej, TablaKartya, UresSor, UrlapFej, UrlapLab, Uzenet, KisStat } from "../../components/ui/Modul";
import { IconBox, IconPencil, IconTrash } from "../../components/icons";

interface Urlap { id: string | null; nev: string; megjegyzes: string; mertekEgyseg: string; egysegar: string; targycsoport: string }
const uresUrlap = (): Urlap => ({ id: null, nev: "", megjegyzes: "", mertekEgyseg: "db", egysegar: "", targycsoport: "" });

/** Készletlap (Keszlet): az anyagok, mértékegységük és egységáruk; a készletet és az értéket a bevételek és kiadások adják. */
export function KeszletFul({ gyulekezetId, cikkek, szerkeszthet, betolt }: { gyulekezetId: string; cikkek: Cikk[]; szerkeszthet: boolean; betolt: () => void }) {
  const [urlap, setUrlap] = useState<Urlap>(uresUrlap);
  const [uzenet, setUzenet] = useState<string | null>(null);
  const [mentes, setMentes] = useState(false);
  const [szuro, setSzuro] = useState("");
  const szerk = urlap.id ? cikkek.find((c) => c.id === urlap.id) : undefined;
  const aranyZarolt = !!szerk && szerk.mozgasokSzama > 0;
  const osszesenErtek = cikkek.reduce((o, c) => o + Math.round(c.ertek * 100), 0) / 100;
  const q = szuro.trim().toLowerCase();
  const lathato = q ? cikkek.filter((c) => [c.megnevezes, c.targycsoport].some((v) => (v ?? "").toLowerCase().includes(q))) : cikkek;
  const csoportok = [...new Set(cikkek.map((c) => c.targycsoport).filter((x): x is string => !!x))];

  async function ment(e: React.FormEvent) {
    e.preventDefault();
    setUzenet(null);
    const egysegar = szamBol(urlap.egysegar);
    if (egysegar === null || egysegar < 0) return setUzenet("Az egységár nemnegatív szám legyen, legfeljebb két tizedessel");
    setMentes(true);
    try {
      const kozos = { nev: urlap.nev, megjegyzes: urlap.megjegyzes, mertekEgyseg: urlap.mertekEgyseg, egysegar, targycsoport: urlap.targycsoport };
      if (urlap.id) await api.patch(`/api/raktar/cikkek/${urlap.id}`, aranyZarolt ? { nev: urlap.nev, megjegyzes: urlap.megjegyzes, targycsoport: urlap.targycsoport } : kozos);
      else await api.post("/api/raktar/cikkek", { gyulekezetId, ...kozos });
      setUrlap(uresUrlap());
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    } finally {
      setMentes(false);
    }
  }

  function szerkeszt(c: Cikk) {
    setUzenet(null);
    setUrlap({ id: c.id, nev: c.nev, megjegyzes: c.megjegyzes ?? "", mertekEgyseg: c.mertekEgyseg, egysegar: String(c.egysegar).replace(".", ","), targycsoport: c.targycsoport ?? "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function torol(c: Cikk) {
    if (!window.confirm(`Törlöd az anyagot: ${c.megnevezes}? A papírkosárból visszaállítható.`)) return;
    try {
      await api.delete(`/api/raktar/cikkek/${c.id}`);
      betolt();
    } catch (err) {
      setUzenet(hibaSzoveg(err));
    }
  }

  return (
    <div className="stack">
      <SzakaszFej
        cim="Készletlap"
        leiras="Az anyag azonosítója a neve, megjegyzése, egységára és mértékegysége (az Excelhez hasonlóan): az egységár és a mértékegység a mozgások megjelenése után nem módosítható, árváltozásnál vegyél fel új anyagot. A készletet a bevételezések és a kiadások adják."
      >
        <KisStat cim="Anyagok" ertek={cikkek.length} />
        <KisStat cim="Készlet értéke összesen" ertek={`${lej(osszesenErtek)} lej`} nagy />
      </SzakaszFej>

      {szerkeszthet && (
        <form className={`card stack kv-urlap${urlap.id ? " kv-urlap--szerk" : ""}`} onSubmit={ment}>
          <UrlapFej cim={urlap.id ? `Anyag módosítása: ${szerk?.megnevezes ?? ""}` : "Új anyag felvétele"} szerkeszt={!!urlap.id} />
          <div className="kv-racs">
            <div className="field kv-s5">
              <label>Anyag megnevezése *</label>
              <input value={urlap.nev} onChange={(e) => setUrlap({ ...urlap, nev: e.target.value })} required />
            </div>
            <div className="field kv-s4">
              <label>Megjegyzés</label>
              <input value={urlap.megjegyzes} onChange={(e) => setUrlap({ ...urlap, megjegyzes: e.target.value })} />
            </div>
            <div className="field kv-s3">
              <label>Tárgycsoport (vagyonleltár)</label>
              <input list="targycsoportok" value={urlap.targycsoport} onChange={(e) => setUrlap({ ...urlap, targycsoport: e.target.value })} />
              <datalist id="targycsoportok">{csoportok.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div className="field kv-s3">
              <label>Mértékegység *</label>
              <input value={urlap.mertekEgyseg} onChange={(e) => setUrlap({ ...urlap, mertekEgyseg: e.target.value })} disabled={aranyZarolt} required />
            </div>
            <div className="field kv-s3">
              <label>Egységár (lej) *</label>
              <input value={urlap.egysegar} onChange={(e) => setUrlap({ ...urlap, egysegar: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" style={{ textAlign: "right" }} disabled={aranyZarolt} required />
            </div>
          </div>
          {aranyZarolt && <Uzenet tone="figyelem">Az egységár és a mértékegység nem módosítható, mert ehhez az anyaghoz már vannak mozgások.</Uzenet>}
          {uzenet && <Uzenet tone="hiba">{uzenet}</Uzenet>}
          <UrlapLab>
            <button className="btn" type="submit" disabled={mentes}>{urlap.id ? "Módosítás mentése" : "Anyag felvétele"}</button>
            {urlap.id && <button type="button" className="btn btn-secondary" onClick={() => setUrlap(uresUrlap())}>Mégse</button>}
          </UrlapLab>
        </form>
      )}

      <div className="kv-szuro">
        <div className="field" style={{ width: 320, maxWidth: "100%" }}>
          <label>Keresés a készletlapon</label>
          <input value={szuro} onChange={(e) => setSzuro(e.target.value)} placeholder="név, tárgycsoport…" type="search" />
        </div>
      </div>

      <TablaKartya szoveg="Készletlap">
        <table className="kv-tabla">
          <thead>
            <tr><th>S.sz</th><th>Anyag megnevezése</th><th>Tárgycsoport</th><th>M.egység</th><th className="r">Egységár</th><th className="r">Készlet</th><th className="r">Érték</th><th className="r">Mozgás</th><th /></tr>
          </thead>
          <tbody>
            {lathato.length === 0 && (
              <UresSor
                colSpan={9}
                ikon={IconBox}
                cim={cikkek.length === 0 ? "Még nincs anyag a készletlapon" : "Nincs a keresésnek megfelelő anyag"}
                leiras={cikkek.length === 0 && szerkeszthet ? "Vedd fel az első anyagot a fenti űrlappal; utána a Bevételezés fülön adhatsz hozzá készletet." : undefined}
              />
            )}
            {lathato.map((c, i) => (
              <tr key={c.id} className={urlap.id === c.id ? "kv-kijelolt" : ""}>
                <td>{i + 1}</td>
                <td className="kv-tartalom">{c.megnevezes}</td>
                <td>{c.targycsoport}</td>
                <td>{c.mertekEgyseg}</td>
                <td className="r">{lej(c.egysegar)}</td>
                <td className={`r${c.keszlet === 0 ? " kv-halvany" : ""}`} style={{ fontWeight: 700 }}>{c.keszletSzoveg}{c.keszlet === 0 && <> <Pill tone="muted">üres</Pill></>}</td>
                <td className="r">{lej(c.ertek)}</td>
                <td className="r">{c.mozgasokSzama}</td>
                <td>
                  <div className="kv-muveletek">
                    {szerkeszthet && (
                      <>
                        <IkonGomb ikon={IconPencil} cim="Szerkesztés" onClick={() => szerkeszt(c)} />
                        <IkonGomb ikon={IconTrash} cim="Törlés (papírkosárba kerül; csak érvényes mozgás nélkül)" onClick={() => torol(c)} veszely />
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablaKartya>
    </div>
  );
}
