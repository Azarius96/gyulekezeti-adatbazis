import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { canEditGyulekezet, isAdmin } from "../auth/scope.js";
import { requireAuth } from "../auth/plugin.js";
import { torvenyesLejarat } from "./tisztseg.js";

const TISZTSEGEK = ["PRESBITER", "POTPRESBITER", "GONDNOK", "FOGONDNOK", "NOSZOVETSEGI_TAG"] as const;

/** "éééé-hh-nn" (vagy ISO) szövegből dátum; érvénytelen: undefined. */
function datum(s: string | null | undefined): Date | null | undefined {
  if (s === null) return null;
  if (s === undefined || s === "") return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export async function positionRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.post("/api/positions", async (req, reply) => {
    const schema = z.object({
      personId: z.string(),
      tisztseg: z.enum(TISZTSEGEK),
      kezdete: z.string().optional().nullable(),
      // Megadva: a megbízatás lejárta; nincs megadva: a törvényi időtartam a kezdettől
      mandatumVege: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const user = req.currentUser!;
    const person = await prisma.person.findUnique({ where: { id: parsed.data.personId } });
    if (!person) return reply.code(404).send({ error: "Nem található" });
    if (!isAdmin(user) && !canEditGyulekezet(user, person.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    if (person.elhunyt) return reply.code(400).send({ error: "Elhunyt személyhez nem rögzíthető tisztség" });

    const kezdete = datum(parsed.data.kezdete) ?? new Date();
    const megadott = datum(parsed.data.mandatumVege);
    if (megadott && megadott <= kezdete) return reply.code(400).send({ error: "A lejárat a kezdet után kell legyen" });
    const position = await prisma.position.create({
      data: {
        personId: person.id,
        gyulekezetId: person.gyulekezetId,
        tisztseg: parsed.data.tisztseg,
        kezdete,
        mandatumVege: megadott ?? torvenyesLejarat(parsed.data.tisztseg, kezdete),
      },
    });
    return position;
  });

  // A tisztség időszakának javítása (kezdet és a megbízatás lejárata)
  app.put("/api/positions/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z
      .object({ kezdete: z.string().optional(), mandatumVege: z.string().optional().nullable() })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const user = req.currentUser!;
    const position = await prisma.position.findUnique({ where: { id } });
    if (!position) return reply.code(404).send({ error: "Nem található" });
    if (!isAdmin(user) && !canEditGyulekezet(user, position.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const kezdete = datum(parsed.data.kezdete) ?? position.kezdete;
    const mandatumVege = parsed.data.mandatumVege === undefined ? position.mandatumVege : datum(parsed.data.mandatumVege) ?? null;
    if (mandatumVege && mandatumVege <= kezdete) return reply.code(400).send({ error: "A lejárat a kezdet után kell legyen" });
    return prisma.position.update({ where: { id }, data: { kezdete, mandatumVege } });
  });

  app.put("/api/positions/:id/end", async (req, reply) => {
    const { id } = req.params as { id: string };
    const user = req.currentUser!;
    const position = await prisma.position.findUnique({ where: { id } });
    if (!position) return reply.code(404).send({ error: "Nem található" });
    if (!isAdmin(user) && !canEditGyulekezet(user, position.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const updated = await prisma.position.update({ where: { id }, data: { vege: new Date() } });
    return updated;
  });
}
