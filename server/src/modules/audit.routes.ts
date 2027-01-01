import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { prisma, prismaIncludingDeleted, TORLOTTEKKEL } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { getAccessibleGyulekezetIds } from "../auth/scope.js";
import { CSAK_BEVETEL, HATTER_NELKUL } from "./auditSzuro.js";
import { nyugtaSzamok } from "./nyugtaKonyveles.js";
import type { NyugtaTetelTipus } from "./nyugtaCalc.js";

/**
 * VÁLTOZÁS-TÖRTÉNET
 * ==================
 * Minden auditált modellen történt módosítást a Prisma-kiterjesztés (lib/prisma.ts) automatikusan
 * naplóz - ez a modul csak a naplóhoz való (jogosultsággal szűrt) hozzáférést adja: az admin
 * bármelyik gyülekezetre rá tud szűrni, egy lelkész csak a saját (elérhető) gyülekezeteinek
 * változásait látja, egy esperes pedig a sajátjai mellett az egyházmegyéje többi gyülekezetéét is
 * (összhangban azzal, hogy egyébként is csak megtekintheti, nem szerkesztheti azokat).
 */
export async function auditRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/api/audit-log", async (req, reply) => {
    const user = req.currentUser!;
    const query =
      (req.query as { gyulekezetId?: string; entity?: string; entityId?: string; personId?: string; action?: string; page?: string; limit?: string; nezet?: string }) ?? {};
    const accessible = await getAccessibleGyulekezetIds(user);

    if (query.gyulekezetId && accessible !== "ALL" && !accessible.includes(query.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const feltetelek: Prisma.Sql[] = [HATTER_NELKUL];
    if (query.gyulekezetId) {
      feltetelek.push(Prisma.sql`a."gyulekezetId" = ${String(query.gyulekezetId)}`);
    } else if (accessible !== "ALL") {
      feltetelek.push(Prisma.sql`a."gyulekezetId" = ANY(${accessible}::text[])`);
    }
    if (query.nezet === "bevetel") feltetelek.push(CSAK_BEVETEL);
    if (query.entity) feltetelek.push(Prisma.sql`a."entity" = ${String(query.entity)}`);
    if (query.entityId) feltetelek.push(Prisma.sql`a."entityId" = ${String(query.entityId)}`);
    // Egy személy teljes története: maga a személy rekordja és minden hozzá kapcsolódó rekord (befizetés, adomány, ajándék, keresztelés,
    // házasság, tisztség, temetés, költözés, háztartás-tagság stb.), amelynek pillanatfelvétele a személyre hivatkozik.
    if (query.personId) {
      const pid = String(query.personId);
      const hivatkozok = ["personId", "spouseAId", "spouseBId", "parentId", "childId", "megvaltoPersonId"];
      const agak = hivatkozok.map((k) => Prisma.sql`a."after" ->> ${k}::text = ${pid} OR a."before" ->> ${k}::text = ${pid}`);
      feltetelek.push(
        Prisma.sql`((a."entity" = 'Person' AND a."entityId" = ${pid}) OR (a."entity" = 'NyugtaTetel' AND a."after" ->> 'hivatkozasId' = ${pid}) OR ${Prisma.join(agak, " OR ")})`,
      );
    }
    if (query.action) feltetelek.push(Prisma.sql`a."action" = ${String(query.action)}`);
    const szuro = Prisma.join(feltetelek, " AND ");

    const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 50, 1), 200);
    const page = Math.max(Math.trunc(Number(query.page)) || 1, 1);

    const [lap, darab] = await Promise.all([
      prisma.$queryRaw<{ id: string }[]>`SELECT a."id" FROM "AuditLog" a WHERE ${szuro} ORDER BY a."createdAt" DESC, a."id" DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "AuditLog" a WHERE ${szuro}`,
    ]);
    const total = darab[0]?.n ?? 0;
    const rows = await prisma.auditLog.findMany({ where: { id: { in: lap.map((r) => r.id) } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });

    const gyulekezetIds = Array.from(new Set(rows.map((r) => r.gyulekezetId).filter((id): id is string => !!id)));
    const gyulekezetek = gyulekezetIds.length
      ? await prisma.gyulekezet.findMany({ where: { id: { in: gyulekezetIds } }, select: { id: true, nev: true } })
      : [];
    const nevMap = new Map(gyulekezetek.map((g) => [g.id, g.nev]));

    // Az érintett személy(ek) neve: a "Személy" bejegyzésnél maga a rekord, a kapcsolódó
    // rekordoknál (keresztelés, befizetés, tisztség, házasság stb.) a hivatkozott személy -
    // így a napló azt is megmondja, KIN történt a módosítás, nem csak azt, hogy mi.
    const snapshot = (r: (typeof rows)[number]) => ((r.after ?? r.before) ?? {}) as Record<string, unknown>;
    const personIdsOf = (r: (typeof rows)[number]): string[] => {
      const snap = snapshot(r);
      const ids: unknown[] =
        r.entity === "Person"
          ? [r.entityId]
          : r.entity === "NyugtaTetel"
            ? [snap.hivatkozasId]
            : [snap.personId, snap.spouseAId, snap.spouseBId, snap.parentId, snap.childId, snap.megvaltoPersonId];
      return ids.filter((x): x is string => typeof x === "string" && x.length > 0);
    };
    const allPersonIds = Array.from(new Set(rows.flatMap(personIdsOf)));
    const persons = allPersonIds.length
      ? await prismaIncludingDeleted.person.findMany({
          where: { id: { in: allPersonIds } },
          select: { id: true, vezeteknev: true, keresztnev: true },
        })
      : [];
    const personNev = new Map(persons.map((p) => [p.id, `${p.vezeteknev} ${p.keresztnev}`]));

    const householdIds = Array.from(
      new Set(rows.map((r) => (r.entity === "Household" ? r.entityId : (snapshot(r).householdId as string | undefined))).filter((x): x is string => !!x))
    );
    const households = householdIds.length
      ? await prismaIncludingDeleted.household.findMany({
          where: { id: { in: householdIds } },
          select: { id: true, address: { select: { telepules: true, utca: true, hazszam: true } } },
        })
      : [];
    const hhCim = new Map(households.map((h) => [h.id, `${h.address.telepules}, ${h.address.utca} ${h.address.hazszam}`]));

    const alkalomIds = Array.from(new Set(rows.map((r) => snapshot(r).occasionId).filter((x): x is string => typeof x === "string")));
    const alkalmak = alkalomIds.length
      ? await prismaIncludingDeleted.giftOccasion.findMany({ where: { id: { in: alkalomIds } }, select: { id: true, nev: true } })
      : [];
    const alkalomNev = new Map(alkalmak.map((a) => [a.id, a.nev]));

    // a befizetés nyugtaszáma (a mostani: a javított szám látszik)
    const TIPUS: Record<string, NyugtaTetelTipus> = { DuesPayment: "JARULEK", Donation: "ADOMANY", GiftRecipient: "AJANDEK", GravePurchase: "SIRHELY" };
    const szamok = new Map<string, string>();
    for (const [entity, tipus] of Object.entries(TIPUS)) {
      const idk = rows.flatMap((r) => (r.entity === entity && r.entityId ? [r.entityId] : []));
      if (!idk.length) continue;
      // a törölt befizetés soránál is látszik, melyik nyugtán volt
      const torolt = await prisma.nyugtaTetel.findMany({
        where: { tipus, hivatkozasId: { in: idk }, ...TORLOTTEKKEL },
        select: { hivatkozasId: true, nyugta: { select: { szam: true } } },
      });
      for (const t of torolt) if (t.nyugta?.szam) szamok.set(t.hivatkozasId, t.nyugta.szam);
      for (const [id, n] of await nyugtaSzamok(tipus, idk)) if (n.szam) szamok.set(id, n.szam);
    }
    const nyitoNyugtak = rows.flatMap((r) => (r.entity === "NyugtaTetel" && typeof snapshot(r).nyugtaId === "string" ? [snapshot(r).nyugtaId as string] : []));
    if (nyitoNyugtak.length) {
      const ny = await prisma.nyugta.findMany({ where: { id: { in: nyitoNyugtak } }, select: { id: true, szam: true } });
      for (const r of rows) {
        const szam = r.entity === "NyugtaTetel" ? ny.find((n) => n.id === snapshot(r).nyugtaId)?.szam : null;
        if (szam && r.entityId) szamok.set(r.entityId, szam);
      }
    }

    return {
      total,
      page,
      limit,
      items: rows.map((r) => ({
        targetPersons: Array.from(new Set(personIdsOf(r).map((id) => personNev.get(id)).filter((n): n is string => !!n))),
        targetPersonId: personIdsOf(r)[0] ?? null,
        targetAlkalom: alkalomNev.get((snapshot(r).occasionId as string | undefined) ?? "") ?? null,
        targetHousehold: hhCim.get((r.entity === "Household" ? r.entityId : (snapshot(r).householdId as string | undefined)) ?? "") ?? null,
        nyugtaszam: szamok.get(r.entityId ?? "") ?? null,
        id: r.id,
        userId: r.userId,
        userNev: r.userNev,
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        gyulekezetId: r.gyulekezetId,
        gyulekezetNev: r.gyulekezetId ? nevMap.get(r.gyulekezetId) ?? null : null,
        before: r.before,
        after: r.after,
        createdAt: r.createdAt,
      })),
    };
  });

  // A gyülekezet-választóban felkínálandó gyülekezetek (accessible szűréssel) - hogy a felület
  // ne az összes gyülekezetet listázza egy lelkésznek, akinek úgyis csak a sajátjához van joga.
  app.get("/api/audit-log/gyulekezetek", async (req) => {
    const user = req.currentUser!;
    const accessible = await getAccessibleGyulekezetIds(user);
    const where = accessible === "ALL" ? {} : { id: { in: accessible } };
    return prisma.gyulekezet.findMany({ where, select: { id: true, nev: true }, orderBy: { nev: "asc" } });
  });
}
