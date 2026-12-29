import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { gyulHozzaferes, isoNap, napDatum, napSzoveg, nulSzuro, nullaz } from "../lib/gyulHozzaferes.js";
import { sorbanAllit } from "../lib/sorbanAllit.js";
import { baniba, ervenyesKonyvelesiNap } from "./konyvelesCalc.js";
import { KATEKEZIS_JELLEGEK, LATOGATAS_JELLEGEK, NAPSZAKOK, SZOLGALAT_JELLEGEK, osszesito, szarmaztat, tipusStatisztika } from "./munkanaploCalc.js";
import { FEJEZETEK, JELENTES_MEZOK, MEZO_KULCS_SZERINT, mezoErtek } from "./jelentesMezok.js";
import { adatlapOlvas, jelentesLanc, naploBetolt } from "./munkanaplo.jelentes.js";
import { elemez } from "./munkanaploElemzes.js";

/**
 * LELKIPÁSZTORI MUNKANAPLÓ ÉS LELKÉSZI JELENTÉS
 *
 * A hivatalos munkafüzet három naplója (Szolgálati alkalmak, Katekézis, Családlátogatás), az évi „Adatlap” és a belőlük
 * készülő Lelkészi jelentés. A munkanapló a lelkipásztoré: aki a gyülekezetet szerkesztheti, vezetheti. A törlés puha
 * (papírkosár), a tételek dátuma tetszőleges: a kifelejtett alkalom utólag is pótolható. Minden változás az audit naplóba kerül.
 */

const egesz = z.number().int().min(0).max(1_000_000).nullish();
const lejMezo = z.number().refine((n) => n >= 0 && n <= 10_000_000 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "nemnegatív, legfeljebb két tizedes").nullish();
const szoveg = (max: number) => z.string().trim().max(max).nullish();
const listabol = (lista: string[]) => z.string().refine((v) => lista.includes(v));

const szolgalatMezok = {
  datum: z.string().regex(isoNap),
  jelleg: listabol(SZOLGALAT_JELLEGEK),
  napszak: listabol(NAPSZAKOK).nullish(),
  ferfi: egesz,
  no: egesz,
  bibliaolvasas: szoveg(200),
  alapige: szoveg(200),
  enek1: szoveg(60),
  enek2: szoveg(60),
  enek3: szoveg(60),
  enek4: szoveg(60),
  enek5: szoveg(60),
  enek6: szoveg(60),
  szolgalt: szoveg(200),
  persely: lejMezo,
  megjegyzes: szoveg(500),
};
const katMezok = {
  datum: z.string().regex(isoNap),
  jelleg: listabol(KATEKEZIS_JELLEGEK),
  reszt: egesz,
  tananyag: szoveg(300),
  persely: lejMezo,
  tartotta: szoveg(200),
  megjegyzes: szoveg(500),
};
const csalMezok = {
  datum: z.string().regex(isoNap),
  jelleg: listabol(LATOGATAS_JELLEGEK),
  csalad: z.string().trim().min(1).max(300),
  szemelyId: z.string().max(60).nullish(),
  cim: szoveg(300),
  jelenVolt: szoveg(300),
  jegyzet: szoveg(500),
};

function parseHiba(err: z.ZodError): string {
  const mezo = String(err.issues[0]?.path[0] ?? "");
  const uzenet: Record<string, string> = {
    datum: "A dátum kötelező (ÉÉÉÉ-HH-NN)",
    jelleg: "A jelleget a listából kell választani",
    napszak: "A napszak csak üres (de.), De.2, Du. vagy Du.2 lehet",
    csalad: "A család neve kötelező",
    ferfi: "A férfiak száma 0 vagy annál nagyobb egész szám lehet",
    no: "A nők száma 0 vagy annál nagyobb egész szám lehet",
    reszt: "A résztvevők száma 0 vagy annál nagyobb egész szám lehet",
    persely: "A perselypénz nemnegatív összeg lehet, legfeljebb két tizedessel",
  };
  return uzenet[mezo] ?? "Hibás adatok";
}

const gyulEv = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100) });

/** kérés -> adatbázis mezők (az `undefined` mezőket a Prisma nem módosítja) */
const szov = (v: string | null | undefined) => (v === undefined ? undefined : nullaz(v));
const penz = (v: number | null | undefined) => (v === undefined ? undefined : v === null ? null : baniba(v) / 100);
const nap = (v: string | undefined) => (v === undefined ? undefined : napDatum(v));
const lejBol = (v: unknown) => (v === null || v === undefined ? null : baniba(String(v)) / 100);

/** Egy napló (szolgálati alkalmak / katekézis / családlátogatás) POST, PATCH és puha törlés végpontjai. */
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

/** A korábbi (a hivatalos munkafüzet előtti) mezők tartalma, hogy semmi ne tűnjön el a felületről és a nyomtatásból. */
const regiMezok = (parok: [string, string | number | null][]) => {
  const s = parok.filter(([, v]) => v !== null && v !== "").map(([k, v]) => `${k}: ${v}`);
  return s.length ? s.join(" · ") : null;
};

