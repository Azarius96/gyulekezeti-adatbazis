import { useCimAllapot } from "../lib/useCimAllapot";
import { useEffect, useRef, useState } from "react";
import { PageLoader } from "../components/Loading";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useSelectedGyulekezet } from "../context/GyulekezetContext";
import { useAuth } from "../context/AuthContext";
import { TabSav } from "../components/ui/Modul";

interface AuditItem {
  id: string;
  userId: string | null;
  userNev: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  gyulekezetId: string | null;
  gyulekezetNev: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
  targetPersons: string[];
  targetPersonId: string | null;
  targetHousehold: string | null;
  targetAlkalom: string | null;
  nyugtaszam: string | null;
}

const FIELD_LABELS: Record<string, string> = {
  vezeteknev: "Vezetéknév", keresztnev: "Keresztnév", nem: "Nem", szuletesiDatum: "Születési dátum",
  szuletesiHely: "Születési hely", vallas: "Vallás", csaladiAllapot: "Családi állapot", elhunyt: "Elhunyt",
  elhunytDatuma: "Elhalálozás dátuma", megjegyzes: "Megjegyzés", nyitoTartozas: "Nyitó tartozás",
  ev: "Év", osszeg: "Összeg", fizetesDatuma: "Fizetés dátuma", datuma: "Dátum", helye: "Helye",
  keresztszulok: "Keresztszülők", lelkeszNeve: "Lelkész", tisztseg: "Tisztség", kezdete: "Kezdete",
  vege: "Vége", szerep: "Szerep", nev: "Név", cim: "Cím", jelzes: "Jelzés", lezart: "Lezárt",
  halottiAnyakonyviSzam: "Halotti anyakönyvi szám", megvaltoNeve: "Megváltó neve", lejarat: "Lejárat",
  telepules: "Település", utca: "Utca", hazszam: "Házszám", status: "Állapot", indoklas: "Indoklás",
  regiCim: "Régi cím", ujCim: "Új cím", kulsoHazastarsNeve: "Külső házastárs neve",
  vallasTipusManualis: "Vallástípus (kézi)", kertSzint: "Kért szint",
  celja: "Célja", fizetett: "Fizetett", fizetettOsszeg: "Befizetett összeg", igenyelt: "Igényelt", onresz: "Önrész",
  fajta: "Kilépés módja", celEgyhaz: "Másik egyház", telefon: "Telefonszám", foglalkozas: "Foglalkozás",
  szam: "Nyugtaszám", kovetkezo: "Következő nyugtaszám", konyvelendo: "Könyvelendő", leiras: "Leírás",
};

// Technikai mezők, amiket sosem mutatunk a változás-listában.
const HIDDEN_FIELDS = new Set(["id", "createdAt", "updatedAt", "deletedAt", "passwordHash", "munkamenet", "nevKezi", "megjegyzesKezi", "autoTorolve"]);

const fieldLabel = (key: string) => FIELD_LABELS[key] ?? key;
const isTechnical = (key: string) => HIDDEN_FIELDS.has(key) || /Id$/.test(key);

function fmtValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "igen" : "nem";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleDateString("hu-HU");
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

