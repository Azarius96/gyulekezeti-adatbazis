import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { canAccessGyulekezet, getAccessibleGyulekezetIds, canEditGyulekezet, isAdmin } from "../auth/scope.js";
import { requireAuth } from "../auth/plugin.js";
import { applyWidowhoodCascade, endPositionsOnDeath } from "./family.js";
import { szovegesSema, szovegesMezok } from "../lib/anyakonyvMezok.js";
import { befizetesModosit, befizetesRogzit, befizetesTetel, befizetesTorol, nyugtaSzamok, nyugtaTranzakcio } from "./nyugtaKonyveles.js";
import { munkamenetVagyUj, nyugtaMezok } from "./nyugta.routes.js";

/**
 * TEMETŐ MODUL
 * ============
 * A Temetői szabályzat (489/2006 sz. törvény 28. cikk, 102/2014 sz. törvény) szerinti
 * hierarchiát követi: egy egyházközség egy vagy több temetőt tarthat fenn, azon belül
 * parcellákra (sorokra), azon belül sírhelyekre osztva. Egy sírhelyen több temetés is
 * történhet (sírbontás/újrafelhasználás, ld. szabályzat 6.§ b., 21.§).
 *
 * Parcellákra nem osztott temetőben is lehetnek számozott sírhelyek: ezek egy üres jelzésű
 * ("") parcellába kerülnek, amit a felület nem mutat parcellaként.
 *
 * Kis gyülekezeteknek nem kötelező előre felépíteniük a teljes parcella/sírhely fát:
 * a temetés rögzítésekor a parcella és a sírhely "menet közben" (find-or-create) is
 * létrehozható, pusztán a jelzésük megadásával.
 */

async function assertCanEditCemetery(user: Parameters<typeof canEditGyulekezet>[0], cemeteryId: string): Promise<string | null> {
  const cemetery = await prisma.cemetery.findUnique({ where: { id: cemeteryId }, select: { gyulekezetId: true } });
  if (!cemetery) return null;
  if (!isAdmin(user) && !canEditGyulekezet(user, cemetery.gyulekezetId)) return null;
  return cemetery.gyulekezetId;
}

async function assertCanEditSirhely(user: Parameters<typeof canEditGyulekezet>[0], sirhelyId: string): Promise<string | null> {
  const sirhely = await prisma.sirhely.findUnique({
    where: { id: sirhelyId },
    select: { parcella: { select: { cemetery: { select: { gyulekezetId: true } } } } },
  });
  if (!sirhely) return null;
  const gyulekezetId = sirhely.parcella.cemetery.gyulekezetId;
  if (!isAdmin(user) && !canEditGyulekezet(user, gyulekezetId)) return null;
  return gyulekezetId;
}

/** A megváltóként megadott személy csak olyan gyülekezet tagja lehet, amelyet a felhasználó láthat (a neve megjelenik a temetőnél). */
async function lathatoSzemely(user: Parameters<typeof canAccessGyulekezet>[0], personId: string): Promise<boolean> {
  const p = await prisma.person.findUnique({ where: { id: personId }, select: { gyulekezetId: true } });
  return !!p && (await canAccessGyulekezet(user, p.gyulekezetId));
}

/** Fel van-e osztva a temető (megnevezett) parcellákra. */
async function vanParcellaja(cemeteryId: string): Promise<boolean> {
  return (await prisma.parcella.count({ where: { cemeteryId, jelzes: { not: "" }, deletedAt: null } })) > 0;
}

/** A parcellákra nem osztott temető sírhelyeit összefogó, üres jelzésű parcella (szükség esetén létrejön). */
function parcellaNelkuli(cemeteryId: string) {
  return prisma.parcella.upsert({
    where: { cemeteryId_jelzes: { cemeteryId, jelzes: "" } },
    create: { cemeteryId, jelzes: "" },
    update: { deletedAt: null },
  });
}

