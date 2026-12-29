import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma, TORLOTTEKKEL } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { gyulHozzaferes, isoNap, napDatum, napSzoveg, nulSzuro, nullaz } from "../lib/gyulHozzaferes.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { baniba, ervenyesNap } from "./konyvelesCalc.js";
import { ertekBani, mennyisegMilli, mennyisegSzoveg } from "./raktarCalc.js";
import { raktarVagyonleltarOsszes } from "./raktar.routes.js";
import { jelentesFaj, leltarCsv, leltarJelentesSorok, leltariv, leltarVagyonleltar, selejtezettMilli, type LeltarAdat, type LeltarCsoport } from "./leltarCalc.js";
import { keruletFejlec } from "../lib/fenntartottTetel.js";
import { nyitoEgyenlegek, szamadasVegrehajtas } from "./konyveles.routes.js";

/**
 * VAGYONLELTÁR - az egyházkerületi adminisztrációs szabályzat (X. Leltárak) szerint: három csoport (Ingatlanok, Ingóságok, Kis
 * értékű leltári tárgyak), a leltári szám a csoporttól függetlenül gyülekezetenként egyedi, a leltárból leírni CSAK presbiteri
 * határozattal (selejtezés) lehet; klenódium, textília, történeti értékű irat és könyv nem selejtezhető.
 *
 * A selejtezés (LeltarSelejtezes) nem törölhető, a tévesen rögzített sztornózható. A tárgy törlése (papírkosár) kizárólag a
 * tévesen felvett tételre való: amíg érvényes selejtezése van, nem törölhető. A papírkosárban lévő tárgy a leltári számát
 * megtartja (nem osztjuk ki újra).
 */

export const LELTAR_MAX_MENNYISEG = 10_000_000;
export const LELTAR_MAX_EGYSEGERTEK = 1_000_000_000;
export const LELTAR_MAX_ERTEK = 10_000_000_000;
export const LELTAR_MAX_SZAM = 1_000_000;

interface TargySor {
  id: string; gyulekezetId: string; leltariSzam: number; csoport: LeltarCsoport; megnevezes: string; leiras: string | null;
  mertekEgyseg: string; mennyiseg: unknown; egysegErtek: unknown; beszerzesDatuma: Date | null; beszerzesModja: string | null;
  hely: string | null; megjegyzes: string | null; vedett: boolean; deletedAt: Date | null;
  selejtezesek: { id: string; mennyiseg: unknown; hatarozatSzam: string; hatarozatDatuma: Date; ok: string | null; sztorno: boolean; sztornoOk: string | null }[];
}

const SELEJTEZESEKKEL = { selejtezesek: { orderBy: [{ hatarozatDatuma: "asc" as const }, { createdAt: "asc" as const }] } };

function calcAdat(t: TargySor): LeltarAdat {
  return {
    id: t.id, leltariSzam: t.leltariSzam, csoport: t.csoport, megnevezes: t.megnevezes, leiras: t.leiras, mertekEgyseg: t.mertekEgyseg,
    milli: mennyisegMilli(t.mennyiseg), egysegBani: baniba(t.egysegErtek), beszerzesDatuma: t.beszerzesDatuma ? napSzoveg(t.beszerzesDatuma) : null,
    beszerzesModja: t.beszerzesModja, hely: t.hely, megjegyzes: t.megjegyzes, vedett: t.vedett,
    selejtezesek: t.selejtezesek.map((s) => ({
      milli: mennyisegMilli(s.mennyiseg), hatarozatSzam: s.hatarozatSzam, hatarozatDatuma: napSzoveg(s.hatarozatDatuma), ok: s.ok, sztorno: s.sztorno,
    })),
  };
}