const ENTITY_LABELS: Record<string, string> = {
  Gyulekezet: "Gyülekezet",
  Person: "Személy",
  Household: "Háztartás",
  HouseholdMember: "Háztartás-tagság",
  FamilyLink: "Rokoni kapcsolat",
  Marriage: "Házasság",
  Baptism: "Keresztelés",
  Confirmation: "Konfirmáció",
  ChurchDuesConfig: "Egyházfenntartói korsáv",
  DuesPayment: "Egyházfenntartó befizetés",
  Donation: "Adomány",
  GiftOccasion: "Ajándékozási alkalom",
  GiftRecipient: "Ajándék",
  DuesEvStatusz: "Egyházfenntartói év-állapot",
  Tovabbkepzes: "Továbbképzés",
  Position: "Tisztség",
  Cemetery: "Temető",
  Parcella: "Parcella",
  Sirhely: "Sírhely",
  Burial: "Temetés",
  GravePriceConfig: "Sírhelyár",
  GravePurchase: "Sírhelymegváltás",
  MovingRequest: "Költözés",
  Event: "Esemény",
  TeendoTeljesites: "Teendő-teljesítés",
  UserRole: "Felhasználói szerepkör",
  PenzSzamla: "Pénzszámla",
  PenzSzamlaEv: "Nyitóegyenleg",
  KonyvelesiTetel: "Könyvelési tétel",
  KoltsegvetesSor: "Költségvetési sor",
  KoltsegvetesJovahagyas: "Költségvetés / számadás jóváhagyása",
  SzamadasKezi: "Számadás kézi sora",
  IktatoTetel: "Iktatott irat",
  PresbiteriMeghivo: "Presbiteri meghívó",
  Utalvany: "Utalvány",
  Elszamolas: "Elszámolás",
  ElszamolasTetel: "Elszámolás tétele",
  RaktarCikk: "Raktári anyag",
  RaktarBizonylat: "Raktári bizonylat",
  RaktarSor: "Raktári bizonylatsor",
  LeltarTargy: "Leltári tárgy",
  LeltarSelejtezes: "Leltári selejtezés",
  MunkanaploIstentisztelet: "Munkanapló – istentisztelet",
  MunkanaploKatekezis: "Munkanapló – katekézis",
  MunkanaploCsaladlatogatas: "Munkanapló – családlátogatás",
  LelkesziAdatlap: "Lelkészi jelentés – adatlap",
  NyugtaTetel: "Korábbi tartozás törlesztése",
};

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  CREATE: { label: "Létrehozva", color: "var(--color-success, #2a9d5c)" },
  UPDATE: { label: "Módosítva", color: "var(--color-accent, #3b6fd6)" },
  DELETE: { label: "Törölve", color: "var(--color-danger)" },
  RESTORE: { label: "Visszaállítva", color: "var(--color-warning, #c98a1f)" },
};

const oraPerc = (iso: string) => new Date(iso).toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" });
const napFelirat = (iso: string) => new Date(iso).toLocaleDateString("hu-HU", { year: "numeric", month: "long", day: "numeric", weekday: "long" });
const lej = (n: number) => `${(Math.round(n * 100) / 100).toLocaleString("hu-HU")} lej`;

interface PenzSor {
  nev: string;
  mi: string;
  osszeg: number;
  /** Módosításnál a korábbi összeg. */
  volt: number | null;
  jelzes: "törölve" | "módosítva" | "visszaállítva" | null;
  kiadas: boolean;
  /** A befizetés napja, ha nem a rögzítés napja. */
  befizetve: string | null;
}

