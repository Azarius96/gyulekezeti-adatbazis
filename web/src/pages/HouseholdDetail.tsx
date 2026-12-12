import { useEffect, useState } from "react";
import { PageLoader } from "../components/Loading";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { QuickPay } from "../components/QuickPay";
import { useReloadOnPayment } from "../context/PaymentSessionContext";
import { memberHighlight, KEDVEZMENY_FG, reszfizetesSzoveg, CSALADI_ALLAPOT_NEVEK, canEditGyulekezet, tartozasSzoveg, type CsaladiAllapot, type TartozasEv, type DuesResult } from "../lib/types";
import { age as calcAge } from "../lib/age";
import { useAuth } from "../context/AuthContext";
import { SzerepRokonok, type RokonRef } from "../components/Rokonok";
import { szemelyNev, szuletesiSorrend } from "../lib/nev";
import { useGyulekezetek } from "../components/GyulekezetSelect";
import { lakcimSzoveg } from "../lib/gyulekezetCim";

interface HouseholdMemberView {
  id: string;
  szerep: string;
  hazastarsak?: RokonRef[];
  szulok: RokonRef[];
  gyermekek: RokonRef[];
  nagyszulok: RokonRef[];
  testverek: RokonRef[];
  unokak: RokonRef[];
  egyhazfenntarto: DuesResult;
  fizetveIdenre: boolean;
  idenFizetett: number;
  reszbenFizetett: boolean;
  idenHianyzo: number;
  egyhazfenntartoBecsult: boolean;
  tobbEveElmaradt: boolean;
  tartozasOsszeg: number;
  tartozasEvek: TartozasEv[];
  person: {
    id: string;
    vezeteknev: string;
    keresztnev: string;
    nem: "FERFI" | "NO";
    szuletesiDatum: string | null;
    elhunyt: boolean;
    vallas: string | null;
    csaladiAllapot?: CsaladiAllapot | null;
  };
}

interface HouseholdView {
  csaladkonyviSzam?: string | null;
  csaladkonyviHivatkozas?: string | null;
  id: string;
  nev: string | null;
  gyulekezetId: string;
  vallasTipus: string;
  vallasTipusManualis?: string | null;
  vallasForras?: string;
  vallasIndok?: string;
  address: { telepules: string; utca: string; hazszam: string; emeletAjto: string | null };
  members: HouseholdMemberView[];
}

/** A háztartáson belüli szerep (apa-anya/gyerek/egyéb) a Person saját családi
 * állapotától (nőtlen/házas/özvegy/elvált) FÜGGETLEN mező - az egyik módosítása nem
 * frissíti automatikusan a másikat, ezért ez a kis szerkesztő közvetlenül itt teszi
 * lehetővé az utólagos javítást (pl. tömeges felvétel után, amikor a pontos rokoni
 * kapcsolat még nem volt ismert). */
/** A családkönyv (papír) adatai: a család folyószáma és a hivatkozás a korábbi bejegyzésre (pl. "L. 100b (2)"). */
function CsaladkonyvSzerkeszto({ household, canEdit, onSaved }: { household: HouseholdView; canEdit: boolean; onSaved: () => void }) {
  const [szam, setSzam] = useState(household.csaladkonyviSzam ?? "");
  const [hivatkozas, setHivatkozas] = useState(household.csaladkonyviHivatkozas ?? "");
  const [saving, setSaving] = useState(false);
  const [mentve, setMentve] = useState(false);
  const valtozott = szam !== (household.csaladkonyviSzam ?? "") || hivatkozas !== (household.csaladkonyviHivatkozas ?? "");

  if (!canEdit) {
    if (!household.csaladkonyviSzam && !household.csaladkonyviHivatkozas) return null;
    return (
      <div style={{ color: "var(--color-text-muted)" }}>
        Családkönyvi folyószám: <strong>{household.csaladkonyviSzam ?? "—"}</strong>
        {household.csaladkonyviHivatkozas ? ` · hivatkozás: ${household.csaladkonyviHivatkozas}` : ""}
      </div>
    );
  }
  async function mentes() {
    setSaving(true);
    try {
      await api.put(`/api/households/${household.id}`, { csaladkonyviSzam: szam.trim() || null, csaladkonyviHivatkozas: hivatkozas.trim() || null });
      setMentve(true);
      onSaved();
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="row" style={{ alignItems: "flex-end" }}>
      <div className="field" style={{ width: 200 }}>
        <label>Családkönyvi folyószám</label>
        <input value={szam} onChange={(e) => { setSzam(e.target.value); setMentve(false); }} />
      </div>
      <div className="field" style={{ width: 260 }}>
        <label>Hivatkozás a korábbi bejegyzésre</label>
        <input value={hivatkozas} onChange={(e) => { setHivatkozas(e.target.value); setMentve(false); }} placeholder="pl. L. 100b (2)" />
      </div>
      <button className="btn btn-secondary" disabled={saving || !valtozott} onClick={mentes}>
        {mentve && !valtozott ? "Mentve ✓" : "Mentés"}
      </button>
    </div>
  );
}

/** A tag családi állapota (nőtlen/hajadon, házas, özvegy, elvált) - ugyanaz a mező, mint a személy adatlapján. */
function CsaladiAllapotEditor({ personId, allapot, onChanged }: { personId: string; allapot: CsaladiAllapot | null | undefined; onChanged: () => void }) {
  const [saving, setSaving] = useState(false);
  async function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    setSaving(true);
    try {
      await api.put(`/api/persons/${personId}`, { csaladiAllapot: e.target.value || null });
      onChanged();
    } finally {
      setSaving(false);
    }
  }
  return (
    <select value={allapot ?? ""} onChange={handleChange} disabled={saving} style={{ fontSize: "var(--font-size-sm)" }}>
      <option value="">— családi állapot —</option>
      {(Object.keys(CSALADI_ALLAPOT_NEVEK) as CsaladiAllapot[]).map((k) => (
        <option key={k} value={k}>
          {CSALADI_ALLAPOT_NEVEK[k]}
        </option>
      ))}
    </select>
  );
}

