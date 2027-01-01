import { prisma, TORLOTTEKKEL } from "../lib/prisma.js";
import { createBackup } from "./backup.js";

/**
 * GYÜLEKEZETENKÉNTI (RÉSZLEGES) MENTÉS ÉS VISSZAÁLLÍTÁS
 * ========================================================
 * A teljes adatbázis-mentés (backup.ts) mindig MINDEN gyülekezetet tartalmazza egyszerre - ez a
 * modul egyetlen gyülekezet adatait exportálja külön letölthető JSON fájlba, és képes ugyanabból
 * a fájlból VISSZA is állítani, anélkül, hogy bármelyik másik gyülekezet adatát érintené.
 *
 * A visszaállítás egyetlen adatbázis-tranzakcióban fut: minden, a mentésben szereplő sor
 * felülíródik/létrejön (upsert azonosító szerint), és ami a mentés óta került a gyülekezethez,
 * de a mentésben nem szerepel, eltávolításra kerül - a "puha törlős" (papírkosaras) modelleken ez
 * csak a deletedAt beállítása. A pénzügyi, iktatási, raktári, munkanaplós és leltári adatok nem
 * törlődnek véglegesen (papírkosár, sztornó vagy érintetlen marad, ld. TABLES), és amelyik adatfajta
 * hiányzik a fájlból (régebbi mentés), az érintetlen marad. Ha bármelyik lépés
 * hibába ütközik, az EGÉSZ tranzakció visszagördül - tehát vagy teljesen sikerül, vagy semmi sem
 * változik. A visszaállítás előtt mindig készül egy teljes adatbázis-mentés is (ugyanaz a
 * biztonsági háló, mint a teljes visszaállításnál), hogy egy váratlan hiba esetén is mindig legyen
 * visszaút.
 */

interface TableConfig {
  key: string;
  delegate: string;
  softDelete: boolean;
  scopeWhere: (gyulekezetId: string) => Record<string, unknown>;
  /**
   * Mi történjen azzal a sorral, amely a mentés óta került be (a fájlban nem szerepel):
   * - nincs megadva: eltávolítás (puha törlős modellen papírkosár, egyébként törlés);
   * - "sztorno": megmarad, de sztornó lesz (számozott irat: a száma nem veszhet el);
   * - "marad": érintetlen marad (törzsadat / évi beállítás, amelyet törlés helyett inkább megőrzünk).
   */
  ujSor?: "sztorno" | "marad";
  /**
   * Egyedi kulcs: ha a fájl sora már más azonosítóval létezik (törölték és újra felvették), a meglévő sor íródik felül.
   * `szamozott` esetén ez nem megengedett (két külön irat viselné ugyanazt a számot): a visszaállítás megszakad.
   */
  egyedi?: string[];
  szamozott?: boolean;
  /** A már meglévő sort a fájl nem írja felül (pl. a nyugtaszámláló nem tekerhető vissza). */
  megtartMeglevo?: boolean;
  /** A szülő tábla: ha a szülő maga is a mentés óta került be, a gyermeksorait érintetlenül hagyjuk (a szülővel együtt maradnak). */
  szulo?: { key: string; mezo: string };
  /**
   * [szülő tábla, mező] hivatkozások: ha a hivatkozott sor létezik, de MÁR NEM ehhez a gyülekezethez tartozik (pl. a személy azóta
   * átköltözött, vagy a fájlt átírták), a fájl sorát kihagyjuk - a visszaállítás más gyülekezet adatához sosem nyúl.
   */
  hivatkozik?: [string, string][];
  /** A személy saját (vele együtt költöző) adata: az érintetlenül hagyott személyek ilyen sorait nem távolítjuk el. */
  szemely?: string[];
}

