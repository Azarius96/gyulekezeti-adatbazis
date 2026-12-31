import test from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../app.js";
import { prisma } from "../lib/prisma.js";
import { signToken } from "./jwt.js";

/**
 * A kérés-szintű tiltások és a gyülekezetek közti határok, a teljes alkalmazáson át, adatbázis nélkül
 * (a szükséges lekérdezések helyettesítve).
 */

const tabla = (nev: string, muveletek: Record<string, (a: any) => unknown>) =>
  Object.defineProperty(prisma, nev, { configurable: true, value: muveletek });

const fiok = (szerepek: { szerepKor: string; gyulekezetId?: string }[], kodok: string[] = []) => ({
  id: "u1",
  nev: "Teszt",
  active: true,
  paymentValidUntil: null,
  roles: szerepek,
  capabilities: kodok.map((kod) => ({ kod })),
});

async function keres(user: ReturnType<typeof fiok> | null, method: "GET" | "POST" | "PUT" | "DELETE", url: string, egyeb: { payload?: object; headers?: Record<string, string> } = {}) {
  tabla("user", { findUnique: async () => user });
  const app = await buildApp();
  try {
    return await app.inject({ method, url, cookies: user ? { token: signToken({ userId: user.id }) } : {}, ...egyeb });
  } finally {
    await app.close();
  }
}

test("a csak olvasó fiók kódolt útvonalon sem módosíthat", async () => {
  const user = fiok([{ szerepKor: "ADMIN" }], ["CSAK_OLVASO"]);
  for (const url of ["/api/persons", "/%61pi/persons", "/a%70i/persons", "/%61%70%69/persons"]) {
    const res = await keres(user, "POST", url, { payload: {} });
    assert.equal(res.statusCode, 403, url);
  }
  assert.equal((await keres(user, "GET", "/%61pi/backups")).statusCode, 403);
});

test("a csak statisztika (püspöki) fiók kódolt útvonalon sem olvashat személyes adatot", async () => {
  const user = fiok([{ szerepKor: "PUSPOK" }]);
  for (const url of ["/api/persons", "/%61pi/persons", "/a%70i/persons/x"]) {
    assert.equal((await keres(user, "GET", url)).statusCode, 403, url);
  }
});

test("másik webhelyről indított módosító kérés elutasítva", async () => {
  const kuld = async (headers: Record<string, string>) => (await keres(null, "POST", "/api/auth/logout", { headers })).statusCode;
  assert.equal(await kuld({ "sec-fetch-site": "cross-site", origin: "https://gonosz.example" }), 403);
  // az sslip.io nincs a nyilvános utótaglistán: bármelyik másik sslip.io-s oldal "same-site"
  assert.equal(await kuld({ "sec-fetch-site": "same-site", origin: "https://gonosz.1.2.3.4.sslip.io" }), 403);
  assert.equal(await kuld({ "sec-fetch-site": "same-site" }), 403);
  assert.equal(await kuld({ "sec-fetch-site": "same-origin" }), 200);
  assert.equal(await kuld({ "sec-fetch-site": "none" }), 200);
  assert.equal(await kuld({}), 200, "nem böngésző kliens");
  assert.equal(await kuld({ "sec-fetch-site": "same-site", origin: "http://localhost:5173" }), 200, "engedélyezett eredet (fejlesztés)");
  assert.equal((await keres(null, "GET", "/api/health", { headers: { "sec-fetch-site": "cross-site" } })).statusCode, 200);
});

const temetoben = (gyulekezetId: string) => ({ parcella: { cemetery: { gyulekezetId } } });

test("temetés nem helyezhető át másik gyülekezet sírhelyére", async () => {
  let irt = false;
  tabla("burial", {
    findUnique: async () => ({ sirhely: temetoben("sajat"), cemetery: null }),
    update: async () => ((irt = true), {}),
  });
  tabla("sirhely", { findUnique: async () => temetoben("idegen") });
  const res = await keres(fiok([{ szerepKor: "LELKESZ", gyulekezetId: "sajat" }]), "PUT", "/api/temeto/burials/b1", { payload: { sirhelyId: "s2" } });
  assert.equal(res.statusCode, 400);
  assert.equal(irt, false);
});

