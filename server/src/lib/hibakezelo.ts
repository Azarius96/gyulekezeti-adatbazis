import { STATUS_CODES } from "node:http";
import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";

/**
 * Általános hibakezelő: a váratlan (5xx, azaz nem kliens-oldali) hibáról a kliens csak egy semleges üzenetet kap,
 * a részletek (üzenet, stack, adatbázis-hibakód, útvonal, lekérdezés) kizárólag a szerver naplójába kerülnek.
 * A 4xx hibák (hibás kérés, túl nagy törzs, 429 rate-limit stb.) a Fastify megszokott válaszával, ugyanazzal a
 * státusszal mennek ki (a kliens a `message`-et is megkapja, de a nálunk kézzel küldött `{ error }` válaszokat ez nem érinti).
 */
export function altalanosHibakezelo(error: FastifyError, req: FastifyRequest, reply: FastifyReply) {
  const status = typeof error.statusCode === "number" ? error.statusCode : 500;
  // a befizetés-könyvelés saját, a felhasználónak szánt hibaüzenete (a felület az `error` mezőt mutatja)
  if (error.name === "NyugtaHiba") return reply.code(status).send({ error: error.message });
  if (status >= 400 && status < 500) {
    return reply.code(status).send({ statusCode: status, code: error.code, error: STATUS_CODES[status] ?? "Error", message: error.message });
  }
  req.log.error({ err: error }, "Váratlan hiba");
  return reply.code(500).send({ error: "Váratlan hiba történt" });
}