/** Egy gyülekezet adott évben érvényes sírhelyár-generációja (a legfrissebb, ami még nem későbbi az évnél). */
async function getGravePriceForYear(gyulekezetId: string, year: number) {
  const all = await prisma.gravePriceConfig.findMany({
    where: { gyulekezetId, ervenyesEttolEv: { lte: year } },
    orderBy: { ervenyesEttolEv: "desc" },
  });
  return all[0] ?? null;
}

// A halottak anyakönyvének (papír) további mezői - mind nem kötelező. A szülők neve nem itt tárolódik (ld. szarmazas.ts).
const HALOTTI_MEZOK = [
  "sorszam", "lapszam", "halalOka", "lakhely",
  "hazastarsNeve", "hazastarsFoglalkozasa", "szuloHazastarsNeve", "lelkeszNeve", "csaladkonyviSzam", "jegyzet",
] as const;
const halottiSzovegesSema = szovegesSema(HALOTTI_MEZOK);
const halottiMezok = (src: Record<string, unknown>) => szovegesMezok(src, HALOTTI_MEZOK);

/** A temető-nézethez: az elhunyt neve és születési/halálozási éve. Az átvett adatoknál gyakran csak az
 * évszám ismert, az a személy megjegyzésében áll ("Született: 1928", "Elhunyt: 2005"). */
const TEMETOI_SZEMELY = { id: true, vezeteknev: true, leanykoriNev: true, keresztnev: true, szuletesiDatum: true, elhunytDatuma: true, megjegyzes: true } as const;

function temetesEvekkel<
  T extends {
    datuma: Date | null;
    person: { id: string; vezeteknev: string; leanykoriNev: string | null; keresztnev: string; szuletesiDatum: Date | null; elhunytDatuma: Date | null; megjegyzes: string | null };
  },
>(burial: T) {
  const { szuletesiDatum, elhunytDatuma, megjegyzes, ...person } = burial.person;
  const evSzoveg = (cimke: string) => {
    const talalat = megjegyzes?.match(new RegExp(`${cimke}: (\\d{4})`));
    return talalat ? Number(talalat[1]) : null;
  };
  return {
    ...burial,
    person: {
      ...person,
      szulEv: szuletesiDatum?.getUTCFullYear() ?? evSzoveg("Született"),
      halEv: (elhunytDatuma ?? burial.datuma)?.getUTCFullYear() ?? evSzoveg("Elhunyt"),
    },
  };
}