test("sírhelymegváltóként nem köthető be nem látható gyülekezet tagja", async () => {
  tabla("sirhely", { findUnique: async () => temetoben("sajat") });
  tabla("person", { findUnique: async () => ({ gyulekezetId: "idegen" }) });
  const user = fiok([{ szerepKor: "LELKESZ", gyulekezetId: "sajat" }]);
  const uj = await keres(user, "POST", "/api/temeto/grave-purchases", {
    payload: { sirhelyId: "s1", megvaltoNeve: "Valaki", megvaltoPersonId: "p2", datuma: "2027-01-10", osszeg: 10 },
  });
  assert.equal(uj.statusCode, 400);

  tabla("gravePurchase", { findUnique: async () => ({ megvaltoPersonId: null, sirhely: temetoben("sajat") }) });
  const modositas = await keres(user, "PUT", "/api/temeto/grave-purchases/g1", { payload: { megvaltoPersonId: "p2" } });
  assert.equal(modositas.statusCode, 400);
});

test("a gyülekezet egyházmegyéjét csak a rendszergazda írhatja át", async () => {
  let adat: Record<string, unknown> | null = null;
  tabla("gyulekezet", {
    findUnique: async () => ({ egyhazmegyeId: "em1" }),
    update: async (a) => ((adat = a.data), {}),
  });
  const lelkesz = fiok([{ szerepKor: "LELKESZ", gyulekezetId: "sajat" }]);
  const kuld = (user: ReturnType<typeof fiok>, payload: object) => keres(user, "PUT", "/api/gyulekezetek/sajat", { payload });

  assert.equal((await kuld(lelkesz, { nev: "Új név", egyhazmegyeId: "em2" })).statusCode, 403);
  assert.equal(adat, null);
  // az űrlap a változatlan egyházmegyét is mindig elküldi
  assert.equal((await kuld(lelkesz, { nev: "Új név", egyhazmegyeId: "em1" })).statusCode, 200);
  assert.deepEqual(adat, { nev: "Új név" });
  assert.equal((await kuld(fiok([{ szerepKor: "ADMIN" }]), { egyhazmegyeId: "em2" })).statusCode, 200);
  assert.deepEqual(adat, { egyhazmegyeId: "em2" });
});

test("házasságot csak az módosíthat, zárhat le vagy törölhet, aki mindkét felet szerkesztheti", async () => {
  let irasok = 0;
  let masikFel: string | null = "p2";
  const gyulekezetei: Record<string, string> = { p1: "sajat", p2: "idegen", p3: "sajat" };
  tabla("marriage", {
    findUnique: async () => ({ id: "m1", spouseAId: "p1", spouseBId: masikFel }),
    findMany: async () => [],
    update: async () => (irasok++, {}),
  });
  tabla("person", {
    findUnique: async (a) => ({ gyulekezetId: gyulekezetei[a.where.id] }),
    update: async () => (irasok++, {}),
  });
  const lelkesz = fiok([{ szerepKor: "LELKESZ", gyulekezetId: "sajat" }]);
  const muveletek = [
    ["PUT", "/api/marriages/m1", { helye: "Kolozsvár" }],
    ["PUT", "/api/marriages/m1/end", { vegeOka: "VALAS" }],
    ["DELETE", "/api/marriages/m1", undefined],
  ] as const;

  for (const [method, url, payload] of muveletek) {
    assert.equal((await keres(lelkesz, method, url, { payload })).statusCode, 403, `${method} ${url}`);
  }
  assert.equal(irasok, 0);

  for (const fel of ["p3", null]) {
    masikFel = fel; // saját gyülekezeti, illetve nem gyülekezeti tag házastárs
    for (const [method, url, payload] of muveletek) {
      assert.equal((await keres(lelkesz, method, url, { payload })).statusCode, 200, `${method} ${url} ${fel}`);
    }
  }
});
