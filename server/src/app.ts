import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import fs from "node:fs";
import { authPlugin } from "./auth/plugin.js";
import { authRoutes } from "./modules/auth.routes.js";
import { tovabbkepzesRoutes } from "./modules/tovabbkepzes.routes.js";
import { personRoutes } from "./modules/person.routes.js";
import { householdRoutes } from "./modules/household.routes.js";
import { orgRoutes } from "./modules/org.routes.js";
import { pecsetRoutes } from "./modules/pecset.routes.js";
import { dashboardRoutes } from "./modules/dashboard.routes.js";
import { importRoutes } from "./modules/import.routes.js";
import { userRoutes } from "./modules/user.routes.js";
import { positionRoutes } from "./modules/position.routes.js";
import { duesRoutes } from "./modules/dues.routes.js";
import { nyugtaRoutes } from "./modules/nyugta.routes.js";
import { eventsRoutes } from "./modules/events.routes.js";
import { orgStructureRoutes } from "./modules/orgStructure.routes.js";
import { cemeteryRoutes } from "./modules/cemetery.routes.js";
import { anyakonyvRoutes } from "./modules/anyakonyv.routes.js";
import { backupRoutes } from "./modules/backup.routes.js";
import { exportRoutes } from "./modules/export.routes.js";
import { teendokRoutes } from "./modules/teendok.routes.js";
import { valasztokRoutes } from "./modules/valasztok.routes.js";
import { lelekszamRoutes } from "./modules/lelekszam.routes.js";
import { auditRoutes } from "./modules/audit.routes.js";
import { trashRoutes } from "./modules/trash.routes.js";
import { movingRoutes } from "./modules/moving.routes.js";
import { giftsRoutes } from "./modules/gifts.routes.js";
import { konyvelesRoutes } from "./modules/konyveles.routes.js";
import { kivonatRoutes } from "./modules/kivonat.routes.js";
import { iktatoRoutes } from "./modules/iktato.routes.js";
import { presbiteriMeghivoRoutes } from "./modules/presbiteriMeghivo.routes.js";
import { utalvanyRoutes } from "./modules/utalvany.routes.js";
import { elszamolasRoutes } from "./modules/elszamolas.routes.js";
import { raktarRoutes } from "./modules/raktar.routes.js";
import { munkanaploRoutes } from "./modules/munkanaplo.routes.js";
import { leltarRoutes } from "./modules/leltar.routes.js";
import { javaslatRoutes } from "./modules/javaslat.routes.js";
import { excelMentesRoutes } from "./modules/excelMentes.routes.js";
import { publicRoutes } from "./modules/public.routes.js";
import { nyomtatasRoutes } from "./modules/nyomtatas.routes.js";
import { withRequestContext } from "./lib/requestContext.js";
import { altalanosHibakezelo } from "./lib/hibakezelo.js";
import { megbizhatoProxy, proxyKliensIp } from "./lib/kliensIp.js";
import { idegenOldalrol } from "./lib/idegenOldal.js";

const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS ?? "http://localhost:5173").split(",");

