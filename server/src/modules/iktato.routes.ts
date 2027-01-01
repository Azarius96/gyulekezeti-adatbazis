import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { canAccessGyulekezet, canEditGyulekezet } from "../auth/scope.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { IRATGYUJTOK, UGYKOR_JEGYZEK, iratgyujtoKulcsSzerint } from "../lib/ugykorJegyzek.js";
import {
  datumModositasHiba, ervenyesNap, figyelmeztetesek, gyujtoValtasHiba, kovetkezoGyujtoSorszam,
  kovetkezoSzam, lapTartomanyok, szamozasHibak, ujDatumHiba, type IktatoSor,
} from "./iktatoCalc.js";

/**
 * IKTATÓ (iktatókönyv) - az Iktato.xlsx megfelelője: gyülekezetenként, évente újrakezdődő iktatószámozás, válasz = előző szám,
 * növekvő dátumsorrend, iratgyűjtői sorszám, nyomtatható iktató / irattári leltár / iktatópecsét (a nyomtatás a felületen készül).
 *
 * TÖRLÉS HELYETT SZTORNÓ (biztonsági döntés): az iktatókönyv sorai nem törölhetők, mert egy kihagyott szám "csendes lyuk"
 * lenne a hivatalos nyilvántartásban (az iktatószám már rákerülhetett a papírra). A tévesen felvett tétel sztornózható
 * (indoklással): megtartja a számát és az iktatókönyvben "SZTORNÓ" jelzéssel látszik, a számozás folytonos marad. Ezért nincs
 * DELETE végpont, és az IktatoTetel modell szándékosan nincs a puha törlős (papírkosaras) modellek között; minden változás
 * az audit naplóba kerül.
 *
 * Párhuzamos felvitel: a számozás tranzakcióban, gyülekezet+év szerinti tanácsadó zárral (pg_advisory_xact_lock) készül,
 * a (gyulekezetId, ev, sor) egyedi kulcs pedig ráadásul adatbázis-szinten kizárja a duplikált sorszámot. A tanácsadó zárra váró
 * tranzakció is kapcsolatot foglal, ezért 30-40 párhuzamos felvitelnél a kapcsolatkészlet kimerült és a kérések 500-assal buktak
 * (mérve: 40 párhuzamos POST-ból 39): a felvitelek gyülekezet+év szerint a tranzakció NYITÁSA ELŐTT sorba állnak (lib/sorbanAllit.ts).
 */

const isoDay = /^\d{4}-\d{2}-\d{2}$/;
const nap = (d: Date) => d.toISOString().slice(0, 10);
const napDatum = (s: string) => new Date(`${s}T00:00:00.000Z`);
const nullaz = (s: string | null | undefined) => (s === undefined || s === null || s.trim() === "" ? null : s.trim());