function dto(t: TargySor) {
  const c = calcAdat(t);
  const sel = selejtezettMilli(c);
  const marad = Math.max(0, c.milli - sel);
  return {
    id: t.id, leltariSzam: c.leltariSzam, csoport: c.csoport, megnevezes: c.megnevezes, leiras: c.leiras, mertekEgyseg: c.mertekEgyseg,
    mennyiseg: c.milli / 1000, mennyisegSzoveg: mennyisegSzoveg(c.milli), selejtezett: sel / 1000,
    maradek: marad / 1000, maradekSzoveg: mennyisegSzoveg(marad), egysegErtek: c.egysegBani / 100,
    beszerzesiErtek: ertekBani(c.milli, c.egysegBani) / 100, ertek: ertekBani(marad, c.egysegBani) / 100,
    beszerzesDatuma: c.beszerzesDatuma, beszerzesModja: c.beszerzesModja, hely: c.hely, megjegyzes: c.megjegyzes, vedett: c.vedett,
    selejtezesek: t.selejtezesek.map((s) => {
      const milli = mennyisegMilli(s.mennyiseg);
      return {
        id: s.id, mennyiseg: milli / 1000, mennyisegSzoveg: mennyisegSzoveg(milli), ertek: ertekBani(milli, c.egysegBani) / 100,
        hatarozatSzam: s.hatarozatSzam, hatarozatDatuma: napSzoveg(s.hatarozatDatuma), ok: s.ok, sztorno: s.sztorno, sztornoOk: s.sztornoOk,
      };
    }),
  };
}

/** A gyülekezet leltárának (nem törölt) tárgyai a selejtezésekkel. */
async function targyak(gyulekezetId: string): Promise<TargySor[]> {
  return (await prisma.leltarTargy.findMany({ where: { gyulekezetId }, include: SELEJTEZESEKKEL, orderBy: { leltariSzam: "asc" } })) as unknown as TargySor[];
}

const maEv = () => new Date().getFullYear();
const datumTartomanyban = (s: string, tol: number) => ervenyesNap(s) && Number(s.slice(0, 4)) >= tol && Number(s.slice(0, 4)) <= 2100;

const mennyisegMezo = z
  .number()
  .refine((n) => Math.round(n * 1000) >= 1 && n <= LELTAR_MAX_MENNYISEG && Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6, "pozitív, legfeljebb három tizedes");
const ertekMezo = z
  .number()
  .refine((n) => n >= 0 && n <= LELTAR_MAX_EGYSEGERTEK && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "nem negatív, legfeljebb két tizedes");

const targyMezok = {
  leltariSzam: z.number().int().min(1).max(LELTAR_MAX_SZAM),
  csoport: z.enum(["INGATLAN", "INGOSAG", "KIS_ERTEKU"]),
  megnevezes: z.string().trim().min(1).max(300),
  leiras: z.string().trim().max(2000).nullish(),
  mertekEgyseg: z.string().trim().min(1).max(30),
  mennyiseg: mennyisegMezo,
  egysegErtek: ertekMezo,
  beszerzesDatuma: z.union([z.string().regex(isoNap), z.literal("")]).nullish(),
  beszerzesModja: z.string().trim().max(100).nullish(),
  hely: z.string().trim().max(200).nullish(),
  megjegyzes: z.string().trim().max(1000).nullish(),
  vedett: z.boolean(),
};

function parseHiba(err: z.ZodError): string {
  const mezo = String(err.issues[0]?.path[0] ?? "");
  const szoveg: Record<string, string> = {
    leltariSzam: "A leltári szám 1 és 1 000 000 közötti egész szám legyen",
    csoport: "Válaszd ki a csoportot",
    megnevezes: "A megnevezés kötelező (legfeljebb 300 karakter)",
    mertekEgyseg: "A mértékegység kötelező",
    mennyiseg: "A mennyiség legyen nullánál nagyobb, legfeljebb három tizedessel",
    egysegErtek: "Az egységérték nem negatív összeg legyen, legfeljebb két tizedessel",
    beszerzesDatuma: "A beszerzés dátuma érvénytelen (ÉÉÉÉ-HH-NN)",
    hatarozatSzam: "A presbiteri határozat száma kötelező",
    hatarozatDatuma: "A presbiteri határozat dátuma kötelező",
  };
  return szoveg[mezo] ?? "Hibás adatok";
}