// Szigorú függőségi sorrendben (szülő a gyermek előtt) - a visszaállítás felfelé (upsert) ebben a
// sorrendben, a mentés óta hozzáadott, mentésben nem szereplő sorok eltávolítása pedig FORDÍTOTT
// sorrendben fut, hogy sose ütközzön idegen kulcs -megszorításba.
//
// Új, gyülekezethez tartozó modellt IDE is fel kell venni (a gyulekezetBackup.test.ts ellenőrzi).
// A Könyvelés / Iktató / Raktár / Munkanapló / Leltár adata visszaállításkor SOSEM törlődik véglegesen.
const TABLES: TableConfig[] = [
  { key: "households", delegate: "household", softDelete: false, scopeWhere: (id) => ({ gyulekezetId: id }) },
  // a kiköltözött (elkoltozott) tagok is a mentés részei: a kulcs jelenléte kikapcsolja az alapértelmezett szűrést, az undefined
  // értéket pedig a Prisma figyelmen kívül hagyja (Boolean mezőn nincs `in` szűrő, azzal az export hibára futott)
  { key: "persons", delegate: "person", softDelete: true, scopeWhere: (id) => ({ gyulekezetId: id, elkoltozott: undefined }) },
  { key: "duesEvStatuszok", delegate: "duesEvStatusz", softDelete: false, egyedi: ["personId", "ev"], hivatkozik: [["persons", "personId"]], szemely: ["personId"], scopeWhere: (id) => ({ person: { gyulekezetId: id } }) },
  { key: "householdMembers", delegate: "householdMember", softDelete: false, egyedi: ["householdId", "personId", "kezdete"], hivatkozik: [["households", "householdId"], ["persons", "personId"]], szemely: ["personId"], scopeWhere: (id) => ({ household: { gyulekezetId: id } }) },
  { key: "familyLinks", delegate: "familyLink", softDelete: false, egyedi: ["parentId", "childId"], hivatkozik: [["persons", "parentId"]], szemely: ["parentId", "childId"], scopeWhere: (id) => ({ parent: { gyulekezetId: id } }) },
  { key: "marriages", delegate: "marriage", softDelete: true, hivatkozik: [["persons", "spouseAId"]], szemely: ["spouseAId", "spouseBId"], scopeWhere: (id) => ({ spouseA: { gyulekezetId: id } }) },
  { key: "baptisms", delegate: "baptism", softDelete: false, egyedi: ["personId"], hivatkozik: [["persons", "personId"]], szemely: ["personId"], scopeWhere: (id) => ({ person: { gyulekezetId: id } }) },
  { key: "confirmations", delegate: "confirmation", softDelete: false, egyedi: ["personId"], hivatkozik: [["persons", "personId"]], szemely: ["personId"], scopeWhere: (id) => ({ person: { gyulekezetId: id } }) },
  { key: "churchDuesConfigs", delegate: "churchDuesConfig", softDelete: true, scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "duesPayments", delegate: "duesPayment", softDelete: true, scopeWhere: (id) => ({ gyulekezetIdEkkor: id }) },
  { key: "donations", delegate: "donation", softDelete: true, scopeWhere: (id) => ({ gyulekezetIdEkkor: id }) },
  { key: "giftOccasions", delegate: "giftOccasion", softDelete: false, ujSor: "marad", scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "giftRecipients", delegate: "giftRecipient", softDelete: false, ujSor: "marad", egyedi: ["occasionId", "personId"], hivatkozik: [["giftOccasions", "occasionId"]], scopeWhere: (id) => ({ occasion: { gyulekezetId: id } }) },
  { key: "positions", delegate: "position", softDelete: false, scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "cemeteries", delegate: "cemetery", softDelete: true, scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "parcellak", delegate: "parcella", softDelete: true, hivatkozik: [["cemeteries", "cemeteryId"]], scopeWhere: (id) => ({ cemetery: { gyulekezetId: id } }) },
  { key: "sirhelyek", delegate: "sirhely", softDelete: true, hivatkozik: [["parcellak", "parcellaId"]], scopeWhere: (id) => ({ parcella: { cemetery: { gyulekezetId: id } } }) },
  { key: "burials", delegate: "burial", softDelete: true, hivatkozik: [["persons", "personId"]], szemely: ["personId"], scopeWhere: (id) => ({ person: { gyulekezetId: id } }) },
  { key: "gravePriceConfigs", delegate: "gravePriceConfig", softDelete: true, scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "gravePurchases", delegate: "gravePurchase", softDelete: true, hivatkozik: [["sirhelyek", "sirhelyId"]], scopeWhere: (id) => ({ sirhely: { parcella: { cemetery: { gyulekezetId: id } } } }) },
  { key: "movingRequests", delegate: "movingRequest", softDelete: false, hivatkozik: [["persons", "personId"]], szemely: ["personId"], scopeWhere: (id) => ({ person: { gyulekezetId: id } }) },
  { key: "events", delegate: "event", softDelete: false, scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "teendoTeljesitesek", delegate: "teendoTeljesites", softDelete: false, egyedi: ["gyulekezetId", "teendoId", "ev"], scopeWhere: (id) => ({ gyulekezetId: id }) },

  // ---------- Könyvelés ---------- (a papírkosárban lévő sorok is a mentés részei: TORLOTTEKKEL)
  { key: "penzSzamlak", delegate: "penzSzamla", softDelete: false, ujSor: "marad", egyedi: ["gyulekezetId", "kod"], scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "penzSzamlaEvek", delegate: "penzSzamlaEv", softDelete: false, ujSor: "marad", egyedi: ["szamlaId", "ev"], hivatkozik: [["penzSzamlak", "szamlaId"]], scopeWhere: (id) => ({ szamla: { gyulekezetId: id } }) },
  // a nyugtaszámlálót a visszaállítás nem tekeri vissza: a már kiadott számok nem adhatók ki újra
  { key: "nyugtaSzamozasok", delegate: "nyugtaSzamozas", softDelete: false, ujSor: "marad", megtartMeglevo: true, egyedi: ["gyulekezetId"], scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "nyugtak", delegate: "nyugta", softDelete: false, ujSor: "marad", hivatkozik: [["penzSzamlak", "szamlaId"]], scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "nyugtaTetelek", delegate: "nyugtaTetel", softDelete: true, hivatkozik: [["nyugtak", "nyugtaId"]], scopeWhere: (id) => ({ gyulekezetId: id, ...TORLOTTEKKEL }) },
  { key: "konyvelesiTetelek", delegate: "konyvelesiTetel", softDelete: true, hivatkozik: [["penzSzamlak", "szamlaId"], ["penzSzamlak", "partnerSzamlaId"], ["nyugtak", "nyugtaId"]], scopeWhere: (id) => ({ gyulekezetId: id, ...TORLOTTEKKEL }) },
  { key: "koltsegvetesSorok", delegate: "koltsegvetesSor", softDelete: false, ujSor: "marad", egyedi: ["gyulekezetId", "ev", "verzio", "tetelKod"], scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "koltsegvetesJovahagyasok", delegate: "koltsegvetesJovahagyas", softDelete: false, ujSor: "marad", egyedi: ["gyulekezetId", "ev", "tipus"], scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "szamadasKezik", delegate: "szamadasKezi", softDelete: false, ujSor: "marad", egyedi: ["gyulekezetId", "ev", "sor"], scopeWhere: (id) => ({ gyulekezetId: id }) },

  // ---------- Iktató, utalvány, elszámolás ----------
  { key: "iktatoTetelek", delegate: "iktatoTetel", softDelete: false, ujSor: "sztorno", egyedi: ["gyulekezetId", "ev", "sor"], szamozott: true, scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "presbiteriMeghivok", delegate: "presbiteriMeghivo", softDelete: false, ujSor: "marad", egyedi: ["iktatoTetelId"], hivatkozik: [["iktatoTetelek", "iktatoTetelId"]], scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "utalvanyok", delegate: "utalvany", softDelete: false, ujSor: "sztorno", egyedi: ["gyulekezetId", "ev", "tipus", "sorszam"], szamozott: true, scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "elszamolasok", delegate: "elszamolas", softDelete: false, ujSor: "sztorno", egyedi: ["gyulekezetId", "ev", "sorszam"], szamozott: true, scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "elszamolasTetelek", delegate: "elszamolasTetel", softDelete: true, szulo: { key: "elszamolasok", mezo: "elszamolasId" }, hivatkozik: [["elszamolasok", "elszamolasId"]], scopeWhere: (id) => ({ gyulekezetId: id, ...TORLOTTEKKEL }) },

  // ---------- Anyagraktár ----------
  { key: "raktarCikkek", delegate: "raktarCikk", softDelete: true, scopeWhere: (id) => ({ gyulekezetId: id, ...TORLOTTEKKEL }) },
  { key: "raktarBizonylatok", delegate: "raktarBizonylat", softDelete: false, ujSor: "sztorno", egyedi: ["gyulekezetId", "ev", "irany", "sorszam"], szamozott: true, scopeWhere: (id) => ({ gyulekezetId: id }) },
  { key: "raktarSorok", delegate: "raktarSor", softDelete: true, szulo: { key: "raktarBizonylatok", mezo: "bizonylatId" }, hivatkozik: [["raktarBizonylatok", "bizonylatId"], ["raktarCikkek", "cikkId"]], scopeWhere: (id) => ({ gyulekezetId: id, ...TORLOTTEKKEL }) },

  // ---------- Munkanapló ----------
  { key: "munkanaploIstentiszteletek", delegate: "munkanaploIstentisztelet", softDelete: true, scopeWhere: (id) => ({ gyulekezetId: id, ...TORLOTTEKKEL }) },
  { key: "munkanaploKatekezisek", delegate: "munkanaploKatekezis", softDelete: true, scopeWhere: (id) => ({ gyulekezetId: id, ...TORLOTTEKKEL }) },
  { key: "munkanaploCsaladlatogatasok", delegate: "munkanaploCsaladlatogatas", softDelete: true, scopeWhere: (id) => ({ gyulekezetId: id, ...TORLOTTEKKEL }) },

  // a lelkészi jelentés évi adatlapja: törlés nincs, a mentés óta felvett év érintetlen marad
  { key: "lelkesziAdatlapok", delegate: "lelkesziAdatlap", softDelete: false, ujSor: "marad", egyedi: ["gyulekezetId", "ev"], scopeWhere: (id) => ({ gyulekezetId: id }) },

  // mit nyomtattak már ki: törlés helyett megmarad, ami a mentés óta került be
  { key: "nyomtatasNaplo", delegate: "nyomtatasNaplo", softDelete: false, ujSor: "marad", egyedi: ["gyulekezetId", "fajta", "kulcs"], scopeWhere: (id) => ({ gyulekezetId: id }) },

  // a banki kivonatból lekönyvelt sorok (a kétszeri könyvelés ellen)
  { key: "bankKivonatSorok", delegate: "bankKivonatSor", softDelete: false, ujSor: "marad", egyedi: ["gyulekezetId", "kulcs"], scopeWhere: (id) => ({ gyulekezetId: id }) },

  // ---------- Vagyonleltár ----------
  { key: "leltarTargyak", delegate: "leltarTargy", softDelete: true, egyedi: ["gyulekezetId", "leltariSzam"], szamozott: true, scopeWhere: (id) => ({ gyulekezetId: id, ...TORLOTTEKKEL }) },
  { key: "leltarSelejtezesek", delegate: "leltarSelejtezes", softDelete: false, ujSor: "sztorno", szulo: { key: "leltarTargyak", mezo: "targyId" }, hivatkozik: [["leltarTargyak", "targyId"]], scopeWhere: (id) => ({ gyulekezetId: id }) },
];