export async function buildApp() {
  // A trustProxy SOHA ne legyen `true`: akkor a kliens az X-Forwarded-For fejléccel maga választaná
  // meg a saját IP-címét, és kikerülné a rate limitet (ld. lib/kliensIp.ts).
  const app = Fastify({ logger: true, trustProxy: megbizhatoProxy });
  const proxyTitok = process.env.PROXY_SECRET;

  // Váratlan hibánál a kliens csak általános üzenetet kap (részletek csak a szerver naplójában, ld. lib/hibakezelo.ts)
  app.setErrorHandler(altalanosHibakezelo);

  // A kérés teljes életciklusát átfogó kontextus, hogy a Prisma audit-naplózó rétege (lib/prisma.ts)
  // bármely mélyen futó adatbázis-műveletnél tudja, KI hajtja azt végre - ennek a legelső hook-nak
  // kell lennie, mielőtt bármelyik más (pl. auth) hook lefutna.
  app.addHook("onRequest", (_req, _reply, done) => {
    withRequestContext(done);
  });
  // A rate limit hookja előtt kell lefutnia.
  app.addHook("onRequest", (req, _reply, done) => {
    proxyKliensIp(req.raw.headers, proxyTitok);
    done();
  });
  // Más webhelyről indított (hamisított) módosító kérés ne futhasson a felhasználó sütijével (ld. lib/idegenOldal.ts).
  app.addHook("onRequest", async (req, reply) => {
    if (idegenOldalrol(req.method, req.headers, ALLOWED_ORIGINS)) {
      return reply.code(403).send({ error: "Más webhelyről indított kérés" });
    }
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
      },
    },
    // Az API-t szándékosan más origin (a webes kliens) hívja CORS-on keresztül,
    // ezért a CORP-ot ehhez az architektúrához kell igazítani, nem same-origin-re zárni.
    crossOriginResourcePolicy: { policy: "cross-origin" },
    // HSTS csak production/HTTPS mögött hasznos; helyi http fejlesztésen a böngésző
    // örökre https-re kényszerítené a localhost-ot, ha itt bekapcsolva maradna.
    hsts: process.env.NODE_ENV === "production",
  });
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: "1 minute",
  });
  await app.register(cors, {
    origin: ALLOWED_ORIGINS,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  });
  await app.register(cookie);
  await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } });
  await app.register(authPlugin);

  await app.register(authRoutes);
  await app.register(personRoutes);
  await app.register(householdRoutes);
  await app.register(orgRoutes);
  await app.register(pecsetRoutes);
  await app.register(dashboardRoutes);
  await app.register(importRoutes);
  await app.register(userRoutes);
  await app.register(positionRoutes);
  await app.register(duesRoutes);
  await app.register(nyugtaRoutes);
  await app.register(eventsRoutes);
  await app.register(orgStructureRoutes);
  await app.register(cemeteryRoutes);
  await app.register(anyakonyvRoutes);
  await app.register(backupRoutes);
  await app.register(exportRoutes);
  await app.register(teendokRoutes);
  await app.register(valasztokRoutes);
  await app.register(lelekszamRoutes);
  await app.register(auditRoutes);
  await app.register(trashRoutes);
  await app.register(movingRoutes);
  await app.register(tovabbkepzesRoutes);
  await app.register(giftsRoutes);
  await app.register(konyvelesRoutes);
  await app.register(kivonatRoutes);
  await app.register(iktatoRoutes);
  await app.register(presbiteriMeghivoRoutes);
  await app.register(utalvanyRoutes);
  await app.register(elszamolasRoutes);
  await app.register(raktarRoutes);
  await app.register(munkanaploRoutes);
  await app.register(leltarRoutes);
  await app.register(javaslatRoutes);
  await app.register(excelMentesRoutes);
  await app.register(publicRoutes);
  await app.register(nyomtatasRoutes);

  app.get("/api/health", async () => ({ ok: true }));

  // Éles környezetben (egyetlen Docker image-ben) ez a szerver szolgálja ki magát a
  // lebuildelt React frontendet is, ugyanarról az originről - így nincs szükség CORS-ra a
  // böngésző és a szerver között, és a frontendnek build-időben sem kell tudnia a nyilvános
  // domaint (ld. web/src/lib/api.ts). Az útvonalat a WEB_DIST_PATH környezeti változó adja
  // meg (a Dockerfile ide másolja a "web" build kimenetét); ha nincs beállítva vagy a mappa
  // nem létezik (pl. helyi fejlesztés, ahol a Vite dev-szerver szolgálja ki a frontendet),
  // egyszerűen kimarad ez a rész.
  const webDistPath = process.env.WEB_DIST_PATH;
  if (webDistPath && fs.existsSync(webDistPath)) {
    await app.register(fastifyStatic, { root: webDistPath, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.raw.url?.startsWith("/api/")) {
        return reply.code(404).send({ error: "Nem található" });
      }
      return reply.sendFile("index.html", webDistPath);
    });
  }

  return app;
}