async function hozzaferes(req: FastifyRequest, reply: FastifyReply, gyulekezetId: string, szerkeszt: boolean): Promise<boolean> {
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

interface Sor {
  id: string; gyulekezetId: string; ev: number; sor: number; szam: number; datum: Date; irany: "ERKEZETT" | "KULDOTT";
  kuldoIktatoszam: string | null; kuldoKelte: Date | null; cim: string; targy: string; iratgyujto: string | null;
  gyujtoSorszam: number | null; lapok: number; valaszE: boolean; megjegyzes: string | null; hivatkozas: string | null;
  sztorno: boolean; sztornoOk: string | null; mellekletekSzama: number | null; elintezesDatuma: Date | null;
}

const calcSor = (t: Sor): IktatoSor => ({
  id: t.id, sor: t.sor, szam: t.szam, datum: nap(t.datum), valaszE: t.valaszE, iratgyujto: t.iratgyujto,
  gyujtoSorszam: t.gyujtoSorszam, lapok: t.lapok, sztorno: t.sztorno,
});

function dto(t: Sor, lapok: Map<string, string>) {
  const gy = t.iratgyujto ? iratgyujtoKulcsSzerint.get(t.iratgyujto) : undefined;
  return {
    id: t.id,
    ev: t.ev,
    sor: t.sor,
    szam: t.szam,
    datum: nap(t.datum),
    irany: t.irany,
    kuldoIktatoszam: t.kuldoIktatoszam,
    kuldoKelte: t.kuldoKelte ? nap(t.kuldoKelte) : null,
    cim: t.cim,
    targy: t.targy,
    iratgyujto: t.iratgyujto,
    iratgyujtoSzam: gy?.szam ?? null,
    iratgyujtoNev: gy?.rovid ?? null,
    gyujtoSorszam: t.gyujtoSorszam,
    lapok: t.lapok,
    mellekletekSzama: t.mellekletekSzama,
    elintezesDatuma: t.elintezesDatuma ? nap(t.elintezesDatuma) : null,
    lapTartomany: lapok.get(t.id) ?? "",
    valaszE: t.valaszE,
    megjegyzes: t.megjegyzes,
    hivatkozas: t.hivatkozas,
    sztorno: t.sztorno,
    sztornoOk: t.sztornoOk,
  };
}

/** A felület hibaüzenetei az Excel adatellenőrzéseinek szövegei szerint, magyarul. */
function parseHiba(err: z.ZodError): string {
  const i = err.issues[0];
  const mezo = String(i?.path[0] ?? "");
  const szoveg: Record<string, string> = {
    datum: "Az érkezés/küldés dátuma kötelező (ÉÉÉÉ-HH-NN)",
    cim: "A Cím (kitől/kinek) kitöltése kötelező",
    targy: "A Tárgykivonat kitöltése kötelező",
    lapok: "A lapok száma csak 0 vagy annál nagyobb egész szám lehet",
    mellekletekSzama: "A mellékletek száma csak 0 vagy annál nagyobb egész szám lehet",
    elintezesDatuma: "Az elintézés dátuma csak érvényes dátum lehet (ÉÉÉÉ-HH-NN)",
    kuldoKelte: "A küldő keltezése csak érvényes dátum lehet (ÉÉÉÉ-HH-NN)",
    iratgyujto: "Az iratgyűjtőt a lenyílóból kell választani",
  };
  if (i?.code === "too_big" && ["cim", "targy", "megjegyzes", "hivatkozas", "kuldoIktatoszam"].includes(mezo)) return `A(z) „${mezo}” mező túl hosszú`;
  return szoveg[mezo] ?? "Hibás adatok";
}

const mezok = {
  datum: z.string().regex(isoDay),
  irany: z.enum(["ERKEZETT", "KULDOTT"]),
  kuldoIktatoszam: z.string().trim().max(60).nullish(),
  kuldoKelte: z.union([z.string().regex(isoDay), z.literal("")]).nullish(),
  cim: z.string().trim().min(1).max(300),
  targy: z.string().trim().min(1).max(1500),
  iratgyujto: z.string().max(5).nullish(),
  lapok: z.number().int().min(0).max(100000),
  mellekletekSzama: z.number().int().min(0).max(10000).nullish(),
  elintezesDatuma: z.union([z.string().regex(isoDay), z.literal("")]).nullish(),
  megjegyzes: z.string().trim().max(500).nullish(),
  hivatkozas: z.string().trim().max(300).nullish(),
};

/** Az elintézés napja érvényes dátum, és nem korábbi az irat érkezésének / küldésének napjánál. */
function elintezesHiba(elintezes: string | null, datum: string): string | null {
  if (!elintezes) return null;
  if (!ervenyesNap(elintezes) || Number(elintezes.slice(0, 4)) > 2100) return "Az elintézés dátuma érvénytelen";
  return elintezes < datum ? "Az elintézés dátuma nem lehet korábbi az érkezés / küldés napjánál" : null;
}

const gyulEv = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100) });