const SZTORNO_OK = "Visszaállítás gyülekezet-mentésből: a mentés után került felvételre";

const FORMAT_VERSION = 1;

interface GyulekezetSnapshot {
  formatVersion: number;
  gyulekezetId: string;
  gyulekezetNev: string;
  exportedAt: string;
  data: Record<string, Record<string, unknown>[]>;
}

function p(): Record<string, any> {
  return prisma as unknown as Record<string, any>;
}

export async function exportGyulekezetData(gyulekezetId: string): Promise<GyulekezetSnapshot> {
  const gyulekezet = await prisma.gyulekezet.findUnique({ where: { id: gyulekezetId } });
  if (!gyulekezet) throw new Error("Nem található gyülekezet");

  const data: Record<string, Record<string, unknown>[]> = { gyulekezet: [gyulekezet] };

  for (const table of TABLES) {
    data[table.key] = await p()[table.delegate].findMany({ where: table.scopeWhere(gyulekezetId) });
  }

  const households = data.households as { addressId: string }[];
  const addressIds = Array.from(new Set(households.map((h) => h.addressId)));
  data.addresses = addressIds.length ? await prisma.address.findMany({ where: { id: { in: addressIds } } }) : [];

  return {
    formatVersion: FORMAT_VERSION,
    gyulekezetId,
    gyulekezetNev: gyulekezet.nev,
    exportedAt: new Date().toISOString(),
    data,
  };
}

