import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { getAccessibleGyulekezetIds, canEditGyulekezet } from "../auth/scope.js";
import { getEvTeendoi, getSurgosTeendok, vanAlkalom } from "./teendok.js";
import { EVZARAS_CSOPORTOK, EVZARAS_KATALOGUS, evzarasKulcs, evzarasLista } from "./evzaras.js";
import { evzarasAdatok } from "./evzarasAdatok.js";
import { gyulHozzaferes, nulSzuro } from "../lib/gyulHozzaferes.js";

export async function teendokRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  nulSzuro(app);

  // ---------- évzárási teendőlista ----------
  const evzarasEv = z.coerce.number().int().min(2026).max(2100);

  app.get("/api/teendok/evzaras", async (req, reply) => {
    const q = z.object({ gyulekezetId: z.string().min(1), ev: evzarasEv }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = q.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const [adatok, sorok] = await Promise.all([
      evzarasAdatok(gyulekezetId, ev),
      prisma.teendoTeljesites.findMany({ where: { gyulekezetId, ev, teendoId: { in: EVZARAS_KATALOGUS.map(evzarasKulcs) } }, select: { teendoId: true } }),
    ]);
    return {
      ev,
      szerkeszthet: canEditGyulekezet(req.currentUser!, gyulekezetId),
      csoportok: EVZARAS_CSOPORTOK,
      tetelek: evzarasLista(ev, adatok, new Set(sorok.map((s) => s.teendoId))),
    };
  });

  app.post("/api/teendok/evzaras", async (req, reply) => {
    const d = z.object({ gyulekezetId: z.string().min(1), ev: evzarasEv, id: z.string().max(60), kesz: z.boolean() }).safeParse(req.body);
    if (!d.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev, id, kesz } = d.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, true))) return;
    // a nyomtatási tételek a nyomtatási naplóban tárolódnak, nem itt
    const def = EVZARAS_KATALOGUS.find((t) => t.id === id && !t.nyomtatas);
    if (!def) return reply.code(400).send({ error: "Nincs ilyen teendő" });
    const kulcs = { gyulekezetId, teendoId: evzarasKulcs(def), ev };
    if (kesz) await prisma.teendoTeljesites.upsert({ where: { gyulekezetId_teendoId_ev: kulcs }, create: kulcs, update: { teljesitve: new Date() } });
    else await prisma.teendoTeljesites.deleteMany({ where: kulcs });
    return { ok: true };
  });

  async function accessibleGyulekezetek(req: any, requestedId: string | undefined) {
    const accessible = await getAccessibleGyulekezetIds(req.currentUser!);
    const where = requestedId
      ? { id: requestedId }
      : accessible === "ALL"
        ? {}
        : { id: { in: accessible } };
    if (requestedId && accessible !== "ALL" && !accessible.includes(requestedId)) return null;
    return prisma.gyulekezet.findMany({ where, select: { id: true, nev: true } });
  }

  // Egy adott (vagy az összes elérhető) gyülekezet egy évének minden teendője az állapotával.
  app.get("/api/teendok", async (req, reply) => {
    const query = z.object({ gyulekezetId: z.string().optional(), ev: z.coerce.number().int().min(2026).max(2100).optional() }).safeParse(req.query);
    if (!query.success) return reply.code(400).send({ error: "Hibás adatok" });
    const gyulekezetek = await accessibleGyulekezetek(req, query.data.gyulekezetId);
    if (gyulekezetek === null) return reply.code(403).send({ error: "Nincs jogosultság" });

    const ev = query.data.ev ?? new Date().getFullYear();
    return Promise.all(
      gyulekezetek.map(async (g) => ({ gyulekezetId: g.id, gyulekezetNev: g.nev, teendok: await getEvTeendoi(g.id, ev) }))
    );
  });

  // A harang alatt megjelenő, sürgető (lejárt vagy hamarosan esedékes, még nem teljesített)
  // teendők, minden elérhető gyülekezetre összesítve.
  app.get("/api/teendok/urgent", async (req) => {
    const accessible = await getAccessibleGyulekezetIds(req.currentUser!);
    const gyulekezetek = await prisma.gyulekezet.findMany({
      where: accessible === "ALL" ? {} : { id: { in: accessible } },
      select: { id: true, nev: true },
    });
    const perGyulekezet = await Promise.all(
      gyulekezetek.map(async (g) => ({ gyulekezetId: g.id, gyulekezetNev: g.nev, teendok: await getSurgosTeendok(g.id) }))
    );
    return perGyulekezet.filter((g) => g.teendok.length > 0);
  });

  /** Az `ev` az elmaradt előző évi és az előre elvégzett jövő évi bejelöléséhez; alapból az idei. */
  const teljesitesSema = z.object({ gyulekezetId: z.string(), ev: z.coerce.number().int().optional() });

  type Ellenorzott = { hiba: { kod: number; error: string } } | { hiba: null; kulcs: { gyulekezetId: string; teendoId: string; ev: number } };
  const hiba = (kod: number, error: string): Ellenorzott => ({ hiba: { kod, error } });

  function ellenoriz(req: any, teendoId: string, adat: unknown): Ellenorzott {
    const parsed = teljesitesSema.safeParse(adat);
    if (!parsed.success) return hiba(400, "Hibás adatok");
    const { gyulekezetId } = parsed.data;
    if (!canEditGyulekezet(req.currentUser!, gyulekezetId)) return hiba(403, "Nincs jogosultság");
    const idei = new Date().getFullYear();
    const ev = parsed.data.ev ?? idei;
    if (ev > idei + 1 || !vanAlkalom(teendoId, ev)) return hiba(400, "Nincs ilyen teendő ebben az évben");
    return { hiba: null, kulcs: { gyulekezetId, teendoId, ev } };
  }

  app.post("/api/teendok/:teendoId/teljesit", async (req, reply) => {
    const e = ellenoriz(req, (req.params as { teendoId: string }).teendoId, req.body);
    if (e.hiba) return reply.code(e.hiba.kod).send({ error: e.hiba.error });
    await prisma.teendoTeljesites.upsert({
      where: { gyulekezetId_teendoId_ev: e.kulcs },
      create: e.kulcs,
      update: { teljesitve: new Date() },
    });
    return { ok: true };
  });

  app.delete("/api/teendok/:teendoId/teljesit", async (req, reply) => {
    const e = ellenoriz(req, (req.params as { teendoId: string }).teendoId, req.query);
    if (e.hiba) return reply.code(e.hiba.kod).send({ error: e.hiba.error });
    await prisma.teendoTeljesites.delete({ where: { gyulekezetId_teendoId_ev: e.kulcs } }).catch(() => {});
    return { ok: true };
  });
}
