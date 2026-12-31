import { VisszaGomb } from "../components/VisszaGomb";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { PageLoader } from "../components/Loading";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { usePaymentSession, useReloadOnPayment } from "../context/PaymentSessionContext";
import { useNyugta } from "../lib/nyugtaValasztas";
import { NyugtaMezo } from "../components/NyugtaMezo";
import { parsePenz } from "./konyveles/common";
import { nyugtaFelirat, type NyugtaJel } from "../lib/nyugta";
import { CsaladBlokk, SzemelyCsempe } from "../components/CsaladBlokk";
import { SzerkesztoSzekcio } from "../components/SzerkesztoSzekcio";
import { Csoport } from "../components/Csoport";
import { FoglalkozasElozmeny } from "../components/FoglalkozasElozmeny";
import { MezoLista, KERESZTELES_ALAP, KONFIRMACIO_ALAP, HALOTTI_ALAP, ertekekBol, torzsBol, type MezoDef } from "../components/AnyakonyviMezok";
import { useCsaladSzerkeszto } from "../components/CsaladSzerkeszto";
import { SzerepKerdes, type SzerepKerdesAdat, type HaztartasiSzerep } from "../components/SzerepKerdes";
import { KilepesMezok } from "../components/KilepesMezok";
import { KILEPES_FELIRAT, KILEPES_MAGYARAZAT, type KilepesFajta } from "../lib/kilepes";
import { memberHighlight, canEditGyulekezet, tartozasSzoveg, burialHelye, type PersonDetail as PersonDetailType } from "../lib/types";
import { useAuth } from "../context/AuthContext";
import { IconTrash, IconCross, IconMapPin, IconUsers, IconHeart, IconBook, IconWallet } from "../components/icons";
import { DateInput } from "../components/DateInput";
import { TISZTSEG_EV, TORVENY_HIVATKOZAS, datumSzoveg, lejarat, maIso, torvenyesLejarat } from "../lib/tisztseg";
import { age as calcAge } from "../lib/age";
import { useMindenGyulekezet } from "../components/GyulekezetSelect";
import { AddBurialForm, useCemeteries } from "../components/AddBurialForm";
import { szemelyNev } from "../lib/nev";
import { cimkeEv, useHaztartasTagjai } from "../components/SzemelyValaszto";
import { maiNap } from "../lib/datum";

const tisztsegLabels: Record<string, string> = {
  PRESBITER: "Presbiter",
  POTPRESBITER: "Pótpresbiter",
  GONDNOK: "Gondnok",
  FOGONDNOK: "Főgondnok",
  NOSZOVETSEGI_TAG: "Nőszövetségi tag",
  NOSZOVETSEGI_ELNOK: "Nőszövetség elnöke",
};

