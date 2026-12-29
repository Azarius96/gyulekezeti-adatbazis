import { DateInput } from "./DateInput";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { type PersonDetail } from "../lib/types";
import { szemelyNev } from "../lib/nev";
import { SzemelyValaszto, useHaztartasTagjai } from "./SzemelyValaszto";

interface Jelolt {
  id: string;
  vezeteknev: string;
  keresztnev: string;
  nem: "FERFI" | "NO";
  szuletesiDatum: string | null;
  elhunyt: boolean;
  cim?: string | null;
}

function korkulonbseg(szulo: Jelolt | undefined, szuletesiDatum: string | null): number | null {
  if (!szulo?.szuletesiDatum || !szuletesiDatum) return null;
  return Math.round((new Date(szuletesiDatum).getTime() - new Date(szulo.szuletesiDatum).getTime()) / (365.25 * 24 * 3600 * 1000));
}

/**
 * A személy családi kapcsolatainak szerkesztése: apja, anyja, házastársa és gyerekei. A nagyszülők és az unokák ezekből AUTOMATIKUSAN számolódnak (itt csak megjelennek).
 * A hook `alkalmaz()` függvénye a mentéskor végrehajtja a változásokat (kapcsolatok létrehozása/törlése, szerep).
 */
export function useCsaladSzerkeszto(person: PersonDetail, szuletesiDatum: string | null) {
  // A szerkesztés kezdetekor érvényes állapot: a Család kártyán közben azonnal mentett változtatások ne íródjanak felül mentéskor
  const [kezdo] = useState(() => person.csalad);
  const eredetiApa = kezdo.szulok.find((s) => s.nem === "FERFI") ?? null;
  const eredetiAnya = kezdo.szulok.find((s) => s.nem === "NO") ?? null;

  const hazi = useHaztartasTagjai(person.id);
  const [apaId, setApaId] = useState(eredetiApa?.id ?? "");
  const [anyaId, setAnyaId] = useState(eredetiAnya?.id ?? "");
  // A szülő neve, ha nincs a nyilvántartásban (a személyen, egyetlen helyen tárolódik)
  const eredetiApaKulso = kezdo.kulsoSzulok?.apa ?? "";
  const eredetiAnyaKulso = kezdo.kulsoSzulok?.anya ?? "";
  const [apaKulso, setApaKulso] = useState(eredetiApaKulso);
  const [anyaKulso, setAnyaKulso] = useState(eredetiAnyaKulso);
  const [gyerekIds, setGyerekIds] = useState<string[]>(kezdo.gyermekek.map((g) => g.id));
  const [jeloltek, setJeloltek] = useState<Jelolt[]>([]);
  // Házastárs hozzáadása: meglévő személy a listából, vagy külső (nem gyülekezeti tag) neve
  const [hazastarsId, setHazastarsId] = useState("");
  const [kulsoNev, setKulsoNev] = useState("");
  const [hazassagDatum, setHazassagDatum] = useState("");
  const [masVallasu, setMasVallasu] = useState(false);

  useEffect(() => {
    api
      .get<Jelolt[]>(`/api/persons?gyulekezetId=${person.gyulekezetId}`)
      .then((rows) => setJeloltek(rows.filter((r) => r.id !== person.id)))
      .catch(() => setJeloltek([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person.id]);

  // A meglévő rokonok akkor is választhatók, ha nem a gyülekezet listájában vannak (pl. másik gyülekezet tagja)
  const ismertek: Jelolt[] = [
    ...jeloltek,
    ...[...person.csalad.szulok, ...person.csalad.gyermekek]
      .filter((r) => !jeloltek.some((j) => j.id === r.id))
      .map((r) => ({ id: r.id, vezeteknev: r.vezeteknev, keresztnev: r.keresztnev, nem: r.nem ?? "FERFI", szuletesiDatum: null, elhunyt: false }) as Jelolt),
  ];
  const apak = ismertek.filter((j) => j.nem === "FERFI");
  const anyak = ismertek.filter((j) => j.nem === "NO");
  const gyerekek = gyerekIds.map((id) => ismertek.find((j) => j.id === id)).filter((j): j is Jelolt => !!j);

  async function alkalmaz() {
    // Apja / anyja
    for (const [eredeti, ujId] of [
      [eredetiApa, apaId],
      [eredetiAnya, anyaId],
    ] as const) {
      if ((eredeti?.id ?? "") === ujId) continue;
      if (eredeti) await api.delete(`/api/family-links/${eredeti.linkId}`);
      if (ujId) await api.post("/api/family-links", { parentId: ujId, childId: person.id });
    }
    // A szülő neve, ha nincs a nyilvántartásban (a kiválasztott szülő mellett nincs külön név)
    const kulsoUj = { apa: apaId ? "" : apaKulso.trim(), anya: anyaId ? "" : anyaKulso.trim() };
    if (kulsoUj.apa !== eredetiApaKulso.trim() || kulsoUj.anya !== eredetiAnyaKulso.trim()) {
      await api.put(`/api/persons/${person.id}`, {
        ...(kulsoUj.apa !== eredetiApaKulso.trim() ? { szuloApaNeve: kulsoUj.apa || null } : {}),
        ...(kulsoUj.anya !== eredetiAnyaKulso.trim() ? { szuloAnyaNeve: kulsoUj.anya || null } : {}),
      });
    }
    // Új házastárs (házasság rögzítése)
    if (hazastarsId || kulsoNev.trim()) {
      await api.post("/api/marriages", {
        spouseAId: person.id,
        kulso: !hazastarsId,
        ...(hazastarsId ? { spouseBId: hazastarsId } : { kulsoHazastarsNeve: kulsoNev.trim() }),
        datuma: hazassagDatum || null,
        masVallasu,
      });
    }
    // Gyerekei
    const eredetiGyerekek = kezdo.gyermekek;
    for (const g of eredetiGyerekek) if (!gyerekIds.includes(g.id)) await api.delete(`/api/family-links/${g.linkId}`);
    for (const id of gyerekIds) if (!eredetiGyerekek.some((g) => g.id === id)) await api.post("/api/family-links", { parentId: person.id, childId: id });
  }

  const apaKulonbseg = korkulonbseg(ismertek.find((j) => j.id === apaId), szuletesiDatum);
  const anyaKulonbseg = korkulonbseg(ismertek.find((j) => j.id === anyaId), szuletesiDatum);
  const gyerekFigyelmeztetes = (j: Jelolt) => {
    if (!j.szuletesiDatum || !szuletesiDatum) return null;
    const k = Math.round((new Date(j.szuletesiDatum).getTime() - new Date(szuletesiDatum).getTime()) / (365.25 * 24 * 3600 * 1000));
    return k < 12 ? `${szemelyNev(j)}: ${k} év korkülönbség` : null;
  };
  const figyelmeztetesek = [
    apaKulonbseg !== null && (apaKulonbseg < 12 || apaKulonbseg > 65) ? `Az apa és a gyerek között ${apaKulonbseg} év a korkülönbség - biztos?` : null,
    anyaKulonbseg !== null && (anyaKulonbseg < 12 || anyaKulonbseg > 50) ? `Az anya és a gyerek között ${anyaKulonbseg} év a korkülönbség - biztos?` : null,
    ...gyerekek.map(gyerekFigyelmeztetes),
  ].filter((x): x is string => !!x);

  const szerkesztoUi = (
    <div className="stack" style={{ gap: 12, padding: "14px 16px", borderRadius: "var(--radius-sm)", background: "var(--color-surface-alt)" }}>
      <h3 style={{ margin: 0 }}>Család</h3>
      <div className="row">
        <div className="field" style={{ flex: 1, minWidth: "min(220px, 100%)" }}>
          <label>Apja</label>
          <SzemelyValaszto osszes={apak} hazi={hazi} value={apaId} onChange={(id) => { setApaId(id); if (id) setApaKulso(""); }} nem="FERFI" />
          {!apaId && <input value={apaKulso} onChange={(e) => setApaKulso(e.target.value)} placeholder="vagy a neve, ha nincs a nyilvántartásban" style={{ marginTop: 6 }} />}
        </div>
        <div className="field" style={{ flex: 1, minWidth: "min(220px, 100%)" }}>
          <label>Anyja</label>
          <SzemelyValaszto osszes={anyak} hazi={hazi} value={anyaId} onChange={(id) => { setAnyaId(id); if (id) setAnyaKulso(""); }} nem="NO" />
          {!anyaId && <input value={anyaKulso} onChange={(e) => setAnyaKulso(e.target.value)} placeholder="vagy a neve, ha nincs a nyilvántartásban" style={{ marginTop: 6 }} />}
        </div>
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <label style={{ fontWeight: 600 }}>Házastársa</label>
        {person.csalad.hazastarsak.length === 0 ? (
          <span style={{ color: "var(--color-text-muted)" }}>Nincs rögzített házastárs.</span>
        ) : (
          <div className="row">
            {person.csalad.hazastarsak.map((h, i) => (
              <span key={i} className="badge">
                {szemelyNev(h)}
                {h.haztartasbol ? " (a háztartás alapján)" : h.vege ? " (lezárt házasság)" : ""}{h.masVallasu ? " · más vallású" : ""}
              </span>
            ))}
          </div>
        )}
        <div className="row" style={{ alignItems: "flex-start" }}>
          <div className="field" style={{ flex: 1, minWidth: "min(220px, 100%)" }}>
            <label>Házastárs hozzáadása</label>
            <SzemelyValaszto
              osszes={ismertek}
              hazi={hazi}
              value={hazastarsId}
              onChange={(id) => { setHazastarsId(id); if (id) setKulsoNev(""); }}
              kizar={person.csalad.hazastarsak.map((h) => h.id).filter((x): x is string => !!x)}
            />
          </div>
          <div className="field" style={{ flex: 1, minWidth: "min(220px, 100%)" }}>
            <label>vagy nem gyülekezeti tag neve</label>
            <input value={kulsoNev} onChange={(e) => { setKulsoNev(e.target.value); if (e.target.value) setHazastarsId(""); }} placeholder="pl. Kovács Anna" />
          </div>
          <div className="field" style={{ width: 180 }}>
            <label>Házasságkötés dátuma</label>
            <DateInput value={hazassagDatum} onChange={(e) => setHazassagDatum(e.target.value)} />
          </div>
        </div>
        <label className="row" style={{ alignItems: "center", gap: 10, cursor: "pointer" }}>
          <input type="checkbox" style={{ width: 18, height: 18 }} checked={masVallasu} onChange={(e) => setMasVallasu(e.target.checked)} />
          <span>A házastárs más vallású (a család vegyes vallásúnak számít)</span>
        </label>
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <label style={{ fontWeight: 600 }}>Gyerekei</label>
        {gyerekek.length === 0 && <span style={{ color: "var(--color-text-muted)" }}>Nincs rögzített gyerek.</span>}
        <div className="row">
          {gyerekek.map((g) => (
            <span key={g.id} className="badge" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              {szemelyNev(g)}
              {g.szuletesiDatum ? ` (${g.szuletesiDatum.slice(0, 4)})` : ""}
              <button
                type="button"
                title="Kivétel a gyerekei közül (mentéskor törlődik a kapcsolat)"
                onClick={() => setGyerekIds((ids) => ids.filter((x) => x !== g.id))}
                style={{ background: "none", border: "none", color: "var(--color-text-muted)", cursor: "pointer", font: "inherit", padding: 0 }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="field" style={{ maxWidth: 420 }}>
          <label>Gyerek hozzáadása</label>
          <SzemelyValaszto osszes={ismertek} hazi={hazi} value="" onChange={(id) => { if (id) setGyerekIds((ids) => (ids.includes(id) ? ids : [...ids, id])); }} kizar={[...gyerekIds, apaId, anyaId].filter(Boolean)} />
        </div>
      </div>
      {figyelmeztetesek.map((f) => (
        <span key={f} style={{ color: "var(--color-accent)", fontSize: "var(--font-size-sm)" }}>
          ⚠ {f}
        </span>
      ))}
      <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
        <strong>Automatikusan számított (nem szerkeszthető):</strong> nagyszülők:{" "}
        {person.csalad.nagyszulok.length ? person.csalad.nagyszulok.map((n) => `${szemelyNev(n)}`).join(", ") : "—"}; unokák:{" "}
        {person.csalad.unokak.length ? person.csalad.unokak.map((n) => `${szemelyNev(n)}`).join(", ") : "—"}. Ezek az apa/anya és a gyerekek
        módosításakor mentés után frissülnek.
      </div>
    </div>
  );

  // Az anyakönyvi szakaszban a szülők ugyanazok, mint a Család résznél: élő összefoglaló (az űrlap aktuális állapota szerint)
  const szuloNev = (id: string, kulso: string, lista: Jelolt[]) => {
    const j = lista.find((x) => x.id === id);
    return j ? szemelyNev(j) : kulso.trim();
  };
  const apaSzoveg = szuloNev(apaId, apaKulso, apak);
  const anyaSzoveg = szuloNev(anyaId, anyaKulso, anyak);
  const szulokSzoveg = [apaSzoveg && `Apa: ${apaSzoveg}`, anyaSzoveg && `Anya: ${anyaSzoveg}`].filter(Boolean).join(" · ");

  return { szerkesztoUi, alkalmaz, szulokSzoveg, apaId, anyaId };
}
