import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { canAccessGyulekezet, canEditGyulekezet } from "../auth/scope.js";

/** Jogosultság-ellenőrzés egy gyülekezethez (megtekintés vagy szerkesztés); hiba esetén a választ is elküldi, és false-t ad. */
export async function gyulHozzaferes(req: FastifyRequest, reply: FastifyReply, gyulekezetId: string, szerkeszt: boolean): Promise<boolean> {
  const user = req.currentUser!;
  if (!(await canAccessGyulekezet(user, gyulekezetId))) {
    reply.code(403).send({ error: "Nincs jogosultság" });
    return false;
  }
  if (szerkeszt && !canEditGyulekezet(user, gyulekezetId)) {
    reply.code(403).send({ error: "Ehhez a gyülekezethez nincs szerkesztési jogosultság" });
    return false;
  }
  return true;
}

export const isoNap = /^\d{4}-\d{2}-\d{2}$/;
export const napSzoveg = (d: Date) => d.toISOString().slice(0, 10);
export const napDatum = (s: string) => new Date(`${s}T00:00:00.000Z`);
export const nullaz = (s: string | null | undefined) => (s === undefined || s === null || s.trim() === "" ? null : s.trim());
/** Prisma Decimal / szám -> lej (szám). */
export const lejSzam = (d: unknown) => Number(d);

/**
 * A NUL karakter (\u0000) az adatbázis szövegmezőibe nem írható (500-as hiba lenne): a kérés törzsében sehol sem fogadjuk el.
 * A modul útvonal-bővítményében egyszer kell meghívni (app.addHook a bővítményre korlátozódik).
 */
export function nulSzuro(app: FastifyInstance) {
  app.addHook("preHandler", async (req, reply) => {
    if (req.body && typeof req.body === "object" && JSON.stringify(req.body).includes("\\u0000")) {
      return reply.code(400).send({ error: "Érvénytelen karakter a megadott adatok között" });
    }
  });
}