export async function cemeteryRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  // A gyülekezet(ek) temetői, teljes parcella/sírhely/temetés/megváltás fával.
  app.get("/api/temeto", async (req, reply) => {
    const user = req.currentUser!;
    const query = (req.query as { gyulekezetId?: string }) ?? {};
    const accessible = await getAccessibleGyulekezetIds(user);

    if (query.gyulekezetId) {
      if (accessible !== "ALL" && !accessible.includes(query.gyulekezetId)) {
        return reply.code(403).send({ error: "Nincs jogosultság" });
      }
    } else if (accessible !== "ALL" && accessible.length === 0) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const where = query.gyulekezetId ? { gyulekezetId: query.gyulekezetId } : accessible === "ALL" ? {} : { gyulekezetId: { in: accessible } };

    // FONTOS: a Prisma Client Extension (lib/prisma.ts) puha törlés elleni automatikus szűrése
    // csak a legfelső szintű ".findMany()" hívásra vonatkozik - egy include-dal beágyazott
    // kapcsolatra (mint itt a parcellak/sirhelyek/burials/purchases) NEM terjed ki, ezért ezeket
    // itt explicit módon kell kizárni, különben egy visszaállított/törölt temetés vagy
    // megváltás is foglaltnak tűnne.
    const cemeteries = await prisma.cemetery.findMany({
      where,
      orderBy: { nev: "asc" },
      include: {
        // Parcellákra nem osztott temető: a közvetlenül a temetőhöz rögzített temetések
        burials: {
          where: { deletedAt: null, sirhelyId: null },
          orderBy: { datuma: "desc" },
          include: { person: { select: TEMETOI_SZEMELY } },
        },
        parcellak: {
          where: { deletedAt: null },
          orderBy: { jelzes: "asc" },
          include: {
            sirhelyek: {
              where: { deletedAt: null },
              orderBy: { jelzes: "asc" },
              include: {
                burials: {
                  where: { deletedAt: null },
                  orderBy: { datuma: "desc" },
                  include: { person: { select: TEMETOI_SZEMELY } },
                },
                purchases: {
                  where: { deletedAt: null },
                  orderBy: { lejarat: "desc" },
                  include: { megvaltoPerson: { select: { id: true, vezeteknev: true, leanykoriNev: true, keresztnev: true } } },
                },
              },
            },
          },
        },
      },
    });
    const szamok = await nyugtaSzamok("SIRHELY", cemeteries.flatMap((c) => c.parcellak.flatMap((p) => p.sirhelyek.flatMap((sh) => sh.purchases.map((v) => v.id)))));
    return cemeteries.map((c) => ({
      ...c,
      burials: c.burials.map(temetesEvekkel),
      parcellak: c.parcellak.map((p) => ({
        ...p,
        sirhelyek: p.sirhelyek.map((sh) => ({
          ...sh,
          burials: sh.burials.map(temetesEvekkel),
          purchases: sh.purchases.map((v) => ({ ...v, nyugta: szamok.get(v.id) ?? null })),
        })),
      })),
    }));
  });

  // Az adott évben érvényes sírhelymegváltási ár - a temetés/megváltás rögzítő
  // űrlap ezzel tölti ki előre az összeget (szerkeszthető marad).
  app.get("/api/temeto/grave-price", async (req, reply) => {
    const user = req.currentUser!;
    const schema = z.object({ gyulekezetId: z.string(), ev: z.coerce.number().int().min(1900).max(3000).optional() });
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const accessible = await getAccessibleGyulekezetIds(user);
    if (accessible !== "ALL" && !accessible.includes(parsed.data.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const year = parsed.data.ev ?? new Date().getFullYear();
    const config = await getGravePriceForYear(parsed.data.gyulekezetId, year);
    return {
      osszeg: config ? Number(config.osszeg) : null,
      ervenyessegEv: config?.ervenyessegEv ?? null,
    };
  });

  // ---------- Temető ----------

  app.post("/api/temeto/cemeteries", async (req, reply) => {
    const schema = z.object({
      gyulekezetId: z.string(),
      nev: z.string().min(1),
      cim: z.string().optional().nullable(),
      telekkonyvSzam: z.string().optional().nullable(),
      helyrajziSzam: z.string().optional().nullable(),
      teruletNm: z.number().int().positive().optional().nullable(),
      kulso: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, parsed.data.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const cemetery = await prisma.cemetery.create({ data: parsed.data });
    return cemetery;
  });

  app.put("/api/temeto/cemeteries/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const gyulekezetId = await assertCanEditCemetery(req.currentUser!, id);
    if (!gyulekezetId) return reply.code(403).send({ error: "Nincs jogosultság" });
    const schema = z.object({
      nev: z.string().min(1).optional(),
      cim: z.string().optional().nullable(),
      telekkonyvSzam: z.string().optional().nullable(),
      helyrajziSzam: z.string().optional().nullable(),
      teruletNm: z.number().int().positive().optional().nullable(),
      kulso: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const cemetery = await prisma.cemetery.update({ where: { id }, data: parsed.data });
    return cemetery;
  });

  app.delete("/api/temeto/cemeteries/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const gyulekezetId = await assertCanEditCemetery(req.currentUser!, id);
    if (!gyulekezetId) return reply.code(403).send({ error: "Nincs jogosultság" });
    await prisma.cemetery.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  });

  // ---------- Parcella ----------

  app.post("/api/temeto/parcellak", async (req, reply) => {
    const schema = z.object({ cemeteryId: z.string(), jelzes: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const gyulekezetId = await assertCanEditCemetery(req.currentUser!, parsed.data.cemeteryId);
    if (!gyulekezetId) return reply.code(403).send({ error: "Nincs jogosultság" });
    try {
      const parcella = await prisma.parcella.create({ data: parsed.data });
      return parcella;
    } catch {
      return reply.code(400).send({ error: "Már létezik ilyen jelzésű parcella ebben a temetőben" });
    }
  });

  app.put("/api/temeto/parcellak/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.parcella.findUnique({ where: { id }, select: { cemetery: { select: { gyulekezetId: true } } } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, existing.cemetery.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const schema = z.object({ jelzes: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    try {
      const parcella = await prisma.parcella.update({ where: { id }, data: parsed.data });
      return parcella;
    } catch {
      return reply.code(400).send({ error: "Már létezik ilyen jelzésű parcella ebben a temetőben" });
    }
  });

  app.delete("/api/temeto/parcellak/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.parcella.findUnique({ where: { id }, select: { cemetery: { select: { gyulekezetId: true } } } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, existing.cemetery.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    await prisma.parcella.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  });

  // ---------- Sírhely ----------

  app.post("/api/temeto/sirhelyek", async (req, reply) => {
    // Parcellázott temetőben a parcella, parcella nélküliben a temető adandó meg.
    const schema = z.object({ parcellaId: z.string().optional(), cemeteryId: z.string().optional(), jelzes: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.parcellaId && !parsed.data.cemeteryId)) return reply.code(400).send({ error: "Hibás adatok" });
    const user = req.currentUser!;

    let parcellaId = parsed.data.parcellaId;
    if (parcellaId) {
      const parcella = await prisma.parcella.findUnique({ where: { id: parcellaId }, select: { cemetery: { select: { gyulekezetId: true } } } });
      if (!parcella) return reply.code(404).send({ error: "Nem található" });
      if (!isAdmin(user) && !canEditGyulekezet(user, parcella.cemetery.gyulekezetId)) {
        return reply.code(403).send({ error: "Nincs jogosultság" });
      }
    } else {
      const cemeteryId = parsed.data.cemeteryId!;
      if (!(await assertCanEditCemetery(user, cemeteryId))) return reply.code(403).send({ error: "Nincs jogosultság" });
      if (await vanParcellaja(cemeteryId)) return reply.code(400).send({ error: "Ebben a temetőben a sírhelyhez a parcellát is meg kell adni" });
      parcellaId = (await parcellaNelkuli(cemeteryId)).id;
    }
    try {
      return await prisma.sirhely.create({ data: { parcellaId, jelzes: parsed.data.jelzes } });
    } catch {
      return reply.code(400).send({ error: "Már létezik ilyen jelzésű sírhely ebben a parcellában" });
    }
  });

  app.put("/api/temeto/sirhelyek/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const gyulekezetId = await assertCanEditSirhely(req.currentUser!, id);
    if (!gyulekezetId) return reply.code(403).send({ error: "Nincs jogosultság" });
    const schema = z.object({ jelzes: z.string().min(1).optional(), lezart: z.boolean().optional(), megjegyzes: z.string().max(1000).optional().nullable() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    try {
      const sirhely = await prisma.sirhely.update({ where: { id }, data: parsed.data });
      return sirhely;
    } catch {
      return reply.code(400).send({ error: "Már létezik ilyen jelzésű sírhely ebben a parcellában" });
    }
  });

  app.delete("/api/temeto/sirhelyek/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const gyulekezetId = await assertCanEditSirhely(req.currentUser!, id);
    if (!gyulekezetId) return reply.code(403).send({ error: "Nincs jogosultság" });
    await prisma.sirhely.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  });

  // ---------- Temetés ----------

  // Új temetés rögzítése. A parcella és a sírhely a jelzésük alapján automatikusan létrejön,
  // ha még nem léteznek - így egy kis gyülekezet a teljes fa előzetes felépítése nélkül,
  // egyetlen lépésben rögzítheti a temetést.
  app.post("/api/temeto/burials", async (req, reply) => {
    const schema = z.object({
      personId: z.string(),
      cemeteryId: z.string(),
      // Mindkettő üres: a temetés közvetlenül a temetőhöz kerül (parcellákra nem osztott temető).
      parcellaJelzes: z.string().optional().nullable(),
      sirhelyJelzes: z.string().optional().nullable(),
      datuma: z.string(),
      elhunytDatuma: z.string(),
      halottiAnyakonyviSzam: z.string().optional().nullable(),
    }).merge(halottiSzovegesSema);
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const parcellaJelzes = parsed.data.parcellaJelzes?.trim() || null;
    const sirhelyJelzes = parsed.data.sirhelyJelzes?.trim() || null;
    if (parcellaJelzes && !sirhelyJelzes) {
      return reply.code(400).send({ error: "A parcellához a sírhelyet is meg kell adni" });
    }

    const cemetery = await prisma.cemetery.findUnique({ where: { id: parsed.data.cemeteryId } });
    if (!cemetery) return reply.code(404).send({ error: "Nem található temető" });

    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, cemetery.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const person = await prisma.person.findUnique({ where: { id: parsed.data.personId } });
    if (!person) return reply.code(404).send({ error: "Nem található személy" });
    if (person.gyulekezetId !== cemetery.gyulekezetId) {
      return reply.code(400).send({ error: "A személy nem ehhez a gyülekezethez tartozik" });
    }

    const existingBurial = await prisma.burial.findUnique({ where: { personId: person.id } });
    if (existingBurial) return reply.code(400).send({ error: "Ennek a személynek már van rögzített temetése" });

    if (sirhelyJelzes && !parcellaJelzes && (await vanParcellaja(cemetery.id))) {
      return reply.code(400).send({ error: "Ebben a temetőben a sírhelyhez a parcellát is meg kell adni" });
    }

    let sirhelyId: string | null = null;
    if (sirhelyJelzes) {
      const parcella = parcellaJelzes
        ? await prisma.parcella.upsert({
            where: { cemeteryId_jelzes: { cemeteryId: cemetery.id, jelzes: parcellaJelzes } },
            create: { cemeteryId: cemetery.id, jelzes: parcellaJelzes },
            update: {},
          })
        : await parcellaNelkuli(cemetery.id);
      const sirhely = await prisma.sirhely.upsert({
        where: { parcellaId_jelzes: { parcellaId: parcella.id, jelzes: sirhelyJelzes } },
        create: { parcellaId: parcella.id, jelzes: sirhelyJelzes },
        update: {},
      });
      sirhelyId = sirhely.id;
    }

    const datuma = new Date(parsed.data.datuma);
    const elhunytDatuma = new Date(parsed.data.elhunytDatuma);
    const burialAdat = {
      sirhelyId,
      cemeteryId: sirhelyId ? null : parsed.data.cemeteryId,
      datuma,
      halottiAnyakonyviSzam: parsed.data.halottiAnyakonyviSzam || null,
      ...halottiMezok(parsed.data),
    };
    // Ha a személy temetését korábban törölték (pl. tévedésből lett elhunytként jelölve, majd visszaállították), a személyhez
    // tartozó egyetlen temetési sor újra életre kel - új sort a személyenkénti egyediség miatt nem lehet felvenni.
    const torolt = await prisma.burial.findFirst({ where: { personId: person.id, deletedAt: { not: null } } });
    const burial = torolt
      ? await prisma.burial.update({ where: { id: torolt.id }, data: { ...burialAdat, deletedAt: null } })
      : await prisma.burial.create({ data: { personId: person.id, ...burialAdat } });

    // A halál dátuma (elhunytDatuma) és a temetés dátuma (Burial.datuma) külön adat - a temetés
    // jellemzően napokkal a halál után történik. Ha a személy még nincs elhunytként jelölve,
    // itt jelöljük meg (a widowhood-kaszkád csak ekkor fut le, hogy ne induljon el ismét, ha a
    // temetés utólag, egy már korábban elhunytként rögzített személyhez kerül felvételre).
    if (!person.elhunyt) {
      await prisma.person.update({ where: { id: person.id }, data: { elhunyt: true, elhunytDatuma } });
      await applyWidowhoodCascade(person.id, elhunytDatuma);
    } else if (person.elhunytDatuma?.getTime() !== elhunytDatuma.getTime()) {
      await prisma.person.update({ where: { id: person.id }, data: { elhunytDatuma } });
    }

    // Aki a temetőben nyugszik, ahhoz nem tartozhat tisztség - a még nyitottak lezárulnak.
    await endPositionsOnDeath(person.id, elhunytDatuma);

    return burial;
  });

  app.put("/api/temeto/burials/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.burial.findUnique({ where: { id }, select: { sirhely: { select: { parcella: { select: { cemetery: { select: { gyulekezetId: true } } } } } }, cemetery: { select: { gyulekezetId: true } } } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, (existing.sirhely?.parcella.cemetery.gyulekezetId ?? existing.cemetery?.gyulekezetId)!)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const schema = z.object({
      datuma: z.string().optional(),
      sirhelyId: z.string().optional(),
      halottiAnyakonyviSzam: z.string().optional().nullable(),
    }).merge(halottiSzovegesSema);
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    // a temetés csak a saját gyülekezet sírhelyére kerülhet át
    if (parsed.data.sirhelyId !== undefined) {
      const cel = await prisma.sirhely.findUnique({ where: { id: parsed.data.sirhelyId }, select: { parcella: { select: { cemetery: { select: { gyulekezetId: true } } } } } });
      const sajat = existing.sirhely?.parcella.cemetery.gyulekezetId ?? existing.cemetery?.gyulekezetId;
      if (!cel || cel.parcella.cemetery.gyulekezetId !== sajat) return reply.code(400).send({ error: "A sírhely nem ennek a gyülekezetnek a temetőjében van" });
    }
    const burial = await prisma.burial.update({
      where: { id },
      data: {
        ...(parsed.data.datuma !== undefined ? { datuma: new Date(parsed.data.datuma) } : {}),
        ...(parsed.data.sirhelyId !== undefined ? { sirhelyId: parsed.data.sirhelyId } : {}),
        ...(parsed.data.halottiAnyakonyviSzam !== undefined ? { halottiAnyakonyviSzam: parsed.data.halottiAnyakonyviSzam || null } : {}),
        ...halottiMezok(parsed.data),
      },
    });
    return burial;
  });

  app.delete("/api/temeto/burials/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.burial.findUnique({ where: { id }, select: { sirhely: { select: { parcella: { select: { cemetery: { select: { gyulekezetId: true } } } } } }, cemetery: { select: { gyulekezetId: true } } } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, (existing.sirhely?.parcella.cemetery.gyulekezetId ?? existing.cemetery?.gyulekezetId)!)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    await prisma.burial.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  });

  // ---------- Sírhelymegváltás ----------

  app.post("/api/temeto/grave-purchases", async (req, reply) => {
    const schema = z.object({
      sirhelyId: z.string(),
      megvaltoNeve: z.string().min(1),
      megvaltoPersonId: z.string().optional().nullable(),
      datuma: z.string(),
      osszeg: z.number().nonnegative().optional(),
      ...nyugtaMezok,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const gyulekezetId = await assertCanEditSirhely(req.currentUser!, parsed.data.sirhelyId);
    if (!gyulekezetId) return reply.code(403).send({ error: "Nincs jogosultság" });
    if (parsed.data.megvaltoPersonId && !(await lathatoSzemely(req.currentUser!, parsed.data.megvaltoPersonId))) {
      return reply.code(400).send({ error: "A kiválasztott személy nem található" });
    }

    const datuma = new Date(parsed.data.datuma);
    const priceConfig = await getGravePriceForYear(gyulekezetId, datuma.getFullYear());
    if (!priceConfig && parsed.data.osszeg === undefined) {
      return reply.code(400).send({ error: "Nincs beállítva sírhelyár erre az évre - adja meg az összeget kézzel" });
    }
    const osszeg = parsed.data.osszeg ?? Number(priceConfig!.osszeg);
    const ervenyessegEv = priceConfig?.ervenyessegEv ?? 25;
    const lejarat = new Date(datuma);
    lejarat.setFullYear(lejarat.getFullYear() + ervenyessegEv);

    return nyugtaTranzakcio(gyulekezetId, async (tx) => {
      const purchase = await tx.gravePurchase.create({
        data: {
          sirhelyId: parsed.data.sirhelyId,
          megvaltoNeve: parsed.data.megvaltoNeve,
          megvaltoPersonId: parsed.data.megvaltoPersonId ?? null,
          datuma,
          osszeg,
          lejarat,
        },
      });
      const r = await befizetesRogzit(tx, {
        gyulekezetId, tipus: "SIRHELY", hivatkozasId: purchase.id, osszeg, datum: datuma,
        nev: parsed.data.megvaltoNeve, munkamenet: munkamenetVagyUj(parsed.data.munkamenet),
        nyugtaszam: parsed.data.nyugtaszam, szamlaId: parsed.data.szamlaId, konyvelendo: parsed.data.konyvelendo,
      });
      return { ...purchase, hivatkozas: { tipus: "SIRHELY", id: purchase.id }, gyulekezetId, szamozas: r.szamozas, nyugta: r.nyugta, ellenorzes: r.ellenorzes };
    });
  });

  app.put("/api/temeto/grave-purchases/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.gravePurchase.findUnique({ where: { id }, select: { megvaltoPersonId: true, sirhely: { select: { parcella: { select: { cemetery: { select: { gyulekezetId: true } } } } } } } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, existing.sirhely.parcella.cemetery.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const schema = z.object({
      megvaltoNeve: z.string().min(1).optional(),
      megvaltoPersonId: z.string().optional().nullable(),
      datuma: z.string().optional(),
      osszeg: z.number().nonnegative().optional(),
      lejarat: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    // a már rögzített megváltó változatlanul maradhat; új személy csak látható gyülekezetből választható
    const megvalto = parsed.data.megvaltoPersonId;
    if (megvalto && megvalto !== existing.megvaltoPersonId && !(await lathatoSzemely(user, megvalto))) {
      return reply.code(400).send({ error: "A kiválasztott személy nem található" });
    }
    const konyvelt = await befizetesTetel("SIRHELY", id);
    if (konyvelt && !canEditGyulekezet(user, konyvelt.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    const purchase = await nyugtaTranzakcio(konyvelt?.gyulekezetId ?? existing.sirhely.parcella.cemetery.gyulekezetId, async (tx) => {
      const uj = await tx.gravePurchase.update({
      where: { id },
      data: {
        ...(parsed.data.megvaltoNeve !== undefined ? { megvaltoNeve: parsed.data.megvaltoNeve } : {}),
        ...(parsed.data.megvaltoPersonId !== undefined ? { megvaltoPersonId: parsed.data.megvaltoPersonId } : {}),
        ...(parsed.data.datuma !== undefined ? { datuma: new Date(parsed.data.datuma) } : {}),
        ...(parsed.data.osszeg !== undefined ? { osszeg: parsed.data.osszeg } : {}),
        ...(parsed.data.lejarat !== undefined ? { lejarat: new Date(parsed.data.lejarat) } : {}),
      },
      });
      await befizetesModosit(tx, "SIRHELY", id, {
        osszeg: parsed.data.osszeg,
        datum: parsed.data.datuma !== undefined ? uj.datuma ?? undefined : undefined,
        nev: parsed.data.megvaltoNeve,
      });
      return uj;
    });
    return purchase;
  });

  app.delete("/api/temeto/grave-purchases/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.gravePurchase.findUnique({ where: { id }, select: { sirhely: { select: { parcella: { select: { cemetery: { select: { gyulekezetId: true } } } } } } } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, existing.sirhely.parcella.cemetery.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const konyvelt = await befizetesTetel("SIRHELY", id);
    if (konyvelt && !canEditGyulekezet(user, konyvelt.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    await nyugtaTranzakcio(konyvelt?.gyulekezetId ?? existing.sirhely.parcella.cemetery.gyulekezetId, async (tx) => {
      await tx.gravePurchase.update({ where: { id }, data: { deletedAt: new Date() } });
      await befizetesTorol(tx, "SIRHELY", id);
    });
    return { ok: true };
  });
}