/** A bejegyzések szülő-nevei mögötti személyek azonosítója (az apa a férfi, az anya a női összekapcsolt szülő) - hogy a nevük kattintható legyen. */
function szulokIdk(person: PersonDetailType): { apa: string | null; anya: string | null } {
  const szulok = person.csalad.szulok;
  return { apa: szulok.find((p) => p.nem === "FERFI")?.id ?? null, anya: szulok.find((p) => p.nem === "NO")?.id ?? null };
}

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
  const [kilepesFajta, setKilepesFajta] = useState<KilepesFajta>("ELKOLTOZES");
  const [celEgyhaz, setCelEgyhaz] = useState("");
  const [koltozesDatum, setKoltozesDatum] = useState(maiNap());
  const tobbiTag = Math.max(0, (aktivTagsag?.household._count?.members ?? 1) - 1);
  const [egeszHaztartas, setEgeszHaztartas] = useState(true);
  const cimValtozott =
    telepules.trim() !== (regiCim?.telepules ?? "") ||
    utca.trim() !== (regiCim?.utca ?? "") ||
    hazszam.trim() !== (regiCim?.hazszam ?? "") ||
    emeletAjto.trim() !== (regiCim?.emeletAjto ?? "");

  // Anyakönyvi bejegyzések: a papír anyakönyv összes mezője (ld. components/AnyakonyviMezok.tsx)
  const [keresztelesErt, setKeresztelesErt] = useState(() => ertekekBol(KERESZTELES_ALAP, person.baptism));
  const [konfirmacioErt, setKonfirmacioErt] = useState(() => ertekekBol(KONFIRMACIO_ALAP, person.confirmation));
  const [foglalkozas, setFoglalkozas] = useState(person.foglalkozas ?? "");
  const [telefon, setTelefon] = useState(person.telefon ?? "");

  const csalad = useCsaladSzerkeszto(person, szuletesiDatum || null);
  // A szülő foglalkozása a szülő saját adatainál tárolódik (egy helyen); itt, a szülők mellett is szerkeszthető
  // a már rögzített házasságok anyakönyvi száma, ideje és helye (a mentéssel együtt mentődik)
  const hazassagErt = (h: PersonDetailType["csalad"]["hazastarsak"][number]) => ({
    szam: h.anyakonyviSzam ?? "",
    datuma: h.datuma ? h.datuma.slice(0, 10) : "",
    helye: h.helye ?? "",
    lelkesz: h.lelkeszNeve ?? "",
    tanuk: h.tanuk ?? "",
  });
  const [hazassagok, setHazassagok] = useState(() => Object.fromEntries(person.csalad.hazastarsak.map((h) => [h.marriageId, hazassagErt(h)])));
  // elhunytnál: az elhalálozás (halotti anyakönyv) és a temetés adatai; a halál ideje a személy saját adata
  const halottiKezdo = () => ertekekBol(HALOTTI_ALAP, { ...(person.burial ?? {}), elhunytDatuma: person.elhunytDatuma });
  const [halottiErt, setHalottiErt] = useState(halottiKezdo);
  const [apaFogl, setApaFogl] = useState(() => person.csalad.szulok.find((s) => s.nem === "FERFI")?.foglalkozas ?? "");
  const [anyaFogl, setAnyaFogl] = useState(() => person.csalad.szulok.find((s) => s.nem === "NO")?.foglalkozas ?? "");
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
        csaladiAllapot: csaladiAllapot || null,
        megjegyzes: megjegyzes || null,
        nyitoTartozas: Number(nyitoTartozas) || 0,
        ...(person.gyulekezet?.hatralekAktualisDijon ? { hatralekKezdete: hatralekKezdete ? Number(hatralekKezdete) : null } : {}),
        foglalkozas: foglalkozas.trim() || null,
        telefon: telefon.trim() || null,
        ...(person.elhunyt ? { elhunytDatuma: halottiErt.elhunytDatuma || null } : {}),
        ...(keresztelesErt.datuma
          ? { kereszteles: { ...torzsBol(KERESZTELES_ALAP, keresztelesErt), anyakonyviEv: Number(keresztelesErt.datuma.slice(0, 4)) || null } }
          : {}),
        ...(konfirmacioErt.datuma
          ? { konfirmacio: torzsBol(KONFIRMACIO_ALAP, konfirmacioErt) }
          : {}),
      });
      await csalad.alkalmaz();
      if (person.burial && JSON.stringify(halottiErt) !== JSON.stringify(halottiKezdo())) {
        const { elhunytDatuma: _halal, ...torzs } = torzsBol(HALOTTI_ALAP, halottiErt);
        if (!torzs.datuma) delete torzs.datuma; // a temetés napja nem törölhető
        await api.put(`/api/temeto/burials/${person.burial.id}`, torzs);
      }
      for (const h of person.csalad.hazastarsak) {
        const uj = hazassagok[h.marriageId];
        if (uj && JSON.stringify(uj) !== JSON.stringify(hazassagErt(h))) {
          await api.put(`/api/marriages/${h.marriageId}`, {
            datuma: uj.datuma || null,
            helye: uj.helye.trim() || null,
            anyakonyviSzam: uj.szam.trim() || null,
            lelkeszNeve: uj.lelkesz.trim() || null,
            tanuk: uj.tanuk.trim() || null,
          });
        }
      }
      // a szülők foglalkozása (csak azé a szülőé, aki a mentés után is a szülő)
      for (const [nem, uj, szuloId] of [["FERFI", apaFogl, csalad.apaId], ["NO", anyaFogl, csalad.anyaId]] as const) {
        const mentett = person.csalad.szulok.find((s) => s.nem === nem);
        if (mentett && mentett.id === szuloId && uj.trim() !== (mentett.foglalkozas ?? "")) {
          await api.put(`/api/persons/${mentett.id}`, { foglalkozas: uj.trim() || null });
        }
      }
      const teljesCim = cimValtozott && telepules.trim() && utca.trim() && hazszam.trim();
      if (koltozott || teljesCim) {
        setSaving(false);
        await cimMentes({
          // Kilépésnél az (átírt) cím az ÚJ cím - ha nem módosítottad, elköltözésnél az új cím ismeretlen, átiratkozásnál/kiiratkozásnál a régi cím marad
          ...(teljesCim ? { telepules: telepules.trim(), utca: utca.trim(), hazszam: hazszam.trim(), emeletAjto: emeletAjto.trim() || null } : {}),
          koltozott,
          ...(koltozott ? { fajta: kilepesFajta, celEgyhaz: celEgyhaz.trim() || null } : {}),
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
        <Csoport cim="Foglalkozás, családi állapot">
          <div className="field">
            <label>Foglalkozás</label>
            <input value={foglalkozas} onChange={(e) => setFoglalkozas(e.target.value)} />
            <FoglalkozasElozmeny personId={person.id} />
          </div>
          <div className="field">
            <label>Telefonszám</label>
            <input type="tel" value={telefon} onChange={(e) => setTelefon(e.target.value)} placeholder="pl. 0740 123 456" />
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
          <div className="field" style={{ flex: 1, minWidth: "min(160px, 100%)" }}>
            <label>Település</label>
            <input value={telepules} onChange={(e) => setTelepules(e.target.value)} />
          </div>
          <div className="field" style={{ flex: 2, minWidth: "min(200px, 100%)" }}>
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
                <strong>Kilépett a gyülekezetből</strong> (elköltözött, átiratkozott vagy kiiratkozott) - kikerül a családból és a statisztikából, a kilépettek nyilvántartásába kerül
              </span>
            </label>
            {koltozott ? (
              <>
                <KilepesMezok fajta={kilepesFajta} onFajta={setKilepesFajta} celEgyhaz={celEgyhaz} onCelEgyhaz={setCelEgyhaz} />
                <div className="field" style={{ width: 180 }}>
                  <label>{kilepesFajta === "ELKOLTOZES" ? "Költözés dátuma" : kilepesFajta === "ATIRATKOZAS" ? "Átiratkozás dátuma" : "Kiiratkozás dátuma"}</label>
                  <DateInput value={koltozesDatum} onChange={(e) => setKoltozesDatum(e.target.value)} />
                </div>
                <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
                  {kilepesFajta === "ELKOLTOZES" ? (
                    <>
                      Régi cím: a jelenlegi cím ({regiCim?.utca} {regiCim?.hazszam}).{" "}
                      {cimValtozott ? "A fenti módosított cím az új cím lesz." : "Új címet nem adtál meg (ismeretlen) - ha tudod, írd át fent a címet."}
                    </>
                  ) : (
                    <>
                      Régi cím: {regiCim?.utca} {regiCim?.hazszam}.{" "}
                      {cimValtozott ? "A fenti módosított cím az új cím lesz." : "Ha a lakcíme is megváltozott, írd át fent a címet; ha nem, a régi cím marad."}
                    </>
                  )}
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
      <div className="szulok-sora">
        {([["Apa", "FERFI", apaFogl, setApaFogl], ["Anya", "NO", anyaFogl, setAnyaFogl]] as const).map(([cim, nem, ertek, beallit]) => {
          const mentett = person.csalad.szulok.find((s) => s.nem === nem);
          const kulso = nem === "FERFI" ? person.csalad.kulsoSzulok?.apa : person.csalad.kulsoSzulok?.anya;
          return (
            <Csoport key={cim} cim={cim} fajta={nem === "FERFI" ? "apa" : "anya"}>
              <div className="field">
                <label>Neve</label>
                {mentett ? (
                  <strong style={{ fontWeight: 600 }}>
                    <Link to={`/szemelyek/${mentett.id}`}>{szemelyNev(mentett)}</Link>
                  </strong>
                ) : kulso ? (
                  <strong style={{ fontWeight: 600 }}>{kulso}</strong>
                ) : (
                  <span style={{ color: "var(--color-text-muted)" }}>nincs megadva (a Család résznél adható meg)</span>
                )}
              </div>
              {mentett && (
                <div className="field">
                  <label>Foglalkozása</label>
                  <input value={ertek} onChange={(e) => beallit(e.target.value)} />
                  <FoglalkozasElozmeny personId={mentett.id} />
                </div>
              )}
            </Csoport>
          );
        })}
      </div>

      <h3 className="szekcio-alcim">Keresztelés (keresztelési anyakönyv)</h3>
      <MezoLista defs={KERESZTELES_ALAP} ertekek={keresztelesErt} datumKell onChange={setKeresztelesErt} />

      <h3 className="szekcio-alcim">Konfirmáció (konfirmáltak anyakönyve)</h3>
      <MezoLista defs={KONFIRMACIO_ALAP} ertekek={konfirmacioErt} datumKell onChange={setKonfirmacioErt} />

      <h3 className="szekcio-alcim">Házasságkötés</h3>
      {person.csalad.hazastarsak.length === 0 ? (
        <span style={{ color: "var(--color-text-muted)" }}>Nincs rögzített házasság (a Család résznél vehető fel).</span>
      ) : (
        person.csalad.hazastarsak.map((h) => {
          const e = hazassagok[h.marriageId] ?? hazassagErt(h);
          const beallit = (m: Partial<typeof e>) => setHazassagok((cur) => ({ ...cur, [h.marriageId]: { ...e, ...m } }));
          return (
            <Csoport key={h.marriageId} cim={person.csalad.hazastarsak.length > 1 ? `Házasságkötés (${szemelyNev(h)})` : "Házasságkötés"} fajta="hazastars">
              <div className="field">
                <label>Anyakönyvi szám</label>
                <input value={e.szam} onChange={(ev) => beallit({ szam: ev.target.value })} />
              </div>
              <div className="field">
                <label>Ideje</label>
                <DateInput value={e.datuma} onChange={(ev) => beallit({ datuma: ev.target.value })} />
              </div>
              <div className="field">
                <label>Helye</label>
                <input value={e.helye} onChange={(ev) => beallit({ helye: ev.target.value })} />
              </div>
              <div className="field">
                <label>Esketőlelkész</label>
                <input value={e.lelkesz} onChange={(ev) => beallit({ lelkesz: ev.target.value })} />
              </div>
              <div className="field field-teljes">
                <label>Tanúk</label>
                <input value={e.tanuk} onChange={(ev) => beallit({ tanuk: ev.target.value })} />
              </div>
            </Csoport>
          );
        })
      )}

      {person.elhunyt && (
        <>
          <h3 className="szekcio-alcim">Elhalálozás és temetés</h3>
          <MezoLista defs={person.burial ? HALOTTI_ALAP : HALOTTI_ALAP.filter((d) => d.kulcs === "elhunytDatuma")} ertekek={halottiErt} onChange={setHalottiErt} />
          {person.burial ? (
            <div className="field">
              <label>Temetés helye</label>
              <strong style={{ fontWeight: 600 }}>{burialHelye(person.burial).szoveg || "—"}</strong>
            </div>
          ) : (
            <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>A temetés a Temető résznél (az adatlap tetején) rögzíthető.</span>
          )}
        </>
      )}

      <h3 className="szekcio-alcim">Költözések</h3>
      <KoltozesekLista person={person} />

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
  const [kezdete, setKezdete] = useState(maIso());
  // Ha a lejáratot nem írta át kézzel, mindig a törvényi javaslat látszik (a tisztség és a kezdet szerint)
  const [kezzel, setKezzel] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const javasolt = torvenyesLejarat(tisztseg, kezdete);
  const mandatumVege = kezzel ?? javasolt ?? "";
  const ev = TISZTSEG_EV[tisztseg];

  async function handleAdd() {
    setSaving(true);
    setError(null);
    try {
      await api.post("/api/positions", { personId, tisztseg, kezdete, mandatumVege: mandatumVege || null });
      onAdded();
    } catch {
      setError("Nem sikerült menteni - a lejáratnak a kezdet után kell lennie");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div className="field" style={{ margin: 0 }}>
          <label>Tisztség</label>
          <select
            value={tisztseg}
            onChange={(e) => {
              setTisztseg(e.target.value);
              setKezzel(null);
            }}
          >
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
        <div className="field" style={{ margin: 0 }}>
          <label>Lejár</label>
          <DateInput value={mandatumVege} onChange={(e) => setKezzel(e.target.value)} />
        </div>
        <button className="btn btn-secondary" type="button" disabled={saving} onClick={handleAdd}>
          Tisztség hozzáadása
        </button>
      </div>
      <p style={{ color: "var(--color-text-muted)", margin: 0, fontSize: "var(--font-size-sm)" }}>
        {ev
          ? `Törvény szerint a megbízatás ${ev} évre szól (${TORVENY_HIVATKOZAS}), ezért a javasolt lejárat (átírható): ${javasolt ? datumSzoveg(javasolt) : "-"}`
          : "Ennél a tisztségnél nincs törvényi időtartam; a lejárat megadása nem kötelező."}
        {kezzel !== null && javasolt && kezzel !== javasolt && (
          <>
            {" "}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setKezzel(null)}>
              Törvényi javaslat visszaállítása
            </button>
          </>
        )}
      </p>
      {error && <div className="error">{error}</div>}
    </div>
  );
}

type Tisztseg = PersonDetailType["positions"][number];

function isPositionExpired(pos: Tisztseg): boolean {
  if (pos.vege) return false;
  const l = lejarat(pos).datum;
  return !!l && l <= maIso();
}

/** Egy tisztség sora: időszak (kezdet - lejárat), lejárati jelzés, időszak szerkesztése, lezárás. */
function TisztsegSor({ pos, canEdit, onChanged }: { pos: Tisztseg; canEdit: boolean; onChanged: () => void }) {
  const [szerkeszt, setSzerkeszt] = useState(false);
  const [kezdete, setKezdete] = useState(pos.kezdete.slice(0, 10));
  const [mandatumVege, setMandatumVege] = useState(lejarat(pos).datum ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const l = lejarat(pos);
  const lejart = isPositionExpired(pos);

  async function mentes() {
    setSaving(true);
    setError(null);
    try {
      await api.put(`/api/positions/${pos.id}`, { kezdete, mandatumVege: mandatumVege || null });
      setSzerkeszt(false);
      onChanged();
    } catch {
      setError("Nem sikerült menteni - a lejáratnak a kezdet után kell lennie");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span>
          <strong>{tisztsegLabels[pos.tisztseg] ?? pos.tisztseg}</strong>
          {" "}
          {pos.vege
            ? `(${datumSzoveg(pos.kezdete)} – ${datumSzoveg(pos.vege)}, lezárva)`
            : l.datum
              ? `(${datumSzoveg(pos.kezdete)} – ${datumSzoveg(l.datum)}${l.torvenyes ? ", a törvény szerint" : ""})`
              : `(${datumSzoveg(pos.kezdete)}-tól)`}
          {lejart && <span style={{ color: "var(--color-danger)", fontWeight: 700 }}> · ⚠ lejárt, megújítás vagy lezárás szükséges</span>}
        </span>
        {canEdit && !pos.vege && (
          <span className="row" style={{ gap: 6 }}>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => setSzerkeszt((v) => !v)}>
              {szerkeszt ? "Mégse" : "Időszak szerkesztése"}
            </button>
            <EndPositionButton positionId={pos.id} danger={lejart} onEnded={onChanged} />
          </span>
        )}
      </div>
      {szerkeszt && (
        <div className="row" style={{ alignItems: "flex-end" }}>
          <div className="field" style={{ margin: 0 }}>
            <label>Kezdete</label>
            <DateInput value={kezdete} onChange={(e) => setKezdete(e.target.value)} />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label>Lejár</label>
            <DateInput value={mandatumVege} onChange={(e) => setMandatumVege(e.target.value)} />
          </div>
          <button className="btn btn-secondary" type="button" disabled={saving} onClick={mentes}>
            Mentés
          </button>
        </div>
      )}
      {error && <div className="error">{error}</div>}
    </div>
  );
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

/** A házasság adatai (ideje, helye, szám, tanúk) az Anyakönyvi adatok között vannak; a Család résznél csak a vegyes vallás jelölése marad. */
function HazassagSzerkeszto({ h, canEdit, onChanged }: { h: PersonDetailType["csalad"]["hazastarsak"][number]; canEdit: boolean; onChanged: () => void }) {
  const [saving, setSaving] = useState(false);
  async function valt(masVallasu: boolean) {
    setSaving(true);
    try {
      await api.put(`/api/marriages/${h.marriageId}`, { masVallasu });
      onChanged();
    } finally {
      setSaving(false);
    }
  }
  if (!canEdit) return h.masVallasu ? <div className="csalad-reszlet">Más vallású házastárs</div> : null;
  return (
    <label className="row" style={{ alignItems: "center", gap: 10, cursor: "pointer" }}>
      <input type="checkbox" style={{ width: 18, height: 18 }} checked={!!h.masVallasu} disabled={saving} onChange={(e) => valt(e.target.checked)} />
      <span>A házastárs más vallású (vegyes vallású család)</span>
    </label>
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
        A házastárs özvegy állapotát és a házasságot ez nem állítja vissza: azt a Család résznél rendezd.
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

function PayOffOpeningDebtButton(props: { personId: string; gyulekezetId: string; nev: string; osszeg: number }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
        Tartozás kifizetése
      </button>
    );
  }
  return <PayOffOpeningDebtForm {...props} onClose={() => setOpen(false)} />;
}

function PayOffOpeningDebtForm({ personId, gyulekezetId, nev, osszeg, onClose }: { personId: string; gyulekezetId: string; nev: string; osszeg: number; onClose: () => void }) {
  const { kuld } = usePaymentSession();
  const nyugta = useNyugta(gyulekezetId);
  const [fizetettOsszeg, setFizetettOsszeg] = useState(String(osszeg));
  const [error, setError] = useState<string | null>(null);

  function handlePay(e: FormEvent) {
    e.preventDefault();
    const paid = parsePenz(fizetettOsszeg);
    if (!(paid > 0)) return setError("Adjon meg egy pozitív összeget");
    if (paid > osszeg) return setError(`A befizetés nagyobb a korábbi tartozásnál (${osszeg} lej)`);
    if (nyugta.hiba) return setError(nyugta.hiba);
    void kuld(gyulekezetId, nyugta.keres(), [{ url: `/api/persons/${personId}/nyito-befizetes`, torzs: { osszeg: paid }, personId, nev, mi: "korábbi tartozás", osszeg: paid }]);
    onClose();
  }

  return (
    <form className="row" style={{ alignItems: "center", gap: 8 }} onSubmit={handlePay}>
      <input autoFocus onFocus={(e) => e.target.select()} inputMode="decimal" aria-label="Összeg (lej)" style={{ width: 110 }} value={fizetettOsszeg} onChange={(e) => setFizetettOsszeg(e.target.value)} />
      <span style={{ fontWeight: 400 }}>lej befizetve</span>
      <NyugtaMezo nyugta={nyugta} />
      <button className="btn btn-secondary btn-sm" type="submit">
        Rögzítés
      </button>
      <button className="btn btn-secondary btn-sm" type="button" onClick={onClose}>
        Mégse
      </button>
      {error && <span style={{ fontWeight: 400 }}>{error}</span>}
    </form>
  );
}

/** A korábbi (nyitó) tartozás törlesztései; a tévesen rögzített visszavonható (a tartozás visszaáll). */
function NyitoBefizetesek({ befizetesek, canEdit, onChanged }: { befizetesek: NonNullable<PersonDetailType["nyitoBefizetesek"]>; canEdit: boolean; onChanged: () => void }) {
  const { frissit } = usePaymentSession();
  const [hiba, setHiba] = useState<string | null>(null);
  if (befizetesek.length === 0) return null;

  async function visszavon(id: string, osszeg: number) {
    if (!window.confirm(`Visszavonja a ${osszeg} lej törlesztést? A korábbi tartozás visszaáll, és a könyvelésből is kikerül.`)) return;
    try {
      await api.delete(`/api/nyito-befizetesek/${id}`);
      setHiba(null);
      frissit();
      onChanged();
    } catch (err) {
      setHiba(err instanceof Error ? err.message : "A visszavonás nem sikerült");
    }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      {befizetesek.map((b) => (
        <div key={b.id} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span>
            Korábbi tartozás törlesztése
            <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
              {nyugtaFelirat(b.nyugta) ? `${nyugtaFelirat(b.nyugta)} · ` : ""}
              {new Date(b.datum).toLocaleDateString("hu-HU")}
            </div>
          </span>
          <div className="row" style={{ alignItems: "center" }}>
            <strong>{b.osszeg} lej</strong>
            {canEdit && (
              <button className="btn btn-secondary btn-sm" onClick={() => void visszavon(b.id, b.osszeg)}>
                Visszavonás
              </button>
            )}
          </div>
        </div>
      ))}
      {hiba && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{hiba}</span>}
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
  nyugta,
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
  nyugta?: NyugtaJel | null;
  onChanged: () => void;
  canEdit: boolean;
}) {
  const { frissit, atszamoz } = usePaymentSession();
  const [hiba, setHiba] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [evVal, setEvVal] = useState(String(ev));
  const [osszegVal, setOsszegVal] = useState(osszeg);
  const [megjegyzesVal, setMegjegyzesVal] = useState(extra ?? "");
  const [szamVal, setSzamVal] = useState(nyugta?.szam ?? "");
  const szamozhato = !!nyugta?.id && !!nyugta.szam && !nyugta.kimaradt && !nyugta.bank;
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
      let figyelmeztetes: string | null = null;
      if (szamozhato && szamVal.trim() && szamVal.trim() !== nyugta.szam) {
        figyelmeztetes = (await atszamoz(nyugta.id!, szamVal.trim())).figyelmeztetes;
      }
      setEditing(false);
      setHiba(figyelmeztetes);
      onChanged();
      frissit();
    } catch (err) {
      setHiba(err instanceof Error ? err.message : "A mentés nem sikerült");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    try {
      await api.delete(`${base}/${id}`);
      frissit();
      onChanged();
    } catch (err) {
      setHiba(err instanceof Error ? err.message : "A törlés nem sikerült");
    }
  }

  if (editing) {
    return (
      <div className="row" style={{ justifyContent: "space-between" }}>
        <input type="number" style={{ width: 100 }} value={evVal} onChange={(e) => setEvVal(e.target.value)} />
        <input type="number" style={{ width: 130 }} value={osszegVal} onChange={(e) => setOsszegVal(e.target.value)} />
        {szamozhato && (
          <label className="nyugta-mezo">
            Nyugta
            <input inputMode="numeric" style={{ width: 110 }} value={szamVal} onChange={(e) => setSzamVal(e.target.value)} />
          </label>
        )}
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
        {hiba && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{hiba}</span>}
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
          {nyugtaFelirat(nyugta) ? `${nyugtaFelirat(nyugta)} · ` : ""}
          Rögzítve: {formatTimestamp(createdAt)}
          {edited ? ` · módosítva: ${formatTimestamp(updatedAt)}` : ""}
        </div>
        {hiba && <div style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{hiba}</div>}
      </span>
      <div className="row" style={{ alignItems: "center" }}>
        <strong>{osszeg} lej</strong>
        {canEdit && (
          <>
            <button className="btn btn-secondary btn-sm" onClick={() => { setSzamVal(nyugta?.szam ?? ""); setEditing(true); }}>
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

function QuickPaymentForm(props: {
  personId: string;
  gyulekezetId: string;
  nev: string;
  kind: "dues" | "donation";
  /** Az előtöltött összeg: egyházfenntartónál a legkorábbi hiányzó év hátraléka (részfizetésnél a még hiányzó rész). */
  defaultOsszeg: number | null;
  defaultEv?: number;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button className="btn btn-secondary" type="button" onClick={() => setOpen(true)}>
        {props.kind === "dues" ? "Egyházfenntartó rögzítése" : "Adomány rögzítése"}
      </button>
    );
  }
  return <QuickPaymentFields {...props} onClose={() => setOpen(false)} />;
}

function QuickPaymentFields({
  personId,
  gyulekezetId,
  nev,
  kind,
  defaultOsszeg,
  defaultEv,
  onClose,
}: Parameters<typeof QuickPaymentForm>[0] & { onClose: () => void }) {
  const { kuld } = usePaymentSession();
  const nyugta = useNyugta(gyulekezetId);
  const [ev, setEv] = useState(String(defaultEv ?? new Date().getFullYear()));
  // megnyitáskor mindig a friss hátralék töltődik elő (új befizetésként rögzül, a korábbiak megmaradnak)
  const [osszeg, setOsszeg] = useState(kind === "dues" && defaultOsszeg !== null && defaultOsszeg > 0 ? String(defaultOsszeg) : "");
  const [megjegyzes, setMegjegyzes] = useState("");
  const [hiba, setHiba] = useState<string | null>(null);

  function handleSave(e: FormEvent) {
    e.preventDefault();
    const paid = parsePenz(osszeg);
    if (!(paid > 0)) return setHiba("Pozitív összeget adj meg (pl. 150 vagy 150,50)");
    if (nyugta.hiba) return setHiba(nyugta.hiba);
    void kuld(gyulekezetId, nyugta.keres(), [
      {
        url: kind === "dues" ? "/api/dues-payments" : "/api/donations",
        torzs: { personId, ev: Number(ev), osszeg: paid, [kind === "dues" ? "megjegyzes" : "celja"]: megjegyzes.trim() || null },
        personId,
        nev,
        mi: kind === "dues" ? ev : "adomány",
        osszeg: paid,
      },
    ]);
    onClose();
  }

  return (
    <form className="row" style={{ alignItems: "center" }} onSubmit={handleSave} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <input type="number" placeholder="Év" aria-label="Év" style={{ width: 100 }} value={ev} onChange={(e) => setEv(e.target.value)} />
      <input autoFocus onFocus={(e) => e.target.select()} inputMode="decimal" autoComplete="off" placeholder="Összeg (lej)" aria-label="Összeg (lej)" style={{ width: 140 }} value={osszeg} onChange={(e) => setOsszeg(e.target.value)} />
      <NyugtaMezo nyugta={nyugta} />
      <input style={{ flex: 1, minWidth: 180 }} placeholder="Megjegyzés (nem kötelező)" value={megjegyzes} onChange={(e) => setMegjegyzes(e.target.value)} />
      <button className="btn" type="submit">
        Mentés
      </button>
      <button className="btn btn-secondary" type="button" onClick={onClose}>
        Mégse
      </button>
      {hiba && <span style={{ color: "var(--color-danger)", fontSize: "var(--font-size-sm)" }}>{hiba}</span>}
    </form>
  );
}

function fmtMoveDate(iso: string): string {
  return iso.slice(0, 10).split("-").reverse().join(".");
}

const fmtHu = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").join(". ") + "." : "");

/**
 * Az anyakönyvi adatok áttekintése, mindig ebben a rendben: apa (neve, foglalkozása), anya (neve, foglalkozása), keresztelés
 * (ideje, helye), konfirmáció (ideje, helye), házasságkötés (ideje, helye), legalul a költözések.
 */
function AnyakonyviOsszefoglalo({ person }: { person: PersonDetailType }) {
  const ids = szulokIdk(person);
  const apa = person.csalad.szulok.find((s) => s.nem === "FERFI");
  const anya = person.csalad.szulok.find((s) => s.nem === "NO");
  const szuloSor = (cim: string, szulo: typeof apa, id: string | null, kulso: string | null | undefined, anyakonyvi: unknown) => {
    const nev = (typeof anyakonyvi === "string" && anyakonyvi) || (szulo ? szemelyNev(szulo) : kulso) || null;
    return (
      <Sor cim={cim}>
        <Adat felirat="Neve">{nev ? id ? <Link to={`/szemelyek/${id}`}>{nev}</Link> : nev : null}</Adat>
        <Adat felirat="Foglalkozása">{szulo?.foglalkozas}</Adat>
      </Sor>
    );
  };
  return (
    <div className="stack" style={{ gap: 0 }}>
      {szuloSor("Apa", apa, ids.apa, person.csalad.kulsoSzulok?.apa, person.baptism?.szuloApaNev ?? person.confirmation?.szuloApaNev)}
      {szuloSor("Anya", anya, ids.anya, person.csalad.kulsoSzulok?.anya, person.baptism?.szuloAnyaNev ?? person.confirmation?.szuloAnyaNev)}
      <RekordSor cim="Keresztelés" defs={KERESZTELES_ALAP} rekord={person.baptism} mindig={["anyakonyviSzam", "datuma", "helye"]} />
      <RekordSor cim="Konfirmáció" defs={KONFIRMACIO_ALAP} rekord={person.confirmation} mindig={["anyakonyviSzam", "datuma", "helye"]} />
      {person.csalad.hazastarsak.length === 0 ? (
        <Sor cim="Házasságkötés">
          <Adat felirat="Anyakönyvi szám">{null}</Adat>
          <Adat felirat="Ideje">{null}</Adat>
          <Adat felirat="Helye">{null}</Adat>
        </Sor>
      ) : (
        person.csalad.hazastarsak.map((h) => (
          <Sor key={h.marriageId} cim={person.csalad.hazastarsak.length > 1 ? `Házasságkötés (${szemelyNev(h)})` : "Házasságkötés"}>
            <Adat felirat="Anyakönyvi szám">{h.anyakonyviSzam}</Adat>
            <Adat felirat="Ideje">{fmtHu(h.datuma)}</Adat>
            <Adat felirat="Helye">{h.helye}</Adat>
            {h.lelkeszNeve && <Adat felirat="Esketőlelkész">{h.lelkeszNeve}</Adat>}
            {h.tanuk && <Adat felirat="Tanúk" teljes>{h.tanuk}</Adat>}
          </Sor>
        ))
      )}
      {person.elhunyt && (
        <>
          <RekordSor
            cim="Elhalálozás"
            defs={HALOTTI_ALAP.filter((d) => d.csoport?.cim === "Elhalálozás")}
            rekord={{ ...(person.burial ?? {}), elhunytDatuma: person.elhunytDatuma }}
            mindig={["sorszam", "elhunytDatuma", "halalOka"]}
          />
          <RekordSor
            cim="Temetés"
            defs={HALOTTI_ALAP.filter((d) => d.csoport?.cim === "Temetés")}
            rekord={person.burial}
            mindig={["datuma"]}
            extra={<Adat felirat="Helye">{person.burial ? burialHelye(person.burial).szoveg : null}</Adat>}
          />
        </>
      )}
      <Sor cim="Költözések">
        <KoltozesekLista person={person} />
      </Sor>
    </div>
  );
}

/** A költözések (elköltözés, átiratkozás, kiiratkozás, beköltözés) időrendben: dátum, módja, honnan → hová. */
function KoltozesekLista({ person }: { person: PersonDetailType }) {
  const mozgasok = [...person.movingHistory].sort((a, b) => a.kezdemenyezve.localeCompare(b.kezdemenyezve));
  if (mozgasok.length === 0) return <span style={{ color: "var(--color-text-muted)" }}>—</span>;
  return (
    <div className="stack" style={{ gap: 2, gridColumn: "1 / -1" }}>
      {mozgasok.map((m) => {
        const honnan = m.regiCim || m.forrasGyulekezet?.nev || "ismeretlen";
        const hova = m.celGyulekezet?.nev || m.celEgyhaz || (m.ujCim && m.ujCim !== "ismeretlen" ? m.ujCim : "") || "ismeretlen";
        return (
          <span key={m.id}>
            <span style={{ color: "var(--color-text-muted)" }}>{fmtMoveDate(m.kezdemenyezve)} · </span>
            <strong style={{ fontWeight: 600 }}>{m.fajta === "ATIRATKOZAS" ? "Átiratkozás" : m.fajta === "KIIRATKOZAS" ? "Kiiratkozás" : "Költözés"}</strong>: {honnan} → {hova}
            {m.indoklas ? <span style={{ color: "var(--color-text-muted)" }}> · {m.indoklas}</span> : null}
          </span>
        );
      })}
    </div>
  );
}

/** Egy áttekintő sor: a címke után az adatok, szükség szerint több sorba tördelve. */
function Sor({ cim, children }: { cim: string; children: ReactNode }) {
  return (
    <div className="cimkes-sor">
      <strong>{cim}</strong>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(190px, 100%), 1fr))", gap: "4px 16px" }}>{children}</div>
    </div>
  );
}

function Adat({ felirat, children, teljes = false }: { felirat: string; children: ReactNode; teljes?: boolean }) {
  const van = children !== null && children !== undefined && children !== "";
  return (
    <span style={teljes ? { gridColumn: "1 / -1" } : undefined}>
      {felirat && <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>{felirat}: </span>}
      {van ? <strong style={{ fontWeight: 600 }}>{children}</strong> : <span style={{ color: "var(--color-text-muted)" }}>—</span>}
    </span>
  );
}

/**
 * Egy anyakönyvi rekord (keresztelés, konfirmáció, elhalálozás) minden adata egy sorban. A `mindig` mezők üresen is
 * látszanak ("—"), a többi csak kitöltve.
 */
function RekordSor({ cim, defs, rekord, mindig, extra }: { cim: string; defs: MezoDef[]; rekord: Record<string, unknown> | null | undefined; mindig: string[]; extra?: ReactNode }) {
  const ures = (v: unknown) => v === null || v === undefined || String(v).trim() === "";
  const kitoltve = (k: string) => !ures(rekord?.[k]);
  return (
    <Sor cim={cim}>
      {defs
        .filter((d) => (mindig.includes(d.kulcs) || kitoltve(d.kulcs)) && (!d.regi || (kitoltve(d.kulcs) && !d.regi.some(kitoltve))))
        .map((d) => (
          <Adat key={d.kulcs} felirat={d.rovid ?? d.felirat} teljes={d.tipus === "hosszu"}>
            {ures(rekord?.[d.kulcs]) ? null : d.tipus === "datum" ? fmtHu(String(rekord![d.kulcs])) : String(rekord![d.kulcs])}
          </Adat>
        ))}
      {extra}
    </Sor>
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
      <strong style={{ color: "var(--color-accent)" }}>{KILEPES_FELIRAT[move?.fajta ?? "ELKOLTOZES"]} tag</strong>
      <div style={{ fontSize: "var(--font-size-sm)" }}>A költözés adatai az Anyakönyvi adatok között, a Költözések sorban láthatók. Nem szerepel a statisztikában és a tartozók között.</div>
      {canEdit && (
        <div>
          <button className="btn btn-secondary btn-sm" disabled={saving} onClick={restore}>
            {saving ? "Visszaállítás..." : "Visszaköltözött / visszairatkozott / tévedés - újra aktív tag"}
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
  const gyulekezetek = useMindenGyulekezet();
  const [fajta, setFajta] = useState<KilepesFajta>("ELKOLTOZES");
  const [celEgyhaz, setCelEgyhaz] = useState("");
  const [celGyulekezetId, setCelGyulekezetId] = useState("");
  const [ujCim, setUjCim] = useState("");
  const [indoklas, setIndoklas] = useState("");
  const [kezdemenyezve, setKezdemenyezve] = useState(maiNap());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const masikGyulekezetek = gyulekezetek.filter((g) => g.id !== person.gyulekezetId);
  // egyházmegyénként csoportosítva, mert a lista az egész rendszert tartalmazza
  const megyenkent = [...new Set(masikGyulekezetek.map((g) => g.egyhazmegye?.nev ?? ""))].sort((a, b) => a.localeCompare(b, "hu"));

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await api.post("/api/moving-requests", {
        personId: person.id,
        fajta,
        celGyulekezetId: fajta === "KIIRATKOZAS" ? null : celGyulekezetId || null,
        celEgyhaz: fajta === "KIIRATKOZAS" || celGyulekezetId ? null : celEgyhaz.trim() || null,
        ujCim: ujCim.trim() || null,
        indoklas: indoklas || null,
        kezdemenyezve,
      });
      setDone(
        celGyulekezetId
          ? "Rögzítve - az új gyülekezet lelkésze a rendszeren belül értesítést kap, és elfogadhatja/elutasíthatja."
          : "Rögzítve - a személy a kilépettek közé került, és kikerül a statisztikából és a tartozók közül."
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
            {fajta === "KIIRATKOZAS" ? "Kiiratkozási / kitérési nyilatkozat letöltése (PDF)" : "Átiratkozó irat letöltése (PDF)"}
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
      <strong>Kilépés rögzítése (elköltözés, átiratkozás, kiiratkozás)</strong>
      <div className="field" style={{ maxWidth: 360 }}>
        <label>A kilépés módja</label>
        <select value={fajta} onChange={(e) => setFajta(e.target.value as KilepesFajta)}>
          {(Object.keys(KILEPES_FELIRAT) as KilepesFajta[]).map((f) => (
            <option key={f} value={f}>{KILEPES_FELIRAT[f]}</option>
          ))}
        </select>
        <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>Vagyis: {KILEPES_MAGYARAZAT[fajta]}.</span>
      </div>
      {fajta !== "KIIRATKOZAS" && (
        <div className="field">
          <label>Új gyülekezet (ha ezt a rendszert használja)</label>
          <select value={celGyulekezetId} onChange={(e) => setCelGyulekezetId(e.target.value)}>
            <option value="">Nem ismert / nem ezt a rendszert használja</option>
            {megyenkent.map((megye) => (
              <optgroup key={megye} label={megye ? `${megye} egyházmegye`.replace(/egyházmegye egyházmegye$/i, "egyházmegye") : "Egyéb"}>
                {masikGyulekezetek
                  .filter((g) => (g.egyhazmegye?.nev ?? "") === megye)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.nev}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </div>
      )}
      {fajta !== "KIIRATKOZAS" && !celGyulekezetId && (
        <div className="field">
          <label>{fajta === "ATIRATKOZAS" ? "Melyik egyházhoz / gyülekezethez / templomhoz iratkozott át?" : "Másik egyház / gyülekezet / templom, ahová elment (ha ismert)"}</label>
          <input value={celEgyhaz} onChange={(e) => setCelEgyhaz(e.target.value)} placeholder="pl. Ortodox egyház, Alsókarácsonyfalva" />
        </div>
      )}
      {!celGyulekezetId && (
        <div className="field">
          <label>{fajta === "ELKOLTOZES" ? "Új cím (szövegesen, ha ismert)" : "Új cím (ha a lakcíme is megváltozott; ha üres, a régi cím marad)"}</label>
          <input value={ujCim} onChange={(e) => setUjCim(e.target.value)} placeholder="pl. Németország, vagy egy másik település" />
        </div>
      )}
      <div className="field">
        <label>{fajta === "ELKOLTOZES" ? "Költözés/indulás dátuma" : fajta === "ATIRATKOZAS" ? "Átiratkozás dátuma" : "Kiiratkozás dátuma"}</label>
        <DateInput value={kezdemenyezve} onChange={(e) => setKezdemenyezve(e.target.value)} />
      </div>
      <div className="field">
        <label>Oka (megjegyzés)</label>
        <input value={indoklas} onChange={(e) => setIndoklas(e.target.value)} />
      </div>
      {error && <span style={{ color: "var(--color-danger)" }}>{error}</span>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" disabled={saving} onClick={handleSave}>
          {saving ? "Mentés..." : "Rögzítés"}
        </button>
        <button className="btn btn-secondary" onClick={onCancel}>
          Mégse
        </button>
      </div>
    </div>
  );
}

interface KapottAjandek { occasionId: string; nev: string; datum: string; ev: number; onresz: number; igenyelt: boolean; fizetett: boolean; fizetettOsszeg: number | null; nyugta?: NyugtaJel | null }

/** A személy kapott ajándékai (a Háztartások → Ajándékok gyerekeknek kijelölései alapján): év, alkalom, igényelt / fizetett. Ha nincs, nem jelenik meg. */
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
            <>
              <span className="badge">fizetett{a.fizetettOsszeg !== null ? `: ${a.fizetettOsszeg} lej` : ""}</span>
              {nyugtaFelirat(a.nyugta) && <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>{nyugtaFelirat(a.nyugta)}</span>}
            </>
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
  const [person, setPerson] = useState<PersonDetailType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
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
  // az alsó sávon törölt / eldöntött befizetés itt is azonnal látszik
  useReloadOnPayment(load);

  if (error) return <p style={{ color: "var(--color-danger)" }}>{error}</p>;
  if (!person) return <PageLoader />;

  const age = calcAge(person.szuletesiDatum);
  const personDuesColor = memberHighlight(person);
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
          ? { szoveg: `⚠ Fizetés rendezetlen: ${tartozasSzoveg(person.tartozasOsszeg, person.tartozasEvek)}`, bg: "var(--fiz-baj-bg)", fg: "var(--fiz-baj-fg)" }
          : person.reszbenFizetett
            ? {
                szoveg: `Csak részben fizetett: ${person.idenFizetett} / ${person.egyhazfenntarto.esedekesOsszeg} lej — hátralék: ${person.idenHianyzo} lej`,
                bg: "var(--fiz-reszben-bg)",
                fg: "var(--fiz-reszben-fg)",
              }
            : {
                szoveg: `Fizetés rendezetlen: ${tartozasSzoveg(person.tartozasOsszeg, person.tartozasEvek)}`,
                // a kedvezményes díjas, még nem fizetett: lila, ahogy a listákban is
                bg: person.egyhazfenntarto.kedvezmenyes ? "var(--fiz-kedvezmeny-bg)" : "var(--fiz-baj-bg)",
                fg: person.egyhazfenntarto.kedvezmenyes ? "var(--fiz-kedvezmeny-fg)" : "var(--fiz-baj-fg)",
              }
        : person.egyhazfenntarto.mentes
          ? { szoveg: person.egyhazfenntarto.felmentve ? "Felmentve az idei egyházfenntartó alól" : "Mentes az egyházfenntartó alól", bg: "var(--fiz-rendben-bg)", fg: "var(--fiz-rendben-fg)" }
          : (person.egyhazfenntarto.esedekesOsszeg ?? 0) > 0
            ? { szoveg: "✓ Fizetés rendezve", bg: "var(--fiz-rendben-bg)", fg: "var(--fiz-rendben-fg)" }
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
      <VisszaGomb alap={currentAddressMembership ? `/haztartasok/${currentAddressMembership.household.id}` : "/haztartasok"} />
      <div className="row">
        <h1 style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>
          {szemelyNev(person)}
          {person.elhunyt && (
            <span style={{ fontSize: "var(--font-size-base)", fontWeight: 600, color: "var(--color-danger)", marginLeft: 12, whiteSpace: "nowrap" }}>
              † {person.elhunytDatuma ? `elhunyt: ${new Date(person.elhunytDatuma).toLocaleDateString("hu-HU")}` : "elhunyt (a dátum nincs rögzítve)"}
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
                flexWrap: "wrap",
                padding: "10px 14px",
                borderRadius: "var(--radius-sm)",
                background: "var(--color-surface)",
                textDecoration: "none",
                color: "var(--color-text)",
              }}
            >
              <IconMapPin style={{ width: 22, height: 22, color: "var(--color-primary-dark)", flexShrink: 0 }} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: "var(--font-size-sm)", color: "var(--color-text-muted)" }}>Lakcím</span>
                <strong style={{ fontSize: "var(--font-size-lg)" }}>
                  {currentAddressMembership.household.address.telepules}, {currentAddressMembership.household.address.utca}{" "}
                  {currentAddressMembership.household.address.hazszam}
                  {currentAddressMembership.household.address.emeletAjto ? `, ${currentAddressMembership.household.address.emeletAjto}` : ""}
                </strong>
              </span>
              <span style={{ marginLeft: "auto", color: "var(--color-primary-dark)", fontWeight: 600, whiteSpace: "nowrap" }}>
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
          <div className="row">
            {person.foglalkozas && (
              <div>
                <strong>Foglalkozás:</strong> {person.foglalkozas}
                <div>
                  <FoglalkozasElozmeny personId={person.id} />
                </div>
              </div>
            )}
            {person.telefon && (
              <div>
                <strong>Telefon:</strong>{" "}
                <a href={`tel:${person.telefon.split(/[,;]/)[0].replace(/[^\d+]/g, "")}`}>{person.telefon}</a>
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
              <strong>Családi állapot:</strong>{" "}
              {person.csaladiAllapot ? csaladiAllapotLabels[person.csaladiAllapot] : "—"}
            </div>
          </div>
        </div>
      )}

      <CsaladKartya person={person} canEdit={canEdit} szerkeszt={editing} onChanged={load} />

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
                <strong>
                  {person.egyhazfenntarto.kedvezmenyes ? "Kedvezményes idei" : "Idei"} esedékes összeg:{" "}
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
                  {canEdit && !person.elhunyt && <PayOffOpeningDebtButton personId={person.id} gyulekezetId={person.gyulekezetId} nev={`${szemelyNev(person)}`} osszeg={nyitoTartozasOsszeg} />}
                </div>
              </div>
            )}
            <NyitoBefizetesek befizetesek={person.nyitoBefizetesek ?? []} canEdit={canEdit} onChanged={load} />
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
                      color: g.reszben ? "var(--color-accent)" : "var(--color-success)",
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
                    nyugta={pay.nyugta}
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
                gyulekezetId={person.gyulekezetId}
                nev={`${szemelyNev(person)}`}
                kind="dues"
                defaultOsszeg={person.tartozasEvek[0]?.hianyzo ?? null}
                defaultEv={person.tartozasEvek[0]?.ev}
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
              nyugta={d.nyugta}
              kind="donation"
              createdAt={d.createdAt}
              updatedAt={d.updatedAt}
              onChanged={load}
              canEdit={canEdit}
            />
          ))}
          {canEdit && !person.elhunyt && <QuickPaymentForm personId={person.id} gyulekezetId={person.gyulekezetId} nev={`${szemelyNev(person)}`} kind="donation" defaultOsszeg={null} />}
          <KapottAjandekok personId={person.id} />
        </div>
      )}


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
              {person.burial ? null : showBurialForm ? (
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
              Anyakönyvi adatok, tisztségek
            </summary>
            <div className="stack" style={{ padding: "0 16px 16px", gap: 20 }}>
          <div className="stack">
            <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Anyakönyvi adatok</h2>
            <AnyakonyviOsszefoglalo person={person} />
          </div>

          <div className="stack" style={{ borderTop: "1px solid var(--color-border)", paddingTop: 16 }}>
            <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Tisztségek</h2>
            {person.positions.map((pos) => (
              <TisztsegSor key={pos.id} pos={pos} canEdit={canEdit} onChanged={load} />
            ))}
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
            <Link className="btn btn-secondary" to={`/valtozas-tortenet?personId=${person.id}`}>
              Változás-történet
            </Link>
            {canEdit && !person.elhunyt && (
              <button className="btn btn-secondary" onClick={() => setShowMoveForm(true)}>
                Elköltözés / átiratkozás / kiiratkozás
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

/**
 * A személy családja egy helyen, négy külön színű csoportban: házastárs, gyermekek, szülők, nagyszülők
 * (alattuk a testvérek és az unokák). Mindegyik csoportban látszik, ki kicsoda, és ott van a hozzáadás is.
 */
/**
 * A személy családja. Megtekintéskor csak olvasható és a lehető legkompaktabb (üres csoportok nélkül); a családi kapcsolatok
 * felvétele, törlése és a házasságok kezelése csak a "Szerkesztés" módban érhető el (`szerkeszt`).
 */
function CsaladKartya({ person, canEdit, szerkeszt, onChanged }: { person: PersonDetailType; canEdit: boolean; szerkeszt: boolean; onChanged: () => void }) {
  const szerk = canEdit && szerkeszt;
  const [urlap, setUrlap] = useState<null | "hazassag" | "szulo" | "gyermek">(null);
  const cs = person.csalad;
  const kesz = () => {
    setUrlap(null);
    onChanged();
  };
  const hozzaad = (fajta: "hazassag" | "szulo" | "gyermek", felirat: string) =>
    szerk &&
    urlap !== fajta && (
      <button className="btn btn-secondary btn-sm" onClick={() => setUrlap(fajta)}>
        + {felirat}
      </button>
    );
  const nagyszulok = [...cs.nagyszulok].sort((x, y) => (x.ag === y.ag ? 0 : x.ag === "apai" ? -1 : 1));

  // A szülő, aki nincs a nyilvántartásban: csak a neve ismert (a személyen tárolódik)
  const kulsoSzulok = [
    cs.kulsoSzulok?.apa ? { nev: cs.kulsoSzulok.apa, cimke: "apja" } : null,
    cs.kulsoSzulok?.anya ? { nev: cs.kulsoSzulok.anya, cimke: "anyja" } : null,
  ].filter((x): x is { nev: string; cimke: string } => !!x);
  const osszes = cs.hazastarsak.length + cs.gyermekek.length + cs.szulok.length + kulsoSzulok.length + nagyszulok.length + cs.testverek.length + cs.unokak.length;
  if (!szerk && osszes === 0) return null;
  // Megtekintéskor csak a kitöltött csoportok látszanak; szerkesztéskor mind (hogy lehessen bennük hozzáadni)
  const latszik = (darab: number) => szerk || darab > 0;

  return (
    <div className={`card stack csalad-kartya${szerk ? "" : " csalad-kompakt"}`}>
      <h2 style={{ fontSize: "var(--font-size-lg)", margin: 0 }}>Család</h2>
      {szerk && (
        <p style={{ margin: 0, color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
          A családi kapcsolatok és a házasságok módosítása itt azonnal mentődik.
        </p>
      )}
      <div className="csalad-racs">
        {latszik(cs.hazastarsak.length) && (
        <CsaladBlokk
          cim="Házastárs"
          szin="hazastars"
          darab={cs.hazastarsak.length}
          ures="Nincs rögzített házastárs."
          muvelet={
            <>
              {urlap === "hazassag" && szerk && <AddMarriageForm personId={person.id} onAdded={kesz} />}
              {hozzaad("hazassag", "Házasság hozzáadása")}
            </>
          }
        >
          {cs.hazastarsak.map((h) => (
            <SzemelyCsempe
              key={h.marriageId || h.id}
              szemely={h}
              kulso={h.kulso || !h.id}
              halvany={!!h.vege}
              cimke={(h.nem ?? (person.nem === "FERFI" ? "NO" : "FERFI")) === "FERFI" ? "férje" : "felesége"}
            >
              {h.vege && <div className="csalad-reszlet">Lezárva: {new Date(h.vege).toLocaleDateString("hu-HU")}</div>}
              {h.haztartasbol ? (
                <div className="csalad-reszlet">
                  A háztartás szerepei alapján. A házasság adatai a Szerkesztés módban a „Házasság hozzáadása" gombbal rögzíthetők.
                </div>
              ) : (
                <HazassagSzerkeszto h={h} canEdit={szerk} onChanged={onChanged} />
              )}
              {szerk && !h.haztartasbol && (
                <div className="csalad-reszlet">
                  {!h.vege && <EndMarriageButton marriageId={h.marriageId} onDone={onChanged} />}
                  <DeleteMarriageButton marriageId={h.marriageId} onDone={onChanged} />
                </div>
              )}
            </SzemelyCsempe>
          ))}
        </CsaladBlokk>
        )}

        {latszik(cs.gyermekek.length) && (
        <CsaladBlokk
          cim="Gyermekek"
          szin="gyermek"
          darab={cs.gyermekek.length}
          ures="Nincs rögzített gyermek."
          muvelet={
            <>
              {urlap === "gyermek" && szerk && <AddChildForm personId={person.id} gyulekezetId={person.gyulekezetId} onAdded={kesz} />}
              {hozzaad("gyermek", "Gyermek hozzáadása")}
            </>
          }
        >
          {cs.gyermekek.map((g) => (
            <SzemelyCsempe
              key={g.id}
              szemely={g}
              cimke={g.nem === "FERFI" ? "fia" : "lánya"}
              muveletek={szerk && <DeleteFamilyLinkButton linkId={g.linkId} onDone={onChanged} />}
            />
          ))}
        </CsaladBlokk>
        )}

        {latszik(cs.szulok.length + kulsoSzulok.length) && (
        <CsaladBlokk
          cim="Szülők"
          szin="szulo"
          darab={cs.szulok.length + kulsoSzulok.length}
          ures="Nincs rögzített szülő."
          muvelet={
            <>
              {urlap === "szulo" && szerk && <AddParentForm personId={person.id} gyulekezetId={person.gyulekezetId} onAdded={kesz} />}
              {hozzaad("szulo", "Szülő hozzáadása")}
            </>
          }
        >
          {cs.szulok.map((sz) => (
            <SzemelyCsempe
              key={sz.id}
              szemely={sz}
              cimke={sz.nem === "FERFI" ? "apja" : "anyja"}
              muveletek={szerk && <DeleteFamilyLinkButton linkId={sz.linkId} onDone={onChanged} />}
            />
          ))}
          {kulsoSzulok.map((k) => (
            <div key={k.cimke} className="csempe-kulso">
              <span style={{ color: "var(--color-text-muted)" }}>{k.cimke}: </span>
              {k.nev} <span style={{ color: "var(--color-text-muted)" }}>(nem szerepel a nyilvántartásban)</span>
            </div>
          ))}
        </CsaladBlokk>
        )}

        {latszik(nagyszulok.length) && (
        <CsaladBlokk
          cim="Nagyszülők"
          szin="nagyszulo"
          darab={nagyszulok.length}
          ures={
            cs.szulok.length > 0
              ? "Nincs rögzítve. A szülő lapján a „Szülő hozzáadása” gombbal rögzítve megjelennek itt (apai és anyai ágon)."
              : "A szülők rögzítése után jelennek meg itt (apai és anyai ágon)."
          }
        >
          {nagyszulok.map((n) => (
            <SzemelyCsempe key={n.id} szemely={n} cimke={`${n.ag ?? ""} ${n.nem === "FERFI" ? "nagyapa" : "nagyanya"}`.trim()} />
          ))}
        </CsaladBlokk>
        )}
      </div>

      {(cs.testverek.length > 0 || cs.unokak.length > 0) && (
        <>
          <div className="csalad-tovabbi">További rokonok</div>
          <div className="csalad-racs">
            {cs.testverek.length > 0 && (
              <CsaladBlokk cim="Testvérek" szin="semleges" darab={cs.testverek.length} ures="">
                {cs.testverek.map((t) => (
                  <SzemelyCsempe key={t.id} szemely={t} cimke={t.nem === "FERFI" ? "fivére" : "nővére / húga"} />
                ))}
              </CsaladBlokk>
            )}
            {cs.unokak.length > 0 && (
              <CsaladBlokk cim="Unokák" szin="semleges" darab={cs.unokak.length} ures="">
                {cs.unokak.map((u) => (
                  <SzemelyCsempe key={u.id} szemely={u} cimke={u.szuloje ? `unokája · ${u.szuloje} gyermeke` : "unokája"} />
                ))}
              </CsaladBlokk>
            )}
          </div>
        </>
      )}
    </div>
  );
}
