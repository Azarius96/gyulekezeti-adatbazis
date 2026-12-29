import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { canEditGyulekezet } from "../auth/scope.js";
import { gyulHozzaferes, nulSzuro } from "../lib/gyulHozzaferes.js";

/**
 * NYOMTATÁSI NAPLÓ: mit nyomtattak már ki. Hogy mit kell nyomtatni, azt a felület rendje dönti el
 * (web/src/pages/konyveles/nyomtatasiRend.ts); itt csak a megjegyzett nyomtatások és a bevezetés óta felvitt tételek vannak.
 */

/** A nyomtatási rend bevezetésének napja: a korábban lezárult, régi tételek nem kérnek utólag nyomtatást. */
export const NYOMTATAS_BEVEZETVE = "2026-12-29";

const lekerdezes = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100) });
const kulcsMezok = { fajta: z.string().regex(/^[a-z]{1,30}$/), kulcs: z.string().min(1).max(200) };
const jelolesTorzs = z.object({
  gyulekezetId: z.string().min(1),
  jelek: z.array(z.object({ ...kulcsMezok, allapot: z.string().max(100).nullable() })).min(1).max(2000),
});
const visszavonasTorzs = z.object({ gyulekezetId: z.string().min(1), jelek: z.array(z.object(kulcsMezok)).min(1).max(2000) });

export async function nyomtatasRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  nulSzuro(app);

  /** A megjegyzett nyomtatások, és az `ev` meg az előző év bevezetés óta felvitt tételei. */
  app.get("/api/nyomtatas", async (req, reply) => {
    const q = lekerdezes.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "Hiányzó vagy hibás paraméter" });
    const { gyulekezetId, ev } = q.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const [jelek, uj] = await Promise.all([
      prisma.nyomtatasNaplo.findMany({ where: { gyulekezetId }, select: { fajta: true, kulcs: true, allapot: true } }),
      prisma.konyvelesiTetel.findMany({
        where: { gyulekezetId, ev: { in: [ev - 1, ev] }, createdAt: { gte: new Date(`${NYOMTATAS_BEVEZETVE}T00:00:00.000Z`) } },
        select: { id: true },
      }),
    ]);
    return { bevezetve: NYOMTATAS_BEVEZETVE, szerkeszthet: canEditGyulekezet(req.currentUser!, gyulekezetId), jelek, ujTetelek: uj.map((t) => t.id) };
  });

  /** Kinyomtatva (vagy elrejtve): ismételt hívásnál az állapot és az időpont frissül. */
  app.post("/api/nyomtatas", async (req, reply) => {
    const d = jelolesTorzs.safeParse(req.body);
    if (!d.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, jelek } = d.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, true))) return;
    const userId = req.currentUser!.id;
    const nyomtatva = new Date();
    await prisma.$transaction(
      jelek.map(({ fajta, kulcs, allapot }) =>
        prisma.nyomtatasNaplo.upsert({
          where: { gyulekezetId_fajta_kulcs: { gyulekezetId, fajta, kulcs } },
          create: { gyulekezetId, fajta, kulcs, allapot, nyomtatva, userId },
          update: { allapot, nyomtatva, userId },
        }),
      ),
    );
    return { ok: true };
  });

  /** A megjelölés visszavonása (pl. a nyomtatás elmaradt). */
  app.post("/api/nyomtatas/visszavon", async (req, reply) => {
    const d = visszavonasTorzs.safeParse(req.body);
    if (!d.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, jelek } = d.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, true))) return;
    await prisma.nyomtatasNaplo.deleteMany({ where: { gyulekezetId, OR: jelek.map(({ fajta, kulcs }) => ({ fajta, kulcs })) } });
    return { ok: true };
  });
}
