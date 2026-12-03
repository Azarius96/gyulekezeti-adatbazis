import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";

/**
 * A rendszer üzemeltetője (a legrégebbi aktív rendszergazda) - az oldalsáv alján, halványan jelenik meg,
 * a verziószám mellett, hogy a felhasználók tudják, kihez fordulhatnak.
 */
export async function rendszerRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/api/rendszer-info", async () => {
    const szerep = await prisma.userRole.findFirst({
      where: { szerepKor: "ADMIN", user: { active: true, deletedAt: null } },
      orderBy: { createdAt: "asc" },
      select: { user: { select: { nev: true } } },
    });
    return { uzemelteto: szerep?.user.nev ?? null };
  });
}