/** Pénzmozgás egy sorban: kitől (kinek), mennyit, mire. Null: nem pénzes bejegyzés. */
function penzSor(item: AuditItem): PenzSor | null {
  const b = item.before as Record<string, unknown> | null;
  const a = item.after as Record<string, unknown> | null;
  const snap = a ?? b ?? {};
  const szoveg = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const szam = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  let osszeg = szam(snap.osszeg);
  let volt = item.action === "UPDATE" ? szam(b?.osszeg) : null;
  let jelzes: PenzSor["jelzes"] = item.action === "DELETE" ? "törölve" : item.action === "RESTORE" ? "visszaállítva" : item.action === "UPDATE" ? "módosítva" : null;
  let nev = item.targetPersons.join(" és ");
  let mi = "";
  let kiadas = false;

  switch (item.entity) {
    case "DuesPayment":
      mi = `egyházfenntartó ${snap.ev ?? ""}`.trim();
      break;
    case "Donation":
      mi = ["adomány", szoveg(snap.celja)].filter(Boolean).join(": ");
      break;
    case "GravePurchase":
      mi = "sírhelymegváltás";
      nev = szoveg(snap.megvaltoNeve) ?? nev;
      break;
    case "NyugtaTetel":
      mi = "korábbi tartozás törlesztése";
      nev = nev || (szoveg(snap.nev) ?? "");
      break;
    case "GiftRecipient": {
      const elotte = b?.fizetett === true ? szam(b.fizetettOsszeg) : null;
      const utana = item.action !== "DELETE" && a?.fizetett === true ? szam(a.fizetettOsszeg) : null;
      if (elotte === null && utana === null) return null;
      if (item.action === "UPDATE" && elotte === utana) return null;
      osszeg = utana ?? elotte;
      volt = utana !== null ? elotte : null;
      jelzes = utana === null ? "törölve" : elotte === null ? null : "módosítva";
      mi = ["ajándék önrész", item.targetAlkalom].filter(Boolean).join(": ");
      break;
    }
    case "KonyvelesiTetel":
      if (snap.partnerSzamlaId) return null;
      kiadas = snap.irany === "KIADAS";
      nev = szoveg(snap.nev) ?? "";
      mi = szoveg(snap.megjegyzes) ?? (kiadas ? "kiadás" : "bevétel");
      break;
    default:
      return null;
  }
  if (osszeg === null || Number.isNaN(osszeg)) return null;
  const nap = szoveg(snap.fizetesDatuma) ?? (item.entity === "KonyvelesiTetel" || item.entity === "NyugtaTetel" ? szoveg(snap.datum) : null);
  const befizetve = nap && new Date(nap).toLocaleDateString("hu-HU") !== new Date(item.createdAt).toLocaleDateString("hu-HU") ? new Date(nap).toLocaleDateString("hu-HU") : null;
  return { nev: nev || "Név nélkül", mi, osszeg, volt: volt !== null && volt !== osszeg ? volt : null, jelzes, kiadas, befizetve };
}

function PenzBejegyzes({ item, sor, ki }: { item: AuditItem; sor: PenzSor; ki: string | null }) {
  const reszletek = [sor.mi, item.nyugtaszam && `Nyugta ${item.nyugtaszam}`, sor.befizetve && `befizetve: ${sor.befizetve}`, ki].filter(Boolean).join(" · ");
  return (
    <div className={`naplo-sor${sor.jelzes === "törölve" ? " naplo-sor--torolt" : ""}`}>
      <span className="naplo-ido">{oraPerc(item.createdAt)}</span>
      <span className="naplo-fo">
        <strong>{item.targetPersonId && item.targetPersons.length > 0 ? <Link to={`/szemelyek/${item.targetPersonId}`}>{sor.nev}</Link> : sor.nev}</strong>
        <small>{reszletek}</small>
      </span>
      <span className="naplo-osszeg">
        <strong>
          {sor.volt !== null && <s>{lej(sor.volt)}</s>} {sor.kiadas ? "−" : ""}
          {lej(sor.osszeg)}
        </strong>
        {sor.jelzes && <small className={sor.jelzes === "törölve" ? "naplo-torolve" : undefined}>{sor.jelzes}</small>}
      </span>
    </div>
  );
}

/** Csak azokat a mezőket mutatja, amik ténylegesen megváltoztak - ne kelljen a teljes,
 * technikai JSON-dumpot bogarászni, hogy mi is történt valójában. */
