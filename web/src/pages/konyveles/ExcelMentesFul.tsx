import { useEffect, useState } from "react";
import { API_BASE, api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { Uzenet } from "../../components/ui/Modul";

interface Fajl {
  kulcs: string;
  utvonal: string;
  leiras: string;
}

/** A gyülekezet adatai a hivatalos Excel-munkafüzetekben: bármikor vissza lehet térni az exceles vezetéshez. */
export function ExcelMentesFul({ gyulekezetId, ev }: { gyulekezetId: string; ev: number }) {
  const { user } = useAuth();
  const [fajlok, setFajlok] = useState<Fajl[] | null>(null);
  const [hiba, setHiba] = useState("");
  const [folyamatban, setFolyamatban] = useState("");
  const [figyelmeztetesek, setFigyelmeztetesek] = useState<string[]>([]);
  const lekerdezes = `gyulekezetId=${encodeURIComponent(gyulekezetId)}&ev=${ev}`;

  useEffect(() => {
    let aktiv = true;
    setFajlok(null);
    setHiba("");
    setFigyelmeztetesek([]);
    if (!user?.csakOlvaso)
      api
        .get<{ fajlok: Fajl[] }>(`/api/excel-mentes/lista?${lekerdezes}`)
        .then((r) => aktiv && setFajlok(r.fajlok))
        .catch((e: Error) => aktiv && setHiba(e.message));
    return () => {
      aktiv = false;
    };
  }, [lekerdezes, user?.csakOlvaso]);

  async function letolt(kulcs: string, utvonal: string) {
    setFolyamatban(kulcs);
    setHiba("");
    setFigyelmeztetesek([]);
    try {
      const res = await fetch(`${API_BASE}/api/excel-mentes/${utvonal}?${lekerdezes}`, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "A letöltés nem sikerült");
      const nev = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get("Content-Disposition") ?? "")?.[1];
      // fejlesztésben (külön porton futó szerver) ezek a fejlécek nem olvashatók: ilyenkor általános név marad
      setFigyelmeztetesek(JSON.parse(decodeURIComponent(res.headers.get("X-Figyelmeztetesek") ?? "%5B%5D")));
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = nev ? decodeURIComponent(nev) : kulcs === "zip" ? `Excel-mentes_${ev}.zip` : `${kulcs}_${ev}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setHiba((e as Error).message);
    } finally {
      setFolyamatban("");
    }
  }

  if (user?.csakOlvaso) return <Uzenet tone="info">Csak olvasó fiókkal az Excel-mentés nem tölthető le.</Uzenet>;

  return (
    <div className="stack">
      <Uzenet
        tone="info"
        gomb={
          <button type="button" className="btn" disabled={!!folyamatban} onClick={() => letolt("zip", "zip")}>
            {folyamatban === "zip" ? "Készül…" : `Mind letöltése (ZIP, ${ev})`}
          </button>
        }
      >
        Az eredeti Excel-munkafüzetek az alkalmazás adataival kitöltve. A ZIP-et egy mappába kicsomagolva, először az Adatok, majd a
        Kimutatások fájlt megnyitva ott folytatható a munka Excelben.
      </Uzenet>
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
      {figyelmeztetesek.length > 0 && (
        <Uzenet tone="figyelem">
          {figyelmeztetesek.map((f) => (
            <div key={f}>{f}</div>
          ))}
        </Uzenet>
      )}
      <div className="card">
        {fajlok?.map((f) => (
          <div key={f.kulcs} style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", padding: "8px 0" }}>
            <div>
              <div>{f.utvonal}</div>
              <small style={{ opacity: 0.7 }}>{f.leiras}</small>
            </div>
            <button type="button" className="btn btn-secondary" disabled={!!folyamatban} onClick={() => letolt(f.kulcs, `fajl/${f.kulcs}`)}>
              {folyamatban === f.kulcs ? "Készül…" : "Letöltés"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
