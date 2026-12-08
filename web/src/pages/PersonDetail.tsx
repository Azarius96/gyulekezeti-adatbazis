import { useEffect, useState, type FormEvent } from "react";
import { PageLoader } from "../components/Loading";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { usePaymentSession } from "../context/PaymentSessionContext";
import { SzerepRokonok } from "../components/Rokonok";
import { SzerkesztoSzekcio } from "../components/SzerkesztoSzekcio";
import { Csoport } from "../components/Csoport";
import { MezoLista, AnyakonyviReszletek, KERESZTELES_MEZOK, KONFIRMACIO_MEZOK, HALOTTI_MEZOK, ertekekBol, torzsBol, SzuloMezok, SZULO_MEZOK, szulokNelkul, szulokBol, szulokkal } from "../components/AnyakonyviMezok";
import { useCsaladSzerkeszto } from "../components/CsaladSzerkeszto";
import { SzerepKerdes, type SzerepKerdesAdat, type HaztartasiSzerep } from "../components/SzerepKerdes";
import { memberHighlight, KEDVEZMENY_FG, canEditGyulekezet, tartozasSzoveg, burialHelye, type FamilyPersonRef, type PersonDetail as PersonDetailType } from "../lib/types";
import { useAuth } from "../context/AuthContext";
import { IconTrash, IconCross, IconMapPin, IconUsers, IconHeart, IconBook, IconWallet } from "../components/icons";
import { DateInput } from "../components/DateInput";
import { age as calcAge } from "../lib/age";
import { useGyulekezetek } from "../components/GyulekezetSelect";
import { AddBurialForm, useCemeteries } from "../components/AddBurialForm";
import { szemelyNev } from "../lib/nev";
import { cimkeEv, useHaztartasTagjai } from "../components/SzemelyValaszto";