const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** A JSON nem ismeri a Date típust - visszafelé az ISO-időbélyegnek kinéző string mezőket valódi
 * Date objektummá alakítjuk, hogy a Prisma DateTime mezőin ugyanúgy elfogadja őket, mint eredetileg. */
function reviveDates(_key: string, value: unknown): unknown {
  if (typeof value === "string" && ISO_DATETIME_RE.test(value)) return new Date(value);
  return value;
}

export function parseGyulekezetSnapshot(buffer: Buffer): GyulekezetSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(buffer.toString("utf-8"), reviveDates);
  } catch {
    throw new Error("A fájl nem érvényes JSON gyülekezet-mentés");
  }
  const snap = parsed as Partial<GyulekezetSnapshot>;
  if (!snap || snap.formatVersion !== FORMAT_VERSION || typeof snap.gyulekezetId !== "string" || !snap.data || !snap.exportedAt || Number.isNaN(new Date(snap.exportedAt).getTime())) {
    throw new Error("A fájl nem érvényes vagy nem támogatott formátumú gyülekezet-mentés");
  }
  return snap as GyulekezetSnapshot;
}

const HIBAS_FAJL = "A visszaállítás megszakadt, semmi nem változott: a mentésfájl hibás vagy átírt";

/** Csak egyszerű mezők: egy átírt fájlban beágyazott objektummal a Prisma kapcsolódó (akár más gyülekezeti) sorokat is módosítana. */
function csakEgyszeruMezok(sor: unknown): Record<string, unknown> {
  const egyszeru = (v: unknown) => v === null || typeof v !== "object" || v instanceof Date;
  if (!sor || typeof sor !== "object" || Array.isArray(sor) || !Object.values(sor).every(egyszeru)) throw new Error(HIBAS_FAJL);
  return sor as Record<string, unknown>;
}

