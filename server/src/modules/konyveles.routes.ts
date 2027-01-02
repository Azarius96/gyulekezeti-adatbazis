import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma, TORLOTTEKKEL } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { canAccessGyulekezet, canEditGyulekezet } from "../auth/scope.js";
import { CSOPORTOK, OSSZEGEK, SOR_KOD_SZERINT, SZAMADAS_SOROK, ismertTetelKod, tetelIrany } from "../lib/szamadasTabla.js";
import { baniba, ervenyesKonyvelesiNap, ervenyesNap, hibakKeres, szamadasSzamit, szamlaEgyenleg, type Tetel } from "./konyvelesCalc.js";
import { kezdoJavaslat, modositasJavaslat, tenyKodonkent, type Osszegek } from "./koltsegvetesJavaslat.js";
import { atvezetesKod, atvezetesNev, BANK_BETUK, KASSZA_KOD, szamlaSorrend } from "../lib/atvezetesKod.js";
import { FENNTARTOTT_KUSZOB, FENNTARTOTT_UZENET, egyhazmegyeTipus, keruletFejlec, tetelTiltott, tiltottTetelek } from "../lib/fenntartottTetel.js";
import { atertekeles, jokerEgyezik, kiadasSzamok, modositasOszlopok } from "../lib/konyvelesSeged.js";
import { suggestSigners } from "./valasztok.routes.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { ervenyesNyugtaszam, kovetkezoSzam } from "./nyugtaCalc.js";
import { keziDuplikatum } from "./befizetesEllenorzes.js";
import { hasznaltSzam, hasznaltUzenet, kovetkezoKivetele, nyugtaModosit, nyugtaTranzakcio, szamlaloBeallit, type Tx } from "./nyugtaKonyveles.js";
import { nyugtaIratTipus } from "../lib/iratTipus.js";
import { LELTAR_KODOK, leltarbaVesz, leltarSzinkron } from "./leltarKonyveles.js";

/**
 * PÉNZÜGYI KÖNYVELÉS - kassza, bankszámlák, költségvetés, számadás, hibaellenőrzés.
 * Az EREK könyvelési csomagjának (Adatok_2027.xlsx) megfelelője: a készpénz és minden bankszámla külön "zseb", a tételek a
 * számadás hivatalos tételkódjaival (101.01 ... 207.02) készülnek. Az összegeket a felület lejben adja/kapja, a számolás
 * bani-ban (egész számmal) történik (ld. konyvelesCalc.ts).
 */

const isoDay = /^\d{4}-\d{2}-\d{2}$/;

const nap = (d: Date) => d.toISOString().slice(0, 10);
const napDatum = (s: string) => new Date(`${s}T00:00:00.000Z`);
const lej = (bani: number) => bani / 100;

export async function hozzaferes(req: FastifyRequest, reply: FastifyReply, gyulekezetId: string, szerkeszt: boolean): Promise<boolean> {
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

/** A gyülekezet kasszája (K) mindig létezik: az első megnyitáskor létrehozzuk. */
async function kassza(gyulekezetId: string) {
  const van = await prisma.penzSzamla.findUnique({ where: { gyulekezetId_kod: { gyulekezetId, kod: "K" } } });
  if (van) return van;
  // upsert: két párhuzamos első megnyitás ne ütközzön az egyedi kulcson (különben az egyik kérés 500-as hibát kapna)
  return prisma.penzSzamla.upsert({
    where: { gyulekezetId_kod: { gyulekezetId, kod: "K" } },
    create: { gyulekezetId, tipus: "KASSZA", kod: "K", nev: "Kassza (készpénz)" },
    update: {},
  });
}

/**
 * A számlák évi nyitóegyenlege bani-ban. Ha az adott évre nincs kézzel megadott nyitóegyenleg, az előző évek tételeiből
 * vezetjük le (a legközelebbi korábbi, kézzel megadott évtől kezdve), és jelezzük, hogy származtatott.
 */
export async function nyitoEgyenlegek(gyulekezetId: string, ev: number, szamlaIds: string[]) {
  const evek = await prisma.penzSzamlaEv.findMany({ where: { szamlaId: { in: szamlaIds } } });
  const mozgas = await prisma.konyvelesiTetel.groupBy({
    by: ["szamlaId", "ev", "irany"],
    // a groupBy-t a puha törlés szűrője (prisma.ts) nem fedi le: a papírkosárba tett tételek ne számítsanak bele
    where: { gyulekezetId, szamlaId: { in: szamlaIds }, ev: { lt: ev }, deletedAt: null },
    _sum: { osszeg: true },
  });
  const kezdo: Record<string, number> = {};
  const szarmaztatott: Record<string, boolean> = {};
  for (const id of szamlaIds) {
    const sajat = evek.filter((e) => e.szamlaId === id);
    const pontos = sajat.find((e) => e.ev === ev);
    if (pontos) {
      kezdo[id] = baniba(pontos.kezdoEgyenleg.toString());
      szarmaztatott[id] = false;
      continue;
    }
    const korabbi = sajat.filter((e) => e.ev < ev).sort((a, b) => b.ev - a.ev)[0];
    let osszeg = korabbi ? baniba(korabbi.kezdoEgyenleg.toString()) : 0;
    const innen = korabbi ? korabbi.ev : -Infinity;
    for (const m of mozgas) {
      if (m.szamlaId !== id || m.ev < innen) continue;
      const b = baniba(m._sum.osszeg?.toString() ?? "0");
      osszeg += m.irany === "BEVETEL" ? b : -b;
    }
    kezdo[id] = osszeg;
    szarmaztatott[id] = true;
  }
  return { kezdo, szarmaztatott };
}

const tetelDto = (t: {
  id: string; szamlaId: string; ev: number; datum: Date; sor: number; irany: "BEVETEL" | "KIADAS"; osszeg: { toString(): string };
  tetelKod: string | null; partnerSzamlaId: string | null; parosId: string | null; iratszam: string | null; iratTipus: string | null;
  nev: string | null; megjegyzes: string | null; magyarazat: string | null; nyugtaId: string | null;
}) => ({
  id: t.id,
  szamlaId: t.szamlaId,
  ev: t.ev,
  datum: nap(t.datum),
  sor: t.sor,
  irany: t.irany,
  osszeg: lej(baniba(t.osszeg.toString())),
  tetelKod: t.tetelKod,
  partnerSzamlaId: t.partnerSzamlaId,
  parosId: t.parosId,
  iratszam: t.iratszam,
  iratTipus: t.iratTipus,
  nev: t.nev,
  megjegyzes: t.megjegyzes,
  magyarazat: t.magyarazat,
  // befizetésekből keletkezett sor: az összeg, a tétel és a dátum a befizetésnél javítható
  nyugtaId: t.nyugtaId,
});

const calcTetel = (t: { id: string; szamlaId: string; datum: Date; sor: number; irany: "BEVETEL" | "KIADAS"; osszeg: { toString(): string }; tetelKod: string | null; partnerSzamlaId: string | null; parosId: string | null }): Tetel => ({
  id: t.id,
  szamlaId: t.szamlaId,
  datum: nap(t.datum),
  sor: t.sor,
  irany: t.irany,
  bani: baniba(t.osszeg.toString()),
  tetelKod: t.tetelKod,
  partnerSzamlaId: t.partnerSzamlaId,
  parosId: t.parosId,
});

async function evAdatai(gyulekezetId: string, ev: number) {
  const mind = await prisma.penzSzamla.findMany({ where: { gyulekezetId }, orderBy: { kod: "asc" } });
  const tetelek = await prisma.konyvelesiTetel.findMany({ where: { gyulekezetId, ev }, orderBy: [{ datum: "asc" }, { sor: "asc" }, { createdAt: "asc" }] });
  const { kezdo, szarmaztatott } = await nyitoEgyenlegek(gyulekezetId, ev, mind.map((s) => s.id));
  // A kikapcsolt számla csak akkor marad ki, ha abban az évben semmi nincs rajta (egyébként a számadás egyenlege eltérne a pénzállománytól)
  const szamlak = mind.filter((s) => s.aktiv || (kezdo[s.id] ?? 0) !== 0 || tetelek.some((t) => t.szamlaId === s.id));
  const sorted = [...szamlak].sort((a, b) => szamlaSorrend(a.kod, b.kod));
  return { szamlak: sorted, tetelek, kezdo, szarmaztatott };
}

/**
 * Az év számadásának végrehajtási oszlopa lejben (sorszám -> összeg), a lelkészi jelentés VII-VIII. fejezetéhez;
 * `null`, ha az évben nincs könyvelt tétel (akkor nincs mit javasolni).
 */
export async function szamadasVegrehajtas(gyulekezetId: string, ev: number): Promise<Record<number, number> | null> {
  if ((await prisma.konyvelesiTetel.count({ where: { gyulekezetId, ev } })) === 0) return null;
  const { szamlak, tetelek, kezdo } = await evAdatai(gyulekezetId, ev);
  const kezik = await prisma.szamadasKezi.findMany({ where: { gyulekezetId, ev } });
  const kezi: Record<number, number> = {};
  for (const k of kezik) kezi[k.sor] = baniba(k.osszeg.toString());
  const r = szamadasSzamit({
    szamlak: szamlak.map((s) => ({ id: s.id, kod: s.kod, tipus: s.tipus, nev: s.nev })),
    kezdo,
    tetelek: tetelek.map(calcTetel),
    koltsegvetes: { 0: {}, 1: {}, 2: {}, 3: {} },
    kezi,
    tol: `${ev}-01-01`,
    ig: `${ev}-12-31`,
  });
  return Object.fromEntries(Object.entries(r.sorok).map(([sor, v]) => [Number(sor), lej(v.vegrehajtas)]));
}

const gyulEv = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100) });