function RelativeGroup({ title, people, felirat }: { title: string; people: FamilyPersonRef[]; felirat?: (p: FamilyPersonRef) => string }) {
  if (people.length === 0) return null;
  return (
    <div>
      <h3 style={{ margin: "0 0 8px", fontSize: "var(--font-size-sm)", color: "var(--color-text-muted)" }}>
        {title}
      </h3>
      <div className="row">
        {people.map((p) => (
          <Link key={p.id} to={`/szemelyek/${p.id}`} className="btn btn-secondary btn-sm">
            {szemelyNev(p)}
            {felirat && <span style={{ fontWeight: 400, color: "var(--color-text-muted)" }}> · {felirat(p)}</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Szülők/gyermekek megjelenítése - egyenes (közvetlen FamilyLink) kapcsolat, ezért törölhető is. */
function RelativeGroupEditable({
  title,
  people,
  canEdit,
  onDeleted,
}: {
  title: string;
  people: (FamilyPersonRef & { linkId: string })[];
  canEdit: boolean;
  onDeleted: () => void;
}) {
  if (people.length === 0) return null;
  return (
    <div>
      <h3 style={{ margin: "0 0 8px", fontSize: "var(--font-size-sm)", color: "var(--color-text-muted)" }}>
        {title}
      </h3>
      <div className="stack">
        {people.map((p) => (
          <div key={p.id} className="row" style={{ alignItems: "center" }}>
            <Link to={`/szemelyek/${p.id}`} className="btn btn-secondary btn-sm">
              {szemelyNev(p)}
            </Link>
            {canEdit && <DeleteFamilyLinkButton linkId={p.linkId} onDone={onDeleted} />}
          </div>
        ))}
      </div>
    </div>
  );
}

const tisztsegLabels: Record<string, string> = {
  PRESBITER: "Presbiter",
  POTPRESBITER: "Pótpresbiter",
  GONDNOK: "Gondnok",
  FOGONDNOK: "Főgondnok",
  NOSZOVETSEGI_TAG: "Nőszövetségi tag",
};

const csaladiAllapotLabels: Record<string, string> = {
  NOTLEN_HAJADON: "Nőtlen / hajadon",
  HAZAS: "Házas",
  OZVEGY: "Özvegy",
  ELVALT: "Elvált",
};

function toDateInput(value: string | null | undefined): string {
  if (!value) return "";
  return value.slice(0, 10);
}

function EditForm({ person, onSaved, onCancel }: { person: PersonDetailType; onSaved: () => void; onCancel: () => void }) {
  const [vezeteknev, setVezeteknev] = useState(person.vezeteknev);
  const [keresztnev, setKeresztnev] = useState(person.keresztnev);
  const [leanykoriNev, setLeanykoriNev] = useState(person.leanykoriNev ?? "");
  const [nem, setNem] = useState(person.nem);
  const [szuletesiDatum, setSzuletesiDatum] = useState(toDateInput(person.szuletesiDatum));
  const [szuletesiHely, setSzuletesiHely] = useState(person.szuletesiHely ?? "");
  const [vallas, setVallas] = useState(person.vallas ?? "");
  const [csaladiAllapot, setCsaladiAllapot] = useState(person.csaladiAllapot ?? "");
  const [megjegyzes, setMegjegyzes] = useState(person.megjegyzes ?? "");
  const [nyitoTartozas, setNyitoTartozas] = useState(String(Number(person.nyitoTartozas) || 0));
  const [hatralekKezdete, setHatralekKezdete] = useState(person.hatralekKezdete ? String(person.hatralekKezdete) : "");

  // Lakcím: a jelenlegi (aktív) háztartási tagság címe. Ha módosítod, a "költözött" jelölőnégyzet dönti el, hogy
  // valódi költözés (a régi cím megmarad a történetben) vagy csak címjavítás (a régi címről nem marad nyom).
  const aktivTagsag = person.householdMemberships.find((hm) => !hm.vege) ?? null;
  const regiCim = aktivTagsag?.household.address;
  const [telepules, setTelepules] = useState(regiCim?.telepules ?? "");
  const [utca, setUtca] = useState(regiCim?.utca ?? "");
  const [hazszam, setHazszam] = useState(regiCim?.hazszam ?? "");
  const [emeletAjto, setEmeletAjto] = useState(regiCim?.emeletAjto ?? "");
  const [koltozott, setKoltozott] = useState(false);
  const [koltozesDatum, setKoltozesDatum] = useState(new Date().toISOString().slice(0, 10));
  const tobbiTag = Math.max(0, (aktivTagsag?.household._count?.members ?? 1) - 1);
  const [egeszHaztartas, setEgeszHaztartas] = useState(true);
  const cimValtozott =
    telepules.trim() !== (regiCim?.telepules ?? "") ||
    utca.trim() !== (regiCim?.utca ?? "") ||
    hazszam.trim() !== (regiCim?.hazszam ?? "") ||
    emeletAjto.trim() !== (regiCim?.emeletAjto ?? "");

  // Anyakönyvi bejegyzések: a papír anyakönyv összes mezője (ld. components/AnyakonyviMezok.tsx)
  const [keresztelesErt, setKeresztelesErt] = useState(() => ertekekBol(KERESZTELES_MEZOK, person.baptism));
  const [konfirmacioErt, setKonfirmacioErt] = useState(() => ertekekBol(KONFIRMACIO_MEZOK, person.confirmation));
  const [kezdoSzulok] = useState(() => szulokBol(SZULO_MEZOK, person.baptism, person.confirmation));
  const [szulokErt, setSzulokErt] = useState(kezdoSzulok);
  const [foglalkozas, setFoglalkozas] = useState(person.foglalkozas ?? "");

  const csalad = useCsaladSzerkeszto(person, szuletesiDatum || null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Ha a rendszer nem tudja megállapítani, mi a személy szerepe az új címen élő családban, rákérdez (a többi módosítás ekkor már mentve van).
  const [szerepKerdes, setSzerepKerdes] = useState<{ adat: SzerepKerdesAdat; body: Record<string, unknown> } | null>(null);

  async function cimMentes(body: Record<string, unknown>, szerep?: HaztartasiSzerep) {
    setSaving(true);
    setError(null);
    try {
      const res = await api.post<{ szerepKerdes?: boolean; indok?: string; tagok?: SzerepKerdesAdat["tagok"] }>(`/api/persons/${person.id}/cim`, {
        ...body,
        ...(szerep ? { szerep } : {}),
      });
      if (res.szerepKerdes) {
        setSzerepKerdes({ adat: { indok: res.indok ?? "", tagok: res.tagok ?? [] }, body });
        return;
      }
      onSaved();
    } catch {
      setError("Nem sikerült menteni a lakcímet");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.put(`/api/persons/${person.id}`, {
        vezeteknev,
        keresztnev,
        leanykoriNev: leanykoriNev.trim() || null,
        nem,
        szuletesiDatum: szuletesiDatum || null,
        szuletesiHely: szuletesiHely || null,
        vallas: vallas || null,
        csaladiAllapot: csaladiAllapot || null,
        megjegyzes: megjegyzes || null,
        nyitoTartozas: Number(nyitoTartozas) || 0,
        ...(person.gyulekezet?.hatralekAktualisDijon ? { hatralekKezdete: hatralekKezdete ? Number(hatralekKezdete) : null } : {}),
        foglalkozas: foglalkozas.trim() || null,
        ...(keresztelesErt.datuma
          ? { kereszteles: torzsBol(KERESZTELES_MEZOK, szulokkal(keresztelesErt, szulokErt, kezdoSzulok, !!person.baptism)) }
          : {}),
        ...(konfirmacioErt.datuma
          ? { konfirmacio: torzsBol(KONFIRMACIO_MEZOK, szulokkal(konfirmacioErt, szulokErt, kezdoSzulok, !!person.confirmation)) }
          : {}),
      });
      await csalad.alkalmaz();
      const teljesCim = cimValtozott && telepules.trim() && utca.trim() && hazszam.trim();
      if (koltozott || teljesCim) {
        setSaving(false);
        await cimMentes({
          // Elköltözésnél az (átírt) cím az ÚJ cím - ha nem módosítottad, az új cím ismeretlen
          ...(teljesCim ? { telepules: telepules.trim(), utca: utca.trim(), hazszam: hazszam.trim(), emeletAjto: emeletAjto.trim() || null } : {}),
          koltozott,
          datum: koltozott ? koltozesDatum : null,
          egeszHaztartas: tobbiTag > 0 ? egeszHaztartas : false,
        });
        return;
      }
      onSaved();
    } catch {
      setError("Nem sikerült menteni a módosításokat");
    } finally {
      setSaving(false);
    }
  }

  if (szerepKerdes) {
    return (
      <div className="card stack">
        <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Szerep a családban</h2>
        <SzerepKerdes
          nev={`${vezeteknev} ${keresztnev}`}
          nem={nem}
          adat={szerepKerdes.adat}
          foglalt={saving}
          onChoose={(szerep) => cimMentes(szerepKerdes.body, szerep)}
          onSkip={onSaved}
          skipFelirat="Most nem módosítom a címet"
        />
        {error && <span style={{ color: "var(--color-danger)" }}>{error}</span>}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="card stack">
      <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Adatok szerkesztése</h2>
      <SzerkesztoSzekcio cim="Személyes adatok" leiras="Név, születés, vallás, családi állapot" szin="kek" ikon={IconUsers}>
      <div className="anyakonyv-mezok">
        <Csoport cim="Név">
          <div className="field">
            <label>Vezetéknév</label>
            <input required value={vezeteknev} onChange={(e) => setVezeteknev(e.target.value)} />
          </div>
          <div className="field">
            <label>Keresztnév</label>
            <input required value={keresztnev} onChange={(e) => setKeresztnev(e.target.value)} />
          </div>
          <div className="field">
            <label>Leánykori név</label>
            <input value={leanykoriNev} onChange={(e) => setLeanykoriNev(e.target.value)} placeholder="pl. Nagy Anna (nőknél)" />
          </div>
          <div className="field">
            <label>Nem</label>
            <select value={nem} onChange={(e) => setNem(e.target.value as "FERFI" | "NO")}>
              <option value="FERFI">Férfi</option>
              <option value="NO">Nő</option>
            </select>
          </div>
        </Csoport>
        <Csoport cim="Születés">
          <div className="field">
            <label>Születési dátum</label>
            <DateInput value={szuletesiDatum} onChange={(e) => setSzuletesiDatum(e.target.value)} />
          </div>
          <div className="field">
            <label>Születési hely</label>
            <input value={szuletesiHely} onChange={(e) => setSzuletesiHely(e.target.value)} />
          </div>
        </Csoport>
        <Csoport cim="Vallás, foglalkozás, családi állapot">
          <div className="field">
            <label>Vallás</label>
            <input value={vallas} onChange={(e) => setVallas(e.target.value)} />
          </div>
          <div className="field">
            <label>Foglalkozás</label>
            <input value={foglalkozas} onChange={(e) => setFoglalkozas(e.target.value)} />
          </div>
          <div className="field">
            <label>Családi állapot</label>
            <select value={csaladiAllapot} onChange={(e) => setCsaladiAllapot(e.target.value)}>
              <option value="">— nincs megadva —</option>
              {Object.entries(csaladiAllapotLabels).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </Csoport>
      </div>

      </SzerkesztoSzekcio>

      <SzerkesztoSzekcio cim="Lakcím" leiras="Hol lakik; elköltözés rögzítése" szin="turkiz" ikon={IconMapPin}>
      <div className="stack" style={{ gap: 8 }}>
        <div className="row">
          <div className="field" style={{ flex: 1, minWidth: 160 }}>
            <label>Település</label>
            <input value={telepules} onChange={(e) => setTelepules(e.target.value)} />
          </div>
          <div className="field" style={{ flex: 2, minWidth: 200 }}>
            <label>Utca</label>
            <input value={utca} onChange={(e) => setUtca(e.target.value)} />
          </div>
          <div className="field" style={{ width: 110 }}>
            <label>Házszám</label>
            <input value={hazszam} onChange={(e) => setHazszam(e.target.value)} />
          </div>
          <div className="field" style={{ width: 130 }}>
            <label>Emelet/ajtó</label>
            <input value={emeletAjto} onChange={(e) => setEmeletAjto(e.target.value)} />
          </div>
        </div>
        {aktivTagsag && (
          <div className="stack" style={{ gap: 8, padding: "10px 14px", borderRadius: "var(--radius-sm)", background: "var(--color-surface-alt)" }}>
            <label className="row" style={{ alignItems: "center", gap: 10, cursor: "pointer" }}>
              <input type="checkbox" style={{ width: 18, height: 18 }} checked={koltozott} onChange={(e) => setKoltozott(e.target.checked)} />
              <span>
                <strong>Elköltözött</strong> - kikerül a családból és a statisztikából, az elköltözöttek nyilvántartásába kerül
              </span>
            </label>
            {koltozott ? (
              <>
                <div className="field" style={{ width: 180 }}>
                  <label>Költözés dátuma</label>
                  <DateInput value={koltozesDatum} onChange={(e) => setKoltozesDatum(e.target.value)} />
                </div>
                <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
                  Régi cím: a jelenlegi cím ({regiCim?.utca} {regiCim?.hazszam}).{" "}
                  {cimValtozott ? "A fenti módosított cím az új cím lesz." : "Új címet nem adtál meg (ismeretlen) - ha tudod, írd át fent a címet."}
                </span>
              </>
            ) : (
              cimValtozott && (
                <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
                  Jelölőnégyzet nélkül ez címjavítás: a régi címről nem marad semmilyen nyom.
                </span>
              )
            )}
            {tobbiTag > 0 && (koltozott || cimValtozott) && (
              <label className="row" style={{ alignItems: "center", gap: 10, cursor: "pointer" }}>
                <input type="checkbox" style={{ width: 18, height: 18 }} checked={egeszHaztartas} onChange={(e) => setEgeszHaztartas(e.target.checked)} />
                <span>A háztartás többi tagjával ({tobbiTag} fő) együtt</span>
              </label>
            )}
          </div>
        )}
      </div>
      </SzerkesztoSzekcio>

      <SzerkesztoSzekcio cim="Család" leiras="Szülők, házastárs, gyerekek" szin="zold" ikon={IconHeart}>
      {csalad.szerkesztoUi}

      </SzerkesztoSzekcio>

      <SzerkesztoSzekcio cim="Anyakönyvi adatok" leiras="Keresztelés és konfirmáció a papír anyakönyv szerint" szin="narancs" ikon={IconBook}>
      <h3 className="szekcio-alcim">Szülők</h3>
      <SzuloMezok
        ertekek={szulokErt}
        kezdo={kezdoSzulok}
        onChange={setSzulokErt}
        keresztelesDatum={keresztelesErt.datuma}
        konfirmacioDatum={konfirmacioErt.datuma}
      />

      <h3 className="szekcio-alcim">Keresztelés (keresztelési anyakönyv)</h3>
      <MezoLista defs={szulokNelkul(KERESZTELES_MEZOK)} ertekek={keresztelesErt} datumKell onChange={setKeresztelesErt} />

      <h3 className="szekcio-alcim">Konfirmáció (konfirmáltak anyakönyve)</h3>
      <MezoLista defs={szulokNelkul(KONFIRMACIO_MEZOK)} ertekek={konfirmacioErt} datumKell onChange={setKonfirmacioErt} />

      </SzerkesztoSzekcio>

      <SzerkesztoSzekcio cim="Megjegyzés és pénzügy" leiras="Szabad szöveges megjegyzés, korábbi tartozás" szin="lila" ikon={IconWallet}>
      <div className="field">
        <label>Megjegyzés</label>
        <textarea rows={3} value={megjegyzes} onChange={(e) => setMegjegyzes(e.target.value)} />
      </div>

      <div className="field" style={{ maxWidth: 260 }}>
        <label>Korábbi (nyitó) tartozás - lej</label>
        <input type="number" min="0" value={nyitoTartozas} onChange={(e) => setNyitoTartozas(e.target.value)} />
      </div>

      {person.gyulekezet?.hatralekAktualisDijon && (
        <div className="field" style={{ maxWidth: 260 }}>
          <label>Hátralék számítása ettől az évtől</label>
          <input type="number" min="1900" max="3000" value={hatralekKezdete} onChange={(e) => setHatralekKezdete(e.target.value)} />
        </div>
      )}

      </SzerkesztoSzekcio>

      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}
      <div className="szerkeszto-muveletek">
        <button className="btn" type="submit" disabled={saving}>
          {saving ? "Mentés..." : "Mentés"}
        </button>
        <button className="btn btn-secondary" type="button" onClick={onCancel}>
          Mégse
        </button>
      </div>
    </form>
  );
}

function AddPositionForm({ personId, onAdded }: { personId: string; onAdded: () => void }) {
  const [tisztseg, setTisztseg] = useState("PRESBITER");
  const [kezdete, setKezdete] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  async function handleAdd() {
    setSaving(true);
    try {
      await api.post("/api/positions", { personId, tisztseg, kezdete });
      onAdded();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="row" style={{ alignItems: "flex-end" }}>
      <div className="field" style={{ margin: 0 }}>
        <label>Tisztség</label>
        <select value={tisztseg} onChange={(e) => setTisztseg(e.target.value)}>
          {Object.entries(tisztsegLabels).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="field" style={{ margin: 0 }}>
        <label>Kezdete</label>
        <DateInput value={kezdete} onChange={(e) => setKezdete(e.target.value)} />
      </div>
      <button className="btn btn-secondary" type="button" disabled={saving} onClick={handleAdd}>
        Tisztség hozzáadása
      </button>
    </div>
  );
}

const TISZTSEG_CIKLUS_EV = 3;

function isPositionExpired(kezdete: string, vege: string | null): boolean {
  if (vege) return false;
  const expiry = new Date(kezdete);
  expiry.setFullYear(expiry.getFullYear() + TISZTSEG_CIKLUS_EV);
  return expiry <= new Date();
}

function EndPositionButton({ positionId, danger, onEnded }: { positionId: string; danger: boolean; onEnded: () => void }) {
  const [saving, setSaving] = useState(false);

  async function handleEnd() {
    setSaving(true);
    try {
      await api.put(`/api/positions/${positionId}/end`, {});
      onEnded();
    } finally {
      setSaving(false);
    }
  }

  return (
    <button className={danger ? "btn btn-danger btn-sm" : "btn btn-secondary btn-sm"} disabled={saving} onClick={handleEnd}>
      Lezárás
    </button>
  );
}

/** A halotti anyakönyv (papír) bejegyzésének megjelenítése és szerkesztése egy meglévő temetésnél. */
function HalottiReszletek({ burial, canEdit, onChanged }: { burial: Record<string, unknown> & { id: string }; canEdit: boolean; onChanged: () => void }) {
  const [szerkeszt, setSzerkeszt] = useState(false);
  const [ert, setErt] = useState(() => ertekekBol(HALOTTI_MEZOK, burial));
  const [halottiSzam, setHalottiSzam] = useState(String(burial.halottiAnyakonyviSzam ?? ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function mentes() {
    setSaving(true);
    setError(null);
    try {
      await api.put(`/api/temeto/burials/${burial.id}`, { ...torzsBol(HALOTTI_MEZOK, ert), halottiAnyakonyviSzam: halottiSzam.trim() || null });
      setSzerkeszt(false);
      onChanged();
    } catch {
      setError("Nem sikerült menteni");
    } finally {
      setSaving(false);
    }
  }

  if (!szerkeszt) {
    return (
      <div className="stack" style={{ gap: 8 }}>
        <AnyakonyviReszletek defs={HALOTTI_MEZOK} rekord={burial} />
        {canEdit && (
          <button
            className="btn btn-secondary btn-sm"
            style={{ alignSelf: "flex-start" }}
            onClick={() => {
              setErt(ertekekBol(HALOTTI_MEZOK, burial));
              setHalottiSzam(String(burial.halottiAnyakonyviSzam ?? ""));
              setSzerkeszt(true);
            }}
          >
            Halotti anyakönyvi adatok szerkesztése
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="field" style={{ maxWidth: 260 }}>
        <label>Halotti anyakönyvi szám (állami)</label>
        <input value={halottiSzam} onChange={(e) => setHalottiSzam(e.target.value)} />
      </div>
      <MezoLista defs={HALOTTI_MEZOK} ertekek={ert} onChange={setErt} />
      {error && <span style={{ color: "var(--color-danger)" }}>{error}</span>}
      <div className="row">
        <button className="btn" disabled={saving} onClick={mentes}>
          {saving ? "Mentés..." : "Mentés"}
        </button>
        <button className="btn btn-secondary" onClick={() => { setSzerkeszt(false); setErt(ertekekBol(HALOTTI_MEZOK, burial)); }}>
          Mégse
        </button>
      </div>
    </div>
  );
}

/** Egy házasság anyakönyvi adatai: esketés ideje, helye, sorszám, tanúk - megjelenítés és szerkesztés. */
function HazassagSzerkeszto({ h, canEdit, onChanged }: { h: PersonDetailType["csalad"]["hazastarsak"][number]; canEdit: boolean; onChanged: () => void }) {
  const [szerkeszt, setSzerkeszt] = useState(false);
  const [datuma, setDatuma] = useState(h.datuma ? h.datuma.slice(0, 10) : "");
  const [helye, setHelye] = useState(h.helye ?? "");
  const [szam, setSzam] = useState(h.anyakonyviSzam ?? "");
  const [tanuk, setTanuk] = useState(h.tanuk ?? "");
  const [masVallasu, setMasVallasu] = useState(!!h.masVallasu);
  const [saving, setSaving] = useState(false);

  async function mentes() {
    setSaving(true);
    try {
      await api.put(`/api/marriages/${h.marriageId}`, { datuma: datuma || null, helye: helye || null, anyakonyviSzam: szam || null, tanuk: tanuk || null, masVallasu });
      setSzerkeszt(false);
      onChanged();
    } finally {
      setSaving(false);
    }
  }

  if (!szerkeszt) {
    const sorok = [
      h.datuma ? `esküvő: ${new Date(h.datuma).toLocaleDateString("hu-HU")}` : null,
      h.helye ? `helye: ${h.helye}` : null,
      h.anyakonyviSzam ? `sorszám: ${h.anyakonyviSzam}` : null,
      h.tanuk ? `tanúk: ${h.tanuk}` : null,
      h.masVallasu ? "más vallású házastárs" : null,
    ].filter(Boolean);
    return (
      <span className="row" style={{ alignItems: "center", fontSize: "var(--font-size-sm)", color: "var(--color-text-muted)" }}>
        {sorok.join(" · ")}
        {canEdit && (
          <button className="btn btn-secondary btn-sm" onClick={() => setSzerkeszt(true)}>
            Házassági adatok
          </button>
        )}
      </span>
    );
  }
  return (
    <div className="row" style={{ alignItems: "flex-end", flexBasis: "100%", padding: "10px 12px", borderRadius: "var(--radius-sm)", background: "var(--color-surface-alt)" }}>
      <label className="row" style={{ flexBasis: "100%", alignItems: "center", gap: 10, cursor: "pointer" }}>
        <input type="checkbox" style={{ width: 18, height: 18 }} checked={masVallasu} onChange={(e) => setMasVallasu(e.target.checked)} />
        <span>A házastárs más vallású (vegyes vallású család)</span>
      </label>
      <div className="field" style={{ width: 170 }}>
        <label>Esketés ideje</label>
        <DateInput value={datuma} onChange={(e) => setDatuma(e.target.value)} />
      </div>
      <div className="field" style={{ flex: 1, minWidth: 140 }}>
        <label>Helye</label>
        <input value={helye} onChange={(e) => setHelye(e.target.value)} />
      </div>
      <div className="field" style={{ width: 130 }}>
        <label>Sorszám</label>
        <input value={szam} onChange={(e) => setSzam(e.target.value)} />
      </div>
      <div className="field" style={{ flex: 2, minWidth: 220 }}>
        <label>Tanúk</label>
        <input value={tanuk} onChange={(e) => setTanuk(e.target.value)} />
      </div>
      <button className="btn" disabled={saving} onClick={mentes}>
        {saving ? "Mentés..." : "Mentés"}
      </button>
      <button className="btn btn-secondary" onClick={() => setSzerkeszt(false)}>
        Mégse
      </button>
    </div>
  );
}

function AddMarriageForm({ personId, onAdded }: { personId: string; onAdded: () => void }) {
  const hazi = useHaztartasTagjai(personId);
  const [kulso, setKulso] = useState(false);
  const [spouseQuery, setSpouseQuery] = useState("");
  const [spouseResults, setSpouseResults] = useState<{ id: string; vezeteknev: string; keresztnev: string }[]>([]);
  const [spouseId, setSpouseId] = useState<string | null>(null);
  const [kulsoNev, setKulsoNev] = useState("");
  const [kulsoVallas, setKulsoVallas] = useState("");
  const [masVallasu, setMasVallasu] = useState(false);
  const [datuma, setDatuma] = useState("");
  const [helye, setHelye] = useState("");
  const [anyakonyviSzam, setAnyakonyviSzam] = useState("");
  const [tanuk, setTanuk] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function search(q: string) {
    setSpouseQuery(q);
    setSpouseId(null);
    if (q.length < 2) {
      setSpouseResults([]);
      return;
    }
    const results = await api.get<{ id: string; vezeteknev: string; keresztnev: string }[]>(
      `/api/persons?q=${encodeURIComponent(q)}`
    );
    setSpouseResults(results.filter((r) => r.id !== personId));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!kulso && !spouseId) {
      setError("Válasszon egy személyt a listából, vagy jelölje meg, hogy külső (nem gyülekezeti tag) házastárs");
      return;
    }
    setSaving(true);
    try {
      await api.post("/api/marriages", {
        spouseAId: personId,
        kulso,
        spouseBId: kulso ? null : spouseId,
        kulsoHazastarsNeve: kulso ? kulsoNev || null : null,
        kulsoHazastarsVallasa: kulso ? kulsoVallas || null : null,
        masVallasu,
        datuma: datuma || null,
        helye: helye || null,
        anyakonyviSzam: anyakonyviSzam || null,
        tanuk: tanuk || null,
      });
      onAdded();
    } catch {
      setError("Nem sikerült rögzíteni a házasságot");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="stack" style={{ borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={kulso} onChange={(e) => setKulso(e.target.checked)} />
        A házastárs nem gyülekezeti tag (nincs a rendszerben)
      </label>
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={masVallasu} onChange={(e) => setMasVallasu(e.target.checked)} />
        A házastárs más vallású (a család vegyes vallásúnak számít)
      </label>
      {kulso ? (
        <div className="row">
          <div className="field" style={{ maxWidth: 320 }}>
            <label>Külső házastárs neve (ha ismert)</label>
            <input value={kulsoNev} onChange={(e) => setKulsoNev(e.target.value)} placeholder="Teljes név (opcionális)" />
          </div>
          <div className="field" style={{ maxWidth: 220 }}>
            <label>Vallása</label>
            <input value={kulsoVallas} onChange={(e) => setKulsoVallas(e.target.value)} placeholder="pl. református / ortodox" />
          </div>
        </div>
      ) : (
        <div className="field" style={{ maxWidth: 320 }}>
          <label>Házastárs keresése (név)</label>
          {!spouseId && hazi.length > 0 && (
            <div className="stack" style={{ gap: 4, marginBottom: 6 }}>
              <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>A háztartásban élők:</span>
              <div className="row" style={{ gap: 6 }}>
                {hazi.map((t) => (
                  <button key={t.id} type="button" className="btn btn-secondary btn-sm" onClick={() => { setSpouseId(t.id); setSpouseQuery(szemelyNev(t)); setSpouseResults([]); }}>
                    {cimkeEv(t)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <input value={spouseQuery} onChange={(e) => search(e.target.value)} placeholder="pl. Kovács Mária" />
          {spouseResults.length > 0 && !spouseId && (
            <div className="card" style={{ padding: 8, marginTop: 4 }}>
              {spouseResults.map((r) => (
                <div
                  key={r.id}
                  style={{ padding: 6, cursor: "pointer" }}
                  onClick={() => {
                    setSpouseId(r.id);
                    setSpouseQuery(`${szemelyNev(r)}`);
                    setSpouseResults([]);
                  }}
                >
                  {szemelyNev(r)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="row">
        <div className="field">
          <label>Esketés dátuma</label>
          <DateInput value={datuma} onChange={(e) => setDatuma(e.target.value)} />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label>Helye</label>
          <input value={helye} onChange={(e) => setHelye(e.target.value)} />
        </div>
        <div className="field" style={{ width: 150 }}>
          <label>Anyakönyvi sorszám</label>
          <input value={anyakonyviSzam} onChange={(e) => setAnyakonyviSzam(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label>Tanúk (neve)</label>
        <input value={tanuk} onChange={(e) => setTanuk(e.target.value)} />
      </div>
      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}
      <button className="btn btn-secondary" type="submit" disabled={saving} style={{ alignSelf: "flex-start" }}>
        Házasság rögzítése
      </button>
    </form>
  );
}

function AddChildForm({ personId, gyulekezetId, onAdded }: { personId: string; gyulekezetId: string; onAdded: () => void }) {
  const hazi = useHaztartasTagjai(personId);
  const [uj, setUj] = useState(false);
  const [childQuery, setChildQuery] = useState("");
  const [childResults, setChildResults] = useState<{ id: string; vezeteknev: string; keresztnev: string }[]>([]);
  const [childId, setChildId] = useState<string | null>(null);
  const [vezeteknev, setVezeteknev] = useState("");
  const [keresztnev, setKeresztnev] = useState("");
  const [nem, setNem] = useState("FERFI");
  const [szuletesiDatum, setSzuletesiDatum] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function search(q: string) {
    setChildQuery(q);
    setChildId(null);
    if (q.length < 2) {
      setChildResults([]);
      return;
    }
    const results = await api.get<{ id: string; vezeteknev: string; keresztnev: string }[]>(
      `/api/persons?q=${encodeURIComponent(q)}`
    );
    setChildResults(results.filter((r) => r.id !== personId));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!uj && !childId) {
      setError("Válasszon egy személyt a listából, vagy jelölje meg, hogy még nincs a rendszerben");
      return;
    }
    if (uj && (!vezeteknev.trim() || !keresztnev.trim())) {
      setError("A gyermek vezeték- és keresztneve kötelező");
      return;
    }
    setSaving(true);
    try {
      let resolvedChildId = childId;
      if (uj) {
        const created = await api.post<{ id: string }>("/api/persons", {
          vezeteknev,
          keresztnev,
          nem,
          szuletesiDatum: szuletesiDatum || null,
          gyulekezetId,
        });
        resolvedChildId = created.id;
      }
      await api.post("/api/family-links", { parentId: personId, childId: resolvedChildId });
      onAdded();
    } catch {
      setError("Nem sikerült rögzíteni a gyermeket");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="stack" style={{ borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={uj} onChange={(e) => setUj(e.target.checked)} />
        A gyermek még nincs a rendszerben (új személy létrehozása)
      </label>
      {uj ? (
        <div className="row">
          <div className="field">
            <label>Vezetéknév</label>
            <input value={vezeteknev} onChange={(e) => setVezeteknev(e.target.value)} required />
          </div>
          <div className="field">
            <label>Keresztnév</label>
            <input value={keresztnev} onChange={(e) => setKeresztnev(e.target.value)} required />
          </div>
          <div className="field">
            <label>Neme</label>
            <select value={nem} onChange={(e) => setNem(e.target.value)}>
              <option value="FERFI">Férfi</option>
              <option value="NO">Nő</option>
            </select>
          </div>
          <div className="field">
            <label>Születési dátum</label>
            <DateInput value={szuletesiDatum} onChange={(e) => setSzuletesiDatum(e.target.value)} />
          </div>
        </div>
      ) : (
        <div className="field" style={{ maxWidth: 320 }}>
          <label>Gyermek keresése (név)</label>
          {!childId && hazi.length > 0 && (
            <div className="stack" style={{ gap: 4, marginBottom: 6 }}>
              <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>A háztartásban élők:</span>
              <div className="row" style={{ gap: 6 }}>
                {hazi.map((t) => (
                  <button key={t.id} type="button" className="btn btn-secondary btn-sm" onClick={() => { setChildId(t.id); setChildQuery(szemelyNev(t)); setChildResults([]); }}>
                    {cimkeEv(t)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <input value={childQuery} onChange={(e) => search(e.target.value)} placeholder="pl. Kovács Mária" />
          {childResults.length > 0 && !childId && (
            <div className="card" style={{ padding: 8, marginTop: 4 }}>
              {childResults.map((r) => (
                <div
                  key={r.id}
                  style={{ padding: 6, cursor: "pointer" }}
                  onClick={() => {
                    setChildId(r.id);
                    setChildQuery(`${szemelyNev(r)}`);
                    setChildResults([]);
                  }}
                >
                  {szemelyNev(r)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}
      <button className="btn btn-secondary" type="submit" disabled={saving} style={{ alignSelf: "flex-start" }}>
        Gyermek rögzítése
      </button>
    </form>
  );
}

function AddParentForm({ personId, gyulekezetId, onAdded }: { personId: string; gyulekezetId: string; onAdded: () => void }) {
  const hazi = useHaztartasTagjai(personId);
  const [uj, setUj] = useState(false);
  const [parentQuery, setParentQuery] = useState("");
  const [parentResults, setParentResults] = useState<{ id: string; vezeteknev: string; keresztnev: string }[]>([]);
  const [parentId, setParentId] = useState<string | null>(null);
  const [vezeteknev, setVezeteknev] = useState("");
  const [keresztnev, setKeresztnev] = useState("");
  const [nem, setNem] = useState("FERFI");
  const [szuletesiDatum, setSzuletesiDatum] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function search(q: string) {
    setParentQuery(q);
    setParentId(null);
    if (q.length < 2) {
      setParentResults([]);
      return;
    }
    const results = await api.get<{ id: string; vezeteknev: string; keresztnev: string }[]>(
      `/api/persons?q=${encodeURIComponent(q)}`
    );
    setParentResults(results.filter((r) => r.id !== personId));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!uj && !parentId) {
      setError("Válasszon egy személyt a listából, vagy jelölje meg, hogy még nincs a rendszerben");
      return;
    }
    if (uj && (!vezeteknev.trim() || !keresztnev.trim())) {
      setError("A szülő vezeték- és keresztneve kötelező");
      return;
    }
    setSaving(true);
    try {
      let resolvedParentId = parentId;
      if (uj) {
        const created = await api.post<{ id: string }>("/api/persons", {
          vezeteknev,
          keresztnev,
          nem,
          szuletesiDatum: szuletesiDatum || null,
          gyulekezetId,
        });
        resolvedParentId = created.id;
      }
      await api.post("/api/family-links", { parentId: resolvedParentId, childId: personId });
      onAdded();
    } catch {
      setError("Nem sikerült rögzíteni a szülőt");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="stack" style={{ borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={uj} onChange={(e) => setUj(e.target.checked)} />
        A szülő még nincs a rendszerben (új személy létrehozása)
      </label>
      {uj ? (
        <div className="row">
          <div className="field">
            <label>Vezetéknév</label>
            <input value={vezeteknev} onChange={(e) => setVezeteknev(e.target.value)} required />
          </div>
          <div className="field">
            <label>Keresztnév</label>
            <input value={keresztnev} onChange={(e) => setKeresztnev(e.target.value)} required />
          </div>
          <div className="field">
            <label>Neme</label>
            <select value={nem} onChange={(e) => setNem(e.target.value)}>
              <option value="FERFI">Férfi</option>
              <option value="NO">Nő</option>
            </select>
          </div>
          <div className="field">
            <label>Születési dátum</label>
            <DateInput value={szuletesiDatum} onChange={(e) => setSzuletesiDatum(e.target.value)} />
          </div>
        </div>
      ) : (
        <div className="field" style={{ maxWidth: 320 }}>
          <label>Szülő keresése (név)</label>
          {!parentId && hazi.length > 0 && (
            <div className="stack" style={{ gap: 4, marginBottom: 6 }}>
              <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>A háztartásban élők:</span>
              <div className="row" style={{ gap: 6 }}>
                {hazi.map((t) => (
                  <button key={t.id} type="button" className="btn btn-secondary btn-sm" onClick={() => { setParentId(t.id); setParentQuery(szemelyNev(t)); setParentResults([]); }}>
                    {cimkeEv(t)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <input value={parentQuery} onChange={(e) => search(e.target.value)} placeholder="pl. Kovács Mária" />
          {parentResults.length > 0 && !parentId && (
            <div className="card" style={{ padding: 8, marginTop: 4 }}>
              {parentResults.map((r) => (
                <div
                  key={r.id}
                  style={{ padding: 6, cursor: "pointer" }}
                  onClick={() => {
                    setParentId(r.id);
                    setParentQuery(`${szemelyNev(r)}`);
                    setParentResults([]);
                  }}
                >
                  {szemelyNev(r)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {error && <p style={{ color: "var(--color-danger)" }}>{error}</p>}
      <button className="btn btn-secondary" type="submit" disabled={saving} style={{ alignSelf: "flex-start" }}>
        Szülő rögzítése
      </button>
    </form>
  );
}

function MoveToCemeteryCard({ personId, gyulekezetId, onDone }: { personId: string; gyulekezetId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const cemeteries = useCemeteries(gyulekezetId);

  if (!open) {
    return (
      <div className="card row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <span className="row" style={{ alignItems: "center", gap: 14 }}>
          <span className="icon-tile icon-tile--graphite">
            <IconCross style={{ width: 22, height: 22 }} />
          </span>
          <span style={{ color: "var(--color-text-muted)" }}>Ha a személy elhunyt, itt helyezhető át a temetőbe.</span>
        </span>
        <button className="btn btn-secondary" onClick={() => setOpen(true)}>
          Áthelyezés a temetőbe
        </button>
      </div>
    );
  }

  return (
    <div className="stack">
      <p style={{ color: "var(--color-text-muted)", margin: 0, fontSize: "var(--font-size-sm)" }}>
        A mentés elhunytként rögzíti a személyt, és automatikusan özvegyre állítja a házastárs családi állapotát, ha van.
      </p>
      <AddBurialForm
        personId={personId}
        gyulekezetId={gyulekezetId}
        cemeteries={cemeteries}
        onDone={onDone}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}

function RestoreFromCemeteryButton({ personId, burialId, onDone }: { personId: string; burialId: string | null; onDone: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRestore() {
    setSaving(true);
    setError(null);
    try {
      if (burialId) {
        await api.delete(`/api/temeto/burials/${burialId}`);
      }
      await api.put(`/api/persons/${personId}`, { elhunyt: false, elhunytDatuma: null });
      onDone();
    } catch {
      setError("Nem sikerült visszaállítani");
      setSaving(false);
    }
  }

  if (!confirming) {
    return (
      <button className="btn btn-secondary btn-sm" onClick={() => setConfirming(true)}>
        Visszaállítás (tévedésből lett elhunytként jelölve)
      </button>
    );
  }

  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ alignItems: "center" }}>
        <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>
          {burialId
            ? "Ez törli a rögzített temetést is, és a személyt újra élőként jelöli."
            : "A személy újra élőként lesz jelölve."}
        </span>
        <button className="btn btn-danger btn-sm" disabled={saving} onClick={handleRestore}>
          {saving ? "Visszaállítás..." : "Igen, visszaállítom"}
        </button>
        <button className="btn btn-secondary btn-sm" onClick={() => setConfirming(false)}>
          Mégse
        </button>
      </div>
      <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
        Megjegyzés: a házastárs özvegy státuszát és a lezárt házasságot ez nem állítja vissza automatikusan - azt
        szükség esetén a Család résznél kell rendezni.
      </span>
      {error && <p style={{ color: "var(--color-danger)", margin: 0 }}>{error}</p>}
    </div>
  );
}

function EndMarriageButton({ marriageId, onDone }: { marriageId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  async function end(vegeOka: "VALAS" | "HALALOZAS") {
    setSaving(true);
    try {
      await api.put(`/api/marriages/${marriageId}/end`, { vegeOka });
      onDone();
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
        Házasság lezárása
      </button>
    );
  }

  return (
    <div className="row">
      <button className="btn btn-secondary btn-sm" disabled={saving} onClick={() => end("VALAS")}>
        Válás
      </button>
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
        Mégse
      </button>
    </div>
  );
}

/** Egy tévesen rögzített házasság-bejegyzés végleges eltávolítása - szándékosan külön a
 * lezárástól (ami egy megtörtént eseményt, válást/elhalálozást jelöl). */
function DeleteMarriageButton({ marriageId, onDone }: { marriageId: string; onDone: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      await api.delete(`/api/marriages/${marriageId}`);
      onDone();
    } finally {
      setDeleting(false);
    }
  }

  if (!confirming) {
    return (
      <button className="btn-icon btn-icon-danger" title="Bejegyzés törlése" onClick={() => setConfirming(true)}>
        <IconTrash style={{ width: 16, height: 16 }} />
      </button>
    );
  }

  return (
    <span className="row" style={{ alignItems: "center" }}>
      <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>Biztosan törli a bejegyzést?</span>
      <button className="btn btn-danger btn-sm" disabled={deleting} onClick={handleDelete}>
        {deleting ? "Törlés..." : "Igen, törlöm"}
      </button>
      <button className="btn btn-secondary btn-sm" onClick={() => setConfirming(false)}>
        Mégse
      </button>
    </span>
  );
}

function DeleteFamilyLinkButton({ linkId, onDone }: { linkId: string; onDone: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      await api.delete(`/api/family-links/${linkId}`);
      onDone();
    } finally {
      setDeleting(false);
    }
  }

  if (!confirming) {
    return (
      <button className="btn-icon btn-icon-danger" title="Rokoni kapcsolat törlése" onClick={() => setConfirming(true)}>
        <IconTrash style={{ width: 16, height: 16 }} />
      </button>
    );
  }

  return (
    <span className="row" style={{ alignItems: "center" }}>
      <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>Biztosan törli a kapcsolatot?</span>
      <button className="btn btn-danger btn-sm" disabled={deleting} onClick={handleDelete}>
        {deleting ? "Törlés..." : "Igen, törlöm"}
      </button>
      <button className="btn btn-secondary btn-sm" onClick={() => setConfirming(false)}>
        Mégse
      </button>
    </span>
  );
}

function PayOffOpeningDebtButton({ personId, nev, osszeg, onDone }: { personId: string; nev: string; osszeg: number; onDone: () => void }) {
  const { record } = usePaymentSession();
  const [open, setOpen] = useState(false);
  const [fizetettOsszeg, setFizetettOsszeg] = useState(String(osszeg));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePay() {
    const paid = Number(fizetettOsszeg);
    if (!paid || paid <= 0) {
      setError("Adjon meg egy pozitív összeget");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const remaining = Math.max(0, osszeg - paid);
      await api.put(`/api/persons/${personId}`, { nyitoTartozas: remaining });
      record({ personId, nev, kind: "dues", ev: null, osszeg: paid });
      onDone();
    } catch {
      setError("Nem sikerült rögzíteni a kifizetést");
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
        Tartozás kifizetése
      </button>
    );
  }

  return (
    <div className="row" style={{ alignItems: "center", gap: 8 }}>
      <input
        type="number"
        min="0"
        max={osszeg}
        style={{ width: 110 }}
        value={fizetettOsszeg}
        onChange={(e) => setFizetettOsszeg(e.target.value)}
      />
      <span style={{ fontWeight: 400 }}>lej befizetve</span>
      <button className="btn btn-secondary btn-sm" disabled={saving} onClick={handlePay}>
        {saving ? "Rögzítés..." : "Rögzítés"}
      </button>
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
        Mégse
      </button>
      {error && <span style={{ fontWeight: 400 }}>{error}</span>}
    </div>
  );
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("hu-HU") + " " + d.toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" });
}

function EditablePaymentRow({
  id,
  ev,
  osszeg,
  extra,
  kind,
  createdAt,
  updatedAt,
  onChanged,
  canEdit,
}: {
  id: string;
  ev: number;
  osszeg: string;
  extra?: string | null;
  kind: "dues" | "donation";
  createdAt: string;
  updatedAt: string;
  onChanged: () => void;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [evVal, setEvVal] = useState(String(ev));
  const [osszegVal, setOsszegVal] = useState(osszeg);
  const [megjegyzesVal, setMegjegyzesVal] = useState(extra ?? "");
  const [saving, setSaving] = useState(false);
  const base = kind === "dues" ? "/api/dues-payments" : "/api/donations";

  async function save() {
    setSaving(true);
    try {
      // Az egyházfenntartónál "megjegyzes", az adománynál a "celja" mező a szabad szöveges megjegyzés.
      await api.put(`${base}/${id}`, {
        ev: Number(evVal),
        osszeg: Number(osszegVal),
        [kind === "dues" ? "megjegyzes" : "celja"]: megjegyzesVal.trim() || null,
      });
      setEditing(false);
      onChanged();
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    await api.delete(`${base}/${id}`);
    onChanged();
  }

  if (editing) {
    return (
      <div className="row" style={{ justifyContent: "space-between" }}>
        <input type="number" style={{ width: 100 }} value={evVal} onChange={(e) => setEvVal(e.target.value)} />
        <input type="number" style={{ width: 130 }} value={osszegVal} onChange={(e) => setOsszegVal(e.target.value)} />
        <input
          style={{ flex: 1, minWidth: 160 }}
          placeholder="Megjegyzés"
          value={megjegyzesVal}
          onChange={(e) => setMegjegyzesVal(e.target.value)}
        />
        <button className="btn btn-secondary btn-sm" disabled={saving} onClick={save}>
          Mentés
        </button>
        <button className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>
          Mégse
        </button>
      </div>
    );
  }

  const edited = new Date(updatedAt).getTime() - new Date(createdAt).getTime() > 60000;

  return (
    <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
      <span>
        {ev}
        {extra ? ` — ${extra}` : ""}
        <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
          Rögzítve: {formatTimestamp(createdAt)}
          {edited ? ` · módosítva: ${formatTimestamp(updatedAt)}` : ""}
        </div>
      </span>
      <div className="row" style={{ alignItems: "center" }}>
        <strong>{osszeg} lej</strong>
        {canEdit && (
          <>
            <button className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}>
              Szerkesztés
            </button>
            <button className="btn btn-secondary btn-sm" onClick={remove}>
              Törlés
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** "2019–2021, 2023" alakú felsorolás. */
function evSzakaszok(evek: number[]): { tol: number; ig: number }[] {
  const out: { tol: number; ig: number }[] = [];
  for (const ev of [...evek].sort((a, b) => a - b)) {
    const utolso = out[out.length - 1];
    if (utolso && utolso.ig === ev - 1) utolso.ig = ev;
    else out.push({ tol: ev, ig: ev });
  }
  return out;
}

/** Mentes (felmentett) és befizetés nélkül rendezettnek jelölt évek - ezekre nincs tartozás. */
function EvStatuszok({ person, canEdit, onChanged }: { person: PersonDetailType; canEdit: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [tol, setTol] = useState(String(new Date().getFullYear()));
  const [ig, setIg] = useState(String(new Date().getFullYear()));
  const [tipus, setTipus] = useState<"MENTES" | "RENDEZVE">("MENTES");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function futtat(muvelet: () => Promise<unknown>) {
    setSaving(true);
    setError(null);
    try {
      await muvelet();
      setOpen(false);
      onChanged();
    } catch {
      setError("Nem sikerült menteni");
    } finally {
      setSaving(false);
    }
  }

  function mentes() {
    const a = Number(tol);
    const b = Number(ig);
    if (!a || !b || b < a || b - a > 50) {
      setError("Hibás évszakasz");
      return;
    }
    futtat(async () => {
      for (let ev = a; ev <= b; ev++) await api.put(`/api/persons/${person.id}/dij-statusz/${ev}`, { tipus });
    });
  }

  function torles(a: number, b: number) {
    if (!window.confirm(`A(z) ${a === b ? a : `${a}–${b}`} év jelölésének törlése?`)) return;
    futtat(async () => {
      for (let ev = a; ev <= b; ev++) await api.delete(`/api/persons/${person.id}/dij-statusz/${ev}`);
    });
  }

  if (person.duesEvStatuszok.length === 0 && !canEdit) return null;

  return (
    <div className="stack" style={{ gap: 8 }}>
      {(["MENTES", "RENDEZVE"] as const).map((t) => {
        const evek = person.duesEvStatuszok.filter((s) => s.tipus === t).map((s) => s.ev);
        if (evek.length === 0) return null;
        return (
          <div key={t} className="row" style={{ alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
              {t === "MENTES" ? "Mentes évek:" : "Rendezett évek (kisebb összeg vagy elengedve):"}
            </span>
            {evSzakaszok(evek).map((sz) => (
              <span key={sz.tol} className="badge-sm">
                {sz.tol === sz.ig ? sz.tol : `${sz.tol}–${sz.ig}`}
                {canEdit && (
                  <button
                    type="button"
                    title="Jelölés törlése"
                    disabled={saving}
                    onClick={() => torles(sz.tol, sz.ig)}
                    style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", padding: "0 0 0 6px" }}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
        );
      })}
      {canEdit &&
        (open ? (
          <div className="row" style={{ alignItems: "center", flexWrap: "wrap" }}>
            <input type="number" aria-label="Évtől" style={{ width: 100 }} value={tol} onChange={(e) => setTol(e.target.value)} />
            <span>–</span>
            <input type="number" aria-label="Évig" style={{ width: 100 }} value={ig} onChange={(e) => setIg(e.target.value)} />
            <select value={tipus} onChange={(e) => setTipus(e.target.value as "MENTES" | "RENDEZVE")}>
              <option value="MENTES">mentes</option>
              <option value="RENDEZVE">rendezett</option>
            </select>
            <button className="btn btn-sm" type="button" disabled={saving} onClick={mentes}>
              Mentés
            </button>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => setOpen(false)}>
              Mégse
            </button>
          </div>
        ) : (
          <button className="btn btn-secondary btn-sm" type="button" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}>
            Év jelölése mentesnek / rendezettnek
          </button>
        ))}
      {error && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{error}</span>}
    </div>
  );
}

function QuickPaymentForm({
  personId,
  nev,
  kind,
  defaultOsszeg,
  defaultEv,
  onAdded,
}: {
  personId: string;
  nev: string;
  kind: "dues" | "donation";
  /** Az előtöltött összeg: egyházfenntartónál a legkorábbi hiányzó év hátraléka (részfizetésnél a még hiányzó rész). */
  defaultOsszeg: number | null;
  defaultEv?: number;
  onAdded: () => void;
}) {
  const { record } = usePaymentSession();
  const [open, setOpen] = useState(false);
  const [ev, setEv] = useState(String(new Date().getFullYear()));
  const [osszeg, setOsszeg] = useState(kind === "dues" && defaultOsszeg !== null ? String(defaultOsszeg) : "");
  const [megjegyzes, setMegjegyzes] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!osszeg) return;
    setSaving(true);
    try {
      await api.post(kind === "dues" ? "/api/dues-payments" : "/api/donations", {
        personId,
        ev: Number(ev),
        osszeg: Number(osszeg),
        [kind === "dues" ? "megjegyzes" : "celja"]: megjegyzes.trim() || null,
      });
      record({ personId, nev, kind, ev: Number(ev), osszeg: Number(osszeg) });
      setOsszeg("");
      setMegjegyzes("");
      setOpen(false);
      onAdded();
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button
        className="btn btn-secondary"
        type="button"
        onClick={() => {
          // Megnyitáskor mindig a friss hátralék töltődik elő (új befizetésként rögzül, a korábbiak megmaradnak).
          setEv(String(defaultEv ?? new Date().getFullYear()));
          setOsszeg(kind === "dues" && defaultOsszeg !== null && defaultOsszeg > 0 ? String(defaultOsszeg) : "");
          setOpen(true);
        }}
      >
        {kind === "dues" ? "Egyházfenntartó rögzítése" : "Adomány rögzítése"}
      </button>
    );
  }

  return (
    <div className="row">
      <input type="number" placeholder="Év" style={{ width: 100 }} value={ev} onChange={(e) => setEv(e.target.value)} />
      <input
        type="number"
        placeholder="Összeg (lej)"
        style={{ width: 140 }}
        value={osszeg}
        onChange={(e) => setOsszeg(e.target.value)}
      />
      <input
        style={{ flex: 1, minWidth: 180 }}
        placeholder="Megjegyzés (nem kötelező)"
        value={megjegyzes}
        onChange={(e) => setMegjegyzes(e.target.value)}
      />
      <button className="btn" type="button" disabled={saving} onClick={handleSave}>
        Mentés
      </button>
      <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>
        Mégse
      </button>
    </div>
  );
}

function fmtMoveDate(iso: string): string {
  return iso.slice(0, 10).split("-").reverse().join(".");
}

/** Ha a személy egy elfogadott, rendszeren belüli költözéssel került a jelenlegi gyülekezetébe,
 * itt jelenik meg, honnan és mikor - hogy ez az adat sose vesszen el a folyamat után sem. */
function MovingHistoryNotice({ person }: { person: PersonDetailType }) {
  const incoming = person.movingHistory.find(
    (m) => m.status === "ELFOGADVA" && m.forrasGyulekezet && m.celGyulekezet
  );
  if (!incoming) return null;
  return (
    <p style={{ color: "var(--color-text-muted)", margin: 0, fontSize: "var(--font-size-sm)" }}>
      Ide költözött: {incoming.forrasGyulekezet!.nev} gyülekezetből, {fmtMoveDate(incoming.elbiralva ?? incoming.kezdemenyezve)}.
    </p>
  );
}

/** Kiköltözött (elköltözött) tag jelzése az adatlapon, a költözés adataival és a visszaállítás lehetőségével. */
function MovedAwayBanner({ person, canEdit, onChanged }: { person: PersonDetailType; canEdit: boolean; onChanged: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!person.elkoltozott) return null;
  const move = person.movingHistory.find((m) => m.status === "ISMERETLEN_CELBA") ?? person.movingHistory[0];

  async function restore() {
    setSaving(true);
    setError(null);
    try {
      await api.post(`/api/persons/${person.id}/visszakoltozott`);
      onChanged();
    } catch {
      setError("Nem sikerült visszaállítani");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="card stack"
      style={{ gap: 6, background: "rgba(255, 159, 10, 0.14)", border: "1px solid rgba(255, 159, 10, 0.5)" }}
    >
      <strong style={{ color: "#ffb340" }}>Kiköltözött tag</strong>
      <div style={{ fontSize: "var(--font-size-sm)" }}>
        {move && <>Költözés: {fmtMoveDate(move.kezdemenyezve)}</>}
        {move?.regiCim && <> · korábbi cím: {move.regiCim}</>}
        {move?.ujCim && move.ujCim !== "ismeretlen" && <> · új cím: {move.ujCim}</>}
        {move?.indoklas && <> · {move.indoklas}</>}
        . Nem szerepel a statisztikában és a tartozók között.
      </div>
      {canEdit && (
        <div>
          <button className="btn btn-secondary btn-sm" disabled={saving} onClick={restore}>
            {saving ? "Visszaállítás..." : "Visszaköltözött / tévedés - újra aktív tag"}
          </button>
        </div>
      )}
      {error && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{error}</span>}
    </div>
  );
}

function MoveAwayForm({
  person,
  onDone,
  onCancel,
}: {
  person: PersonDetailType;
  onDone: () => void;
  onCancel: () => void;
}) {
  const gyulekezetek = useGyulekezetek();
  const [celGyulekezetId, setCelGyulekezetId] = useState("");
  const [ujCim, setUjCim] = useState("");
  const [indoklas, setIndoklas] = useState("");
  const [kezdemenyezve, setKezdemenyezve] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const masikGyulekezetek = gyulekezetek.filter((g) => g.id !== person.gyulekezetId);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await api.post("/api/moving-requests", {
        personId: person.id,
        celGyulekezetId: celGyulekezetId || null,
        ujCim: ujCim || null,
        indoklas: indoklas || null,
        kezdemenyezve,
      });
      setDone(
        celGyulekezetId
          ? "Rögzítve - az új gyülekezet lelkésze a rendszeren belül értesítést kap, és elfogadhatja/elutasíthatja."
          : "Rögzítve - a személy a Kiköltözöttek közé került, és kikerül a statisztikából és a tartozók közül."
      );
    } catch {
      setError("Nem sikerült rögzíteni a költözést");
    } finally {
      setSaving(false);
    }
  }

  if (done) {
    return (
      <div className="card stack" style={{ gap: 8 }}>
        <p style={{ margin: 0 }}>{done}</p>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn btn-secondary btn-sm" to={`/szemelyek/${person.id}/igazolas`}>
            Átiratkozási igazolás letöltése (PDF)
          </Link>
          <button className="btn btn-secondary btn-sm" onClick={onDone}>
            Bezárás
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="card stack" style={{ gap: 10 }}>
      <strong>Elköltözés rögzítése</strong>
      <div className="field">
        <label>Új gyülekezet (ha ezt a rendszert használja)</label>
        <select value={celGyulekezetId} onChange={(e) => setCelGyulekezetId(e.target.value)}>
          <option value="">Nem ismert / nem ezt a rendszert használja</option>
          {masikGyulekezetek.map((g) => (
            <option key={g.id} value={g.id}>
              {g.nev}
            </option>
          ))}
        </select>
      </div>
      {!celGyulekezetId && (
        <div className="field">
          <label>Új cím / cél (szövegesen, ha ismert)</label>
          <input value={ujCim} onChange={(e) => setUjCim(e.target.value)} placeholder="pl. Németország, vagy egy másik település" />
        </div>
      )}
      <div className="field">
        <label>Költözés/indulás dátuma</label>
        <DateInput value={kezdemenyezve} onChange={(e) => setKezdemenyezve(e.target.value)} />
      </div>
      <div className="field">
        <label>Oka (megjegyzés)</label>
        <input value={indoklas} onChange={(e) => setIndoklas(e.target.value)} />
      </div>
      {error && <span style={{ color: "var(--color-danger)" }}>{error}</span>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" disabled={saving} onClick={handleSave}>
          {saving ? "Mentés..." : "Elköltözés rögzítése"}
        </button>
        <button className="btn btn-secondary" onClick={onCancel}>
          Mégse
        </button>
      </div>
    </div>
  );
}

interface KapottAjandek { occasionId: string; nev: string; datum: string; ev: number; onresz: number; igenyelt: boolean; fizetett: boolean; fizetettOsszeg: number | null }

/** A személy kapott ajándékai (a Pénzügyek → Adományok és ajándékok kijelölései alapján): év, alkalom, igényelt / fizetett. Ha nincs, nem jelenik meg. */
function KapottAjandekok({ personId }: { personId: string }) {
  const [sorok, setSorok] = useState<KapottAjandek[]>([]);
  useEffect(() => {
    let aktiv = true;
    api.get<KapottAjandek[]>(`/api/persons/${personId}/gifts`).then((r) => aktiv && setSorok(r)).catch(() => aktiv && setSorok([]));
    return () => { aktiv = false; };
  }, [personId]);
  if (sorok.length === 0) return null;
  return (
    <div className="stack" style={{ gap: 6, borderTop: "1px solid var(--color-border)", paddingTop: 10 }}>
      <strong>Kapott ajándék</strong>
      {sorok.map((a) => (
        <div key={a.occasionId} className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontWeight: 700, minWidth: 44 }}>{a.ev}</span>
          <span>{a.nev}</span>
          <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>{new Date(a.datum).toLocaleDateString("hu-HU")}</span>
          {a.fizetett ? (
            <span className="badge">fizetett{a.fizetettOsszeg !== null ? `: ${a.fizetettOsszeg} lej` : ""}</span>
          ) : a.igenyelt ? (
            <span className="badge">igényelt</span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function PersonDetail() {
  const { user } = useAuth();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const hely = useLocation();
  // Ha egy másik oldalról (pl. Pénzügyek) nyitották meg a személyt, a Vissza oda vezet; különben a háztartásra.
  const visszaCim = (hely.state as { vissza?: string } | null)?.vissza;
  const [person, setPerson] = useState<PersonDetailType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [showMarriageForm, setShowMarriageForm] = useState(false);
  const [showChildForm, setShowChildForm] = useState(false);
  const [showParentForm, setShowParentForm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showMoveForm, setShowMoveForm] = useState(false);
  const [showBurialForm, setShowBurialForm] = useState(false);
  const cemeteries = useCemeteries(person?.gyulekezetId ?? "");

  async function handleDelete() {
    if (!id) return;
    setDeleting(true);
    try {
      await api.delete(`/api/persons/${id}`);
      navigate("/haztartasok");
    } finally {
      setDeleting(false);
    }
  }

  function load() {
    if (!id) return;
    api
      .get<PersonDetailType>(`/api/persons/${id}`)
      .then(setPerson)
      .catch(() => setError("Nem sikerült betölteni a személy adatait"));
  }

  useEffect(load, [id]);

  if (error) return <p style={{ color: "var(--color-danger)" }}>{error}</p>;
  if (!person) return <PageLoader />;

  const age = calcAge(person.szuletesiDatum);
  const personDuesColor = memberHighlight(person.egyhazfenntarto, person.tobbEveElmaradt, person.reszbenFizetett);
  // Ha az idei díj már teljes egészében ki van fizetve, nincs mit jelezni - az "Idei esedékes összeg" sáv ilyenkor nem jelenik meg.
  const idenEsedekes = person.egyhazfenntarto.esedekesOsszeg ?? 0;
  const idenFizetve = person.duesPayments
    .filter((p) => p.ev === new Date().getFullYear())
    .reduce((sum, p) => sum + Number(p.osszeg), 0);
  const idenRendezettnekJelolve = person.duesEvStatuszok.some((s) => s.ev === new Date().getFullYear() && s.tipus === "RENDEZVE");
  const idenKifizetve = person.elkoltozott || person.elhunyt || idenRendezettnekJelolve || (idenEsedekes > 0 && idenFizetve >= idenEsedekes);
  const nyitoTartozasOsszeg = Number(person.nyitoTartozas);
  // Első ránézésre látszódjon, rendezett-e a fizetés: tartozás (nyitó + elmúlt évek + idei hiány) esetén kiemelt jelzés, egyébként "rendezve".
  const fizetesAllapot: { szoveg: string; bg: string; fg: string } | null =
    person.elkoltozott || person.elhunyt
      ? null
      : person.tartozasOsszeg > 0.01
        ? person.tobbEveElmaradt
          ? { szoveg: `⚠ Fizetés rendezetlen: ${tartozasSzoveg(person.tartozasOsszeg, person.tartozasEvek)}`, bg: "rgba(255, 69, 58, 0.18)", fg: "#ff7a70" }
          : person.reszbenFizetett
            ? {
                szoveg: `Csak részben fizetett: ${person.idenFizetett} / ${person.egyhazfenntarto.esedekesOsszeg} lej — hátralék: ${person.idenHianyzo} lej`,
                bg: "rgba(255, 159, 10, 0.16)",
                fg: "#ffb340",
              }
            : { szoveg: `Fizetés rendezetlen: ${tartozasSzoveg(person.tartozasOsszeg, person.tartozasEvek)}`, bg: "rgba(255, 159, 10, 0.16)", fg: "#ffb340" }
        : person.egyhazfenntarto.mentes
          ? { szoveg: person.egyhazfenntarto.felmentve ? "Felmentve az idei egyházfenntartó alól" : "Mentes az egyházfenntartó alól", bg: "rgba(52, 199, 89, 0.12)", fg: "#3dd873" }
          : (person.egyhazfenntarto.esedekesOsszeg ?? 0) > 0
            ? { szoveg: "✓ Fizetés rendezve", bg: "rgba(52, 199, 89, 0.16)", fg: "#3dd873" }
            : null;
  // Évenkénti csoportosítás: a részfizetések összeadva; részben fizetett évnél a hátralékkal együtt jelezzük.
  const evCsoportok = (() => {
    const mostEv = new Date().getFullYear();
    const csoportok = new Map<number, PersonDetailType["duesPayments"]>();
    for (const pay of person.duesPayments) csoportok.set(pay.ev, [...(csoportok.get(pay.ev) ?? []), pay]);
    return Array.from(csoportok.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([ev, befizetesek]) => {
        const fizetett = Math.round(befizetesek.reduce((sum, p) => sum + Number(p.osszeg), 0) * 100) / 100;
        const hiany = person.tartozasEvek.find((e) => e.ev === ev);
        const esedekes = hiany ? Math.round((fizetett + hiany.hianyzo) * 100) / 100 : ev === mostEv ? person.egyhazfenntarto.esedekesOsszeg : null;
        const reszben = !!hiany && fizetett > 0.01;
        let osszegzoSzoveg: string | null = null;
        if (reszben) {
          osszegzoSzoveg = `${ev} összesen: ${fizetett} lej — csak részben fizetett (esedékes: ${esedekes} lej, hátralék: ${hiany!.hianyzo} lej)`;
        } else if (befizetesek.length > 1) {
          osszegzoSzoveg = `${ev} összesen: ${fizetett} lej${esedekes && fizetett + 0.01 >= esedekes ? " ✓ rendezve" : ""}`;
        }
        return { ev, befizetesek, reszben, osszegzoSzoveg };
      });
  })();
  const canEdit = canEditGyulekezet(user, person.gyulekezetId);
  const currentAddressMembership =
    person.householdMemberships.find((hm) => !hm.vege) ?? person.householdMemberships[0] ?? null;
  // Költözés esetén a korábbi cím (a legutóbb lezárult tagság, ha van aktív és az más címen volt) kisebben az új alatt.
  const korabbiCim = (() => {
    const aktiv = person.householdMemberships.find((hm) => !hm.vege);
    if (!aktiv) return null;
    const lezart = person.householdMemberships
      .filter((hm) => hm.vege && hm.household.id !== aktiv.household.id)
      .sort((a, b) => new Date(b.vege!).getTime() - new Date(a.vege!).getTime())[0];
    return lezart ? { address: lezart.household.address, vege: lezart.vege } : null;
  })();

  return (
    <div className="stack">
      <button className="btn btn-secondary" style={{ alignSelf: "flex-start" }} onClick={() => {
          // A Vissza arra az oldalra vezet, ahonnan jöttek (pl. Pénzügyek); egyébként arra a háztartásra, amelyikben a személy él (ha nincs háztartása, az előző oldalra)
          const tagsag = person.householdMemberships.find((hm) => !hm.vege) ?? person.householdMemberships[0];
          if (visszaCim) navigate(visszaCim);
          else if (tagsag) navigate(`/haztartasok/${tagsag.household.id}`);
          else navigate(-1);
        }}>
        &larr; Vissza
      </button>
      <div className="row">
        <h1 style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>
          {szemelyNev(person)}
          {person.elhunyt && (
            <span style={{ fontSize: "var(--font-size-sm)", color: "var(--color-danger)", marginLeft: 12 }}>
              elhunyt
            </span>
          )}
        </h1>
        {fizetesAllapot && (
          <span
            title="Az egyházfenntartói díj rendezettsége (a nyitó tartozást és az elmúlt évek hiányát is beleszámítva)"
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "5px 14px",
              borderRadius: 999,
              fontWeight: 600,
              fontSize: "var(--font-size-sm)",
              background: fizetesAllapot.bg,
              color: fizetesAllapot.fg,
              border: `1.5px solid ${fizetesAllapot.fg}`,
            }}
          >
            {fizetesAllapot.szoveg}
          </span>
        )}
      </div>

      {!editing && (
        <div className="card stack">
          <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Alapadatok</h2>
          {currentAddressMembership ? (
            <>
            <Link
              to={`/haztartasok/${currentAddressMembership.household.id}`}
              title="Ki lakik ezen a címen?"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "12px 16px",
                borderRadius: "var(--radius-sm)",
                background: "var(--color-primary-light)",
                border: "1.5px solid var(--color-primary)",
                textDecoration: "none",
                color: "var(--color-text)",
              }}
            >
              <IconMapPin style={{ width: 22, height: 22, color: "var(--color-primary)", flexShrink: 0 }} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: "var(--font-size-sm)", color: "var(--color-text-muted)" }}>Lakcím</span>
                <strong style={{ fontSize: "var(--font-size-lg)" }}>
                  {currentAddressMembership.household.address.telepules}, {currentAddressMembership.household.address.utca}{" "}
                  {currentAddressMembership.household.address.hazszam}
                  {currentAddressMembership.household.address.emeletAjto ? `, ${currentAddressMembership.household.address.emeletAjto}` : ""}
                </strong>
              </span>
              <span style={{ marginLeft: "auto", color: "var(--color-primary)", fontWeight: 600, whiteSpace: "nowrap" }}>
                Ki lakik itt? →
              </span>
            </Link>
            {korabbiCim && (
              <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)", marginTop: -6 }}>
                Korábbi cím: {korabbiCim.address.telepules}, {korabbiCim.address.utca} {korabbiCim.address.hazszam}
                {korabbiCim.address.emeletAjto ? `, ${korabbiCim.address.emeletAjto}` : ""}
                {korabbiCim.vege ? ` (költözés: ${new Date(korabbiCim.vege).toLocaleDateString("hu-HU")})` : ""}
              </div>
            )}
            </>
          ) : (
            <div style={{ color: "var(--color-text-muted)" }}>
              <strong>Lakcím:</strong> nincs háztartáshoz rendelve
            </div>
          )}
          <SzerepRokonok
            nem={person.nem}
            hazastarsak={person.csalad.hazastarsak.filter((h) => h.id && !h.vege).map((h) => ({ id: h.id as string, vezeteknev: h.vezeteknev, keresztnev: h.keresztnev, nem: h.nem }))}
            fiatal={!!person.szuletesiDatum && (Date.now() - new Date(person.szuletesiDatum).getTime()) / (365.25 * 24 * 3600 * 1000) < 18}
            szulok={person.csalad.szulok}
            gyermekek={person.csalad.gyermekek}
            nagyszulok={person.csalad.nagyszulok}
            testverek={person.csalad.testverek}
            unokak={person.csalad.unokak}
          />
          <div className="row">
            {person.foglalkozas && (
              <div>
                <strong>Foglalkozás:</strong> {person.foglalkozas}
              </div>
            )}
            <div>
              <strong>Nem:</strong> {person.nem === "FERFI" ? "Férfi" : "Nő"}
            </div>
            <div>
              <strong>Születési dátum:</strong>{" "}
              {person.szuletesiDatum ? new Date(person.szuletesiDatum).toLocaleDateString("hu-HU") : "—"}
            </div>
            {age !== null && (
              <div>
                <strong>Életkor:</strong> {age} év
              </div>
            )}
            <div>
              <strong>Születési hely:</strong> {person.szuletesiHely ?? "—"}
            </div>
            <div>
              <strong>Vallás:</strong> {person.vallas ?? "—"}
            </div>
            <div>
              <strong>Családi állapot:</strong>{" "}
              {person.csaladiAllapot ? csaladiAllapotLabels[person.csaladiAllapot] : "—"}
            </div>
          </div>
        </div>
      )}

      {!editing && (
          <div
            className="card stack"
            style={fizetesAllapot ? { borderLeft: `5px solid ${fizetesAllapot.fg}` } : undefined}
          >
            <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Egyházfenntartó</h2>
            {!idenKifizetve && (
            <div
              className="row"
              style={{
                padding: "10px 14px",
                borderRadius: "var(--radius)",
                background: personDuesColor?.bg ?? "var(--color-bg)",
                color: personDuesColor?.fg ?? "inherit",
              }}
            >
              {person.egyhazfenntarto.felmentve ? (
                <strong>Felmentve az idei évre</strong>
              ) : !person.egyhazfenntarto.ismertDijszabas ? (
                <span>Nincs beállítva díjszabás ebben a gyülekezetben.</span>
              ) : person.egyhazfenntarto.korsav === null && person.egyhazfenntartoBecsult ? (
                <strong>
                  Idei esedékes összeg: {person.egyhazfenntarto.esedekesOsszeg} lej
                  <span style={{ fontWeight: 400 }}> — általános díjszabás (nincs születési dátum rögzítve)</span>
                </strong>
              ) : person.egyhazfenntarto.korsav === null ? (
                <span>Nincs beállítva díjszabás erre a korosztályra ebben a gyülekezetben.</span>
              ) : person.egyhazfenntarto.mentes ? (
                <strong>Mentesség ({person.egyhazfenntarto.korsav.korhatarTol}–{person.egyhazfenntarto.korsav.korhatarIg} év)</strong>
              ) : (
                <strong style={person.egyhazfenntarto.kedvezmenyes ? { color: KEDVEZMENY_FG } : undefined}>
                  {person.egyhazfenntarto.kedvezmenyes ? "Kedvezményes " : ""}Idei esedékes összeg:{" "}
                  {person.egyhazfenntarto.esedekesOsszeg} lej ({person.egyhazfenntarto.korsav.korhatarTol}–
                  {person.egyhazfenntarto.korsav.korhatarIg} év sáv)
                </strong>
              )}
            </div>
            )}
            {nyitoTartozasOsszeg > 0 && (
              <div
                className="stack"
                style={{
                  gap: 8,
                  padding: "10px 14px",
                  borderRadius: "var(--radius)",
                  background: "rgba(255, 69, 58, 0.16)",
                  color: "var(--color-danger)",
                }}
              >
                <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <span>
                    <strong>Korábbi (nyitó) tartozás: {nyitoTartozasOsszeg} lej</strong>
                    <span style={{ fontWeight: 400 }}> — a rendszer bevezetése előttről áthozott hátralék</span>
                  </span>
                  {canEdit && !person.elhunyt && <PayOffOpeningDebtButton personId={person.id} nev={`${szemelyNev(person)}`} osszeg={nyitoTartozasOsszeg} onDone={load} />}
                </div>
              </div>
            )}
            {person.duesPayments.length === 0 && <p style={{ color: "var(--color-text-muted)", margin: 0 }}>Nincs rögzített befizetés.</p>}
            {evCsoportok.map((g) => (
              <div key={g.ev} className="stack" style={{ gap: 8 }}>
                {g.osszegzoSzoveg && (
                  <div
                    style={{
                      padding: "6px 12px",
                      borderRadius: "var(--radius-sm)",
                      fontWeight: 600,
                      fontSize: "var(--font-size-sm)",
                      background: g.reszben ? "rgba(255, 159, 10, 0.16)" : "rgba(52, 199, 89, 0.12)",
                      color: g.reszben ? "#ffb340" : "#3dd873",
                    }}
                  >
                    {g.osszegzoSzoveg}
                  </div>
                )}
                {g.befizetesek.map((pay) => (
                  <EditablePaymentRow
                    key={pay.id}
                    id={pay.id}
                    ev={pay.ev}
                    osszeg={pay.osszeg}
                    kind="dues"
                    extra={pay.megjegyzes}
                    createdAt={pay.createdAt}
                    updatedAt={pay.updatedAt}
                    onChanged={load}
                    canEdit={canEdit}
                  />
                ))}
              </div>
            ))}
            {canEdit && !person.elhunyt && (
              <QuickPaymentForm
                personId={person.id}
                nev={`${szemelyNev(person)}`}
                kind="dues"
                defaultOsszeg={person.tartozasEvek[0]?.hianyzo ?? null}
                defaultEv={person.tartozasEvek[0]?.ev}
                onAdded={load}
              />
            )}
            <EvStatuszok person={person} canEdit={canEdit && !person.elhunyt} onChanged={load} />
          </div>
      )}

      {!editing && (
        <div className="card stack">
          <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Adomány</h2>
          {person.donations.length === 0 && <p style={{ color: "var(--color-text-muted)", margin: 0 }}>Nincs rögzített adomány.</p>}
          {person.donations.map((d) => (
            <EditablePaymentRow
              key={d.id}
              id={d.id}
              ev={d.ev}
              osszeg={d.osszeg}
              extra={d.celja}
              kind="donation"
              createdAt={d.createdAt}
              updatedAt={d.updatedAt}
              onChanged={load}
              canEdit={canEdit}
            />
          ))}
          {canEdit && !person.elhunyt && <QuickPaymentForm personId={person.id} nev={`${szemelyNev(person)}`} kind="donation" defaultOsszeg={null} onAdded={load} />}
          <KapottAjandekok personId={person.id} />
        </div>
      )}


      <MovingHistoryNotice person={person} />
      <MovedAwayBanner person={person} canEdit={canEdit} onChanged={load} />

      {editing ? (
        <EditForm
          person={person}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            load();
          }}
        />
      ) : (
        <>
          {person.elhunyt ? (
            <div className="card stack">
              <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Temető</h2>
              <div>
                <strong>Elhalálozás dátuma:</strong>{" "}
                {person.elhunytDatuma ? new Date(person.elhunytDatuma).toLocaleDateString("hu-HU") : "nincs rögzítve"}
              </div>
              {person.burial ? (
                <>
                  <div>
                    <strong>Eltemetve:</strong> {person.burial.datuma ? new Date(person.burial.datuma).toLocaleDateString("hu-HU") : "dátum nem ismert"} —{" "}
                    {burialHelye(person.burial).szoveg}
                  </div>
                  {person.burial.halottiAnyakonyviSzam && (
                    <div>
                      <strong>Halotti anyakönyvi szám:</strong> {person.burial.halottiAnyakonyviSzam}
                    </div>
                  )}
                  <HalottiReszletek burial={person.burial as unknown as Record<string, unknown> & { id: string }} canEdit={canEdit} onChanged={load} />
                </>
              ) : showBurialForm ? (
                <AddBurialForm
                  personId={person.id}
                  gyulekezetId={person.gyulekezetId}
                  cemeteries={cemeteries}
                  initialElhunytDatuma={person.elhunytDatuma}
                  onDone={() => {
                    setShowBurialForm(false);
                    load();
                  }}
                  onCancel={() => setShowBurialForm(false)}
                />
              ) : (
                <div className="row" style={{ alignItems: "center" }}>
                  <span style={{ color: "var(--color-text-muted)" }}>Nincs rögzítve temetés.</span>
                  {canEdit && (
                    <button className="btn btn-secondary btn-sm" onClick={() => setShowBurialForm(true)}>
                      Temetés rögzítése
                    </button>
                  )}
                </div>
              )}
              {canEdit && (
                <RestoreFromCemeteryButton personId={person.id} burialId={person.burial?.id ?? null} onDone={load} />
              )}
            </div>
          ) : (
            canEdit && <MoveToCemeteryCard personId={person.id} gyulekezetId={person.gyulekezetId} onDone={load} />
          )}

          <details className="card" style={{ padding: 0 }}>
            <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: "var(--font-size-lg)", padding: "12px 16px" }}>
              Anyakönyvi adatok, család, tisztségek
            </summary>
            <div className="stack" style={{ padding: "0 16px 16px", gap: 20 }}>
          <div className="stack">
            <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Anyakönyvi adatok</h2>
            <div className="stack" style={{ gap: 8 }}>
              <strong>Keresztelés{person.baptism ? "" : ":"}</strong>
              {person.baptism ? <AnyakonyviReszletek defs={KERESZTELES_MEZOK} rekord={person.baptism} /> : <span> nincs rögzítve</span>}
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <strong>Konfirmáció{person.confirmation ? "" : ":"}</strong>
              {person.confirmation ? <AnyakonyviReszletek defs={KONFIRMACIO_MEZOK} rekord={person.confirmation} /> : <span> nincs rögzítve</span>}
            </div>
          </div>

          <div className="stack" style={{ borderTop: "1px solid var(--color-border)", paddingTop: 16 }}>
            <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Család</h2>
            <RelativeGroupEditable title="Szülők" people={person.csalad.szulok} canEdit={canEdit} onDeleted={load} />
            <RelativeGroup
              title="Nagyszülők (a szülők szülei)"
              people={person.csalad.nagyszulok}
              felirat={(p) => `${(p as (typeof person.csalad.nagyszulok)[number]).ag ?? ""} ${p.nem === "FERFI" ? "nagyapa" : "nagyanya"}`.trim()}
            />
            {person.csalad.szulok.length > 0 && person.csalad.nagyszulok.length === 0 && (
              <p style={{ margin: 0, color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
                Nagyszülők: nincs rögzítve - a szülő lapján a „Szülő hozzáadása" gombbal rögzítve megjelennek itt (apai/anyai nagyszülőként).
              </p>
            )}
            {person.csalad.hazastarsak.length > 0 && (
              <div>
                <h3 style={{ margin: "0 0 8px", fontSize: "var(--font-size-sm)", color: "var(--color-text-muted)" }}>
                  Házastárs
                </h3>
                <div className="stack">
                  {person.csalad.hazastarsak.map((h, i) => (
                    <div key={i} className="row" style={{ alignItems: "center" }}>
                      {h.kulso || !h.id ? (
                        <span className="badge">
                          {szemelyNev(h)}
                        </span>
                      ) : (
                        <Link to={`/szemelyek/${h.id}`} className="btn btn-secondary btn-sm">
                          {szemelyNev(h)}
                        </Link>
                      )}
                      {h.vege && (
                        <span style={{ color: "var(--color-text-muted)" }}>
                          (lezárva: {new Date(h.vege).toLocaleDateString("hu-HU")})
                        </span>
                      )}
                      {h.haztartasbol ? (
                        <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
                          (a háztartás alapján - a házasság adatai (dátum, anyakönyvi szám) a „Házasság hozzáadása" gombbal rögzíthetők)
                        </span>
                      ) : (
                        <>
                          <HazassagSzerkeszto h={h} canEdit={canEdit} onChanged={load} />
                          {canEdit && !h.vege && <EndMarriageButton marriageId={h.marriageId} onDone={load} />}
                          {canEdit && <DeleteMarriageButton marriageId={h.marriageId} onDone={load} />}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <RelativeGroup title="Testvérek" people={person.csalad.testverek} />
            <RelativeGroupEditable title="Gyermekek" people={person.csalad.gyermekek} canEdit={canEdit} onDeleted={load} />
            <RelativeGroup
              title="Unokák (a gyermekek gyermekei)"
              people={person.csalad.unokak}
              felirat={(p) => ((p as (typeof person.csalad.unokak)[number]).szuloje ? `${(p as (typeof person.csalad.unokak)[number]).szuloje} gyermeke` : "unoka")}
            />
            {Object.values(person.csalad).every((arr) => arr.length === 0) && (
              <p style={{ color: "var(--color-text-muted)" }}>Nincs rögzített rokoni kapcsolat.</p>
            )}
            {canEdit && !showMarriageForm && !showChildForm && !showParentForm && (
              <div className="row">
                <button className="btn btn-secondary" onClick={() => setShowMarriageForm(true)}>
                  Házasság hozzáadása
                </button>
                <button className="btn btn-secondary" onClick={() => setShowParentForm(true)}>
                  Szülő hozzáadása
                </button>
                <button className="btn btn-secondary" onClick={() => setShowChildForm(true)}>
                  Gyermek hozzáadása
                </button>
              </div>
            )}
            {canEdit && showMarriageForm && (
              <AddMarriageForm
                personId={person.id}
                onAdded={() => {
                  setShowMarriageForm(false);
                  load();
                }}
              />
            )}
            {canEdit && showParentForm && (
              <AddParentForm
                personId={person.id}
                gyulekezetId={person.gyulekezetId}
                onAdded={() => {
                  setShowParentForm(false);
                  load();
                }}
              />
            )}
            {canEdit && showChildForm && (
              <AddChildForm
                personId={person.id}
                gyulekezetId={person.gyulekezetId}
                onAdded={() => {
                  setShowChildForm(false);
                  load();
                }}
              />
            )}
          </div>

          <div className="stack" style={{ borderTop: "1px solid var(--color-border)", paddingTop: 16 }}>
            <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Tisztségek</h2>
            <p style={{ color: "var(--color-text-muted)", margin: 0, fontSize: "var(--font-size-sm)" }}>
              Egy tisztség {TISZTSEG_CIKLUS_EV} év után lejár - ha addig nincs lezárva, a rendszer jelzi, hogy
              megújításra vagy lezárásra szorul.
            </p>
            {person.positions.map((pos) => {
              const expired = isPositionExpired(pos.kezdete, pos.vege);
              return (
                <div key={pos.id} className="row" style={{ justifyContent: "space-between" }}>
                  <span>
                    {tisztsegLabels[pos.tisztseg] ?? pos.tisztseg}
                    {pos.vege
                      ? ` (${new Date(pos.kezdete).getFullYear()}–${new Date(pos.vege).getFullYear()})`
                      : ` (${new Date(pos.kezdete).getFullYear()}-tól)`}
                    {expired && (
                      <span style={{ color: "var(--color-danger)", fontWeight: 700 }}> · ⚠ lejárt, megújítás szükséges</span>
                    )}
                  </span>
                  {!pos.vege && canEdit && (
                    <EndPositionButton
                      positionId={pos.id}
                      danger={expired}
                      onEnded={load}
                    />
                  )}
                </div>
              );
            })}
            {canEdit && !person.elhunyt && <AddPositionForm personId={person.id} onAdded={load} />}
          </div>
            </div>
          </details>


          {person.megjegyzes && (
            <div className="card stack">
              <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Megjegyzés</h2>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{person.megjegyzes}</p>
            </div>
          )}

        </>
      )}

      <div className="stack">
        {!editing && !confirmDelete && (
          <div className="row">
            <Link className="btn btn-secondary" to={`/szemelyek/${person.id}/igazolas`}>
              Igazolás kiállítása
            </Link>
            <Link className="btn btn-secondary" to={`/valtozas-tortenet?entity=Person&entityId=${person.id}`}>
              Változás-történet
            </Link>
            {canEdit && !person.elhunyt && (
              <button className="btn btn-secondary" onClick={() => setShowMoveForm(true)}>
                Elköltözés jelölése
              </button>
            )}
            {canEdit && (
              <>
                <button className="btn btn-secondary" onClick={() => setEditing(true)}>
                  Szerkesztés
                </button>
                <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
                  Személy törlése
                </button>
              </>
            )}
          </div>
        )}
        {showMoveForm && (
          <MoveAwayForm person={person} onDone={() => { setShowMoveForm(false); load(); }} onCancel={() => setShowMoveForm(false)} />
        )}
        {confirmDelete && (
          <div className="row" style={{ alignItems: "center" }}>
            <span style={{ color: "var(--color-danger)" }}>
              Biztosan törli {szemelyNev(person)} adatait? A papírkosárba kerül, onnan
              bármikor visszaállítható.
            </span>
            <button className="btn btn-danger" disabled={deleting} onClick={handleDelete}>
              {deleting ? "Törlés..." : "Igen, törlöm"}
            </button>
            <button className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>
              Mégse
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