/** A papírkosárban lévő és a kiköltözött sorokat is látó feltétel-töredék. */
const mindenSor = (table: TableConfig) => ({
  ...(table.softDelete ? TORLOTTEKKEL : {}),
  ...(table.delegate === "person" ? { elkoltozott: undefined } : {}),
});

/** A megadott azonosítók közül melyik létezik az adatbázisban, és melyik tartozik közülük MÁSHOVA, nem ehhez a gyülekezethez. */
async function letezoEsIdegen(t: Record<string, any>, table: TableConfig, gyulekezetId: string, ids: string[]) {
  const keres = async (where: Record<string, unknown>) =>
    new Set<string>(
      ids.length ? (await t[table.delegate].findMany({ where: { ...where, ...mindenSor(table), id: { in: ids } }, select: { id: true } })).map((r: { id: string }) => r.id) : []
    );
  const letezo = await keres({});
  const sajat = await keres(table.scopeWhere(gyulekezetId));
  return { letezo, idegen: new Set([...letezo].filter((id) => !sajat.has(id))) };
}

/**
 * Visszaállítja EGY gyülekezet adatait a megadott mentésből - minden más gyülekezet érintetlen
 * marad. Előtte mindig készül egy teljes adatbázis-mentés (ugyanaz a biztonsági háló, mint a
 * teljes visszaállításnál), utána minden a mentésben szereplő sor upsert-elődik (létrehozva vagy
 * felülírva). A mentés óta hozzáadott, a mentésben nem szereplő sorok a tábla `ujSor` szabálya
 * szerint: papírkosár / törlés, sztornó, vagy érintetlenül maradnak.
 *
 * Amely tábla kulcsa HIÁNYZIK a fájlból (régebbi mentés, amikor az adatfajta még nem létezett, vagy
 * még nem volt a mentés része), ahhoz a visszaállítás egyáltalán nem nyúl.
 *
 * Más gyülekezethez tartozó sort sosem ír felül: a mentés óta átköltözött személy (és a saját adatai) kimarad
 * (`kihagyott`). A mentés óta máshonnan átjött személy nem kerül a papírkosárba (`megtartottSzemelyek`), a mentés
 * után felvett, papírkosárba kerülő személyek keresztelése, kapcsolatai stb. pedig vele maradnak.
 */