export async function munkanaploRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  nulSzuro(app);

  app.get("/api/munkanaplo", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const where = { gyulekezetId, datum: { gte: napDatum(`${ev}-01-01`), lte: napDatum(`${ev}-12-31`) } };
    const orderBy = [{ datum: "asc" as const }, { createdAt: "asc" as const }];
    const [sz, kat, lat, naplo] = await Promise.all([
      prisma.munkanaploIstentisztelet.findMany({ where, orderBy }),
      prisma.munkanaploKatekezis.findMany({ where, orderBy }),
      prisma.munkanaploCsaladlatogatas.findMany({ where, orderBy }),
      naploBetolt(gyulekezetId, 2100),
    ]);
    const evek = new Set([naplo.szolgalatok, naplo.katekezisek, naplo.latogatasok].flatMap((l) => l.map((s) => Number(s.datum.slice(0, 4)))));

    // a sorszám évente 1-től indul, dátum szerinti sorrendben
    return {
      gyulekezetId,
      ev,
      evek: [...evek].sort((a, b) => b - a),
      szolgalatok: sz.map((s, i) => ({
        id: s.id, sorszam: i + 1, datum: napSzoveg(s.datum), jelleg: s.alkalom, napszak: s.napszak ?? "", ferfi: s.ferfi, no: s.no,
        bibliaolvasas: s.bibliaolvasas, alapige: s.igehely, enek1: s.enek1, enek2: s.enek2, enek3: s.enek3, enek4: s.enek4, enek5: s.enek5, enek6: s.enek6,
        szolgalt: s.szolgalo, persely: lejBol(s.adomany), megjegyzes: s.megjegyzes,
        regi: regiMezok([
          ["idő", s.ido], ["hely", s.hely], ["téma", s.tema],
          ["résztvevők", s.ferfi === null && s.no === null ? s.resztvevok : null], ["úrvacsorázók", s.urvacsorazok],
        ]),
      })),
      katekezisek: kat.map((s, i) => ({
        id: s.id, sorszam: i + 1, datum: napSzoveg(s.datum), jelleg: s.csoport, reszt: s.jelenlevok, tananyag: s.tema, persely: lejBol(s.adomany),
        tartotta: s.szolgalo, megjegyzes: s.megjegyzes,
      })),
      latogatasok: lat.map((s, i) => ({
        id: s.id, sorszam: i + 1, datum: napSzoveg(s.datum), jelleg: s.jelleg, csalad: s.csalad, szemelyId: s.szemelyId, cim: s.cim,
        jelenVolt: s.jelenVolt, jegyzet: s.megjegyzes, regi: regiMezok([["látogató", s.szolgalo], ["cél", s.cel]]),
      })),
      statisztika: tipusStatisztika(ev, naplo.szolgalatok),
      listak: { szolgalat: SZOLGALAT_JELLEGEK, napszak: NAPSZAKOK, katekezis: KATEKEZIS_JELLEGEK, latogatas: LATOGATAS_JELLEGEK },
    };
  });

  /** A lelkész statisztikája (igék, énekek, jelenlét, látogatás) egy időszakra; a „régen” méréséhez a korábbiakat is nézi. */
  app.get("/api/munkanaplo/elemzes", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), tol: z.string().regex(isoNap), ig: z.string().regex(isoNap) }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, tol, ig } = parsed.data;
    if (!ervenyesKonyvelesiNap(tol) || !ervenyesKonyvelesiNap(ig) || tol > ig) return reply.code(400).send({ error: "Érvénytelen időszak (2000 és 2100 között)" });
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const where = { gyulekezetId, datum: { lte: napDatum(ig) } };
    const orderBy = [{ datum: "asc" as const }, { createdAt: "asc" as const }];
    const [sz, kat, lat] = await Promise.all([
      prisma.munkanaploIstentisztelet.findMany({ where, orderBy }),
      prisma.munkanaploKatekezis.findMany({ where, orderBy }),
      prisma.munkanaploCsaladlatogatas.findMany({ where, orderBy }),
    ]);
    return elemez(
      {
        szolgalatok: sz.map((s) => ({
          datum: napSzoveg(s.datum), jelleg: s.alkalom, alapige: s.igehely, olvasas: s.bibliaolvasas, enekek: [s.enek1, s.enek2, s.enek3, s.enek4, s.enek5, s.enek6],
          ferfi: s.ferfi, no: s.no, resztvevok: s.resztvevok, szolgalt: s.szolgalo,
        })),
        katekezisek: kat.map((k) => ({ datum: napSzoveg(k.datum), jelleg: k.csoport, reszt: k.jelenlevok })),
        latogatasok: lat.map((l) => ({ datum: napSzoveg(l.datum), jelleg: l.jelleg, csalad: l.csalad, szemelyId: l.szemelyId })),
      },
      { tol, ig, ma: new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bucharest" }).format(new Date()) },
    );
  });

  /** A lelkészi jelentés egy évre: az Adatlap mezői (kézi / automatikus) és a származtatott értékek. */
  app.get("/api/munkanaplo/jelentes", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const utolso = (await jelentesLanc(gyulekezetId, ev)).at(-1)!;
    return { ...utolso, szarmaztatott: szarmaztat(utolso.ertekek), fejezetek: FEJEZETEK, meghatarozasok: JELENTES_MEZOK };
  });

  /** A többéves összesítő (a munkafüzet „Összesítő” oszlopa), legfeljebb 10 évre. */
  app.get("/api/munkanaplo/osszesito", async (req, reply) => {
    const parsed = z
      .object({ gyulekezetId: z.string().min(1), tol: z.coerce.number().int().min(2000).max(2100), ig: z.coerce.number().int().min(2000).max(2100) })
      .safeParse(req.query);
    if (!parsed.success || parsed.data.tol > parsed.data.ig || parsed.data.ig - parsed.data.tol > 9) {
      return reply.code(400).send({ error: "Az összesítő legfeljebb 10 egymást követő évre kérhető" });
    }
    const { gyulekezetId, tol, ig } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const lanc = (await jelentesLanc(gyulekezetId, ig, tol)).filter((e) => e.ev >= tol);
    const ertekek = osszesito(lanc.map((e) => e.ertekek));
    return { tol, ig, ertekek, szarmaztatott: szarmaztat(ertekek) };
  });

  /** Az Adatlap kézi értékei: csak a küldött mezők változnak, `null` = vissza az automatikus értékre. */
  app.patch("/api/munkanaplo/adatlap", async (req, reply) => {
    const parsed = z
      .object({ gyulekezetId: z.string().min(1), ev: z.number().int().min(2000).max(2100), valtozasok: z.record(z.unknown()) })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev, valtozasok } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, true))) return;

    const tisztitott: [string, string | number | null][] = [];
    for (const [kulcs, nyers] of Object.entries(valtozasok)) {
      const mezo = MEZO_KULCS_SZERINT.get(kulcs);
      if (!mezo) return reply.code(400).send({ error: "Ismeretlen mező" });
      const r = mezoErtek(mezo, nyers);
      if ("hiba" in r) return reply.code(400).send({ error: r.hiba });
      tisztitott.push([kulcs, r.ertek]);
    }
    if (tisztitott.length === 0) return { ok: true };

    // egymás után: két párhuzamos mentés ne írja felül egymás mezőit
    await sorbanAllit(`adatlap:${gyulekezetId}:${ev}`, async () => {
      const kulcs = { gyulekezetId_ev: { gyulekezetId, ev } };
      const adatok = adatlapOlvas((await prisma.lelkesziAdatlap.findUnique({ where: kulcs }))?.adatok);
      for (const [k, v] of tisztitott) {
        if (v === null) delete adatok[k];
        else adatok[k] = v;
      }
      const szovegkent = JSON.stringify(adatok);
      await prisma.lelkesziAdatlap.upsert({ where: kulcs, create: { gyulekezetId, ev, adatok: szovegkent }, update: { adatok: szovegkent } });
    });
    return { ok: true };
  });

  reszVegpontok(app, "istentisztelet", "munkanaploIstentisztelet", szolgalatMezok, (d) => ({
    datum: nap(d.datum),
    alkalom: d.jelleg,
    napszak: szov(d.napszak),
    ferfi: d.ferfi,
    no: d.no,
    bibliaolvasas: szov(d.bibliaolvasas),
    igehely: szov(d.alapige),
    enek1: szov(d.enek1),
    enek2: szov(d.enek2),
    enek3: szov(d.enek3),
    enek4: szov(d.enek4),
    enek5: szov(d.enek5),
    enek6: szov(d.enek6),
    szolgalo: szov(d.szolgalt),
    adomany: penz(d.persely),
    megjegyzes: szov(d.megjegyzes),
  }));

  reszVegpontok(app, "katekezis", "munkanaploKatekezis", katMezok, (d) => ({
    datum: nap(d.datum),
    csoport: d.jelleg,
    jelenlevok: d.reszt,
    tema: szov(d.tananyag),
    adomany: penz(d.persely),
    szolgalo: szov(d.tartotta),
    megjegyzes: szov(d.megjegyzes),
  }));

  reszVegpontok(
    app,
    "csaladlatogatas",
    "munkanaploCsaladlatogatas",
    csalMezok,
    (d) => ({
      datum: nap(d.datum),
      jelleg: d.jelleg,
      csalad: d.csalad,
      szemelyId: szov(d.szemelyId),
      cim: szov(d.cim),
      jelenVolt: szov(d.jelenVolt),
      megjegyzes: szov(d.jegyzet),
    }),
    // a nyilvántartásból választott személynek ugyanahhoz a gyülekezethez kell tartoznia (szabad szöveg is megengedett)
    async (gyulekezetId, d) => {
      if (!d.szemelyId) return null;
      const p = await prisma.person.findUnique({ where: { id: d.szemelyId }, select: { gyulekezetId: true } });
      return p && p.gyulekezetId === gyulekezetId ? null : "A kiválasztott személy nem ennek a gyülekezetnek a tagja";
    },
  );
}
