import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { gyulHozzaferes, isoNap, napDatum, napSzoveg, nulSzuro, nullaz } from "../lib/gyulHozzaferes.js";
import { baniba, ervenyesKonyvelesiNap } from "./konyvelesCalc.js";
import { ALKALMAK, ALKALOM_KULCSOK, evesOsszesito } from "./munkanaploCalc.js";

/**
 * LELKIPÁSZTORI MUNKANAPLÓ - három rész: Istentisztelet (igehirdetési alkalmak), Katekézis, Családlátogatás, évi összesítővel
 * és az éves lelkészi jelentés adataival.
 *
 * FIGYELEM: a hivatalos "Munkanapló_lelkészi jelentések.xlsx" nem állt rendelkezésre, az oszlopok az egyházkerületi
 * adminisztrációs szabályzat (14. Egyházi adminisztráció, VI. pont) alapján készültek; a hivatalos fájllal egyeztethetők.
 *
 * A munkanapló a lelkipásztoré: bárki, aki az adott gyülekezetet szerkesztheti, vezetheti. A törlés puha (papírkosár),
 * a tételek dátuma tetszőleges: a kifelejtett alkalom utólag is pótolható. Minden változás az audit naplóba kerül.
 */

const lista = (ev: number) => ({ gte: napDatum(`${ev}-01-01`), lte: napDatum(`${ev}-12-31`) });
const egesz = z.number().int().min(0).max(1_000_000).nullish();
const lejMezo = z.number().refine((n) => n >= 0 && n <= 10_000_000 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "nemnegatív, legfeljebb két tizedes").nullish();

const istMezok = {
  datum: z.string().regex(isoNap),
  ido: z.string().trim().max(20).nullish(),
  alkalom: z.string().refine((k) => ALKALOM_KULCSOK.has(k)),
  szolgalo: z.string().trim().max(200).nullish(),
  hely: z.string().trim().max(200).nullish(),
  igehely: z.string().trim().max(200).nullish(),
  tema: z.string().trim().max(300).nullish(),
  resztvevok: egesz,
  urvacsorazok: egesz,
  adomany: lejMezo,
  megjegyzes: z.string().trim().max(500).nullish(),
};
const katMezok = {
  datum: z.string().regex(isoNap),
  csoport: z.string().trim().min(1).max(200),
  szolgalo: z.string().trim().max(200).nullish(),
  tema: z.string().trim().max(300).nullish(),
  jelenlevok: egesz,
  megjegyzes: z.string().trim().max(500).nullish(),
};
const csalMezok = {
  datum: z.string().regex(isoNap),
  csalad: z.string().trim().min(1).max(300),
  szemelyId: z.string().max(60).nullish(),
  cim: z.string().trim().max(300).nullish(),
  szolgalo: z.string().trim().max(200).nullish(),
  cel: z.string().trim().max(500).nullish(),
  megjegyzes: z.string().trim().max(500).nullish(),
};

function parseHiba(err: z.ZodError): string {
  const mezo = String(err.issues[0]?.path[0] ?? "");
  const szoveg: Record<string, string> = {
    datum: "A dátum kötelező (ÉÉÉÉ-HH-NN)",
    alkalom: "Az alkalom típusát a listából kell választani",
    csoport: "A csoport / osztály megnevezése kötelező",
    csalad: "A család / személy neve kötelező",
    resztvevok: "A résztvevők száma 0 vagy annál nagyobb egész szám lehet",
    urvacsorazok: "Az úrvacsorázók száma 0 vagy annál nagyobb egész szám lehet",
    jelenlevok: "A jelenlévők száma 0 vagy annál nagyobb egész szám lehet",
    adomany: "A perselypénz / adomány nemnegatív összeg lehet, legfeljebb két tizedessel",
  };
  return szoveg[mezo] ?? "Hibás adatok";
}

const gyulEv = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100) });

