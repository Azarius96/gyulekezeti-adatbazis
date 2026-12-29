import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildApp } from "../app.js";

const TITOK = "teszt-proxy-titok";
const TRAEFIK = "10.0.1.5";
const CLOUDFLARE = "172.68.10.20";

// Az igazi alkalmazást hívjuk; a hiányos törzsű bejelentkezés 400-at ad, adatbázis nélkül,
// de beleszámít a bejelentkezés 10/perc keretébe.
async function app() {
  process.env.PROXY_SECRET = TITOK;
  return buildApp();
}

type App = Awaited<ReturnType<typeof app>>;

async function kiserletek(f: App, db: number, remoteAddress: string, headers: (i: number) => Record<string, string>) {
  const kodok: number[] = [];
  for (let i = 0; i < db; i++) {
    const r = await f.inject({ method: "POST", url: "/api/auth/login", payload: {}, remoteAddress, headers: headers(i) });
    kodok.push(r.statusCode);
  }
  return kodok;
}

const tizAtmegy = [...Array(10).fill(400), 429];

test("a kliens által írt X-Forwarded-For nem ad új keretet", async () => {
  const f = await app();
  const kodok = await kiserletek(f, 11, TRAEFIK, (i) => ({ "x-forwarded-for": `198.51.100.${i}, 203.0.113.7` }));
  assert.deepEqual(kodok, tizAtmegy);
  // másik valódi látogató ugyanazon a Traefiken keresztül: saját keret
  assert.deepEqual(await kiserletek(f, 1, TRAEFIK, () => ({ "x-forwarded-for": "203.0.113.8" })), [400]);
  await f.close();
});

test("Traefiket megkerülő, nyilvános címről jövő kérésnél a fejléc nem számít", async () => {
  const f = await app();
  const kodok = await kiserletek(f, 11, "203.0.113.50", (i) => ({ "x-forwarded-for": `198.51.100.${i}` }));
  assert.deepEqual(kodok, tizAtmegy);
  await f.close();
});

test("Cloudflare proxyn át látogatónként külön keret", async () => {
  const f = await app();
  const proxyn = (ip: string) => () => ({
    "x-forwarded-for": CLOUDFLARE,
    "x-proxy-titok": TITOK,
    "x-proxy-kliens-ip": ip,
  });
  assert.deepEqual(await kiserletek(f, 11, TRAEFIK, proxyn("203.0.113.1")), tizAtmegy);
  assert.deepEqual(await kiserletek(f, 1, TRAEFIK, proxyn("203.0.113.2")), [400]);
  await f.close();
});

test("titok nélkül vagy rossz titokkal a kliens-IP fejléc hatástalan", async () => {
  const f = await app();
  const kodok = await kiserletek(f, 11, TRAEFIK, (i) => ({
    "x-forwarded-for": "203.0.113.9",
    "x-proxy-kliens-ip": `198.51.100.${i}`,
    "cf-connecting-ip": `198.51.100.${i}`,
    ...(i % 2 ? { "x-proxy-titok": "rossz" } : {}),
  }));
  assert.deepEqual(kodok, tizAtmegy);
  await f.close();
});

test("a proxy a Cloudflare által megadott címet küldi, a látogató fejléceit felülírja", async (t) => {
  // A workert ES modulként töltjük be, ahogy a Cloudflare is (a mappájának nincs saját package.json-ja).
  const forras = readFileSync(new URL("../../../cf-proxy/_worker.js", import.meta.url), "utf8");
  const { default: worker } = await import(`data:text/javascript,${encodeURIComponent(forras)}`);
  const tovabbitott: Request[] = [];
  t.mock.method(globalThis, "fetch", async (r: Request) => {
    tovabbitott.push(r);
    return new Response("ok");
  });
  const keres = () =>
    new Request("https://pelda.pages.dev/api/health", {
      headers: { "cf-connecting-ip": "203.0.113.3", "x-proxy-titok": "hamis", "x-proxy-kliens-ip": "198.51.100.1" },
    });

  await worker.fetch(keres(), { PROXY_SECRET: TITOK });
  assert.equal(tovabbitott[0].headers.get("x-proxy-titok"), TITOK);
  assert.equal(tovabbitott[0].headers.get("x-proxy-kliens-ip"), "203.0.113.3");

  await worker.fetch(keres(), {});
  assert.equal(tovabbitott[1].headers.get("x-proxy-titok"), null);
  assert.equal(tovabbitott[1].headers.get("x-proxy-kliens-ip"), null);
});