export async function restoreGyulekezetData(
  gyulekezetId: string,
  snapshot: GyulekezetSnapshot
): Promise<{ preRestoreBackup: Awaited<ReturnType<typeof createBackup>>; kihagyott: number; megtartottSzemelyek: number }> {
  if (snapshot.gyulekezetId !== gyulekezetId) {
    throw new Error(
      "A feltöltött mentés egy másik gyülekezethez tartozik - csak ugyanahhoz a gyülekezethez készült mentés állítható vissza"
    );
  }

  // Minden valaha készült mentésben benne vannak a személyek és a háztartások: nélkülük a fájl csonka, és a
  // hozzájuk tartozó adatokat törölné.
  if (!Array.isArray(snapshot.data.persons) || !Array.isArray(snapshot.data.households)) {
    throw new Error("A mentésfájl hiányos (a személyek vagy a háztartások listája hiányzik) - semmi nem változott");
  }

  const preRestoreBackup = await createBackup("pre-restore");
  const tablak = TABLES.filter((table) => Array.isArray(snapshot.data[table.key]));
  const mentesIdeje = new Date(snapshot.exportedAt);
  let kihagyott = 0;
  let megtartottSzemelyek = 0;

  await prisma.$transaction(
    async (tx) => {
      const t = tx as unknown as Record<string, any>;

      const gyulekezetRow = snapshot.data.gyulekezet?.[0];
      if (gyulekezetRow) {
        const { id: _id, ...fields } = csakEgyszeruMezok(gyulekezetRow);
        await t.gyulekezet.update({ where: { id: gyulekezetId }, data: fields });
      }

      // fájlbeli azonosító -> meglévő azonosító (egyedi kulcs alapján megtalált sorok); a hivatkozások is erre íródnak át
      const atir = new Map<string, string>();

      // A cím több gyülekezet közös törzsadata: amit más is használ, azt nem írjuk át; a már meglévő azonos címet használjuk.
      for (const addr of snapshot.data.addresses ?? []) {
        const row = csakEgyszeruMezok(addr) as { id: string; telepules: string; utca: string; hazszam: string; emeletAjto?: string };
        const cim = { telepules: row.telepules, utca: row.utca, hazszam: row.hazszam, emeletAjto: row.emeletAjto ?? "" };
        const meglevo = await t.address.findUnique({ where: { id: row.id } });
        const azonos = await t.address.findUnique({ where: { telepules_utca_hazszam_emeletAjto: cim } });
        if (!meglevo) {
          if (azonos) atir.set(row.id, azonos.id);
          else await t.address.create({ data: row });
        } else if ((!azonos || azonos.id === row.id) && !(await t.household.count({ where: { addressId: row.id, gyulekezetId: { not: gyulekezetId } } }))) {
          await t.address.update({ where: { id: row.id }, data: row });
        }
      }

      const fajlIds = new Map<string, Set<string>>();

      for (const table of tablak) {
        const ids = new Set<string>();
        fajlIds.set(table.key, ids);
        const sorok = snapshot.data[table.key].map((eredeti) => {
          const r = Object.fromEntries(
            Object.entries(csakEgyszeruMezok(eredeti)).map(([k, v]) => [k, k.endsWith("Id") && typeof v === "string" ? atir.get(v) ?? v : v])
          ) as Record<string, unknown> & { id: string };
          if (typeof r.id !== "string") throw new Error(HIBAS_FAJL);
          const scope = table.scopeWhere(gyulekezetId);
          for (const oszlop of ["gyulekezetId", "gyulekezetIdEkkor"]) {
            if (oszlop in scope && r[oszlop] !== gyulekezetId) throw new Error(HIBAS_FAJL);
          }
          return r;
        });

        const { letezo, idegen } = await letezoEsIdegen(t, table, gyulekezetId, sorok.map((r) => r.id));
        const idegenSzulok = new Map<string, Set<string>>();
        for (const [kulcs, mezo] of table.hivatkozik ?? []) {
          const hivatkozott = Array.from(new Set(sorok.map((r) => r[mezo]).filter((v): v is string => typeof v === "string")));
          idegenSzulok.set(mezo, (await letezoEsIdegen(t, TABLES.find((x) => x.key === kulcs)!, gyulekezetId, hivatkozott)).idegen);
        }

        for (const r of sorok) {
          if (idegen.has(r.id) || (table.hivatkozik ?? []).some(([, mezo]) => idegenSzulok.get(mezo)!.has(r[mezo] as string))) {
            ids.add(r.id);
            kihagyott++;
            continue;
          }
          // egyedi kulcs: számozott iratnál az ütközés hiba; másnál csak akkor írjuk a meglévő sort, ha a fájlbeli már nincs meg
          if (table.egyedi && (table.szamozott || !letezo.has(r.id))) {
            const kulcs = Object.fromEntries(table.egyedi.map((m) => [m, r[m]]));
            if (Object.values(kulcs).includes(undefined)) throw new Error(HIBAS_FAJL);
            const masik: { id: string } | null = await t[table.delegate].findFirst({
              where: { ...kulcs, id: { not: r.id }, ...(table.softDelete ? TORLOTTEKKEL : {}) },
              select: { id: true },
            });
            if (masik) {
              if (table.szamozott) {
                throw new Error(
                  `A visszaállítás megszakadt, semmi nem változott: a mentés egyik sorszáma (${table.egyedi.slice(1).map((m) => String(r[m])).join(" / ")}, ${table.key}) időközben egy másik tételé lett. A teljes adatbázis-mentésből lehet visszaállítani.`
                );
              }
              atir.set(r.id, masik.id);
              r.id = masik.id;
            }
          }
          ids.add(r.id);
          await t[table.delegate].upsert({ where: { id: r.id }, create: r, update: table.megtartMeglevo ? {} : r });
        }
      }

      // A személyek, akik most itt vannak, de a fájlban nem: aki a mentéskor már megvolt, vagy azóta költözött ide, azt
      // nem a mentés óta vettük fel - érintetlen marad. A többi (a mentés után felvett) papírkosárba kerül.
      const erkezett = new Set<string>();
      const ujSzemely = new Set<string>();
      const fajlSzemelyek = fajlIds.get("persons");
      if (fajlSzemelyek) {
        const most: { id: string; createdAt: Date }[] = await t.person.findMany({
          where: { gyulekezetId, elkoltozott: undefined, ...TORLOTTEKKEL },
          select: { id: true, createdAt: true },
        });
        const atjott: { personId: string }[] = await t.movingRequest.findMany({
          where: { celGyulekezetId: gyulekezetId, status: "ELFOGADVA", elbiralva: { gt: mentesIdeje } },
          select: { personId: true },
        });
        const atjottIds = new Set(atjott.map((m) => m.personId));
        for (const sz of most) {
          if (fajlSzemelyek.has(sz.id)) continue;
          (sz.createdAt <= mentesIdeje || atjottIds.has(sz.id) ? erkezett : ujSzemely).add(sz.id);
        }
      }

      for (const table of [...tablak].reverse()) {
        if (table.ujSor === "marad") continue;
        const currentRows: Record<string, unknown>[] = await t[table.delegate].findMany({
          where: table.scopeWhere(gyulekezetId),
          select: {
            id: true,
            ...(table.softDelete ? { deletedAt: true } : {}),
            ...(table.ujSor === "sztorno" ? { sztorno: true } : {}),
            ...(table.szulo ? { [table.szulo.mezo]: true } : {}),
            ...Object.fromEntries((table.szemely ?? []).map((m) => [m, true])),
          },
        });
        const snapshotIds = fajlIds.get(table.key)!;
        for (const sor of currentRows) {
          const id = sor.id as string;
          if (snapshotIds.has(id)) continue;
          // a mentés óta felvett szülő (sztornó / papírkosár) a soraival együtt marad meg
          if (table.szulo && !fajlIds.get(table.szulo.key)?.has(sor[table.szulo.mezo] as string)) continue;
          if (table.key === "persons" && erkezett.has(id)) {
            megtartottSzemelyek++;
            continue;
          }
          const szemelyek = (table.szemely ?? []).map((m) => sor[m] as string);
          if (szemelyek.some((p) => erkezett.has(p))) continue;
          // végleges törlés helyett a (visszaállítható) új személlyel együtt marad a saját adata
          if (!table.softDelete && szemelyek.some((p) => ujSzemely.has(p))) continue;
          // a háztartás törlése a tagságokat is vinné: ha maradt benne tag, megtartjuk
          if (table.key === "households" && (await t.householdMember.count({ where: { householdId: id } }))) continue;
          if (table.ujSor === "sztorno") {
            if (!sor.sztorno) await t[table.delegate].update({ where: { id }, data: { sztorno: true, sztornoOk: SZTORNO_OK } });
          } else if (table.softDelete) {
            if (!sor.deletedAt) await t[table.delegate].update({ where: { id }, data: { deletedAt: new Date() } });
          } else {
            await t[table.delegate].delete({ where: { id } });
          }
        }
      }
    },
    // soronként több lekérdezés (audit napló is), több ezer könyvelési / raktári sornál az 1 perc kevés
    { timeout: 600_000, maxWait: 30_000 }
  );

  return { preRestoreBackup, kihagyott, megtartottSzemelyek };
}