/** Egy rész (istentisztelet / katekézis / családlátogatás) POST, PATCH és puha törlés végpontjai. */
function reszVegpontok(
  app: FastifyInstance,
  utvonal: string,
  delegate: "munkanaploIstentisztelet" | "munkanaploKatekezis" | "munkanaploCsaladlatogatas",
  mezok: z.ZodRawShape,
  adat: (d: Record<string, any>) => Record<string, unknown>,
  ellenorzes?: (gyulekezetId: string, d: Record<string, any>) => Promise<string | null>,
) {
  const modell = prisma[delegate] as unknown as {
    create: (a: unknown) => Promise<{ id: string }>;
    update: (a: unknown) => Promise<{ id: string }>;
    findUnique: (a: unknown) => Promise<{ id: string; gyulekezetId: string } | null>;
  };

  app.post(`/api/munkanaplo/${utvonal}`, async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), ...mezok }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const d = parsed.data as Record<string, any>;
    if (!(await gyulHozzaferes(req, reply, d.gyulekezetId, true))) return;
    if (!ervenyesKonyvelesiNap(d.datum)) return reply.code(400).send({ error: "Érvénytelen dátum (2000 és 2100 között)" });
    const hiba = ellenorzes ? await ellenorzes(d.gyulekezetId, d) : null;
    if (hiba) return reply.code(400).send({ error: hiba });
    const sor = await modell.create({ data: { gyulekezetId: d.gyulekezetId, ...adat(d) } });
    return { id: sor.id };
  });

  app.patch(`/api/munkanaplo/${utvonal}/:id`, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ...mezok }).partial().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const regi = await modell.findUnique({ where: { id } });
    if (!regi) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, regi.gyulekezetId, true))) return;
    const d = parsed.data as Record<string, any>;
    if (d.datum !== undefined && !ervenyesKonyvelesiNap(d.datum)) return reply.code(400).send({ error: "Érvénytelen dátum (2000 és 2100 között)" });
    const hiba = ellenorzes ? await ellenorzes(regi.gyulekezetId, d) : null;
    if (hiba) return reply.code(400).send({ error: hiba });
    // az `undefined` mezőket a Prisma nem módosítja: csak a ténylegesen megkapott mezők változnak
    await modell.update({ where: { id }, data: adat(d) });
    return { ok: true };
  });

  /** Puha törlés: a papírkosárból visszaállítható. */
  app.delete(`/api/munkanaplo/${utvonal}/:id`, async (req, reply) => {
    const { id } = req.params as { id: string };
    const regi = await modell.findUnique({ where: { id } });
    if (!regi) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, regi.gyulekezetId, true))) return;
    await modell.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  });
}

