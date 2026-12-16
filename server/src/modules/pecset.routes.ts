import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma, auditEsemeny } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { isAdmin, type AuthUser } from "../auth/scope.js";
import { logoEllenoriz } from "../lib/logoCheck.js";

/**
 * Pecsét és aláírás a hivatalos iratokra. Szándékosan szűk hozzáférés: a pecsétet csak az adott gyülekezet lelkésze
 * kéri le (mások - esperes, püspök, delegált - nem nyomtathatnak vele), az aláírást pedig mindenki csak a sajátját.
 * A képek nem statikus fájlok, és a naplóba sem kerülnek be.
 */
const lelkeszeE = (user: AuthUser, gyulekezetId: string) => user.roles.some((r) => r.szerepKor === "LELKESZ" && r.gyulekezetId === gyulekezetId);

const kepSema = z.object({ adat: z.string() }).strict();
const FELTOLTES = { bodyLimit: 128 * 1024, config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };
const TORLES = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

export async function pecsetRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/api/gyulekezetek/:id/pecset", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!lelkeszeE(req.currentUser!, id)) return reply.code(403).send({ error: "Nincs jogosultság" });
    const pecset = await prisma.gyulekezetPecset.findUnique({ where: { gyulekezetId: id } });
    return { adat: pecset?.adat ?? null };
  });

  app.put("/api/gyulekezetek/:id/pecset", FELTOLTES, async (req, reply) => {
    const { id } = req.params as { id: string };
    const user = req.currentUser!;
    if (!isAdmin(user) && !lelkeszeE(user, id)) return reply.code(403).send({ error: "Nincs jogosultság" });
    const parsed = kepSema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    if (!(await prisma.gyulekezet.findUnique({ where: { id }, select: { id: true } }))) return reply.code(404).send({ error: "Nem található" });
    const ell = logoEllenoriz(parsed.data.adat);
    if (!ell.ok) return reply.code(400).send({ error: ell.hiba });
    await prisma.gyulekezetPecset.upsert({ where: { gyulekezetId: id }, create: { gyulekezetId: id, adat: parsed.data.adat }, update: { adat: parsed.data.adat } });
    await auditEsemeny("UPDATE", "GyulekezetPecset", id, null, { gyulekezetId: id, bajt: ell.bajt });
    return { ok: true };
  });

  app.delete("/api/gyulekezetek/:id/pecset", TORLES, async (req, reply) => {
    const { id } = req.params as { id: string };
    const user = req.currentUser!;
    if (!isAdmin(user) && !lelkeszeE(user, id)) return reply.code(403).send({ error: "Nincs jogosultság" });
    const { count } = await prisma.gyulekezetPecset.deleteMany({ where: { gyulekezetId: id } });
    if (count) await auditEsemeny("DELETE", "GyulekezetPecset", id, { gyulekezetId: id }, null);
    return { ok: true };
  });

  app.get("/api/me/alairas", async (req) => {
    const alairas = await prisma.felhasznaloAlairas.findUnique({ where: { userId: req.currentUser!.id } });
    return { adat: alairas?.adat ?? null };
  });

  app.put("/api/me/alairas", FELTOLTES, async (req, reply) => {
    const userId = req.currentUser!.id;
    const parsed = kepSema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const ell = logoEllenoriz(parsed.data.adat);
    if (!ell.ok) return reply.code(400).send({ error: ell.hiba });
    await prisma.felhasznaloAlairas.upsert({ where: { userId }, create: { userId, adat: parsed.data.adat }, update: { adat: parsed.data.adat } });
    return { ok: true };
  });

  app.delete("/api/me/alairas", TORLES, async (req) => {
    await prisma.felhasznaloAlairas.deleteMany({ where: { userId: req.currentUser!.id } });
    return { ok: true };
  });
}