const tulNagyErtek = (mennyiseg: number, egysegErtek: number) => mennyiseg * egysegErtek > LELTAR_MAX_ERTEK;
const gyul = z.object({ gyulekezetId: z.string().min(1) });

/** A gyülekezet leltárát módosító műveletek egymás után futnak (számkiosztás, selejtezhető mennyiség). */
function leltarMuvelet<T>(gyulekezetId: string, fn: (tx: any) => Promise<T>): Promise<T> {
  return sorbanAllit(`leltar:${gyulekezetId}`, () =>
    prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`leltar:${gyulekezetId}`}))::text`;
      return fn(tx);
    }, SOROS_TRANZAKCIO),
  );
}

type Eredmeny = { hiba: string; kod?: number } | { id: string };

/**
 * A vagyonleltári jelentés (Vagyonleltari_jel lap) és a leltárkönyv-összesítő (Reg_Inv lap) további adatai: fejléc, soronkénti
 * leltári értékek, pénztár és bankszámlák, tartozások és kinnlevőségek. Az összegek lejben.
 */
async function jelentesAdat(gyulekezetId: string, ev: number, datum: string, lista: LeltarAdat[]) {
  const gy = await prisma.gyulekezet.findUnique({ where: { id: gyulekezetId }, include: { egyhazmegye: { include: { kerulet: true } } } });
  const megye = gy?.egyhazmegye?.nev?.trim() ?? "";
  const kiraly = keruletFejlec(gy?.egyhazmegye?.kerulet?.nev, megye).startsWith("KIRÁLY");

  const sorok = Object.fromEntries(
    Object.entries(leltarJelentesSorok(lista, `${ev}-01-01`, datum)).map(([faj, s]) => [
      faj,
      { elozo: s.elozoEgyenlegBani / 100, bevetel: s.bevetelBani / 100, kiadas: s.kiadasBani / 100, egyenleg: s.egyenlegBani / 100 },
    ]),
  );

  // pénztár és bank: évi nyitóegyenleg + a napig könyvelt tételek (az átvezetés nem bevétel és nem kiadás)
  const szamlak = await prisma.penzSzamla.findMany({ where: { gyulekezetId }, orderBy: { kod: "asc" } });
  const { kezdo } = await nyitoEgyenlegek(gyulekezetId, ev, szamlak.map((s) => s.id));
  const tetelek = await prisma.konyvelesiTetel.findMany({
    where: { gyulekezetId, ev, datum: { lte: napDatum(datum) } },
    select: { szamlaId: true, irany: true, osszeg: true, tetelKod: true, partnerSzamlaId: true },
  });
  let bevetelBani = 0;
  let kiadasBani = 0;
  const egyenleg = new Map(szamlak.map((s) => [s.id, kezdo[s.id] ?? 0]));
  for (const t of tetelek) {
    const bani = baniba(t.osszeg.toString());
    egyenleg.set(t.szamlaId, (egyenleg.get(t.szamlaId) ?? 0) + (t.irany === "BEVETEL" ? bani : -bani));
    if (t.tetelKod === null && t.partnerSzamlaId !== null) continue;
    if (t.irany === "BEVETEL") bevetelBani += bani;
    else kiadasBani += bani;
  }
  const nyitoBani = szamlak.reduce((o, s) => o + (kezdo[s.id] ?? 0), 0);
  const zaroBani = [...egyenleg.values()].reduce((o, v) => o + v, 0);

  // a tartozás (116. sor) és a kinnlevőség (128. sor) a számadás kézzel kitöltött soraiból
  const [most, elozo] = await Promise.all([szamadasVegrehajtas(gyulekezetId, ev), szamadasVegrehajtas(gyulekezetId, ev - 1)]);

  return {
    egyhazkerulet: `${kiraly ? "Királyhágómelléki" : "Erdélyi"} Református Egyházkerület`,
    egyhazmegye: !megye || /egyházmegye/i.test(megye) ? megye : `${megye} Református Egyházmegye`,
    sorok,
    penz: { elozo: nyitoBani / 100, bevetel: bevetelBani / 100, kiadas: kiadasBani / 100, egyenleg: zaroBani / 100 },
    szamlak: szamlak
      .map((s) => ({ tipus: s.tipus as string, nev: s.nev, egyenleg: (egyenleg.get(s.id) ?? 0) / 100, aktiv: s.aktiv }))
      .filter((s) => s.aktiv || s.egyenleg !== 0),
    tartozas: { elozo: elozo?.[116] ?? 0, egyenleg: most?.[116] ?? 0 },
    kinnlevoseg: { elozo: elozo?.[128] ?? 0, egyenleg: most?.[128] ?? 0 },
  };
}

export async function leltarRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  nulSzuro(app);

  /** A leltár minden tétele (a leselejtezettek is) és a következő szabad leltári szám. */
  app.get("/api/leltar", async (req, reply) => {
    const parsed = gyul.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const lista = await targyak(gyulekezetId);
    const max = await prisma.leltarTargy.aggregate({ where: { gyulekezetId, ...TORLOTTEKKEL }, _max: { leltariSzam: true } });
    return { targyak: lista.map(dto), kovetkezoSzam: (max._max.leltariSzam ?? 0) + 1 };
  });

  /** A foglalt leltári szám magyarázata (a papírkosárban lévő tárgy is foglalja). */
  async function szamFoglalt(tx: any, gyulekezetId: string, leltariSzam: number, kiveve?: string): Promise<string | null> {
    const masik = await tx.leltarTargy.findFirst({ where: { gyulekezetId, leltariSzam, ...(kiveve ? { id: { not: kiveve } } : {}), ...TORLOTTEKKEL } });
    if (!masik) return null;
    return masik.deletedAt
      ? `A(z) ${leltariSzam}. leltári szám a papírkosárban lévő tételé („${masik.megnevezes}”): állítsd vissza onnan, vagy adj másik számot`
      : `A(z) ${leltariSzam}. leltári szám már foglalt („${masik.megnevezes}”)`;
  }

  app.post("/api/leltar", async (req, reply) => {
    const parsed = z
      .object({
        gyulekezetId: z.string().min(1), ...targyMezok,
        leltariSzam: targyMezok.leltariSzam.nullish(), mertekEgyseg: targyMezok.mertekEgyseg.default("db"), vedett: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const d = parsed.data;
    if (!(await gyulHozzaferes(req, reply, d.gyulekezetId, true))) return;
    const datum = nullaz(d.beszerzesDatuma);
    if (datum && !datumTartomanyban(datum, 1500)) return reply.code(400).send({ error: "A beszerzés dátuma érvénytelen" });
    if (tulNagyErtek(d.mennyiseg, d.egysegErtek)) return reply.code(400).send({ error: "Az összérték (mennyiség x egységérték) túl nagy" });

    const eredmeny = await leltarMuvelet<Eredmeny>(d.gyulekezetId, async (tx) => {
      let szam = d.leltariSzam ?? null;
      if (szam === null) {
        const max = await tx.leltarTargy.aggregate({ where: { gyulekezetId: d.gyulekezetId, ...TORLOTTEKKEL }, _max: { leltariSzam: true } });
        szam = (max._max.leltariSzam ?? 0) + 1;
      } else {
        const h = await szamFoglalt(tx, d.gyulekezetId, szam);
        if (h) return { hiba: h };
      }
      const t = await tx.leltarTargy.create({
        data: {
          gyulekezetId: d.gyulekezetId, leltariSzam: szam, csoport: d.csoport, megnevezes: d.megnevezes, leiras: nullaz(d.leiras),
          mertekEgyseg: d.mertekEgyseg, mennyiseg: mennyisegMilli(d.mennyiseg) / 1000, egysegErtek: baniba(d.egysegErtek) / 100,
          beszerzesDatuma: datum ? napDatum(datum) : null, beszerzesModja: nullaz(d.beszerzesModja), hely: nullaz(d.hely),
          megjegyzes: nullaz(d.megjegyzes), vedett: d.vedett,
        },
      });
      return { id: t.id };
    });
    if ("hiba" in eredmeny) return reply.code(409).send({ error: eredmeny.hiba });
    return eredmeny;
  });

  app.patch("/api/leltar/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object(targyMezok).partial().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const elozetes = await prisma.leltarTargy.findUnique({ where: { id } });
    if (!elozetes) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, elozetes.gyulekezetId, true))) return;
    const d = parsed.data;
    const datum = d.beszerzesDatuma === undefined ? undefined : nullaz(d.beszerzesDatuma);
    if (datum && !datumTartomanyban(datum, 1500)) return reply.code(400).send({ error: "A beszerzés dátuma érvénytelen" });

    const eredmeny = await leltarMuvelet<Eredmeny>(elozetes.gyulekezetId, async (tx) => {
      const t = (await tx.leltarTargy.findUnique({ where: { id }, include: SELEJTEZESEKKEL })) as TargySor | null;
      if (!t) return { hiba: "Nem található", kod: 404 };
      const c = calcAdat(t);
      const ervenyes = c.selejtezesek.filter((s) => !s.sztorno);
      const mennyiseg = d.mennyiseg ?? c.milli / 1000;
      if (tulNagyErtek(mennyiseg, d.egysegErtek ?? c.egysegBani / 100)) return { hiba: "Az összérték (mennyiség x egységérték) túl nagy", kod: 400 };
      if (mennyisegMilli(mennyiseg) < selejtezettMilli(c)) {
        return { hiba: `A mennyiség nem lehet kisebb a már leselejtezettnél (${mennyisegSzoveg(selejtezettMilli(c))} ${c.mertekEgyseg})` };
      }
      if (datum && ervenyes.some((s) => s.hatarozatDatuma < datum)) return { hiba: "A beszerzés dátuma nem lehet későbbi a selejtezési határozat dátumánál" };
      if (d.vedett && ervenyes.length > 0) return { hiba: "A tárgyhoz már tartozik selejtezés, ezért nem jelölhető nem selejtezhetőnek; előbb sztornózd a selejtezést" };
      if (d.leltariSzam !== undefined && d.leltariSzam !== t.leltariSzam) {
        const h = await szamFoglalt(tx, t.gyulekezetId, d.leltariSzam, id);
        if (h) return { hiba: h };
      }
      const data: Record<string, unknown> = {};
      if (d.leltariSzam !== undefined) data.leltariSzam = d.leltariSzam;
      if (d.csoport !== undefined) data.csoport = d.csoport;
      if (d.megnevezes !== undefined) data.megnevezes = d.megnevezes;
      if (d.leiras !== undefined) data.leiras = nullaz(d.leiras);
      if (d.mertekEgyseg !== undefined) data.mertekEgyseg = d.mertekEgyseg;
      if (d.mennyiseg !== undefined) data.mennyiseg = mennyisegMilli(d.mennyiseg) / 1000;
      if (d.egysegErtek !== undefined) data.egysegErtek = baniba(d.egysegErtek) / 100;
      if (datum !== undefined) data.beszerzesDatuma = datum ? napDatum(datum) : null;
      if (d.beszerzesModja !== undefined) data.beszerzesModja = nullaz(d.beszerzesModja);
      if (d.hely !== undefined) data.hely = nullaz(d.hely);
      if (d.megjegyzes !== undefined) data.megjegyzes = nullaz(d.megjegyzes);
      if (d.vedett !== undefined) data.vedett = d.vedett;
      await tx.leltarTargy.update({ where: { id }, data });
      return { id };
    });
    if ("hiba" in eredmeny) return reply.code(eredmeny.kod ?? 409).send({ error: eredmeny.hiba });
    return eredmeny;
  });

  /** Törlés = papírkosár, CSAK tévesen felvett tételre: érvényes selejtezésű tárgy nem törölhető. */
  app.delete("/api/leltar/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const t = await prisma.leltarTargy.findUnique({ where: { id } });
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, t.gyulekezetId, true))) return;
    const eredmeny = await leltarMuvelet<Eredmeny>(t.gyulekezetId, async (tx) => {
      if ((await tx.leltarSelejtezes.count({ where: { targyId: id, sztorno: false } })) > 0) {
        return { hiba: "A tárgyhoz selejtezés tartozik, ezért nem törölhető (a leltárkönyvből nem tűnhet el)" };
      }
      await tx.leltarTargy.update({ where: { id }, data: { deletedAt: new Date() } });
      return { id };
    });
    if ("hiba" in eredmeny) return reply.code(409).send({ error: eredmeny.hiba });
    return { ok: true };
  });

  /** Selejtezés presbiteri határozattal (a teljes mennyiség vagy egy része). */
  app.post("/api/leltar/:id/selejtezes", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z
      .object({
        mennyiseg: mennyisegMezo,
        hatarozatSzam: z.string().trim().min(1).max(60),
        hatarozatDatuma: z.string().regex(isoNap),
        ok: z.string().trim().max(500).nullish(),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const d = parsed.data;
    const elozetes = await prisma.leltarTargy.findUnique({ where: { id } });
    if (!elozetes) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, elozetes.gyulekezetId, true))) return;
    if (!datumTartomanyban(d.hatarozatDatuma, 1900) || Number(d.hatarozatDatuma.slice(0, 4)) > maEv() + 1) {
      return reply.code(400).send({ error: "A határozat dátuma érvénytelen" });
    }

    const eredmeny = await leltarMuvelet<Eredmeny>(elozetes.gyulekezetId, async (tx) => {
      const t = (await tx.leltarTargy.findUnique({ where: { id }, include: SELEJTEZESEKKEL })) as TargySor | null;
      if (!t) return { hiba: "Nem található", kod: 404 };
      const c = calcAdat(t);
      if (c.vedett) return { hiba: "Klenódium, textília, történeti értékű irat vagy könyv nem selejtezhető" };
      if (c.beszerzesDatuma && d.hatarozatDatuma < c.beszerzesDatuma) return { hiba: "A határozat dátuma nem lehet korábbi a beszerzés dátumánál" };
      const marad = c.milli - selejtezettMilli(c);
      if (mennyisegMilli(d.mennyiseg) > marad) return { hiba: `Legfeljebb ${mennyisegSzoveg(Math.max(0, marad))} ${c.mertekEgyseg} selejtezhető` };
      const s = await tx.leltarSelejtezes.create({
        data: {
          targyId: id, gyulekezetId: t.gyulekezetId, mennyiseg: mennyisegMilli(d.mennyiseg) / 1000,
          hatarozatSzam: d.hatarozatSzam, hatarozatDatuma: napDatum(d.hatarozatDatuma), ok: nullaz(d.ok),
        },
      });
      return { id: s.id };
    });
    if ("hiba" in eredmeny) return reply.code(eredmeny.kod ?? 409).send({ error: eredmeny.hiba });
    return eredmeny;
  });

  /** A tévesen rögzített selejtezés sztornója (indoklással); a bejegyzés látható marad. */
  app.post("/api/leltar/selejtezes/:sid/sztorno", async (req, reply) => {
    const { sid } = req.params as { sid: string };
    const parsed = z.object({ ok: z.string().trim().min(3).max(300) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Add meg a sztornó okát (legalább 3 karakter)" });
    const s = await prisma.leltarSelejtezes.findUnique({ where: { id: sid }, include: { targy: true } });
    if (!s) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, s.gyulekezetId, true))) return;
    if (s.sztorno) return reply.code(409).send({ error: "A selejtezés már sztornózva van" });
    if (s.targy.deletedAt) return reply.code(409).send({ error: "A tárgy a papírkosárban van; előbb állítsd vissza" });
    await prisma.leltarSelejtezes.update({ where: { id: sid }, data: { sztorno: true, sztornoOk: parsed.data.ok } });
    return { ok: true };
  });

  /** Leltárív (Lista de inventariere) a megadott napra. */
  app.get("/api/leltar/leltariv", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), datum: z.string().regex(isoNap) }).safeParse(req.query);
    if (!parsed.success || !ervenyesNap(parsed.success ? parsed.data.datum : "")) return reply.code(400).send({ error: "Érvénytelen dátum" });
    const { gyulekezetId, datum } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const lista = (await targyak(gyulekezetId)).map(calcAdat);
    const iv = leltariv(lista, datum);
    const fajok = new Map(lista.map((t) => [t.leltariSzam, jelentesFaj(t)]));
    return {
      datum,
      osszeg: iv.osszegBani / 100,
      csoportok: iv.csoportok.map((c) => ({
        csoport: c.csoport, nev: c.nev, nevRo: c.nevRo, osszeg: c.osszegBani / 100,
        sorok: c.sorok.map((s) => ({
          leltariSzam: s.leltariSzam, megnevezes: s.megnevezes, leiras: s.leiras, mertekEgyseg: s.mertekEgyseg,
          mennyiseg: mennyisegSzoveg(s.milli), egysegErtek: s.egysegBani / 100, ertek: s.ertekBani / 100, hely: s.hely, faj: fajok.get(s.leltariSzam),
        })),
      })),
    };
  });

  /** Összesített vagyonleltári jelentés: a leltár három csoportja és az anyagraktári készletek. */
  app.get("/api/leltar/vagyonleltar", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100), datum: z.string().regex(isoNap).optional() }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const datum = parsed.data.datum ?? `${ev}-12-31`;
    if (!ervenyesNap(datum) || !datum.startsWith(`${ev}-`)) return reply.code(400).send({ error: "Érvénytelen dátum" });
    const raktar = await raktarVagyonleltarOsszes(gyulekezetId, ev, datum);
    const lista = (await targyak(gyulekezetId)).map(calcAdat);
    const sorok = [
      ...leltarVagyonleltar(lista, `${ev}-01-01`, datum),
      { ...raktar, targycsoport: "Anyagraktári készletek" },
    ];
    const lej = (s: (typeof sorok)[number]) => ({
      targycsoport: s.targycsoport, elozoEgyenleg: s.elozoEgyenlegBani / 100, bevetel: s.bevetelBani / 100, kiadas: s.kiadasBani / 100, egyenleg: s.egyenlegBani / 100,
    });
    const osszes = sorok.reduce(
      (o, s) => ({
        targycsoport: "Összesen",
        elozoEgyenlegBani: o.elozoEgyenlegBani + s.elozoEgyenlegBani, bevetelBani: o.bevetelBani + s.bevetelBani,
        kiadasBani: o.kiadasBani + s.kiadasBani, egyenlegBani: o.egyenlegBani + s.egyenlegBani,
      }),
      { targycsoport: "Összesen", elozoEgyenlegBani: 0, bevetelBani: 0, kiadasBani: 0, egyenlegBani: 0 },
    );
    return { ev, datum, sorok: sorok.map(lej), osszes: lej(osszes), jelentes: await jelentesAdat(gyulekezetId, ev, datum, lista) };
  });

  /** A leltár elektronikus változata (CSV). */
  app.get("/api/leltar/export", async (req, reply) => {
    const parsed = gyul.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    reply.header("Content-Type", "text/csv; charset=utf-8");
    reply.header("Content-Disposition", `attachment; filename="leltar_${napSzoveg(new Date())}.csv"`);
    return reply.send(leltarCsv((await targyak(gyulekezetId)).map(calcAdat)));
  });
}
