import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { altalanosHibakezelo } from "./hibakezelo.js";

async function app() {
  const f = Fastify({ logger: false });
  f.setErrorHandler(altalanosHibakezelo);
  f.get("/boom", async () => {
    throw new Error("connection to db at /var/lib/secret/path failed: password=hunter2");
  });
  f.get("/prisma", async () => {
    const e = new Error("Invalid `prisma.user.findMany()` invocation in /srv/app/src/x.ts:12") as Error & { code: string };
    e.code = "P2002";
    throw e;
  });
  f.get("/negyszaz", async (_req, reply) => reply.code(403).send({ error: "Nincs jogosultság" }));
  f.post("/hibas", { schema: { body: { type: "object", required: ["a"], properties: { a: { type: "string" } } } } }, async () => ({ ok: true }));
  return f;
}

test("váratlan hiba: 500 és általános üzenet, a részletek nem szivárognak", async () => {
  const f = await app();
  for (const url of ["/boom", "/prisma"]) {
    const r = await f.inject({ method: "GET", url });
    assert.equal(r.statusCode, 500);
    assert.deepEqual(r.json(), { error: "Váratlan hiba történt" });
    assert.doesNotMatch(r.body, /secret|hunter2|prisma|\/srv\/|P2002|stack/i);
  }
});

test("kézzel küldött 4xx válasz változatlan, a séma-hiba 400 marad", async () => {
  const f = await app();
  const r = await f.inject({ method: "GET", url: "/negyszaz" });
  assert.equal(r.statusCode, 403);
  assert.deepEqual(r.json(), { error: "Nincs jogosultság" });
  const h = await f.inject({ method: "POST", url: "/hibas", payload: {} });
  assert.equal(h.statusCode, 400);
  assert.match(h.json().message, /required/i);
});

test("ismeretlen útvonal 404 (nem 500)", async () => {
  const f = await app();
  const r = await f.inject({ method: "GET", url: "/nincs" });
  assert.equal(r.statusCode, 404);
});