const tetelAlap = {
  szamlaId: z.string().min(1),
  datum: z.string().regex(isoDay),
  irany: z.enum(["BEVETEL", "KIADAS"]),
  // negatív (sztornó, pl. visszaírt banki költség) és 0 összeg is könyvelhető, ahogy a hivatalos Excelben
  osszeg: z.number().min(-1_000_000_000).max(1_000_000_000),
  // tétel nélkül csak a 0 összegű, érvénytelenített (ANULAT) bizonylat rögzíthető
  tetelKod: z.string().min(1).nullish(),
  iratszam: z.string().trim().max(60).nullish(),
  iratTipus: z.string().trim().max(40).nullish(),
  nev: z.string().trim().max(2000).nullish(),
  megjegyzes: z.string().trim().max(2000).nullish(),
  magyarazat: z.string().trim().max(300).nullish(),
};

const nullaz = (s: string | null | undefined) => (s === undefined || s === null || s === "" ? null : s);

/**
 * A sorszám (`sor`) kiosztásának sorbaállítási kulcsa: gyülekezet + év. A számla szerinti zár helyett az egész évre sorba állítunk,
 * így az átvezetés (két számla) és az évváltó módosítás is egyetlen kulccsal, holtpont nélkül védett. A sorbaállítás a
 * tranzakció NYITÁSA ELŐTT történik (ld. lib/sorbanAllit.ts): a várakozó kérés nem foglal adatbázis-kapcsolatot, így 20-30
 * párhuzamos felvitelnél sem fogy ki a kapcsolatkészlet (korábban ez 500-as hibákat okozott).
 */
export const konyvelesKulcs = (gyulekezetId: string, ev: number) => `konyveles:${gyulekezetId}:${ev}`;

