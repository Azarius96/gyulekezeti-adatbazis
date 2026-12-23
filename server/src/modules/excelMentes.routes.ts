import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { isReadOnly } from "../auth/scope.js";
import { egyFajl, FAJL_KULCSOK, fajlLista, zipCsomag } from "../excel/csomag.js";
import { gyulekezetAdat } from "../excel/adatBetoltes.js";
import { gyulHozzaferes } from "../lib/gyulHozzaferes.js";

/** EXCEL-MENTÉS: a gyülekezet adatai a hivatalos Excel-munkafüzetekben, hogy bármikor vissza lehessen térni az Excelhez. */
const alap = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100) });

export async function excelMentesRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  async function ellenorzott(req: FastifyRequest, reply: FastifyReply) {
    const parsed = alap.safeParse(req.query);
    if (!parsed.success) {
      reply.code(400).send({ error: "Hibás adatok" });
      return null;
    }
    // a teljes adatállomány letöltése a csak olvasó (bemutató) fiókoknak tiltott, mint az adatbázis-mentés
    if (isReadOnly(req.currentUser!)) {
      reply.code(403).send({ error: "Csak olvasó fiókkal a mentés nem tölthető le" });
      return null;
    }
    return (await gyulHozzaferes(req, reply, parsed.data.gyulekezetId, false)) ? parsed.data : null;
  }

  const letolt = (reply: FastifyReply, nev: string, tipus: string, adat: Buffer, figyelmeztetesek: string[]) =>
    reply
      .header("Content-Type", tipus)
      .header("Content-Disposition", `attachment; filename="${nev.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(nev)}`)
      .header("X-Figyelmeztetesek", encodeURIComponent(JSON.stringify(figyelmeztetesek.slice(0, 20))))
      .header("Cache-Control", "no-store")
      .send(adat);

  app.get("/api/excel-mentes/lista", async (req, reply) => {
    const d = await ellenorzott(req, reply);
    if (!d) return;
    return { fajlok: fajlLista(await gyulekezetAdat(d.gyulekezetId), d.ev) };
  });

  app.get("/api/excel-mentes/zip", async (req, reply) => {
    const d = await ellenorzott(req, reply);
    if (!d) return;
    const cs = await zipCsomag(d.gyulekezetId, d.ev);
    return letolt(reply, cs.nev, "application/zip", cs.adat, cs.figyelmeztetesek);
  });

  app.get("/api/excel-mentes/fajl/:kulcs", async (req, reply) => {
    const kulcs = z.enum(FAJL_KULCSOK).safeParse((req.params as { kulcs: string }).kulcs);
    if (!kulcs.success) return reply.code(404).send({ error: "Nincs ilyen fájl" });
    const d = await ellenorzott(req, reply);
    if (!d) return;
    const f = await egyFajl(d.gyulekezetId, d.ev, kulcs.data);
    return letolt(reply, f.nev, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", f.adat, f.figyelmeztetesek);
  });
}