export async function munkanaploRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  nulSzuro(app);

  app.get("/api/munkanaplo/alkalmak", async () => ({ alkalmak: ALKALMAK }));

  app.get("/api/munkanaplo", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const where = { gyulekezetId, datum: lista(ev) };
    const orderBy = [{ datum: "asc" as const }, { createdAt: "asc" as const }];
    const [ist, kat, csal] = await Promise.all([
      prisma.munkanaploIstentisztelet.findMany({ where, orderBy }),
      prisma.munkanaploKatekezis.findMany({ where, orderBy }),
      prisma.munkanaploCsaladlatogatas.findMany({ where, orderBy }),
    ]);
    // az évek listája mindhárom részből (hogy az évválasztó a valós adatokat tükrözze)
    const evekLista = new Set<number>();
    for (const sorok of await Promise.all([
      prisma.munkanaploIstentisztelet.findMany({ where: { gyulekezetId }, select: { datum: true } }),
      prisma.munkanaploKatekezis.findMany({ where: { gyulekezetId }, select: { datum: true } }),
      prisma.munkanaploCsaladlatogatas.findMany({ where: { gyulekezetId }, select: { datum: true } }),
    ])) for (const s of sorok) evekLista.add(s.datum.getUTCFullYear());

    const istDto = ist.map((s) => ({
      id: s.id, datum: napSzoveg(s.datum), ido: s.ido, alkalom: s.alkalom, szolgalo: s.szolgalo, hely: s.hely, igehely: s.igehely, tema: s.tema,
      resztvevok: s.resztvevok, urvacsorazok: s.urvacsorazok, adomany: s.adomany === null ? null : baniba(s.adomany) / 100, megjegyzes: s.megjegyzes,
    }));
    const katDto = kat.map((s) => ({ id: s.id, datum: napSzoveg(s.datum), csoport: s.csoport, szolgalo: s.szolgalo, tema: s.tema, jelenlevok: s.jelenlevok, megjegyzes: s.megjegyzes }));
    const csalDto = csal.map((s) => ({ id: s.id, datum: napSzoveg(s.datum), csalad: s.csalad, szemelyId: s.szemelyId, cim: s.cim, szolgalo: s.szolgalo, cel: s.cel, megjegyzes: s.megjegyzes }));
    const o = evesOsszesito(
      ev,
      istDto.map((s) => ({ datum: s.datum, alkalom: s.alkalom, resztvevok: s.resztvevok, urvacsorazok: s.urvacsorazok, adomanyBani: s.adomany === null ? null : baniba(s.adomany) })),
      katDto.map((s) => ({ datum: s.datum, csoport: s.csoport, jelenlevok: s.jelenlevok })),
      csalDto.map((s) => ({ datum: s.datum, csalad: s.csalad })),
    );
    return { ev, evek: [...evekLista].sort((a, b) => b - a), istentiszteletek: istDto, katekezisek: katDto, csaladlatogatasok: csalDto, osszesito: o };
  });

  reszVegpontok(app, "istentisztelet", "munkanaploIstentisztelet", istMezok, (d) => ({
    datum: d.datum === undefined ? undefined : napDatum(d.datum),
    ido: d.ido === undefined ? undefined : nullaz(d.ido),
    alkalom: d.alkalom,
    szolgalo: d.szolgalo === undefined ? undefined : nullaz(d.szolgalo),
    hely: d.hely === undefined ? undefined : nullaz(d.hely),
    igehely: d.igehely === undefined ? undefined : nullaz(d.igehely),
    tema: d.tema === undefined ? undefined : nullaz(d.tema),
    resztvevok: d.resztvevok,
    urvacsorazok: d.urvacsorazok,
    adomany: d.adomany === undefined ? undefined : d.adomany === null ? null : baniba(d.adomany) / 100,
    megjegyzes: d.megjegyzes === undefined ? undefined : nullaz(d.megjegyzes),
  }));

  reszVegpontok(app, "katekezis", "munkanaploKatekezis", katMezok, (d) => ({
    datum: d.datum === undefined ? undefined : napDatum(d.datum),
    csoport: d.csoport,
    szolgalo: d.szolgalo === undefined ? undefined : nullaz(d.szolgalo),
    tema: d.tema === undefined ? undefined : nullaz(d.tema),
    jelenlevok: d.jelenlevok,
    megjegyzes: d.megjegyzes === undefined ? undefined : nullaz(d.megjegyzes),
  }));

  reszVegpontok(
    app,
    "csaladlatogatas",
    "munkanaploCsaladlatogatas",
    csalMezok,
    (d) => ({
      datum: d.datum === undefined ? undefined : napDatum(d.datum),
      csalad: d.csalad,
      szemelyId: d.szemelyId === undefined ? undefined : nullaz(d.szemelyId),
      cim: d.cim === undefined ? undefined : nullaz(d.cim),
      szolgalo: d.szolgalo === undefined ? undefined : nullaz(d.szolgalo),
      cel: d.cel === undefined ? undefined : nullaz(d.cel),
      megjegyzes: d.megjegyzes === undefined ? undefined : nullaz(d.megjegyzes),
    }),
    // a nyilvántartásból választott személynek ugyanahhoz a gyülekezethez kell tartoznia (szabad szöveg is megengedett)
    async (gyulekezetId, d) => {
      if (!d.szemelyId) return null;
      const p = await prisma.person.findUnique({ where: { id: d.szemelyId }, select: { gyulekezetId: true } });
      return p && p.gyulekezetId === gyulekezetId ? null : "A kiválasztott személy nem ennek a gyülekezetnek a tagja";
    },
  );
}