/** A számla szerinti tanácsadó zár a tranzakción belül (több szerverpéldány esetén is véd; a sorrend mindig számlaazonosító szerinti). */
export async function szamlaZar(tx: { $queryRaw: (q: TemplateStringsArray, ...v: unknown[]) => Promise<unknown> }, szamlaId: string, ev: number) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`konyveles:${szamlaId}:${ev}`}))::text`;
}

/**
 * A számla (év szerinti) legnagyobb sorszáma a papírkosárba tett tételekkel együtt (TORLOTTEKKEL, ld. lib/prisma.ts): így egy
 * visszaállított tétel sorszáma sosem ütközik egy közben felvett újéval.
 */
export async function utolsoSor(tx: { konyvelesiTetel: { aggregate: (a: never) => Promise<{ _max: { sor: number | null } }> } }, where: { gyulekezetId: string; ev: number; szamlaId: string }): Promise<number> {
  const r = await tx.konyvelesiTetel.aggregate({ where: { ...where, ...TORLOTTEKKEL }, _max: { sor: true } } as never);
  return r._max.sor ?? 0;
}

/**
 * Az átvezetés két oldala (kiadás a forrásszámlán, bevétel a célszámlán) egy tranzakcióban. A hívó ellenőrzi a számlákat, és
 * az évi kulcson (konyvelesKulcs) sorba állítva hívja. Visszaadja: [kiadási oldal, bevételi oldal].
 */
export async function atvezetesLetrehoz(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  d: {
    gyulekezetId: string; honnan: { id: string; nev: string; tipus: string }; hova: { id: string; nev: string; tipus: string };
    datum: string; bani: number; iratszam?: string | null; iratTipus?: string | null; megjegyzes?: string | null;
  },
) {
  const { honnan, hova } = d;
  const ev = Number(d.datum.slice(0, 4));
  const magyarazat =
    honnan.tipus === "KASSZA"
      ? `Készpénzletétel a(z) ${hova.nev} számlára`
      : hova.tipus === "KASSZA"
        ? `Készpénzfelvétel a(z) ${honnan.nev} számláról`
        : `Átutalva a(z) ${honnan.nev} számláról a(z) ${hova.nev} számlára`;
  const sorok: Record<string, number> = {};
  for (const sz of [honnan, hova].sort((x, y) => x.id.localeCompare(y.id))) {
    await szamlaZar(tx, sz.id, ev);
    sorok[sz.id] = (await utolsoSor(tx, { gyulekezetId: d.gyulekezetId, ev, szamlaId: sz.id })) + 1;
  }
  const kozos = { gyulekezetId: d.gyulekezetId, ev, datum: napDatum(d.datum), osszeg: (d.bani / 100).toFixed(2), parosId: randomUUID(), iratszam: nullaz(d.iratszam), iratTipus: nullaz(d.iratTipus), megjegyzes: nullaz(d.megjegyzes), magyarazat, nev: null };
  const a = await tx.konyvelesiTetel.create({ data: { ...kozos, szamlaId: honnan.id, partnerSzamlaId: hova.id, irany: "KIADAS", sor: sorok[honnan.id] } });
  const b = await tx.konyvelesiTetel.create({ data: { ...kozos, szamlaId: hova.id, partnerSzamlaId: honnan.id, irany: "BEVETEL", sor: sorok[hova.id] } });
  return [a, b] as const;
}

/** Átvezetésnél az összeg legalább 1 bani (a 0,004 lej kerekítve 0,00 lenne); a tételeknél az Excelhez hasonlóan bármely összeg megadható. */
const osszegHiba = (osszeg: number) => (baniba(osszeg) < 1 ? "Az összeg legalább 0,01 lej legyen" : null);

export async function konyvelesRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  // A NUL karakter (\u0000) az adatbázis szövegmezőibe nem írható (500-as hiba lenne): a törzsben sehol sem fogadjuk el
  app.addHook("preHandler", async (req, reply) => {
    if (req.body && typeof req.body === "object" && JSON.stringify(req.body).includes("\\u0000")) {
      return reply.code(400).send({ error: "Érvénytelen karakter a megadott adatok között" });
    }
  });

  /** A számadás 134 soros hivatalos táblája (egyetlen forrás a felületnek is). */
  app.get("/api/konyveles/tabla", async () => ({
    sorok: SZAMADAS_SOROK,
    csoportok: CSOPORTOK,
    osszegek: OSSZEGEK,
    // Az egyházmegye részére fenntartott tételek küszöbei (az egyházmegye típusának ennél nagyobbnak kell lennie)
    fenntartott: FENNTARTOTT_KUSZOB,
    fenntartottUzenet: FENNTARTOTT_UZENET,
  }));

  /** Az egyházmegye típusa a gyülekezet egyházmegyéjéből (tiltott tételek kényszerítéséhez). */
  async function gyulekezetTipus(gyulekezetId: string) {
    const gy = await prisma.gyulekezet.findUnique({ where: { id: gyulekezetId }, include: { egyhazmegye: { include: { kerulet: true } } } });
    return { gy, ...egyhazmegyeTipus(gy?.egyhazmegye?.nev, gy?.egyhazmegye?.kerulet?.nev) };
  }

  /** Hivatalos fejléc-adatok a nyomtatványokhoz: kerület, egyházmegye, gyülekezet, az egyházmegye típusa és az aláírók nevei. */
  app.get("/api/konyveles/fejlec", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1) }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId } = parsed.data;
    if (!(await hozzaferes(req, reply, gyulekezetId, false))) return;
    const { gy, tipus, ismert } = await gyulekezetTipus(gyulekezetId);
    if (!gy) return reply.code(404).send({ error: "Nem található" });
    const alairok = await suggestSigners(gyulekezetId);
    // A hivatalos nyomtatvány a nevet "Református Egyházközség" / "Református Egyházmegye" nélkül kéri (pl. "Búzásbocsárdi")
    const rovid = (nev: string) => nev.replace(/\s+(Református\s+)?(Egyházközség|Egyházmegye)\s*$/i, "").trim();
    return {
      gyulekezetNev: gy.nev,
      gyulekezetRovid: rovid(gy.nev),
      gyulekezetNevRo: gy.nevRo,
      codFiscal: gy.codFiscal,
      postaiCim: gy.postaiCim,
      megyeKod: gy.megyeKod,
      telepulesHu: gy.telepulesHu,
      telepulesRo: gy.telepulesRo,
      cimRo: gy.cimRo,
      cimHu: gy.publicAddress,
      egyhazmegyeNev: gy.egyhazmegye?.nev ?? null,
      egyhazmegyeRovid: gy.egyhazmegye?.nev ? rovid(gy.egyhazmegye.nev) : null,
      kerulet: keruletFejlec(gy.egyhazmegye?.kerulet?.nev, gy.egyhazmegye?.nev),
      tipus,
      tipusIsmert: ismert,
      // ismeretlen egyházmegyénél nincs kikényszerített tiltás (csak a "*" jelzés)
      tiltott: ismert ? tiltottTetelek(tipus) : [],
      lelkeszNev: alairok.lelkeszNev,
      gondnokNev: alairok.gondnokNev,
      fogondnok: alairok.fogondnok,
    };
  });

  // ---------- számlák ----------
  app.get("/api/konyveles/szamlak", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await hozzaferes(req, reply, gyulekezetId, false))) return;
    if (canEditGyulekezet(req.currentUser!, gyulekezetId)) await kassza(gyulekezetId);
    const szamlak = await prisma.penzSzamla.findMany({ where: { gyulekezetId }, orderBy: { kod: "asc" } });
    const { kezdo, szarmaztatott } = await nyitoEgyenlegek(gyulekezetId, ev, szamlak.map((s) => s.id));
    return {
      szamlak: szamlak
        .sort((a, b) => szamlaSorrend(a.kod, b.kod))
        .map((s) => ({ ...s, kezdoEgyenleg: lej(kezdo[s.id] ?? 0), kezdoSzarmaztatott: szarmaztatott[s.id] ?? true })),
    };
  });

  app.post("/api/konyveles/szamlak", async (req, reply) => {
    const parsed = z
      .object({ gyulekezetId: z.string().min(1), nev: z.string().trim().min(1).max(100), bankNev: z.string().trim().max(100).nullish(), iban: z.string().trim().max(40).nullish(), valuta: z.string().trim().regex(/^[A-Za-z]{3}$/).default("RON") })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const d = parsed.data;
    if (!(await hozzaferes(req, reply, d.gyulekezetId, true))) return;
    // a számla betűjele az első szabad betű; a felvételek gyülekezetenként sorba állnak, az egyedi kulcs ütközése (több szerverpéldány) esetén újrapróbáljuk
    return sorbanAllit(`konyveles-szamla:${d.gyulekezetId}`, async () => {
      for (let kiserlet = 0; kiserlet < 3; kiserlet++) {
        const foglalt = new Set((await prisma.penzSzamla.findMany({ where: { gyulekezetId: d.gyulekezetId }, select: { kod: true } })).map((s) => s.kod));
        const kod = BANK_BETUK.find((b) => b !== KASSZA_KOD && !foglalt.has(b));
        if (!kod) return reply.code(409).send({ error: `Legfeljebb ${BANK_BETUK.length - 1} bankszámla vehető fel` });
        try {
          return await prisma.penzSzamla.create({
            data: { gyulekezetId: d.gyulekezetId, tipus: "BANK", kod, nev: d.nev, bankNev: nullaz(d.bankNev), iban: nullaz(d.iban), valuta: d.valuta.toUpperCase() },
          });
        } catch (err) {
          if ((err as { code?: string }).code !== "P2002") throw err;
        }
      }
      return reply.code(409).send({ error: "A számla felvétele párhuzamos művelet miatt nem sikerült, próbáld újra" });
    });
  });

  app.patch("/api/konyveles/szamlak/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z
      .object({ nev: z.string().trim().min(1).max(100).optional(), bankNev: z.string().trim().max(100).nullish(), iban: z.string().trim().max(40).nullish(), aktiv: z.boolean().optional() })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const sz = await prisma.penzSzamla.findUnique({ where: { id } });
    if (!sz) return reply.code(404).send({ error: "Nem található" });
    if (!(await hozzaferes(req, reply, sz.gyulekezetId, true))) return;
    const d = parsed.data;
    if (d.aktiv === false && sz.tipus === "KASSZA") return reply.code(409).send({ error: "A kassza nem kapcsolható ki" });
    return prisma.penzSzamla.update({
      where: { id },
      data: {
        ...(d.nev !== undefined ? { nev: d.nev } : {}),
        ...(d.bankNev !== undefined ? { bankNev: nullaz(d.bankNev) } : {}),
        ...(d.iban !== undefined ? { iban: nullaz(d.iban) } : {}),
        ...(d.aktiv !== undefined ? { aktiv: d.aktiv } : {}),
      },
    });
  });

  /** Az évi nyitóegyenleg (az előző év záró egyenlege) kézi megadása; `osszeg: null` visszaáll a származtatott értékre. */
  app.put("/api/konyveles/szamlak/:id/kezdo", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ev: z.number().int().min(2000).max(2100), osszeg: z.number().min(-1_000_000_000).max(1_000_000_000).nullable() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const sz = await prisma.penzSzamla.findUnique({ where: { id } });
    if (!sz) return reply.code(404).send({ error: "Nem található" });
    if (!(await hozzaferes(req, reply, sz.gyulekezetId, true))) return;
    const { ev, osszeg } = parsed.data;
    if (osszeg === null) {
      // soronként (audit: a kézzel megadott nyitóegyenleg régi értéke a naplóban megmarad), nem deleteMany-vel
      for (const r of await prisma.penzSzamlaEv.findMany({ where: { szamlaId: id, ev } })) await prisma.penzSzamlaEv.delete({ where: { id: r.id } });
      return { ok: true };
    }
    const kezdoEgyenleg = (baniba(osszeg) / 100).toFixed(2);
    await prisma.penzSzamlaEv.upsert({ where: { szamlaId_ev: { szamlaId: id, ev } }, create: { szamlaId: id, ev, kezdoEgyenleg }, update: { kezdoEgyenleg } });
    return { ok: true };
  });

  // ---------- tételek ----------
  // A leltár követi a könyvelést; ha ez nem sikerül, a könyvelés akkor is megmarad (a sorról kézzel is leltárba vehető)
  const leltar = (id: string, o?: Parameters<typeof leltarSzinkron>[1]) =>
    leltarSzinkron(id, o).catch((err) => {
      app.log.error(err);
      return [] as number[];
    });
  const leltariKod = (...kodok: (string | null | undefined)[]) => kodok.some((k) => LELTAR_KODOK.includes(k ?? ""));

  /** Leltári szám egy leltári kiadáshoz: meglévő tárgyé, a megadott új szám, vagy a következő szabad. */
  app.post("/api/konyveles/tetelek/:id/leltar", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ leltariSzam: z.number().int().min(1).max(1_000_000).nullish() }).safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "A leltári szám 1 és 1 000 000 közötti egész szám legyen" });
    const t = await prisma.konyvelesiTetel.findUnique({ where: { id } });
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await hozzaferes(req, reply, t.gyulekezetId, true))) return;
    const r = await leltarbaVesz(id, parsed.data.leltariSzam ?? null);
    if ("hiba" in r) return reply.code(409).send({ error: r.hiba });
    return r;
  });

  app.get("/api/konyveles/tetelek", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await hozzaferes(req, reply, gyulekezetId, false))) return;
    const { szamlak, tetelek, kezdo, szarmaztatott } = await evAdatai(gyulekezetId, ev);
    // a kiadásokhoz tartozó leltári számok (a kísérőívre ezek kerülnek)
    const leltariSzamok = new Map<string, number[]>();
    for (const x of await prisma.leltarTargy.findMany({ where: { gyulekezetId, konyvelesiTetelId: { not: null } }, select: { konyvelesiTetelId: true, leltariSzam: true }, orderBy: { leltariSzam: "asc" } })) {
      leltariSzamok.set(x.konyvelesiTetelId!, [...(leltariSzamok.get(x.konyvelesiTetelId!) ?? []), x.leltariSzam]);
    }
    return {
      ev,
      szamlak: szamlak.map((s) => ({ id: s.id, kod: s.kod, tipus: s.tipus, nev: s.nev, bankNev: s.bankNev, iban: s.iban, valuta: s.valuta, kezdoEgyenleg: lej(kezdo[s.id] ?? 0), kezdoSzarmaztatott: szarmaztatott[s.id] ?? true })),
      // a kiadási sorszám (Kiad. sz.) számlánként, az évi kiadások időrendjében - menet közben számolva, nincs eltárolva
      tetelek: (() => {
        const kiad = kiadasSzamok(tetelek.map((t) => ({ id: t.id, szamlaId: t.szamlaId, datum: nap(t.datum), sor: t.sor, irany: t.irany, tetelKod: t.tetelKod, partnerSzamlaId: t.partnerSzamlaId })));
        return tetelek.map((t) => ({ ...tetelDto(t), kiadSzam: kiad.get(t.id) ?? null, leltariSzamok: leltariSzamok.get(t.id) ?? [] }));
      })(),
      forrasok: await nyugtaForrasok(tetelek.flatMap((t) => (t.nyugtaId ? [t.nyugtaId] : []))),
    };
  });

  /** A befizetésekből keletkezett sorok forrásai (nyugtánként): ki, miért, mennyit fizetett. */
  async function nyugtaForrasok(idk: string[]) {
    const tetelek = idk.length ? await prisma.nyugtaTetel.findMany({ where: { nyugtaId: { in: idk } }, orderBy: { createdAt: "asc" } }) : [];
    const [jarulek, adomany] = await Promise.all([
      prisma.duesPayment.findMany({ where: { id: { in: tetelek.filter((t) => t.tipus === "JARULEK").map((t) => t.hivatkozasId) } }, select: { id: true, personId: true } }),
      prisma.donation.findMany({ where: { id: { in: tetelek.filter((t) => t.tipus === "ADOMANY").map((t) => t.hivatkozasId) } }, select: { id: true, personId: true } }),
    ]);
    const szemely = new Map([...jarulek, ...adomany].map((p) => [p.id, p.personId]));
    const ki: Record<string, { tipus: string; nev: string; ev: number | null; leiras: string | null; osszeg: number; personId: string | null }[]> = {};
    for (const t of tetelek) {
      (ki[t.nyugtaId!] ??= []).push({
        tipus: t.tipus,
        nev: t.nev,
        ev: t.ev,
        leiras: t.leiras,
        osszeg: lej(baniba(t.osszeg.toString())),
        personId: t.tipus === "NYITO" ? t.hivatkozasId : szemely.get(t.hivatkozasId) ?? null,
      });
    }
    return ki;
  }

  /** Ellenőrzés: a tétel a gyülekezet számlájára, a hivatalos tételkóddal és a helyes irányban készül. */
  async function tetelEllenorzes(gyulekezetId: string, d: { szamlaId: string; irany: "BEVETEL" | "KIADAS"; tetelKod: string }, reply: FastifyReply, ujSzamlara = false, kodValtozott = true) {
    const sz = await prisma.penzSzamla.findUnique({ where: { id: d.szamlaId } });
    if (!sz || sz.gyulekezetId !== gyulekezetId) {
      reply.code(400).send({ error: "Ismeretlen számla" });
      return false;
    }
    if (ujSzamlara && !sz.aktiv) {
      reply.code(400).send({ error: "A számla ki van kapcsolva: arra nem lehet új tételt könyvelni" });
      return false;
    }
    if (d.tetelKod === "") return true; // érvénytelenített bizonylat (0 összeg): csak a számlát ellenőrizzük
    if (!ismertTetelKod(d.tetelKod)) {
      reply.code(400).send({ error: "Ismeretlen költségvetési tétel" });
      return false;
    }
    if (tetelIrany(d.tetelKod) !== d.irany) {
      reply.code(400).send({ error: `A(z) ${d.tetelKod} tétel ${tetelIrany(d.tetelKod) === "BEVETEL" ? "bevételi" : "kiadási"} tétel` });
      return false;
    }
    // Az egyházmegye részére fenntartott tétel (Szamadas Q97-Q101): csak új vagy megváltoztatott tételkódnál (a régi tétel javítható)
    if (kodValtozott && tetelTiltott(d.tetelKod, 1)) {
      const { ismert, tipus } = await gyulekezetTipus(gyulekezetId);
      if (ismert && tetelTiltott(d.tetelKod, tipus)) {
        reply.code(400).send({ error: FENNTARTOTT_UZENET });
        return false;
      }
    }
    return true;
  }

  app.post("/api/konyveles/tetelek", async (req, reply) => {
    // nyugtaAuto: az iratszám a számozás következő száma (a felület a javaslatot nem írta át)
    // megis: a felhasználó látta, hogy hasonló tétel már van, és ez külön tétel
    const parsed = z.object({ gyulekezetId: z.string().min(1), ...tetelAlap, nyugtaAuto: z.boolean().optional(), megis: z.boolean().optional() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const d = parsed.data;
    if (!(await hozzaferes(req, reply, d.gyulekezetId, true))) return;
    if (!ervenyesKonyvelesiNap(d.datum)) return reply.code(400).send({ error: "Érvénytelen dátum" });
    if (!d.tetelKod && d.osszeg !== 0) return reply.code(400).send({ error: "Válassz költségvetési tételt (tétel nélkül csak 0 összegű, érvénytelenített bizonylat rögzíthető)" });
    if (!(await tetelEllenorzes(d.gyulekezetId, { ...d, tetelKod: d.tetelKod ?? "" }, reply, true))) return;
    const ev = Number(d.datum.slice(0, 4));
    const letrehoz = async (tx: Tx, iratszam: string | null) => {
      await szamlaZar(tx, d.szamlaId, ev);
      const utolso = await utolsoSor(tx, { gyulekezetId: d.gyulekezetId, ev, szamlaId: d.szamlaId });
      return tx.konyvelesiTetel.create({
        data: {
          gyulekezetId: d.gyulekezetId,
          szamlaId: d.szamlaId,
          ev,
          datum: napDatum(d.datum),
          sor: utolso + 1,
          irany: d.irany,
          osszeg: (baniba(d.osszeg) / 100).toFixed(2),
          tetelKod: d.tetelKod ?? null,
          iratszam,
          iratTipus: nullaz(d.iratTipus),
          nev: nullaz(d.nev),
          megjegyzes: nullaz(d.megjegyzes),
          magyarazat: nullaz(d.magyarazat),
        },
      });
    };
    // Kézi bevétel nyugtával: ugyanaz a számláló, mint a befizetéseknél
    const nyugtas = d.irany === "BEVETEL" && nyugtaIratTipus(d.iratTipus) && !!(await prisma.nyugtaSzamozas.findUnique({ where: { gyulekezetId: d.gyulekezetId } }));
    // Kettőzés elleni védelem: a számlálóból szám csak akkor fogy, ha a tétel tényleg bekerül
    const marBenne = async (tx: Tx) => {
      if (d.megis || !d.tetelKod) return null;
      const m = await keziDuplikatum(tx, {
        gyulekezetId: d.gyulekezetId, tetelKod: d.tetelKod, bani: baniba(d.osszeg), irany: d.irany, datum: d.datum,
        nev: nullaz(d.nev), iratszam: d.nyugtaAuto ? null : nullaz(d.iratszam?.trim()), iratTipus: nullaz(d.iratTipus),
      });
      if (!m) return null;
      const mi = `${m.iratszam ? `${m.iratszam}. szám, ` : ""}${nap(m.datum)}${m.nev ? `, ${m.nev.split(",")[0]}` : ""}`;
      return { kihagyva: true as const, uzenet: `Már benne van a könyvben (${mi}), nem írtam be újra.`, meglevoId: m.id };
    };
    if (!nyugtas) {
      const uj = await sorbanAllit(konyvelesKulcs(d.gyulekezetId, ev), () => prisma.$transaction(async (tx) => {
        return (await marBenne(tx as unknown as Tx)) ?? tetelDto(await letrehoz(tx as unknown as Tx, nullaz(d.iratszam)));
      }, SOROS_TRANZAKCIO));
      if ("kihagyva" in uj || !leltariKod(uj.tetelKod)) return uj;
      return { ...uj, leltariSzamok: await leltar(uj.id, { letrehoz: true }) };
    }
    return nyugtaTranzakcio(d.gyulekezetId, async (tx) => {
      const van = await marBenne(tx);
      if (van) return van;
      let szam = nullaz(d.iratszam?.trim());
      if (d.nyugtaAuto) szam = await kovetkezoKivetele(tx, d.gyulekezetId);
      else if (szam && ervenyesNyugtaszam(szam)) await szamlaloBeallit(tx, d.gyulekezetId, kovetkezoSzam(szam));
      const figyelmeztetes = szam && (await hasznaltSzam(tx, d.gyulekezetId, szam, null)) ? hasznaltUzenet(szam) : null;
      return { ...tetelDto(await letrehoz(tx, szam)), figyelmeztetes };
    });
  });

  app.patch("/api/konyveles/tetelek/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ...tetelAlap }).partial().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const regi = await prisma.konyvelesiTetel.findUnique({ where: { id } });
    if (!regi) return reply.code(404).send({ error: "Nem található" });
    if (!(await hozzaferes(req, reply, regi.gyulekezetId, true))) return;
    const d = parsed.data;
    if (d.datum !== undefined && !ervenyesKonyvelesiNap(d.datum)) return reply.code(400).send({ error: "Érvénytelen dátum" });
    if (d.osszeg !== undefined && regi.tetelKod === null && regi.partnerSzamlaId !== null) {
      const hiba = osszegHiba(d.osszeg);
      if (hiba) return reply.code(400).send({ error: hiba });
    }
    const atvezetes = regi.tetelKod === null && regi.partnerSzamlaId !== null;
    if (regi.nyugtaId) return befizetesiSorModositas(regi as typeof regi & { nyugtaId: string }, d, reply);

    if (!atvezetes) {
      const ell = { szamlaId: d.szamlaId ?? regi.szamlaId, irany: d.irany ?? regi.irany, tetelKod: (d.tetelKod !== undefined ? d.tetelKod : regi.tetelKod) ?? "" };
      if (!ell.tetelKod && (d.osszeg ?? Number(regi.osszeg)) !== 0) return reply.code(400).send({ error: "Válassz költségvetési tételt" });
      if (!(await tetelEllenorzes(regi.gyulekezetId, ell, reply, d.szamlaId !== undefined && d.szamlaId !== regi.szamlaId, d.tetelKod !== undefined && d.tetelKod !== regi.tetelKod))) return;
    } else if (d.szamlaId !== undefined || d.irany !== undefined || d.tetelKod !== undefined) {
      return reply.code(400).send({ error: "Az átvezetés számlái nem módosíthatók: töröld és vidd fel újra" });
    }

    const kozos = {
      ...(d.datum !== undefined ? { datum: napDatum(d.datum), ev: Number(d.datum.slice(0, 4)) } : {}),
      ...(d.osszeg !== undefined ? { osszeg: (baniba(d.osszeg) / 100).toFixed(2) } : {}),
      ...(d.iratszam !== undefined ? { iratszam: nullaz(d.iratszam) } : {}),
      ...(d.iratTipus !== undefined ? { iratTipus: nullaz(d.iratTipus) } : {}),
      ...(d.nev !== undefined ? { nev: nullaz(d.nev) } : {}),
      ...(d.megjegyzes !== undefined ? { megjegyzes: nullaz(d.megjegyzes) } : {}),
      ...(d.magyarazat !== undefined ? { magyarazat: nullaz(d.magyarazat) } : {}),
    };
    const ujEv = d.datum !== undefined ? Number(d.datum.slice(0, 4)) : regi.ev;
    // évváltáskor a tétel az új év végére kerül a számla sorrendjében (a sor az (év, számla) szerinti sorszám)
    const ujSor = async (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], szamlaId: string) => (await utolsoSor(tx, { gyulekezetId: regi.gyulekezetId, ev: ujEv, szamlaId })) + 1;
    // a sorszámot adó módosítások az ÚJ év kulcsán állnak sorba (a tranzakció előtt), így a párhuzamos felvitelekkel sem ütköznek
    const kulcs = konyvelesKulcs(regi.gyulekezetId, ujEv);
    if (atvezetes && regi.parosId) {
      // az átvezetés két oldala mindig együtt módosul
      await sorbanAllit(kulcs, () => prisma.$transaction(async (tx) => {
        const oldalak = (await tx.konyvelesiTetel.findMany({ where: { parosId: regi.parosId! } })).sort((a, b) => a.szamlaId.localeCompare(b.szamlaId));
        for (const o of oldalak) {
          if (ujEv !== o.ev) await szamlaZar(tx, o.szamlaId, ujEv);
          await tx.konyvelesiTetel.update({ where: { id: o.id }, data: { ...kozos, ...(ujEv !== o.ev ? { sor: await ujSor(tx, o.szamlaId) } : {}) } });
        }
      }, SOROS_TRANZAKCIO));
      const uj = await prisma.konyvelesiTetel.findUnique({ where: { id } });
      return tetelDto(uj!);
    }
    const uj = await sorbanAllit(kulcs, () => prisma.$transaction(async (tx) => {
      const ujSzamla = d.szamlaId ?? regi.szamlaId;
      const sorValt = ujEv !== regi.ev || ujSzamla !== regi.szamlaId;
      if (sorValt) await szamlaZar(tx, ujSzamla, ujEv);
      return tx.konyvelesiTetel.update({
        where: { id },
        data: {
          ...kozos,
          ...(d.szamlaId !== undefined ? { szamlaId: d.szamlaId } : {}),
          ...(d.irany !== undefined ? { irany: d.irany } : {}),
          ...(d.tetelKod !== undefined ? { tetelKod: d.tetelKod } : {}),
          ...(sorValt ? { sor: await ujSor(tx, ujSzamla) } : {}),
        },
      });
    }, SOROS_TRANZAKCIO));
    if (!leltariKod(regi.tetelKod, uj.tetelKod)) return tetelDto(uj);
    return { ...tetelDto(uj), leltariSzamok: await leltar(uj.id, { letrehoz: uj.tetelKod !== regi.tetelKod || uj.irany !== regi.irany, regi }) };
  });

  /**
   * Befizetésekből keletkezett sor javítása: a név, a megjegyzés, a magyarázat, a nyugtaszám és a számla (a nyugta minden
   * sorára) módosítható; az összeg, a tétel, az irány és a dátum a befizetésből jön.
   */
  async function befizetesiSorModositas(
    regi: NonNullable<Awaited<ReturnType<typeof prisma.konyvelesiTetel.findUnique>>> & { nyugtaId: string },
    d: Partial<z.infer<z.ZodObject<typeof tetelAlap>>>,
    reply: FastifyReply,
  ) {
    const valtozott =
      (d.osszeg !== undefined && baniba(d.osszeg) !== baniba(regi.osszeg.toString())) ||
      (d.tetelKod !== undefined && d.tetelKod !== regi.tetelKod) ||
      (d.irany !== undefined && d.irany !== regi.irany) ||
      (d.datum !== undefined && d.datum !== nap(regi.datum)) ||
      (d.iratTipus !== undefined && nullaz(d.iratTipus) !== regi.iratTipus);
    if (valtozott) {
      return reply.code(409).send({
        error: "Ez a tétel befizetésekből keletkezett: az összeg, a tételszám, a dátum és az irat típusa a befizetésnél módosítható (a személy adatlapján / a Temetőnél / az Ajándékoknál).",
      });
    }
    return nyugtaTranzakcio(regi.gyulekezetId, async (tx) => {
      let figyelmeztetes: string | null = null;
      const szamlaValt = d.szamlaId !== undefined && d.szamlaId !== regi.szamlaId;
      const szamValt = d.iratszam !== undefined && nullaz(d.iratszam?.trim()) !== regi.iratszam;
      const ny = (await tx.nyugta.findUnique({ where: { id: regi.nyugtaId }, include: { szamla: true } }))!;
      if (szamlaValt) {
        figyelmeztetes = (await nyugtaModosit(tx, ny.id, { szamlaId: d.szamlaId }, "haUtolso")).figyelmeztetes;
      } else if (szamValt && ny.szamla.tipus === "KASSZA" && ny.szam) {
        const szam = d.iratszam?.trim();
        if (!szam) return reply.code(400).send({ error: "A nyugtaszám nem lehet üres" });
        figyelmeztetes = (await nyugtaModosit(tx, ny.id, { szam }, "haUtolso")).figyelmeztetes;
      }
      const sor = await tx.konyvelesiTetel.update({
        where: { id: regi.id },
        data: {
          // a banki sor iratszáma (pl. a kivonat száma) szabadon írható
          ...(!szamlaValt && szamValt && !(ny.szamla.tipus === "KASSZA" && ny.szam) ? { iratszam: nullaz(d.iratszam) } : {}),
          ...(d.nev !== undefined && nullaz(d.nev) !== regi.nev ? { nev: nullaz(d.nev), nevKezi: true } : {}),
          ...(d.megjegyzes !== undefined && nullaz(d.megjegyzes) !== regi.megjegyzes ? { megjegyzes: nullaz(d.megjegyzes), megjegyzesKezi: true } : {}),
          ...(d.magyarazat !== undefined ? { magyarazat: nullaz(d.magyarazat) } : {}),
        },
      });
      return { ...tetelDto(sor), figyelmeztetes };
    });
  }

  /** Törlés a papírkosárba (visszaállítható); átvezetésnél mindkét oldal együtt. A prisma.delete() valódi törlés volna: puha törlés kell. */
  app.delete("/api/konyveles/tetelek/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const t = await prisma.konyvelesiTetel.findUnique({ where: { id } });
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await hozzaferes(req, reply, t.gyulekezetId, true))) return;
    if (t.nyugtaId) {
      // Befizetésekből keletkezett sor törlése = a nyugta (minden sora) kikerül a könyvelésből; a befizetések megmaradnak,
      // a papírkosárból bármelyik sorát visszaállítva a nyugta újra a könyvelésbe kerül.
      const torolt = await nyugtaTranzakcio(t.gyulekezetId, async (tx) => {
        await tx.nyugta.update({ where: { id: t.nyugtaId! }, data: { konyvelendo: false } });
        const sorok = await tx.konyvelesiTetel.findMany({ where: { nyugtaId: t.nyugtaId! } });
        const mikor = new Date();
        for (const x of sorok) await tx.konyvelesiTetel.update({ where: { id: x.id }, data: { deletedAt: mikor } });
        return sorok.length;
      });
      return { ok: true, torolt };
    }
    const idk = t.parosId ? (await prisma.konyvelesiTetel.findMany({ where: { parosId: t.parosId }, select: { id: true } })).map((x) => x.id) : [id];
    const mikor = new Date();
    // az évi kulcson sorba állítva (ld. konyvelesKulcs): tömeges párhuzamos törlésnél a tranzakciók ne foglalják le a kapcsolatkészletet
    await sorbanAllit(konyvelesKulcs(t.gyulekezetId, t.ev), () => prisma.$transaction(async (tx) => {
      for (const x of idk) await tx.konyvelesiTetel.update({ where: { id: x }, data: { deletedAt: mikor } });
    }, SOROS_TRANZAKCIO));
    if (leltariKod(t.tetelKod)) await leltar(id);
    return { ok: true, torolt: idk.length };
  });

  /** Átvezetés két számla között (készpénzfelvétel / -letétel, banki átutalás): kiadás az egyiken, bevétel a másikon. */
  app.post("/api/konyveles/atvezetes", async (req, reply) => {
    const parsed = z
      .object({
        gyulekezetId: z.string().min(1),
        honnanId: z.string().min(1),
        hovaId: z.string().min(1),
        datum: z.string().regex(isoDay),
        osszeg: z.number().positive().max(1_000_000_000),
        iratszam: z.string().trim().max(60).nullish(),
        iratTipus: z.string().trim().max(40).nullish(),
        megjegyzes: z.string().trim().max(2000).nullish(),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const d = parsed.data;
    if (!(await hozzaferes(req, reply, d.gyulekezetId, true))) return;
    if (d.honnanId === d.hovaId) return reply.code(400).send({ error: "A két számla nem lehet ugyanaz" });
    if (!ervenyesKonyvelesiNap(d.datum)) return reply.code(400).send({ error: "Érvénytelen dátum" });
    const hiba = osszegHiba(d.osszeg);
    if (hiba) return reply.code(400).send({ error: hiba });
    const szamlak = await prisma.penzSzamla.findMany({ where: { id: { in: [d.honnanId, d.hovaId] }, gyulekezetId: d.gyulekezetId } });
    if (szamlak.length !== 2) return reply.code(400).send({ error: "Ismeretlen számla" });
    if (szamlak.some((s) => !s.aktiv)) return reply.code(400).send({ error: "A számla ki van kapcsolva: arra nem lehet új tételt könyvelni" });
    const honnan = szamlak.find((s) => s.id === d.honnanId)!;
    const hova = szamlak.find((s) => s.id === d.hovaId)!;
    // mindkét számla sorszáma az évi kulcson áll sorba, a számlazárak pedig számlaazonosító szerinti rendben (nincs holtpont)
    const adat = { gyulekezetId: d.gyulekezetId, honnan, hova, datum: d.datum, bani: baniba(d.osszeg), iratszam: d.iratszam, iratTipus: d.iratTipus, megjegyzes: d.megjegyzes };
    const ki = await sorbanAllit(konyvelesKulcs(d.gyulekezetId, Number(d.datum.slice(0, 4))), () => prisma.$transaction((tx) => atvezetesLetrehoz(tx, adat), SOROS_TRANZAKCIO));
    return { tetelek: ki.map(tetelDto) };
  });

  // ---------- hibák ----------
  app.get("/api/konyveles/hibak", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await hozzaferes(req, reply, gyulekezetId, false))) return;
    const { szamlak, tetelek, kezdo } = await evAdatai(gyulekezetId, ev);
    const hibak = hibakKeres({
      szamlak: szamlak.map((s) => ({ id: s.id, kod: s.kod, tipus: s.tipus, nev: s.nev })),
      kezdo,
      tetelek: tetelek.map(calcTetel),
      ev,
    });
    return { ev, hibak };
  });

  // ---------- költségvetés ----------
  app.get("/api/konyveles/koltsegvetes", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await hozzaferes(req, reply, gyulekezetId, false))) return;
    const [sorok, jov] = await Promise.all([
      prisma.koltsegvetesSor.findMany({ where: { gyulekezetId, ev } }),
      prisma.koltsegvetesJovahagyas.findMany({ where: { gyulekezetId, ev } }),
    ]);
    const verziok: Record<number, Record<string, number>> = { 0: {}, 1: {}, 2: {}, 3: {} };
    for (const s of sorok) verziok[s.verzio][s.tetelKod] = lej(baniba(s.osszeg.toString()));
    const jovahagyasok: Record<string, { gyulesDatuma: string | null; hatarozatSzam: string | null; iktatoszam: string | null; emeiIktatoszam: string | null }> = {};
    for (const j of jov) jovahagyasok[j.tipus] = { gyulesDatuma: j.gyulesDatuma ? nap(j.gyulesDatuma) : null, hatarozatSzam: j.hatarozatSzam, iktatoszam: j.iktatoszam, emeiIktatoszam: j.emeiIktatoszam };
    // A költségvetés-módosítások három oszlopa (Koltsegvetes F, G, H): előző költségvetés, ez a módosítás, végleges
    const oszlopok: Record<number, { elozo: Record<string, number>; modositas: Record<string, number>; vegleges: Record<string, number> }> = {};
    const baniVerziok: Record<number, Record<string, number>> = {};
    for (const v of [0, 1, 2, 3]) baniVerziok[v] = Object.fromEntries(Object.entries(verziok[v]).map(([k, x]) => [k, baniba(x)]));
    const lejTabla = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, lej(x)]));
    for (const v of [1, 2, 3]) {
      const o = modositasOszlopok(baniVerziok, v);
      oszlopok[v] = { elozo: lejTabla(o.elozo), modositas: lejTabla(o.modositas), vegleges: lejTabla(o.vegleges) };
    }
    return { ev, verziok, oszlopok, jovahagyasok };
  });

  /**
   * Előre kitöltött költségvetés (0) vagy módosítás (1-3) a könyvelt tételekből. Csak olvas: a javaslat akkor kerül be,
   * ha a lelkész a felületen menti.
   */
  app.get("/api/konyveles/koltsegvetes/javaslat", async (req, reply) => {
    const parsed = gyulEv.extend({ verzio: z.coerce.number().int().min(0).max(3) }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev, verzio } = parsed.data;
    if (!(await hozzaferes(req, reply, gyulekezetId, false))) return;

    const ma = new Date().toISOString().slice(0, 10);
    const { ismert, tipus } = await gyulekezetTipus(gyulekezetId);
    const tiltott = new Set(ismert ? tiltottTetelek(tipus) : []);
    const szamlak = await prisma.penzSzamla.findMany({ where: { gyulekezetId } });
    const { kezdo } = await nyitoEgyenlegek(gyulekezetId, ev, szamlak.map((s) => s.id));
    const nyito = (fajta: "KASSZA" | "BANK") => szamlak.filter((s) => s.tipus === fajta).reduce((o, s) => o + (kezdo[s.id] ?? 0), 0);
    const tetelek = async (tol: string, ig: string) =>
      (await prisma.konyvelesiTetel.findMany({ where: { gyulekezetId, datum: { gte: napDatum(tol), lte: napDatum(ig) } } })).map(calcTetel);
    const terv = async (terEv: number, eddig: number) => {
      const o: Osszegek = {};
      for (const s of await prisma.koltsegvetesSor.findMany({ where: { gyulekezetId, ev: terEv, verzio: { lt: eddig } } })) {
        o[s.tetelKod] = (o[s.tetelKod] ?? 0) + baniba(s.osszeg.toString());
      }
      return o;
    };
    const lejben = (o: Osszegek) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, lej(x)]));

    if (verzio === 0) {
      // az utolsó 12 hónap, de legkésőbb az előző év végéig
      const ig = ma < `${ev - 1}-12-31` ? ma : `${ev - 1}-12-31`;
      const d = napDatum(ig);
      d.setUTCFullYear(d.getUTCFullYear() - 1);
      d.setUTCDate(d.getUTCDate() + 1);
      const tol = d.toISOString().slice(0, 10);
      const elso = await prisma.konyvelesiTetel.findFirst({ where: { gyulekezetId }, orderBy: { datum: "asc" } });
      d.setUTCDate(d.getUTCDate() + 31);
      const teny = tenyKodonkent(await tetelek(tol, ig), tol, ig);
      const elozoTerv = await terv(ev - 1, 4);
      const sorok = kezdoJavaslat({ teny, elozoTerv, teljesIdoszak: !!elso && elso.datum <= d, nyitoKassza: nyito("KASSZA"), nyitoBank: nyito("BANK"), tiltott });
      return { sorok: lejben(sorok), teny: lejben(teny), tol, ig };
    }

    const tol = `${ev}-01-01`;
    const ig = ma < `${ev}-12-31` ? ma : `${ev}-12-31`;
    const elozo = await terv(ev, verzio);
    // kezdő költségvetés nélkül nincs mihez képest módosítani; a még el nem kezdett évnek nincs ténye
    if (Object.keys(elozo).length === 0 || ig < tol) return { sorok: {}, teny: {}, tol, ig };
    const teny = tenyKodonkent(await tetelek(tol, ig), tol, ig);
    let hatralevo: Osszegek = {};
    if (ig < `${ev}-12-31`) {
      const innen = napDatum(`${ev - 1}${ig.slice(4)}`);
      innen.setUTCDate(innen.getUTCDate() + 1);
      const [h1, h2] = [innen.toISOString().slice(0, 10), `${ev - 1}-12-31`];
      hatralevo = tenyKodonkent(await tetelek(h1, h2), h1, h2);
    }
    const sorok = modositasJavaslat({ terv: elozo, teny, hatralevo, nyitoKassza: nyito("KASSZA"), nyitoBank: nyito("BANK"), tiltott });
    return { sorok: lejben(sorok), teny: lejben(teny), tol, ig };
  });

  /**
   * Egy költségvetési verzió (0 = kezdő, 1-3 = módosítás) összes tételének felülírása; a 0 összeg törli a sort.
   * A már mentett verzió zárolt (a kinyomtatott példány egyezzen az alkalmazással): csak `feloldva` jelzéssel írható felül.
   */
  app.put("/api/konyveles/koltsegvetes", async (req, reply) => {
    const parsed = z
      .object({ gyulekezetId: z.string().min(1), ev: z.number().int().min(2000).max(2100), verzio: z.number().int().min(0).max(3), feloldva: z.boolean().optional(), sorok: z.record(z.string(), z.number().min(-1_000_000_000).max(1_000_000_000)) })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev, verzio, sorok, feloldva } = parsed.data;
    if (!(await hozzaferes(req, reply, gyulekezetId, true))) return;
    for (const kod of Object.keys(sorok)) {
      if (!ismertTetelKod(kod) && kod !== "S2" && kod !== "S3") return reply.code(400).send({ error: `Ismeretlen tétel: ${kod}` });
    }
    // Az egyházmegye részére fenntartott tételre az egyházközség nem tervezhet (a már eltárolt összeg változatlanul hagyható)
    const { ismert, tipus } = await gyulekezetTipus(gyulekezetId);
    if (ismert) {
      const regi = await prisma.koltsegvetesSor.findMany({ where: { gyulekezetId, ev, verzio } });
      for (const [kod, osszeg] of Object.entries(sorok)) {
        if (baniba(osszeg) === 0 || !tetelTiltott(kod, tipus)) continue;
        const eddigi = regi.find((r) => r.tetelKod === kod);
        if (!eddigi || baniba(eddigi.osszeg.toString()) !== baniba(osszeg)) return reply.code(400).send({ error: `${kod}: ${FENNTARTOTT_UZENET}` });
      }
    }
    const zarolt = await sorbanAllit(`konyveles-kv:${gyulekezetId}:${ev}:${verzio}`, () => prisma.$transaction(async (tx) => {
      // Soronként írjuk át (a deleteMany az audit naplóba nem kerülne be): a megváltozott/törölt régi összeg így visszakereshető
      const regiSorok = await tx.koltsegvetesSor.findMany({ where: { gyulekezetId, ev, verzio } });
      if (regiSorok.length > 0 && !feloldva) return true;
      const ujak = new Map(Object.entries(sorok).filter(([, o]) => baniba(o) !== 0).map(([k, o]) => [k, (baniba(o) / 100).toFixed(2)]));
      for (const r of regiSorok) {
        const uj = ujak.get(r.tetelKod);
        if (uj === undefined) await tx.koltsegvetesSor.delete({ where: { id: r.id } });
        else if (baniba(r.osszeg.toString()) !== baniba(uj)) await tx.koltsegvetesSor.update({ where: { id: r.id }, data: { osszeg: uj } });
        ujak.delete(r.tetelKod);
      }
      for (const [tetelKod, osszeg] of ujak) await tx.koltsegvetesSor.create({ data: { gyulekezetId, ev, verzio, tetelKod, osszeg } });
      return false;
    }, SOROS_TRANZAKCIO));
    if (zarolt) return reply.code(409).send({ error: "A mentett költségvetés zárolva van. Előbb oldd fel, utána módosítható." });
    return { ok: true };
  });

  app.put("/api/konyveles/jovahagyas", async (req, reply) => {
    const parsed = z
      .object({
        gyulekezetId: z.string().min(1),
        ev: z.number().int().min(2000).max(2100),
        tipus: z.enum(["KV0", "KV1", "KV2", "KV3", "SZAMADAS"]),
        gyulesDatuma: z.string().regex(isoDay).nullish(),
        hatarozatSzam: z.string().trim().max(40).nullish(),
        iktatoszam: z.string().trim().max(40).nullish(),
        emeiIktatoszam: z.string().trim().max(40).nullish(),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const d = parsed.data;
    if (!(await hozzaferes(req, reply, d.gyulekezetId, true))) return;
    if (d.gyulesDatuma && !ervenyesNap(d.gyulesDatuma)) return reply.code(400).send({ error: "Érvénytelen dátum" });
    const adat = { gyulesDatuma: d.gyulesDatuma ? napDatum(d.gyulesDatuma) : null, hatarozatSzam: nullaz(d.hatarozatSzam), iktatoszam: nullaz(d.iktatoszam), emeiIktatoszam: nullaz(d.emeiIktatoszam) };
    await prisma.koltsegvetesJovahagyas.upsert({
      where: { gyulekezetId_ev_tipus: { gyulekezetId: d.gyulekezetId, ev: d.ev, tipus: d.tipus } },
      create: { gyulekezetId: d.gyulekezetId, ev: d.ev, tipus: d.tipus, ...adat },
      update: adat,
    });
    return { ok: true };
  });

  // ---------- számadás ----------
  const szamadasLekeres = z.object({
    gyulekezetId: z.string().min(1),
    ev: z.coerce.number().int().min(2000).max(2100),
    tol: z.string().regex(isoDay).optional(),
    ig: z.string().regex(isoDay).optional(),
  });

  app.get("/api/konyveles/szamadas", async (req, reply) => {
    const parsed = szamadasLekeres.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    const tol = parsed.data.tol ?? `${ev}-01-01`;
    const ig = parsed.data.ig ?? `${ev}-12-31`;
    if (!ervenyesNap(tol) || !ervenyesNap(ig)) return reply.code(400).send({ error: "Érvénytelen dátum" });
    if (Number(tol.slice(0, 4)) !== ev || Number(ig.slice(0, 4)) !== ev) return reply.code(400).send({ error: `Az időszak a(z) ${ev}. évre essen` });
    if (tol > ig) return reply.code(400).send({ error: "A kezdő nap nem lehet a záró nap után" });
    if (!(await hozzaferes(req, reply, gyulekezetId, false))) return;

    const { szamlak, tetelek, kezdo } = await evAdatai(gyulekezetId, ev);
    const [kvSorok, kezik, jov] = await Promise.all([
      prisma.koltsegvetesSor.findMany({ where: { gyulekezetId, ev } }),
      prisma.szamadasKezi.findMany({ where: { gyulekezetId, ev } }),
      prisma.koltsegvetesJovahagyas.findMany({ where: { gyulekezetId, ev, tipus: "SZAMADAS" } }),
    ]);
    const koltsegvetes: Record<number, Record<string, number>> = { 0: {}, 1: {}, 2: {}, 3: {} };
    for (const s of kvSorok) koltsegvetes[s.verzio][s.tetelKod] = baniba(s.osszeg.toString());
    const kezi: Record<number, number> = {};
    for (const k of kezik) kezi[k.sor] = baniba(k.osszeg.toString());

    const calcSzamlak = szamlak.map((s) => ({ id: s.id, kod: s.kod, tipus: s.tipus, nev: s.nev }));
    const calcTetelek = tetelek.map(calcTetel);
    const r = szamadasSzamit({ szamlak: calcSzamlak, kezdo, tetelek: calcTetelek, koltsegvetes, kezi, tol, ig });
    const hibak = hibakKeres({ szamlak: calcSzamlak, kezdo, tetelek: calcTetelek, ev });

    const sorok: Record<number, { vegrehajtas: number; prevederi: number; verziok: number[]; elteres: number }> = {};
    for (const [sor, v] of Object.entries(r.sorok)) {
      sorok[Number(sor)] = { vegrehajtas: lej(v.vegrehajtas), prevederi: lej(v.prevederi), verziok: v.verziok.map(lej), elteres: lej(v.elteres) };
    }
    const kul: Record<string, number> = {};
    for (const [id, b] of Object.entries(r.zaroEgyenleg)) kul[id] = lej(b);
    const j = jov[0];
    return {
      ev,
      tol,
      ig,
      sorok,
      kassza: lej(r.kassza),
      bank: lej(r.bank),
      zaroEgyenleg: kul,
      egyenlegKulonbseg: lej(r.egyenlegKulonbseg),
      kezi: Object.fromEntries(Object.entries(kezi).map(([k, v]) => [k, lej(v)])),
      kezikMegjegyzes: Object.fromEntries(kezik.filter((k) => k.megjegyzes).map((k) => [k.sor, k.megjegyzes])),
      hibakSzama: hibak.filter((h) => h.szint === "hiba").length,
      figyelmeztetesekSzama: hibak.filter((h) => h.szint === "figyelmeztetes").length,
      jovahagyas: j ? { gyulesDatuma: j.gyulesDatuma ? nap(j.gyulesDatuma) : null, hatarozatSzam: j.hatarozatSzam, iktatoszam: j.iktatoszam, emeiIktatoszam: j.emeiIktatoszam } : null,
    };
  });

  /** A számadás kézzel beírt sorai (117-127. tartozások, 129-133. kintlevőségek). */
  app.put("/api/konyveles/szamadas/kezi", async (req, reply) => {
    const parsed = z
      .object({ gyulekezetId: z.string().min(1), ev: z.number().int().min(2000).max(2100), sor: z.number().int(), osszeg: z.number().min(0).max(1_000_000_000), megjegyzes: z.string().trim().max(300).nullish() })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const d = parsed.data;
    if (!(await hozzaferes(req, reply, d.gyulekezetId, true))) return;
    const s = SZAMADAS_SOROK.find((x) => x.sor === d.sor);
    if (!s || s.tipus !== "kezi") return reply.code(400).send({ error: "Ez a sor nem írható be kézzel" });
    const osszeg = (baniba(d.osszeg) / 100).toFixed(2);
    await prisma.szamadasKezi.upsert({
      where: { gyulekezetId_ev_sor: { gyulekezetId: d.gyulekezetId, ev: d.ev, sor: d.sor } },
      create: { gyulekezetId: d.gyulekezetId, ev: d.ev, sor: d.sor, osszeg, megjegyzes: nullaz(d.megjegyzes) },
      update: { osszeg, megjegyzes: nullaz(d.megjegyzes) },
    });
    return { ok: true };
  });

  // ---------- csoportnapló ----------
  /**
   * A csoportnapló adatai (Kimutatasok_2027.xlsx "Csoportnaplo"): egy költségvetési tétel összes bevétele és kiadása az évben,
   * vagy - tétel nélkül - a szűrőszövegre (név + megjegyzés + román magyarázat, "?" és "*" jokerrel) illeszkedő összes tétel.
   * Az átvezetések a saját 30x.xx / 40x.xx szimbólumukkal szerepelnek, és külön tételként ki is választhatók.
   */
  app.get("/api/konyveles/csoportnaplo", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100), tetel: z.string().trim().max(10).optional(), szuro: z.string().max(100).optional() }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev, tetel, szuro } = parsed.data;
    if (!(await hozzaferes(req, reply, gyulekezetId, false))) return;
    const { szamlak, tetelek } = await evAdatai(gyulekezetId, ev);
    const kodSzerint = new Map(szamlak.map((s) => [s.id, s.kod]));
    const rendezett = [...tetelek].sort((a, b) => {
      const na = nap(a.datum);
      const nb = nap(b.datum);
      if (na !== nb) return na < nb ? -1 : 1;
      const ka = kodSzerint.get(a.szamlaId) ?? "";
      const kb = kodSzerint.get(b.szamlaId) ?? "";
      if (ka !== kb) return szamlaSorrend(ka, kb);
      return a.sor - b.sor;
    });
    const sorok = [];
    for (const t of rendezett) {
      const atv = t.tetelKod === null && t.partnerSzamlaId !== null;
      const sajat = kodSzerint.get(t.szamlaId) ?? "";
      const partner = t.partnerSzamlaId ? (kodSzerint.get(t.partnerSzamlaId) ?? "") : "";
      const kod = atv ? atvezetesKod(t.irany, t.irany === "BEVETEL" ? partner : sajat, t.irany === "BEVETEL" ? sajat : partner) : t.tetelKod;
      if (!kod) continue;
      if (tetel && kod !== tetel) continue;
      const ro = atv ? atvezetesNev(t.irany, t.irany === "BEVETEL" ? partner : sajat, t.irany === "BEVETEL" ? sajat : partner).ro : (t.magyarazat ?? SOR_KOD_SZERINT.get(kod)?.ro ?? "");
      const szoveg = `${t.nev ?? ""}${t.megjegyzes ?? ""}${ro}`;
      if (szuro && !jokerEgyezik(szuro, szoveg)) continue;
      sorok.push({ id: t.id, datum: nap(t.datum), szamla: sajat, irat: t.iratTipus ?? "", iratszam: t.iratszam ?? "", nev: t.nev ?? "", megjegyzes: t.megjegyzes ?? "", ro, irany: t.irany, osszeg: lej(baniba(t.osszeg.toString())), tetelKod: kod, atvezetes: atv });
    }
    return { ev, tetel: tetel ?? null, szuro: szuro ?? "", sorok };
  });

  // ---------- deviza: év végi átértékelés ----------
  /**
   * Év végi (december 31-i) átértékelés devizaszámlán (Sugo.pdf 9-10. o.): a devizaegyenleg lej értéke az év végi (MNB/BNR)
   * árfolyamon; a könyvelt lej egyenleggel való különbözet árfolyamnyereség (103.04 bevétel) vagy -veszteség (203.03 kiadás).
   * `rogzit: false` esetén csak javaslat, `true` esetén a tételt is felveszi december 31-i dátummal.
   */
  app.post("/api/konyveles/atertekeles", async (req, reply) => {
    const parsed = z
      .object({
        gyulekezetId: z.string().min(1),
        szamlaId: z.string().min(1),
        ev: z.number().int().min(2000).max(2100),
        arfolyam: z.number().positive().max(1_000_000),
        devizaEgyenleg: z.number().min(-1_000_000_000).max(1_000_000_000),
        rogzit: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const d = parsed.data;
    if (!(await hozzaferes(req, reply, d.gyulekezetId, d.rogzit))) return;
    const sz = await prisma.penzSzamla.findUnique({ where: { id: d.szamlaId } });
    if (!sz || sz.gyulekezetId !== d.gyulekezetId) return reply.code(400).send({ error: "Ismeretlen számla" });
    if (sz.tipus !== "BANK" || sz.valuta.toUpperCase() === "RON") return reply.code(400).send({ error: "Az átértékelés csak devizaszámlán végezhető" });
    if (d.rogzit && !sz.aktiv) return reply.code(400).send({ error: "A számla ki van kapcsolva: arra nem lehet új tételt könyvelni" });
    const { tetelek, kezdo } = await evAdatai(d.gyulekezetId, d.ev);
    const konyvBani = szamlaEgyenleg(kezdo[sz.id] ?? 0, tetelek.map(calcTetel), sz.id, { ig: `${d.ev}-12-31` });
    const r = atertekeles(baniba(d.devizaEgyenleg), d.arfolyam, konyvBani);
    if (!r) return reply.code(400).send({ error: "Érvénytelen árfolyam" });
    const javaslat = { ertek: lej(r.ertekBani), konyvEgyenleg: lej(konyvBani), kulonbseg: lej(r.kulonbsegBani), irany: r.irany, tetelKod: r.tetelKod, osszeg: lej(r.osszegBani), valuta: sz.valuta, rogzitve: false as boolean };
    if (!d.rogzit || !r.irany || !r.tetelKod) return javaslat;
    const forint = (v: number, t: number) => v.toLocaleString("hu-HU", { minimumFractionDigits: t, maximumFractionDigits: t });
    const megjegyzes = `Év végi átértékelés: ${forint(d.devizaEgyenleg, 2)} ${sz.valuta} × ${forint(d.arfolyam, 4)} = ${forint(lej(r.ertekBani), 2)} lej (könyvelt: ${forint(lej(konyvBani), 2)} lej)`;
    const datum = `${d.ev}-12-31`;
    const irany = r.irany;
    const tetelKod = r.tetelKod;
    await sorbanAllit(konyvelesKulcs(d.gyulekezetId, d.ev), () => prisma.$transaction(async (tx) => {
      await szamlaZar(tx, sz.id, d.ev);
      const utolso = await utolsoSor(tx, { gyulekezetId: d.gyulekezetId, ev: d.ev, szamlaId: sz.id });
      await tx.konyvelesiTetel.create({
        data: {
          gyulekezetId: d.gyulekezetId,
          szamlaId: sz.id,
          ev: d.ev,
          datum: napDatum(datum),
          sor: utolso + 1,
          irany,
          osszeg: (r.osszegBani / 100).toFixed(2),
          tetelKod,
          nev: "Év végi átértékelés",
          megjegyzes,
        },
      });
    }, SOROS_TRANZAKCIO));
    return { ...javaslat, rogzitve: true };
  });
}
