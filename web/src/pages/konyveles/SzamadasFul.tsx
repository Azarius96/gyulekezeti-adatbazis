import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { parsePenz, penz, useFejlec, type Tabla } from "./common";
import { szamadasNyomtat, type SzamadasAdat } from "./nyomtatvanyok";
import { JovahagyasUrlap } from "./JovahagyasUrlap";
import { TablaKartya, Uzenet } from "../../components/ui/Modul";
import { PageLoader } from "../../components/Loading";
import { IconPrinter } from "../../components/icons";

interface SzamadasValasz extends SzamadasAdat {
  kassza: number;
  bank: number;
  egyenlegKulonbseg: number;
  kezi: Record<string, number>;
  hibakSzama: number;
  figyelmeztetesekSzama: number;
}

/** Az év (vagy egy időszak) számadása a 134 soros hivatalos táblában, a költségvetéshez mérve. */
export function SzamadasFul({
  gyulekezetId, gyulekezetNev, ev, tabla, szerkeszthet, hibakraUgras,
}: { gyulekezetId: string; gyulekezetNev: string; ev: number; tabla: Tabla; szerkeszthet: boolean; hibakraUgras: () => void }) {
  const [tol, setTol] = useState(`${ev}-01-01`);
  const [ig, setIg] = useState(`${ev}-12-31`);
  const [adat, setAdat] = useState<SzamadasValasz | null>(null);
  const [hiba, setHiba] = useState<string | null>(null);
  const [verzioOszlopok, setVerzioOszlopok] = useState(false);
  /** A kézi sor hibája a mező alatt jelenik meg (a tábla alján a lap tetejére írt üzenet nem látszana). */
  const [keziHiba, setKeziHiba] = useState<{ sor: number; szoveg: string } | null>(null);
  const fejlec = useFejlec(gyulekezetId);

  useEffect(() => {
    setTol(`${ev}-01-01`);
    setIg(`${ev}-12-31`);
  }, [ev]);

  const betolt = useCallback(() => {
    if (tol > ig) return;
    api
      .get<SzamadasValasz>(`/api/konyveles/szamadas?gyulekezetId=${gyulekezetId}&ev=${ev}&tol=${tol}&ig=${ig}`)
      .then((a) => {
        setAdat(a);
        setHiba(null);
      })
      .catch((e) => setHiba(e instanceof Error ? e.message : "Nem sikerült betölteni a számadást"));
  }, [gyulekezetId, ev, tol, ig]);
  useEffect(betolt, [betolt]);

  async function keziMent(sor: number, szoveg: string) {
    const v = szoveg.trim() === "" ? 0 : parsePenz(szoveg);
    if (!Number.isFinite(v) || v < 0) {
      setKeziHiba({ sor, szoveg: `Érvénytelen összeg: „${szoveg}” – nulla vagy pozitív, legfeljebb két tizedesjegyű szám kell, pl. 1234,50` });
      return;
    }
    setKeziHiba((h) => (h?.sor === sor ? null : h));
    if ((adat?.kezi[String(sor)] ?? 0) === v) return;
    try {
      await api.put("/api/konyveles/szamadas/kezi", { gyulekezetId, ev, sor, osszeg: v });
      betolt();
    } catch (e) {
      setKeziHiba({ sor, szoveg: e instanceof Error ? e.message : "A mentés nem sikerült" });
    }
  }

  const reszleges = tol !== `${ev}-01-01` || ig !== `${ev}-12-31`;

  return (
    <div className="stack">
      <div className="card kv-fej">
        <div className="kv-fej-szoveg">
          <strong className="kv-fej-cim">{reszleges ? "Résszámadás" : `Éves számadás – ${ev}`}</strong>
          <div className="kv-fej-leiras">{reszleges ? "A választott időszak bevételei és kiadásai." : "Az egész év; szűkítsd az időszakot a résszámadáshoz."}</div>
        </div>
        <div className="kv-fej-jobb">
          <div className="field" style={{ width: 170 }}>
            <label>Időszak kezdete</label>
            <input type="date" value={tol} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => e.target.value && setTol(e.target.value)} />
          </div>
          <div className="field" style={{ width: 170 }}>
            <label>Időszak vége</label>
            <input type="date" value={ig} min={`${ev}-01-01`} max={`${ev}-12-31`} onChange={(e) => e.target.value && setIg(e.target.value)} />
          </div>
          {reszleges && (
            <button className="btn btn-secondary" style={{ marginBottom: 0 }} onClick={() => { setTol(`${ev}-01-01`); setIg(`${ev}-12-31`); }}>Egész év</button>
          )}
          <button className="btn" disabled={!adat || tol > ig} onClick={() => adat && szamadasNyomtat(gyulekezetNev, tabla, adat, adat.kezi, fejlec)}>
            <IconPrinter style={{ width: 20, height: 20 }} />
            Nyomtatás
          </button>
        </div>
      </div>

      {tol > ig && <Uzenet tone="hiba">Az időszak kezdete nem lehet a vége után – a táblázat az előző időszakot mutatja.</Uzenet>}
      {hiba && <Uzenet tone="hiba">{hiba}</Uzenet>}
      {!adat && !hiba && <PageLoader compact />}

      {adat && (adat.hibakSzama > 0 || Math.abs(adat.egyenlegKulonbseg) > 0.004) && (
        <Uzenet tone="hiba" gomb={<button className="btn btn-secondary btn-sm" onClick={hibakraUgras}>Hibák megnyitása</button>}>
          <strong>Figyelem, hibás számadás!</strong>{" "}
          {Math.abs(adat.egyenlegKulonbseg) > 0.004 && <>A számadási egyenleg {penz(Math.abs(adat.egyenlegKulonbseg))} lejjel {adat.egyenlegKulonbseg > 0 ? "nagyobb" : "kisebb"}, mint a kassza és a bankszámlák együttes egyenlege. </>}
          {adat.hibakSzama > 0 && <>{adat.hibakSzama} hiba van a könyvelésben.</>}
        </Uzenet>
      )}

      {adat && (
        <label className="kv-jelolo">
          <input type="checkbox" checked={verzioOszlopok} onChange={(e) => setVerzioOszlopok(e.target.checked)} />
          <span>A költségvetés részletezése: kezdő költségvetés és a módosítások külön oszlopban</span>
        </label>
      )}

      {adat && (
        <TablaKartya szoveg="Számadás">
          <table className="kv-tabla">
            <thead>
              <tr>
                <th>Sor</th>
                <th>Fejezet</th>
                <th>Megnevezés</th>
                {verzioOszlopok && ["Kezdő", "1. mód.", "2. mód.", "3. mód."].map((c) => <th key={c} className="r">{c}</th>)}
                <th className="r">Költségvetés</th>
                <th className="r">Számadás</th>
                <th className="r">Követés</th>
              </tr>
            </thead>
            <tbody>
              {tabla.sorok.map((s) => {
                const e = adat.sorok[s.sor];
                if (!e) return null;
                const fo = s.tipus === "csoport" || s.tipus === "osszeg";
                const nincsKv = s.sor <= 3 || s.sor === 100 || s.sor === 101 || s.tipus === "szamla" || s.tipus === "kezi" || s.sor >= 113;
                const nulla = s.tipus === "tetel" && e.vegrehajtas === 0 && e.prevederi === 0;
                return (
                  <tr key={s.sor} className={fo ? "kv-csoport" : nulla ? "kv-halvany" : undefined}>
                    <td>{s.sor}</td>
                    <td>{s.kod === "x" ? "" : s.kod}</td>
                    <td className="kv-tartalom">
                      {s.hu}
                      {s.egyhazmegyei && " *"}
                      <div className="kv-halvany">{s.ro}</div>
                    </td>
                    {verzioOszlopok && [0, 1, 2, 3].map((v) => <td key={v} className="r kv-halvany">{nincsKv || !e.verziok?.[v] ? "" : penz(e.verziok[v])}</td>)}
                    <td className="r">{nincsKv || (nulla && !fo) ? "" : penz(e.prevederi)}</td>
                    <td className="r">
                      {s.tipus === "kezi" && szerkeszthet ? (
                        <>
                          <input
                            key={`${s.sor}-${adat.kezi[String(s.sor)] ?? 0}`}
                            style={{ textAlign: "right", width: 120 }}
                            inputMode="decimal"
                            defaultValue={adat.kezi[String(s.sor)] ? String(adat.kezi[String(s.sor)]).replace(".", ",") : ""}
                            placeholder="0"
                            onBlur={(ev2) => {
                              // a nem menthető beírás pirosan marad (a hibaüzenetet egy későbbi sikeres mentés eltünteti)
                              const sz = ev2.target.value;
                              ev2.target.setAttribute("aria-invalid", String(sz.trim() !== "" && !(parsePenz(sz) >= 0)));
                              void keziMent(s.sor, sz);
                            }}
                          />
                          {keziHiba?.sor === s.sor && (
                            <div className="kv-mezohiba" role="alert" style={{ maxWidth: 240, marginLeft: "auto", whiteSpace: "normal" }}>
                              {keziHiba.szoveg}
                            </div>
                          )}
                        </>
                      ) : nulla ? (
                        ""
                      ) : (
                        penz(e.vegrehajtas)
                      )}
                    </td>
                    <td className={`r${e.elteres < 0 && !nincsKv ? " kv-neg" : ""}`}>
                      {nincsKv || nulla ? "" : penz(e.elteres)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TablaKartya>
      )}
      <p className="kv-urlap-megj">
        * Az útmutató szerint az egyházmegye számára fenntartott tétel. A „Követés" a bevételnél a tény és az előirányzat különbsége (tény − terv), a kiadásnál az előirányzatból még fennmaradó összeg (terv − tény).
      </p>
      <JovahagyasUrlap
        gyulekezetId={gyulekezetId}
        ev={ev}
        tipus="SZAMADAS"
        cim="A számadás jóváhagyása"
        kezdeti={adat?.jovahagyas ?? null}
        szerkeszthet={szerkeszthet}
        mentve={betolt}
      />
    </div>
  );
}