function diffFields(before: Record<string, unknown> | null, after: Record<string, unknown> | null): { key: string; before: unknown; after: unknown }[] {
  if (!after && before) {
    return Object.keys(before).filter((k) => !isTechnical(k) && before[k] !== null && before[k] !== "").map((key) => ({ key, before: before[key], after: undefined }));
  }
  if (!before && after) {
    return Object.keys(after).filter((k) => !isTechnical(k) && after[k] !== null && after[k] !== "").map((key) => ({ key, before: undefined, after: after[key] }));
  }
  if (!before || !after) return [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const out: { key: string; before: unknown; after: unknown }[] = [];
  for (const key of keys) {
    if (isTechnical(key)) continue;
    const b = JSON.stringify(before[key]);
    const a = JSON.stringify(after[key]);
    if (b !== a) out.push({ key, before: before[key], after: after[key] });
  }
  return out;
}

function AuditRow({ item, ki }: { item: AuditItem; ki: string | null }) {
  const [open, setOpen] = useState(false);
  const actionInfo = ACTION_LABELS[item.action] ?? { label: item.action, color: "var(--color-text-muted)" };
  const changes = diffFields(item.before, item.after);
  const subject = item.targetPersons.length > 0 ? item.targetPersons.join(" és ") : item.targetHousehold ?? null;
  const preview =
    item.action === "UPDATE"
      ? changes.slice(0, 3).map((c) => `${fieldLabel(c.key)}: ${fmtValue(c.before)} → ${fmtValue(c.after)}`).join(" · ") +
        (changes.length > 3 ? ` · +${changes.length - 3} további` : "")
      : "";

  return (
    <>
      <div className="naplo-sor" style={{ cursor: changes.length ? "pointer" : "default" }} onClick={() => changes.length && setOpen((v) => !v)}>
        <span className="naplo-ido">{oraPerc(item.createdAt)}</span>
        <span className="naplo-fo">
          <strong onClick={(e) => e.stopPropagation()}>
            {subject && item.targetPersonId && item.targetPersons.length > 0 ? <Link to={`/szemelyek/${item.targetPersonId}`}>{subject}</Link> : subject ?? ENTITY_LABELS[item.entity] ?? item.entity}
          </strong>
          <small>{[subject ? ENTITY_LABELS[item.entity] ?? item.entity : null, preview, ki].filter(Boolean).join(" · ")}</small>
        </span>
        <span className="naplo-osszeg">
          <small style={{ color: actionInfo.color, fontWeight: 700 }}>{actionInfo.label}</small>
        </span>
      </div>
      {open && changes.length > 0 && (
        <div className="naplo-reszlet">
          {changes.map((c) => (
            <div key={c.key} className="row" style={{ gap: 8 }}>
              <span style={{ color: "var(--color-text-muted)", minWidth: 140 }}>{fieldLabel(c.key)}</span>
              {c.before !== undefined && (
                <span style={{ textDecoration: c.after !== undefined ? "line-through" : "none", color: "var(--color-text-muted)" }}>{fmtValue(c.before)}</span>
              )}
              {c.before !== undefined && c.after !== undefined && <span>→</span>}
              {c.after !== undefined && <span style={{ fontWeight: 600 }}>{fmtValue(c.after)}</span>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function ValtozasTortenet() {
  const [searchParams] = useSearchParams();
  const entityIdFilter = searchParams.get("entityId") ?? "";
  const personIdFilter = searchParams.get("personId") ?? "";
  const [gyulekezetId] = useSelectedGyulekezet();
  const { user } = useAuth();
  // egy személy / rekord történeténél minden látszik, egyébként alapból az, hogy kitől mennyi folyt be
  const [nezet, setNezet] = useCimAllapot("nezet", personIdFilter || entityIdFilter ? "mind" : "bevetel");
  const bevetel = nezet !== "mind";
  const [entity, setEntity] = useCimAllapot("entity", "");
  const [action, setAction] = useCimAllapot("action", "");
  const [items, setItems] = useState<AuditItem[]>([]);
  const [total, setTotal] = useState(0);
  const [oldal, setOldal] = useCimAllapot("oldal", "1");
  const page = Math.max(1, Number(oldal) || 1);
  const setPage = (n: number) => setOldal(String(n));
  const limit = 50;
  const [loading, setLoading] = useState(false);

  // csak tényleges gyülekezet-váltáskor lapozunk vissza az elejére (visszalépéskor nem)
  const elozoGyulekezet = useRef(gyulekezetId);
  useEffect(() => {
    if (elozoGyulekezet.current === gyulekezetId) return;
    elozoGyulekezet.current = gyulekezetId;
    setPage(1);
  }, [gyulekezetId]);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (gyulekezetId) params.set("gyulekezetId", gyulekezetId);
    if (bevetel) params.set("nezet", "bevetel");
    if (entity && !bevetel) params.set("entity", entity);
    if (action && !bevetel) params.set("action", action);
    if (entityIdFilter) params.set("entityId", entityIdFilter);
    if (personIdFilter) params.set("personId", personIdFilter);
    api
      .get<{ items: AuditItem[]; total: number }>(`/api/audit-log?${params.toString()}`)
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
      })
      .finally(() => setLoading(false));
  }, [gyulekezetId, entity, action, page, entityIdFilter, personIdFilter, bevetel]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  // naponként csoportosítva; a több gyülekezetet egyszerre mutató listában a sor a gyülekezetet is megnevezi
  const napok = Array.from(
    items.reduce((m, it) => {
      const k = napFelirat(it.createdAt);
      m.set(k, [...(m.get(k) ?? []), it]);
      return m;
    }, new Map<string, AuditItem[]>())
  );
  const tobbGyulekezet = new Set(items.map((i) => i.gyulekezetId)).size > 1;
  // a saját nevét nem írjuk ki minden sorba, csak a másét
  const ki = (it: AuditItem) =>
    [tobbGyulekezet ? it.gyulekezetNev : null, it.userId !== user?.id ? it.userNev ?? "ismeretlen felhasználó" : null].filter(Boolean).join(" · ") || null;

  return (
    <div className="stack">
      <div>
        <h1 style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>Változás-történet</h1>
        <p style={{ color: "var(--color-text-muted)", margin: "6px 0 0" }}>
          {bevetel ? "Kitől mennyit és mikor vettél be." : "Mi változott és mikor a kiválasztott gyülekezetben."}
        </p>
        {personIdFilter && (
          <p style={{ margin: "6px 0 0" }}>
            Csak ennek az egy személynek a története látszik (adatai, befizetései, ajándékai, anyakönyvi bejegyzései). <Link to="/valtozas-tortenet">Összes változás megtekintése →</Link>
          </p>
        )}
        {entityIdFilter && (
          <p style={{ margin: "6px 0 0" }}>
            Csak ennek az egy rekordnak a története látszik. <Link to="/valtozas-tortenet">Összes változás megtekintése →</Link>
          </p>
        )}
      </div>

      <TabSav
        fulek={[{ id: "bevetel", cim: "Bevételek" }, { id: "mind", cim: "Minden változás" }]}
        ful={bevetel ? "bevetel" : "mind"}
        setFul={(f) => {
          setNezet(f);
          setPage(1);
        }}
        cimke="Nézet"
      />

      {!bevetel && (
      <div className="card row" style={{ flexWrap: "wrap", gap: 12 }}>
        <div className="field">
          <label>Típus</label>
          <select
            value={entity}
            onChange={(e) => {
              setEntity(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Összes</option>
            {Object.entries(ENTITY_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Művelet</label>
          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Összes</option>
            <option value="CREATE">Létrehozva</option>
            <option value="UPDATE">Módosítva</option>
            <option value="DELETE">Törölve</option>
            <option value="RESTORE">Visszaállítva</option>
          </select>
        </div>
      </div>
      )}

      {loading && <PageLoader compact />}
      {!loading && items.length === 0 && <p style={{ color: "var(--color-text-muted)" }}>Nincs a szűrésnek megfelelő bejegyzés.</p>}

      {!loading &&
        napok.map(([nap, napiak]) => (
          <section key={nap} className="card naplo-nap">
            <h2>{nap}</h2>
            {napiak.map((item) => {
              const sor = penzSor(item);
              return sor ? <PenzBejegyzes key={item.id} item={item} sor={sor} ki={ki(item)} /> : <AuditRow key={item.id} item={item} ki={ki(item)} />;
            })}
          </section>
        ))}

      {totalPages > 1 && (
        <div className="row" style={{ justifyContent: "center", gap: 8 }}>
          <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Előző
          </button>
          <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" }}>
            {page} / {totalPages}
          </span>
          <button className="btn btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
            Következő
          </button>
        </div>
      )}
    </div>
  );
}