export function HouseholdDetail() {
  const gyulekezetek = useGyulekezetek();
  const { user } = useAuth();
  const { id } = useParams<{ id: string }>();
  const [household, setHousehold] = useState<HouseholdView | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load() {
    if (!id) return;
    api
      .get<HouseholdView>(`/api/households/${id}`)
      .then(setHousehold)
      .catch(() => setError("Nem sikerült betölteni a háztartás adatait"));
  }

  useEffect(load, [id]);
  useReloadOnPayment(load);

  // A szerepekből (apa/anya/gyerek) a hiányzó szülő-gyermek kapcsolatok létrehozása
  const [szinkronBusy, setSzinkronBusy] = useState(false);
  const [szinkronUzenet, setSzinkronUzenet] = useState<string | null>(null);
  async function kapcsolatokSzinkron() {
    setSzinkronBusy(true);
    setSzinkronUzenet(null);
    try {
      const r = await api.post<{ letrehozva: number; kihagyva: string[] }>(`/api/households/${id}/kapcsolatok`);
      setSzinkronUzenet(
        `${r.letrehozva} új szülő-gyermek kapcsolat létrejött${r.kihagyva.length ? `; nem biztos, ezért kihagyva (kézzel a személy lapján rögzíthető): ${r.kihagyva.join(", ")}` : ""}`
      );
      load();
    } catch {
      setSzinkronUzenet("Nem sikerült a kapcsolatok felismerése");
    } finally {
      setSzinkronBusy(false);
    }
  }

  if (error) return <p style={{ color: "var(--color-danger)" }}>{error}</p>;
  if (!household) return <PageLoader />;

  const canEdit = canEditGyulekezet(user, household.gyulekezetId);
  const cimSzoveg = lakcimSzoveg(household.address, gyulekezetek.find((g) => g.id === household.gyulekezetId));

  return (
    <div className="stack">
      <Link to="/haztartasok">&larr; Vissza a háztartásokhoz</Link>
      <h1 style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>
        {household.nev ?? cimSzoveg}
      </h1>
      {household.nev && (
        <p style={{ color: "var(--color-text-muted)", margin: 0 }}>
          {cimSzoveg}
        </p>
      )}

      <div className="card" style={{ padding: 0 }}>
        {szuletesiSorrend(household.members, (m) => m.person.szuletesiDatum, (m) => szemelyNev(m.person)).map((m) => {
          const age = calcAge(m.person.szuletesiDatum);
          const color = memberHighlight(m.egyhazfenntarto, m.tobbEveElmaradt, m.reszbenFizetett);
          return (
            <div
              key={m.id}
              className="row"
              style={{
                justifyContent: "space-between",
                alignItems: "center",
                padding: "18px 24px",
                borderBottom: "1px solid var(--color-border)",
                background: color?.bg ?? "transparent",
              }}
            >
              <div style={{ flex: 1 }}>
              <Link
                to={`/szemelyek/${m.person.id}`}
                style={{ textDecoration: "none", color: "var(--color-text)", display: "block" }}
              >
                <span style={{ fontWeight: 600, color: color?.fg ?? "inherit" }}>
                  {szemelyNev(m.person)}
                  {m.fizetveIdenre && (
                    <span title="Idén már fizetett" style={{ color: "var(--color-text-muted)", fontWeight: 400 }}>
                      {" "}
                      ✓
                    </span>
                  )}
                  {age !== null && <span style={{ fontWeight: 400, color: "var(--color-text-muted)" }}> ({age} év)</span>}
                  {m.person.elhunyt && <span style={{ color: "var(--color-danger)" }}> (elhunyt)</span>}
                  {m.person.vallas && m.person.vallas.toLowerCase() !== "református" && <span style={{ color: "var(--color-text-muted)", fontWeight: 400 }}> — {m.person.vallas}</span>}
                </span>{" "}
                <span style={{ color: m.egyhazfenntarto.korsav && m.egyhazfenntarto.kedvezmenyes && !m.egyhazfenntarto.mentes ? KEDVEZMENY_FG : "var(--color-text-muted)" }}>
                  {m.egyhazfenntarto.felmentve
                    ? " · felmentve"
                    : m.egyhazfenntarto.korsav === null && m.egyhazfenntartoBecsult && m.egyhazfenntarto.esedekesOsszeg
                    ? ` · ${m.egyhazfenntarto.esedekesOsszeg} lej/év (általános díj)`
                    : m.egyhazfenntarto.korsav &&
                    (m.egyhazfenntarto.mentes
                      ? " · mentes"
                      : m.egyhazfenntarto.kedvezmenyes
                        ? ` · kedvezményes: ${m.egyhazfenntarto.esedekesOsszeg} lej/év`
                        : ` · ${m.egyhazfenntarto.esedekesOsszeg} lej/év`)}
                </span>
                {m.tobbEveElmaradt && (
                  <span style={{ color: "var(--color-danger)", fontWeight: 700, fontSize: "var(--font-size-sm)" }}>
                    {" "}
                    · tartozás: {tartozasSzoveg(m.tartozasOsszeg, m.tartozasEvek)}
                  </span>
                )}
                {m.reszbenFizetett && (
                  <span style={{ color: "#ffb340", fontWeight: 700, fontSize: "var(--font-size-sm)" }}>
                    {" "}
                    · {reszfizetesSzoveg(m.idenFizetett, m.egyhazfenntarto.esedekesOsszeg, m.idenHianyzo)}
                  </span>
                )}
              </Link>
                <SzerepRokonok fiatal={age !== null && age < 18} nem={m.person.nem} hazastarsak={m.hazastarsak} szulok={m.szulok} gyermekek={m.gyermekek} nagyszulok={m.nagyszulok} testverek={m.testverek} unokak={m.unokak} />
              </div>
              {canEdit ? (
                <CsaladiAllapotEditor personId={m.person.id} allapot={m.person.csaladiAllapot} onChanged={load} />
              ) : (
                <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
                  {m.person.csaladiAllapot ? CSALADI_ALLAPOT_NEVEK[m.person.csaladiAllapot] : ""}
                </span>
              )}
              {!m.person.elhunyt && canEdit && (
                <QuickPay
                  personId={m.person.id}
                  nev={`${szemelyNev(m.person)}`}
                  defaultOsszeg={m.reszbenFizetett ? m.idenHianyzo : m.egyhazfenntarto.esedekesOsszeg}
                  fizetveIdenre={m.fizetveIdenre}
                  reszbenFizetett={m.reszbenFizetett}
                />
              )}
              {!m.person.elhunyt && !canEdit && m.fizetveIdenre && (
                <span className="badge-sm" style={{ borderColor: "var(--color-primary)", color: "var(--color-primary-dark)" }}>
                  ✓ Befizetve
                </span>
              )}
              {!m.person.elhunyt && !canEdit && m.reszbenFizetett && (
                <span className="badge-sm" style={{ borderColor: "#ffb340", color: "#ffb340" }}>
                  Részben fizetve
                </span>
              )}
            </div>
          );
        })}
      </div>

      {(canEdit || household.csaladkonyviSzam || household.csaladkonyviHivatkozas) && (
        <details className="card">
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>Családkönyv és kapcsolatok</summary>
          <div className="stack" style={{ marginTop: 12 }}>
            <CsaladkonyvSzerkeszto household={household} canEdit={canEdit} onSaved={load} />
            {canEdit && (
              <div className="row" style={{ alignItems: "center" }}>
                <button className="btn btn-secondary btn-sm" disabled={szinkronBusy} onClick={kapcsolatokSzinkron}>
                  {szinkronBusy ? "Felismerés..." : "Rokoni kapcsolatok felismerése a szerepekből"}
                </button>
                {szinkronUzenet && <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>{szinkronUzenet}</span>}
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