/** Gyülekezet+év szerinti zár a számozás idejére (a tranzakció végén magától felszabadul). */
async function evZar(tx: { $queryRaw: (q: TemplateStringsArray, ...v: unknown[]) => Promise<unknown> }, gyulekezetId: string, ev: number) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`iktato:${gyulekezetId}:${ev}`}))::text`;
}

export interface UjIktatoAdat {
  gyulekezetId: string;
  datum: string;
  irany: "ERKEZETT" | "KULDOTT";
  valaszE: boolean;
  cim: string;
  targy: string;
  lapok: number;
  iratgyujto?: string | null;
  kuldoIktatoszam?: string | null;
  kuldoKelte?: string | null;
  mellekletekSzama?: number | null;
  elintezesDatuma?: string | null;
  megjegyzes?: string | null;
  hivatkozas?: string | null;
}

/**
 * Új iktatótétel a hívó tranzakciójában (a gyülekezet+év szerinti zárral együtt). A számot, a sorszámot és a gyűjtői
 * sorszámot itt kapja; az iktatókönyv és a hozzá iktatott iratok (pl. presbiteri meghívó) így egyetlen szabályt követnek.
 */
export async function ujIktatoTetel(tx: Prisma.TransactionClient, d: UjIktatoAdat): Promise<{ hiba: string } | { t: Sor; sorok: IktatoSor[] }> {
  const ev = Number(d.datum.slice(0, 4));
  await evZar(tx, d.gyulekezetId, ev);
  const sorok = ((await tx.iktatoTetel.findMany({ where: { gyulekezetId: d.gyulekezetId, ev }, orderBy: { sor: "asc" } })) as Sor[]).map(calcSor);
  const hibaDatum = ujDatumHiba(sorok, d.datum, ev);
  if (hibaDatum) return { hiba: hibaDatum };
  const k = kovetkezoSzam(sorok, d.valaszE);
  if (!k.ok) return { hiba: k.hiba };
  const iratgyujto = nullaz(d.iratgyujto);
  const kuldoIktatoszam = nullaz(d.kuldoIktatoszam);
  const kuldoKelte = nullaz(d.kuldoKelte);
  const elintezes = nullaz(d.elintezesDatuma);
  const t = (await tx.iktatoTetel.create({
    data: {
      gyulekezetId: d.gyulekezetId,
      ev,
      sor: k.sor,
      szam: k.szam,
      datum: napDatum(d.datum),
      irany: d.irany,
      kuldoIktatoszam,
      // Az Excelben a küldő keltezése alapból az érkezés napja, ha a küldő iktatószáma ki van töltve
      kuldoKelte: kuldoKelte ? napDatum(kuldoKelte) : kuldoIktatoszam ? napDatum(d.datum) : null,
      cim: d.cim,
      targy: d.targy,
      iratgyujto,
      gyujtoSorszam: iratgyujto ? kovetkezoGyujtoSorszam(sorok, iratgyujto) : null,
      lapok: d.lapok,
      mellekletekSzama: d.mellekletekSzama ?? null,
      elintezesDatuma: elintezes ? napDatum(elintezes) : null,
      valaszE: d.valaszE,
      megjegyzes: nullaz(d.megjegyzes),
      hivatkozas: nullaz(d.hivatkozas),
    },
  })) as Sor;
  return { t, sorok };
}

export async function iktatoRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  // A NUL karakter (\u0000) az adatbázis szövegmezőibe nem írható (500-as hiba lenne): a törzsben sehol sem fogadjuk el
  app.addHook("preHandler", async (req, reply) => {
    if (req.body && typeof req.body === "object" && JSON.stringify(req.body).includes("\\u0000")) {
      return reply.code(400).send({ error: "Érvénytelen karakter a megadott adatok között" });
    }
  });

  /** Az ügykörjegyzék (50 sor) és az iktatásban választható 13 iratgyűjtő - egyetlen forrás a felületnek. */
  app.get("/api/iktato/ugykorok", async () => ({ ugykorok: UGYKOR_JEGYZEK, iratgyujtok: IRATGYUJTOK }));

  /** Egy gyülekezet iktatókönyve egy évre + a következő szám előnézete. */
  app.get("/api/iktato", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await hozzaferes(req, reply, gyulekezetId, false))) return;
    const sorok = (await prisma.iktatoTetel.findMany({ where: { gyulekezetId, ev }, orderBy: { sor: "asc" } })) as Sor[];
    const calc = sorok.map(calcSor);
    const lapok = lapTartomanyok(calc);
    const evek = await prisma.iktatoTetel.groupBy({ by: ["ev"], where: { gyulekezetId }, orderBy: { ev: "desc" } });
    const utolso = calc[calc.length - 1];
    const kovetkezo = kovetkezoSzam(calc, false);
    const gyujtoKovetkezo: Record<string, number> = {};
    for (const g of IRATGYUJTOK) gyujtoKovetkezo[g.kulcs] = kovetkezoGyujtoSorszam(calc, g.kulcs);
    return {
      ev,
      evek: evek.map((e) => e.ev),
      tetelek: sorok.map((t) => dto(t, lapok)),
      kovetkezo: {
        szam: kovetkezo.ok ? kovetkezo.szam : 1,
        valaszSzam: utolso && !utolso.sztorno ? utolso.szam : null,
        utolsoDatum: calc.reduce<string | null>((m, s) => (m === null || s.datum > m ? s.datum : m), null),
        gyujto: gyujtoKovetkezo,
      },
      szamozasHibak: szamozasHibak(calc),
    };
  });

  /** Új tétel felvitele: a szám, a sorszám és az iratgyűjtői sorszám automatikus. */
  app.post("/api/iktato", async (req, reply) => {
    const parsed = z
      .object({ gyulekezetId: z.string().min(1), valaszE: z.boolean().default(false), ...mezok, irany: mezok.irany.default("ERKEZETT"), lapok: mezok.lapok.default(1) })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const d = parsed.data;
    if (!(await hozzaferes(req, reply, d.gyulekezetId, true))) return;
    if (!ervenyesNap(d.datum)) return reply.code(400).send({ error: "Érvénytelen dátum" });
    const kuldoKelte = nullaz(d.kuldoKelte);
    if (kuldoKelte && !ervenyesNap(kuldoKelte)) return reply.code(400).send({ error: "A küldő keltezése érvénytelen dátum" });
    const iratgyujto = nullaz(d.iratgyujto);
    if (iratgyujto && !iratgyujtoKulcsSzerint.has(iratgyujto)) return reply.code(400).send({ error: "Ismeretlen iratgyűjtő" });
    const kuldoIktatoszam = nullaz(d.kuldoIktatoszam);
    const elintezes = nullaz(d.elintezesDatuma);
    const hibaElintezes = elintezesHiba(elintezes, d.datum);
    if (hibaElintezes) return reply.code(400).send({ error: hibaElintezes });
    const ev = Number(d.datum.slice(0, 4));
    if (ev < 2000 || ev > 2100) return reply.code(400).send({ error: "Érvénytelen dátum" });

    for (let kiserlet = 0; kiserlet < 3; kiserlet++) {
      try {
        const eredmeny = await sorbanAllit(`iktato:${d.gyulekezetId}:${ev}`, () => prisma.$transaction(async (tx) => {
          const r = await ujIktatoTetel(tx as unknown as Prisma.TransactionClient, d);
          if ("hiba" in r) return { hiba: r.hiba };
          return { tetel: dto(r.t, lapTartomanyok([...r.sorok, calcSor(r.t)])) };
        }, SOROS_TRANZAKCIO));
        if ("hiba" in eredmeny) return reply.code(409).send({ error: eredmeny.hiba });
        return {
          tetel: eredmeny.tetel,
          figyelmeztetesek: figyelmeztetesek({ datum: d.datum, kuldoKelte: eredmeny.tetel.kuldoKelte, irany: d.irany, ma: nap(new Date()) }),
        };
      } catch (err) {
        // egyedi kulcs ütközés = egy párhuzamos felvitel megelőzött; a zár miatt ritka, újrapróbáljuk
        if ((err as { code?: string }).code === "P2002" && kiserlet < 2) continue;
        throw err;
      }
    }
    return reply.code(409).send({ error: "Az iktatás párhuzamos felvitel miatt nem sikerült, próbáld újra" });
  });

  /** Tétel módosítása: a szám, az évi sorszám és a válasz-jelleg nem módosítható (a számozás épségéért). */
  app.patch("/api/iktato/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ...mezok }).partial().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const regi = (await prisma.iktatoTetel.findUnique({ where: { id } })) as Sor | null;
    if (!regi) return reply.code(404).send({ error: "Nem található" });
    if (!(await hozzaferes(req, reply, regi.gyulekezetId, true))) return;
    const d = parsed.data;
    if (regi.sztorno) return reply.code(409).send({ error: "A sztornózott tétel nem módosítható; előbb állítsd vissza" });
    if (d.iratgyujto !== undefined && nullaz(d.iratgyujto) && !iratgyujtoKulcsSzerint.has(nullaz(d.iratgyujto)!)) return reply.code(400).send({ error: "Ismeretlen iratgyűjtő" });
    if (d.kuldoKelte && !ervenyesNap(d.kuldoKelte)) return reply.code(400).send({ error: "A küldő keltezése érvénytelen dátum" });
    const hibaElintezes = elintezesHiba(
      d.elintezesDatuma !== undefined ? nullaz(d.elintezesDatuma) : regi.elintezesDatuma ? nap(regi.elintezesDatuma) : null,
      d.datum ?? nap(regi.datum),
    );
    if (hibaElintezes) return reply.code(400).send({ error: hibaElintezes });

    const eredmeny = await sorbanAllit(`iktato:${regi.gyulekezetId}:${regi.ev}`, () => prisma.$transaction(async (tx) => {
      await evZar(tx, regi.gyulekezetId, regi.ev);
      const sorok = ((await tx.iktatoTetel.findMany({ where: { gyulekezetId: regi.gyulekezetId, ev: regi.ev }, orderBy: { sor: "asc" } })) as Sor[]).map(calcSor);
      if (d.datum !== undefined) {
        const h = datumModositasHiba(sorok, id, d.datum, regi.ev);
        if (h) return { hiba: h };
      }
      const data: Record<string, unknown> = {};
      if (d.datum !== undefined) data.datum = napDatum(d.datum);
      if (d.irany !== undefined) data.irany = d.irany;
      if (d.kuldoIktatoszam !== undefined) data.kuldoIktatoszam = nullaz(d.kuldoIktatoszam);
      if (d.kuldoKelte !== undefined) data.kuldoKelte = nullaz(d.kuldoKelte) ? napDatum(d.kuldoKelte!) : null;
      if (d.cim !== undefined) data.cim = d.cim;
      if (d.targy !== undefined) data.targy = d.targy;
      if (d.lapok !== undefined) data.lapok = d.lapok;
      if (d.mellekletekSzama !== undefined) data.mellekletekSzama = d.mellekletekSzama;
      if (d.elintezesDatuma !== undefined) data.elintezesDatuma = nullaz(d.elintezesDatuma) ? napDatum(d.elintezesDatuma!) : null;
      if (d.megjegyzes !== undefined) data.megjegyzes = nullaz(d.megjegyzes);
      if (d.hivatkozas !== undefined) data.hivatkozas = nullaz(d.hivatkozas);
      if (d.iratgyujto !== undefined) {
        const uj = nullaz(d.iratgyujto);
        if (uj !== regi.iratgyujto) {
          const h = gyujtoValtasHiba(sorok, id, uj);
          if (h) return { hiba: h };
          data.iratgyujto = uj;
          data.gyujtoSorszam = uj ? kovetkezoGyujtoSorszam(sorok.filter((s) => s.id !== id), uj) : null;
        }
      }
      const t = (await tx.iktatoTetel.update({ where: { id }, data })) as Sor;
      const mind = sorok.map((s) => (s.id === id ? calcSor(t) : s));
      return { tetel: dto(t, lapTartomanyok(mind)) };
    }, SOROS_TRANZAKCIO));
    if ("hiba" in eredmeny) return reply.code(409).send({ error: eredmeny.hiba });
    return { tetel: eredmeny.tetel };
  });

  /** Sztornó (a törlés helyett): a tétel megtartja a számát, de érvénytelennek jelölődik; indoklás kötelező. */
  app.post("/api/iktato/:id/sztorno", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ok: z.string().trim().min(3, "Add meg a sztornó okát").max(300) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Add meg a sztornó okát (legalább 3 karakter)" });
    const t = (await prisma.iktatoTetel.findUnique({ where: { id } })) as Sor | null;
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await hozzaferes(req, reply, t.gyulekezetId, true))) return;
    if (t.sztorno) return reply.code(409).send({ error: "A tétel már sztornózva van" });
    await prisma.iktatoTetel.update({ where: { id }, data: { sztorno: true, sztornoOk: parsed.data.ok } });
    return { ok: true };
  });

  app.post("/api/iktato/:id/sztorno-vissza", async (req, reply) => {
    const { id } = req.params as { id: string };
    const t = (await prisma.iktatoTetel.findUnique({ where: { id } })) as Sor | null;
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await hozzaferes(req, reply, t.gyulekezetId, true))) return;
    if (!t.sztorno) return reply.code(409).send({ error: "A tétel nincs sztornózva" });
    await prisma.iktatoTetel.update({ where: { id }, data: { sztorno: false, sztornoOk: null } });
    return { ok: true };
  });
}
