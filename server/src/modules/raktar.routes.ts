import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma, prismaIncludingDeleted, TORLOTTEKKEL } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { gyulHozzaferes, isoNap, napDatum, napSzoveg, nulSzuro, nullaz } from "../lib/gyulHozzaferes.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { baniba, ervenyesKonyvelesiNap, ervenyesNap } from "./konyvelesCalc.js";
import {
  anyagraktarKonyv, cikkMegnevezes, elsoNegativ, ertekBani, keszletek, kiseroLapok, leltarOsszeg, leltarSorok, lapozas,
  LELTAR_SOR_LAPONKENT, mennyisegMilli, mennyisegSzoveg, vagyonleltar, type CikkAdat, type Mozgas, type RaktarIrany,
} from "./raktarCalc.js";
import { nyugtatombAdat, tombSzerintiSzam } from "./nyugtatomb.js";
import { partnerEgyezik } from "./nyugtatombCalc.js";
import { atfed, nyugtatombCikk, TOMB_FIGYELMEZTETES, tartomany, tartomanyHiba, type Tartomany } from "./nyugtatombCalc.js";

/**
 * ANYAGRAKTÁR - az Anyagraktarkonyv.xlsx megfelelője: készletlap (cikkek), bevételezési bizonylatok és kiadási utalványok
 * (évente és irányonként külön számozva, pl. 2027/3), a készlet számítása, valamint a nyomtatványok adatai (kísérőív,
 * anyagraktárkönyv, leltárív, vagyonleltári jelentés). A pénz bani-ban, a mennyiség ezredben számolódik (ld. raktarCalc.ts).
 *
 * A bevételek és a kiadások KÜLÖN vihetők fel, és bármikor, a dátumtól függetlenül pótolhatók; a készlet viszont semmilyen napon
 * sem mehet negatívba (az Excel "Nincs ennyi készlet!!!" szabálya): ezt minden felvitel, módosítás, sztornó és visszaállítás
 * ellenőrzi az időrendbe rakott mozgásokon. A bizonylat nem törölhető, csak sztornózható (a sorszám megmarad); a cikk papírkosárba
 * kerül, ha nincs érvényes mozgása. A cikk egységára az Excelhez hasonlóan a mozgások megjelenése után nem módosítható
 * (az egységár a cikk azonosításának része): árváltozásnál új cikk kell.
 *
 * A bizonylat módosításakor (PUT) a lecserélt sorok PUHA törléssel (RaktarSor.deletedAt) megmaradnak az adatbázisban és az
 * audit naplóban, de ezek FELÜLÍRT VÁLTOZATOK, nem a felhasználó törlései: a Papírkosárban nem jelennek meg és nem állíthatók
 * vissza (visszaállítva a helyettük felvitt sor mellé kerülnének, megduplázva a készletet). Egyetlen sort külön törölni nem
 * lehet; a készlet, a listák és a nyomtatványok csak az érvényes sorokat látják.
 */

interface CikkSor { id: string; gyulekezetId: string; nev: string; megjegyzes: string | null; mertekEgyseg: string; egysegar: unknown; targycsoport: string | null }
interface SorSor { id: string; bizonylatId: string; sor: number; cikkId: string; mennyiseg: unknown; egysegar: unknown; megjegyzes: string | null; cikk: CikkSor }
interface BizSor {
  id: string; gyulekezetId: string; ev: number; irany: RaktarIrany; sorszam: number; datum: Date; partner: string | null;
  megjegyzes: string | null; sztorno: boolean; sztornoOk: string | null; createdAt: Date; sorok: SorSor[];
}

/**
 * A bizonylat sorainak betöltése a cikkel együtt. A lecserélt/törölt (puhán törölt, deletedAt != null) sorok nem tartoznak a
 * bizonylathoz: a beágyazott include-ot a Prisma-kiterjesztés nem szűri, ezért itt kell kifejezetten kérni.
 */
const SOROK_CIKKEL = { sorok: { where: { deletedAt: null }, include: { cikk: true } } } as const;

const cikkAdat = (c: CikkSor): CikkAdat => ({ id: c.id, nev: c.nev, megjegyzes: c.megjegyzes, mertekEgyseg: c.mertekEgyseg, egysegarBani: baniba(c.egysegar), targycsoport: c.targycsoport });
const irat = (b: Pick<BizSor, "ev" | "sorszam">) => `${b.ev}/${b.sorszam}`;

/** A gyülekezet érvényes (nem sztornózott bizonylatokhoz tartozó) mozgásai; opcionálisan csak bizonyos cikkekre. */
async function mozgasok(gyulekezetId: string, cikkIds?: string[], kiveveBizonylat?: string): Promise<Mozgas[]> {
  const sorok = await prisma.raktarSor.findMany({
    where: {
      gyulekezetId,
      ...(cikkIds ? { cikkId: { in: cikkIds } } : {}),
      bizonylat: { sztorno: false, ...(kiveveBizonylat ? { id: { not: kiveveBizonylat } } : {}) },
    },
    include: { bizonylat: true },
  });
  return sorok.map((s) => ({
    id: s.id,
    cikkId: s.cikkId,
    irany: s.bizonylat.irany,
    datum: napSzoveg(s.bizonylat.datum),
    sorrend: s.bizonylat.createdAt.getTime() * 1000 + s.sor,
    milli: mennyisegMilli(s.mennyiseg),
    egysegarBani: baniba(s.egysegar),
    irat: irat(s.bizonylat),
    magyarazat: [s.bizonylat.partner, s.megjegyzes].filter(Boolean).join(" "),
  }));
}

/**
 * Nyugtatömb-tartományok ellenőrzése: a tartomány hossza a tömbök számának 50-szerese legyen, és ugyanaz a sorszám ne
 * szerepelhessen kétszer (sem a bevételezések, sem a kiadások között).
 */
async function tombHiba(
  gyulekezetId: string,
  irany: RaktarIrany,
  sorok: { cikkId: string; mennyiseg: number; megjegyzes?: string | null }[],
  cikkek: Map<string, CikkSor>,
  kiveveBizonylat?: string,
): Promise<string | null> {
  const ujak: Tartomany[] = [];
  for (const s of sorok) {
    const c = cikkek.get(s.cikkId);
    if (!c || !nyugtatombCikk(c.nev)) continue;
    const t = tartomany(s.megjegyzes);
    if (!t) continue;
    const hiba = tartomanyHiba(t, s.mennyiseg);
    if (hiba) return hiba;
    if (ujak.some((u) => atfed(u, t))) return `A ${t.tol}–${t.ig} sorszámok kétszer szerepelnek ezen a bizonylaton`;
    ujak.push(t);
  }
  if (ujak.length === 0) return null;
  const regiek = await prisma.raktarSor.findMany({
    where: { gyulekezetId, deletedAt: null, bizonylat: { sztorno: false, irany, ...(kiveveBizonylat ? { id: { not: kiveveBizonylat } } : {}) } },
    include: { bizonylat: true, cikk: true },
  });
  for (const r of regiek) {
    if (!nyugtatombCikk(r.cikk.nev)) continue;
    const t = tartomany(r.megjegyzes) ?? (irany === "BEVETEL" ? tartomany(r.cikk.megjegyzes) : null);
    const utkozik = t && ujak.find((u) => atfed(u, t));
    if (t && utkozik) {
      return `A ${utkozik.tol}–${utkozik.ig} sorszámok már ${irany === "BEVETEL" ? "bevételezve" : "kiadva"} vannak (${r.bizonylat.ev}/${r.bizonylat.sorszam}: ${t.tol}–${t.ig}). Ugyanaz a tömb nem rögzíthető kétszer.`;
    }
  }
  return null;
}

/** A negatív készletet jelző hibaüzenet magyarul (vagy null). */
async function negativHiba(gyulekezetId: string, mozg: Mozgas[]): Promise<string | null> {
  const n = elsoNegativ(mozg);
  if (!n) return null;
  const c = await prisma.raktarCikk.findUnique({ where: { id: n.cikkId } });
  return `Nincs ennyi készlet: „${c ? cikkMegnevezes(c) : "?"}” egyenlege ${n.datum} napján ${mennyisegSzoveg(n.egyenlegMilli)} ${c?.mertekEgyseg ?? ""} lenne. A kiadás csak a készlet erejéig lehetséges (a hiányzó bevételt előbb vidd fel, a dátumától függetlenül pótolható).`;
}

function bizDto(b: BizSor) {
  const sorok = [...b.sorok].sort((a, c) => a.sor - c.sor);
  const kisero = kiseroLapok(sorok.map((s) => ({ megnevezes: [cikkMegnevezes(s.cikk), s.megjegyzes].filter(Boolean).join(" "), mennyisegMilli: mennyisegMilli(s.mennyiseg), mertekEgyseg: s.cikk.mertekEgyseg, egysegarBani: baniba(s.egysegar) })));
  return {
    id: b.id, ev: b.ev, irany: b.irany, sorszam: b.sorszam, irat: irat(b), datum: napSzoveg(b.datum), partner: b.partner,
    megjegyzes: b.megjegyzes, sztorno: b.sztorno, sztornoOk: b.sztornoOk,
    sorok: sorok.map((s) => {
      const milli = mennyisegMilli(s.mennyiseg);
      const eBani = baniba(s.egysegar);
      return {
        id: s.id, sor: s.sor, cikkId: s.cikkId, megnevezes: cikkMegnevezes(s.cikk), mertekEgyseg: s.cikk.mertekEgyseg,
        mennyiseg: milli / 1000, mennyisegSzoveg: mennyisegSzoveg(milli), egysegar: eBani / 100, ertek: ertekBani(milli, eBani) / 100, megjegyzes: s.megjegyzes,
      };
    }),
    vegosszeg: kisero.vegosszegBani / 100,
    kisero: {
      lapok: kisero.lapok.map((l) => ({
        oldal: l.oldal, oldalDb: l.oldalDb,
        sorok: l.sorok.map((s) => ({ sz: s.sz, megnevezes: s.megnevezes, mennyiseg: `${mennyisegSzoveg(s.mennyisegMilli)} ${s.mertekEgyseg}`, egysegar: s.egysegarBani / 100, osszesen: s.osszesenBani / 100 })),
      })),
      vegosszeg: kisero.vegosszegBani / 100,
    },
  };
}

/** Az egységár és a mennyiség felső korlátja: az adatbázis-mező (12 számjegy) túlcsordulása 500-as hiba lenne, és az érték (mennyiség x ár) bani-ban is pontos maradjon. */
export const RAKTAR_MAX_EGYSEGAR = 100_000;
export const RAKTAR_MAX_MENNYISEG = 1_000_000;
const lejMezo = z.number().refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "legfeljebb két tizedes").refine((n) => Math.abs(n) <= RAKTAR_MAX_EGYSEGAR, "túl nagy összeg");
const mennyisegMezo = z.number().refine((n) => n > 0 && n <= RAKTAR_MAX_MENNYISEG && Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6, "pozitív, legfeljebb három tizedes");
const sorMezo = z.object({ cikkId: z.string().min(1), mennyiseg: mennyisegMezo, megjegyzes: z.string().trim().max(300).nullish() });
const bizMezok = {
  datum: z.string().regex(isoNap),
  partner: z.string().trim().max(300).nullish(),
  megjegyzes: z.string().trim().max(500).nullish(),
  sorok: z.array(sorMezo).min(1).max(500),
};

function parseHiba(err: z.ZodError): string {
  const i = err.issues[0];
  const mezo = String(i?.path[0] ?? "");
  const szoveg: Record<string, string> = {
    datum: "A dátum kötelező (ÉÉÉÉ-HH-NN)",
    nev: "Az anyag megnevezése kötelező",
    mertekEgyseg: "A mértékegység kötelező",
    egysegar: "Az egységár kötelező, legfeljebb két tizedessel és legfeljebb 100 000 lej",
    sorok: i?.path[2] === "mennyiseg" ? "A mennyiség legyen nullánál nagyobb (legfeljebb 1 000 000), legfeljebb három tizedessel" : "Legalább egy tétel kell, mindegyikhez anyag és mennyiség",
  };
  return szoveg[mezo] ?? "Hibás adatok";
}

const gyul = z.object({ gyulekezetId: z.string().min(1) });
const gyulEv = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100) });
const zar = (tx: { $queryRaw: (q: TemplateStringsArray, ...v: unknown[]) => Promise<unknown> }, gyulekezetId: string) =>
  tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`raktar:${gyulekezetId}`}))::text`;

/** Az anyagraktár vagyonleltári összesen sora (a Leltár modul összesített vagyonleltári jelentéséhez). */
export async function raktarVagyonleltarOsszes(gyulekezetId: string, ev: number, datum: string) {
  const cikkek = ((await prisma.raktarCikk.findMany({ where: { gyulekezetId } })) as unknown as CikkSor[]).map(cikkAdat);
  return vagyonleltar(cikkek, await mozgasok(gyulekezetId), `${ev}-01-01`, datum).osszes;
}

export async function raktarRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  nulSzuro(app);

  // ------------------------------------------------------------------------------------------------ Készletlap (cikkek)

  app.get("/api/raktar/cikkek", async (req, reply) => {
    const parsed = gyul.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const cikkek = (await prisma.raktarCikk.findMany({ where: { gyulekezetId } })) as unknown as CikkSor[];
    const mozg = await mozgasok(gyulekezetId);
    const ks = keszletek(mozg);
    const db = new Map<string, number>();
    for (const m of mozg) db.set(m.cikkId, (db.get(m.cikkId) ?? 0) + 1);
    return {
      cikkek: cikkek
        .sort((a, b) => cikkMegnevezes(a).localeCompare(cikkMegnevezes(b), "hu"))
        .map((c) => {
          const milli = ks.get(c.id) ?? 0;
          const ar = baniba(c.egysegar);
          return {
            id: c.id, nev: c.nev, megjegyzes: c.megjegyzes, mertekEgyseg: c.mertekEgyseg, egysegar: ar / 100, targycsoport: c.targycsoport,
            megnevezes: cikkMegnevezes(c), keszlet: milli / 1000, keszletSzoveg: mennyisegSzoveg(milli), ertek: ertekBani(milli, ar) / 100,
            mozgasokSzama: db.get(c.id) ?? 0,
          };
        }),
    };
  });

  const cikkMezok = {
    nev: z.string().trim().min(1).max(200),
    megjegyzes: z.string().trim().max(300).nullish(),
    mertekEgyseg: z.string().trim().min(1).max(30),
    egysegar: lejMezo.refine((n) => n >= 0, "nem lehet negatív"),
    targycsoport: z.string().trim().max(100).nullish(),
  };

  /** Az Excel azonosítója: név + megjegyzés + egységár + mértékegység; ugyanilyen cikket nem veszünk fel kétszer. */
  async function azonosVan(gyulekezetId: string, nev: string, megjegyzes: string | null, egysegar: number, mertekEgyseg: string, kiveve?: string) {
    const tobb = (await prisma.raktarCikk.findMany({ where: { gyulekezetId, nev, ...(kiveve ? { id: { not: kiveve } } : {}) } })) as unknown as CikkSor[];
    return tobb.some((c) => (c.megjegyzes ?? null) === megjegyzes && baniba(c.egysegar) === baniba(egysegar) && c.mertekEgyseg === mertekEgyseg);
  }

  app.post("/api/raktar/cikkek", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), ...cikkMezok }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const d = parsed.data;
    if (!(await gyulHozzaferes(req, reply, d.gyulekezetId, true))) return;
    // a kettős ellenőrzés és a felvitel egyben fusson (párhuzamos kérésekből ne jöjjön létre azonos anyag kétszer)
    const c = await sorbanAllit(`raktar-cikk:${d.gyulekezetId}`, async () => {
      if (await azonosVan(d.gyulekezetId, d.nev, nullaz(d.megjegyzes), d.egysegar, d.mertekEgyseg)) return null;
      return prisma.raktarCikk.create({
        data: { gyulekezetId: d.gyulekezetId, nev: d.nev, megjegyzes: nullaz(d.megjegyzes), mertekEgyseg: d.mertekEgyseg, egysegar: baniba(d.egysegar) / 100, targycsoport: nullaz(d.targycsoport) },
      });
    });
    if (!c) return reply.code(409).send({ error: "Ilyen anyag (azonos név, megjegyzés, egységár és mértékegység) már szerepel a készletlapon" });
    return { id: c.id };
  });

  app.patch("/api/raktar/cikkek/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ...cikkMezok }).partial().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const c = (await prisma.raktarCikk.findUnique({ where: { id } })) as unknown as CikkSor | null;
    if (!c) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, c.gyulekezetId, true))) return;
    const d = parsed.data;
    const aranyValtozik = (d.egysegar !== undefined && baniba(d.egysegar) !== baniba(c.egysegar)) || (d.mertekEgyseg !== undefined && d.mertekEgyseg !== c.mertekEgyseg);
    if (aranyValtozik) {
      // a lecserélt (puhán törölt) sor is számít: a tétel árának előzménye a naplóban és a mentésekben megmarad
      const van = await prisma.raktarSor.count({ where: { cikkId: id, ...TORLOTTEKKEL } });
      if (van > 0) return reply.code(409).send({ error: "Az egységár és a mértékegység a mozgások megjelenése után nem módosítható (az Excelhez hasonlóan az ár a tétel azonosításának része). Árváltozásnál vedd fel új anyagként." });
    }
    const nev = d.nev ?? c.nev;
    const megj = d.megjegyzes !== undefined ? nullaz(d.megjegyzes) : c.megjegyzes;
    const ar = d.egysegar ?? baniba(c.egysegar) / 100;
    const me = d.mertekEgyseg ?? c.mertekEgyseg;
    if (await azonosVan(c.gyulekezetId, nev, megj, ar, me, id)) return reply.code(409).send({ error: "Ilyen anyag már szerepel a készletlapon" });
    const data: Record<string, unknown> = {};
    if (d.nev !== undefined) data.nev = d.nev;
    if (d.megjegyzes !== undefined) data.megjegyzes = megj;
    if (d.mertekEgyseg !== undefined) data.mertekEgyseg = d.mertekEgyseg;
    if (d.egysegar !== undefined) data.egysegar = baniba(d.egysegar) / 100;
    if (d.targycsoport !== undefined) data.targycsoport = nullaz(d.targycsoport);
    await prisma.raktarCikk.update({ where: { id }, data });
    return { ok: true };
  });

  /** Törlés = papírkosár; csak akkor, ha nincs érvényes (nem sztornózott bizonylaton lévő) mozgása. */
  app.delete("/api/raktar/cikkek/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const c = (await prisma.raktarCikk.findUnique({ where: { id } })) as unknown as CikkSor | null;
    if (!c) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, c.gyulekezetId, true))) return;
    const mozg = await prisma.raktarSor.count({ where: { cikkId: id, bizonylat: { sztorno: false } } });
    if (mozg > 0) return reply.code(409).send({ error: "Az anyaghoz érvényes bevételezés vagy kiadás tartozik, ezért nem törölhető" });
    await prisma.raktarCikk.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  });

  // ------------------------------------------------------------------------------------------------ Bizonylatok

  app.get("/api/raktar/bizonylatok", async (req, reply) => {
    const parsed = gyulEv.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const biz = (await prisma.raktarBizonylat.findMany({ where: { gyulekezetId, ev }, include: SOROK_CIKKEL, orderBy: [{ irany: "asc" }, { sorszam: "asc" }] })) as unknown as BizSor[];
    const evek = await prisma.raktarBizonylat.groupBy({ by: ["ev"], where: { gyulekezetId }, orderBy: { ev: "desc" } });
    const kov = (irany: RaktarIrany) => biz.filter((b) => b.irany === irany).reduce((m, b) => Math.max(m, b.sorszam), 0) + 1;
    return { ev, evek: evek.map((e) => e.ev), bizonylatok: biz.map(bizDto), kovetkezo: { BEVETEL: kov("BEVETEL"), KIADAS: kov("KIADAS") } };
  });

  /** Sorok ellenőrzése és az új mozgások előállítása; hibaüzenet vagy a mozgások. */
  async function ujMozgasok(gyulekezetId: string, irany: RaktarIrany, datum: string, bizId: string, sorok: z.infer<typeof sorMezo>[]): Promise<{ hiba: string; kod: 400 } | { mozg: Mozgas[]; cikkek: Map<string, CikkSor> }> {
    const ids = [...new Set(sorok.map((s) => s.cikkId))];
    const cikkek = (await prisma.raktarCikk.findMany({ where: { id: { in: ids }, gyulekezetId } })) as unknown as CikkSor[];
    // a törzsben kapott azonosító: idegen gyülekezeté, papírkosárban lévő vagy nem létező cikk egyaránt 400 (a létezés nem derül ki)
    if (cikkek.length !== ids.length) return { hiba: "Ismeretlen anyag", kod: 400 };
    const map = new Map(cikkek.map((c) => [c.id, c]));
    const mozg = sorok.map((s, i): Mozgas => ({
      id: `uj${i}`, cikkId: s.cikkId, irany, datum, sorrend: Number.MAX_SAFE_INTEGER - 1000 + i, milli: mennyisegMilli(s.mennyiseg), egysegarBani: baniba(map.get(s.cikkId)!.egysegar), irat: bizId,
    }));
    return { mozg, cikkek: map };
  }

  app.post("/api/raktar/bizonylatok", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), irany: z.enum(["BEVETEL", "KIADAS"]), ...bizMezok }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const d = parsed.data;
    if (!(await gyulHozzaferes(req, reply, d.gyulekezetId, true))) return;
    if (!ervenyesKonyvelesiNap(d.datum)) return reply.code(400).send({ error: "Érvénytelen dátum (2000 és 2100 között)" });
    const ev = Number(d.datum.slice(0, 4));
    if (ev < 2000 || ev > 2100) return reply.code(400).send({ error: "Érvénytelen dátum" });

    const eredmeny = await sorbanAllit(`raktar:${d.gyulekezetId}`, () => prisma.$transaction(async (tx) => {
      await zar(tx, d.gyulekezetId);
      const uj = await ujMozgasok(d.gyulekezetId, d.irany, d.datum, "uj", d.sorok);
      if ("hiba" in uj) return { hiba: uj.hiba, kod: uj.kod };
      const erintett = [...new Set(d.sorok.map((s) => s.cikkId))];
      const mozg = [...(await mozgasok(d.gyulekezetId, erintett)), ...uj.mozg];
      const hiba = (await negativHiba(d.gyulekezetId, mozg)) ?? (await tombHiba(d.gyulekezetId, d.irany, d.sorok, uj.cikkek));
      if (hiba) return { hiba };
      const max = await tx.raktarBizonylat.aggregate({ where: { gyulekezetId: d.gyulekezetId, ev, irany: d.irany }, _max: { sorszam: true } });
      const fej = await tx.raktarBizonylat.create({
        data: { gyulekezetId: d.gyulekezetId, ev, irany: d.irany, sorszam: (max._max.sorszam ?? 0) + 1, datum: napDatum(d.datum), partner: nullaz(d.partner), megjegyzes: nullaz(d.megjegyzes) },
      });
      // a sorokat egyenként visszük fel, hogy mindegyik külön kerüljön az audit naplóba
      for (const [i, sor] of d.sorok.entries()) {
        await tx.raktarSor.create({
          data: { bizonylatId: fej.id, gyulekezetId: d.gyulekezetId, sor: i + 1, cikkId: sor.cikkId, mennyiseg: mennyisegMilli(sor.mennyiseg) / 1000, egysegar: baniba(uj.cikkek.get(sor.cikkId)!.egysegar) / 100, megjegyzes: nullaz(sor.megjegyzes) },
        });
      }
      const b = await tx.raktarBizonylat.findUniqueOrThrow({ where: { id: fej.id }, include: SOROK_CIKKEL });
      return { b };
    }, SOROS_TRANZAKCIO));
    if ("hiba" in eredmeny) return reply.code((eredmeny as { kod?: number }).kod ?? 409).send({ error: eredmeny.hiba });
    return { bizonylat: bizDto(eredmeny.b as unknown as BizSor) };
  });

  /** Módosítás: a fej és a sorok teljes cseréje (az irány és az év, tehát a sorszám, nem változik). */
  app.put("/api/raktar/bizonylatok/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ...bizMezok }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parseHiba(parsed.error) });
    const regi = (await prisma.raktarBizonylat.findUnique({ where: { id } })) as unknown as BizSor | null;
    if (!regi) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, regi.gyulekezetId, true))) return;
    if (regi.sztorno) return reply.code(409).send({ error: "A sztornózott bizonylat nem módosítható; előbb állítsd vissza" });
    const d = parsed.data;
    if (!ervenyesKonyvelesiNap(d.datum)) return reply.code(400).send({ error: "Érvénytelen dátum (2000 és 2100 között)" });
    if (Number(d.datum.slice(0, 4)) !== regi.ev) return reply.code(400).send({ error: `A dátum a(z) ${regi.ev}. évre essen (az évszám a bizonylat számának része)` });

    const eredmeny = await sorbanAllit(`raktar:${regi.gyulekezetId}`, () => prisma.$transaction(async (tx) => {
      await zar(tx, regi.gyulekezetId);
      const uj = await ujMozgasok(regi.gyulekezetId, regi.irany, d.datum, id, d.sorok);
      if ("hiba" in uj) return { hiba: uj.hiba, kod: uj.kod };
      const regiSorok = await tx.raktarSor.findMany({ where: { bizonylatId: id }, select: { cikkId: true } });
      const erintett = [...new Set([...d.sorok.map((s) => s.cikkId), ...regiSorok.map((s) => s.cikkId)])];
      const mozg = [...(await mozgasok(regi.gyulekezetId, erintett, id)), ...uj.mozg];
      const hiba = (await negativHiba(regi.gyulekezetId, mozg)) ?? (await tombHiba(regi.gyulekezetId, regi.irany, d.sorok, uj.cikkek, id));
      if (hiba) return { hiba };
      // a régi sorok egyenként PUHÁN törlődnek (felülírt változat, nem visszaállítható) és az újak egyenként készülnek, hogy minden változás az audit naplóba kerüljön
      const mikor = new Date();
      for (const r of await tx.raktarSor.findMany({ where: { bizonylatId: id } })) await tx.raktarSor.update({ where: { id: r.id }, data: { deletedAt: mikor } });
      await tx.raktarBizonylat.update({ where: { id }, data: { datum: napDatum(d.datum), partner: nullaz(d.partner), megjegyzes: nullaz(d.megjegyzes) } });
      for (const [i, sor] of d.sorok.entries()) {
        await tx.raktarSor.create({
          data: { bizonylatId: id, gyulekezetId: regi.gyulekezetId, sor: i + 1, cikkId: sor.cikkId, mennyiseg: mennyisegMilli(sor.mennyiseg) / 1000, egysegar: baniba(uj.cikkek.get(sor.cikkId)!.egysegar) / 100, megjegyzes: nullaz(sor.megjegyzes) },
        });
      }
      const b = await tx.raktarBizonylat.findUniqueOrThrow({ where: { id }, include: SOROK_CIKKEL });
      return { b };
    }, SOROS_TRANZAKCIO));
    if ("hiba" in eredmeny) return reply.code((eredmeny as { kod?: number }).kod ?? 409).send({ error: eredmeny.hiba });
    return { bizonylat: bizDto(eredmeny.b as unknown as BizSor) };
  });

  async function sztornoValtas(id: string, sztorno: boolean, ok: string | null, req: Parameters<typeof gyulHozzaferes>[0], reply: Parameters<typeof gyulHozzaferes>[1]) {
    const b = (await prisma.raktarBizonylat.findUnique({ where: { id }, include: SOROK_CIKKEL })) as unknown as BizSor | null;
    if (!b) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, b.gyulekezetId, true))) return;
    if (b.sztorno === sztorno) return reply.code(409).send({ error: sztorno ? "A bizonylat már sztornózva van" : "A bizonylat nincs sztornózva" });
    const eredmeny = await sorbanAllit(`raktar:${b.gyulekezetId}`, () => prisma.$transaction(async (tx) => {
      await zar(tx, b.gyulekezetId);
      const erintett = [...new Set(b.sorok.map((s) => s.cikkId))];
      if (!sztorno) {
        // a papírkosárba tett anyaghoz nem állítható vissza mozgás (a készlet a készletlapon és a leltáron láthatatlan maradna)
        const elerheto = await prisma.raktarCikk.count({ where: { id: { in: erintett }, gyulekezetId: b.gyulekezetId } });
        if (elerheto !== erintett.length) return { hiba: "A bizonylat egyik anyaga a papírkosárban van; előbb állítsd vissza az anyagot, utána a sztornót" };
      }
      const tobbi = await mozgasok(b.gyulekezetId, erintett, id);
      // sztornónál a bizonylat mozgásai kikerülnek, visszaállításnál visszakerülnek: az eredmény nem lehet negatív készlet
      const sajat: Mozgas[] = sztorno
        ? []
        : b.sorok.map((s) => ({ id: s.id, cikkId: s.cikkId, irany: b.irany, datum: napSzoveg(b.datum), sorrend: 0, milli: mennyisegMilli(s.mennyiseg), egysegarBani: baniba(s.egysegar) }));
      const hiba =
        (await negativHiba(b.gyulekezetId, [...tobbi, ...sajat])) ??
        (sztorno ? null : await tombHiba(b.gyulekezetId, b.irany, b.sorok.map((s) => ({ cikkId: s.cikkId, mennyiseg: mennyisegMilli(s.mennyiseg) / 1000, megjegyzes: s.megjegyzes })), new Map(b.sorok.map((s) => [s.cikkId, s.cikk])), id));
      if (hiba) return { hiba: sztorno ? `A sztornó után negatív lenne a készlet: ${hiba}` : hiba };
      await tx.raktarBizonylat.update({ where: { id }, data: { sztorno, sztornoOk: ok } });
      return { ok: true };
    }, SOROS_TRANZAKCIO));
    if ("hiba" in eredmeny) return reply.code(409).send({ error: eredmeny.hiba });
    return { ok: true };
  }

  app.post("/api/raktar/bizonylatok/:id/sztorno", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ ok: z.string().trim().min(3).max(300) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Add meg a sztornó okát (legalább 3 karakter)" });
    return sztornoValtas(id, true, parsed.data.ok, req, reply);
  });
  app.post("/api/raktar/bizonylatok/:id/sztorno-vissza", async (req, reply) => sztornoValtas((req.params as { id: string }).id, false, null, req, reply));

  // ------------------------------------------------------------------------------------------------ Nyugtatömbök

  /** A nyugtatömbök (50 lap) listája, a raktáron lévők száma és a figyelmeztetések. */
  app.get("/api/raktar/nyugtatombok", async (req, reply) => {
    const parsed = gyul.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const a = await nyugtatombAdat(prisma, gyulekezetId);
    if (!a) return reply.code(404).send({ error: "Nem található" });
    const sz = await prisma.nyugtaSzamozas.findUnique({ where: { gyulekezetId } });
    const javasolt = sz ? await tombSzerintiSzam(prisma, gyulekezetId, sz.kovetkezo) : null;
    return {
      raktaron: a.raktaron,
      vasarolni: a.raktaron !== null && a.raktaron <= TOMB_FIGYELMEZTETES,
      kovetkezoSzam: javasolt?.szam ?? null,
      ugras: javasolt?.ugras ? { elozo: javasolt.ugras.elozo, tol: javasolt.ugras.tomb.tol, ig: javasolt.ugras.tomb.ig, kiadva: !!javasolt.ugras.tomb.kiadas } : null,
      tombok: a.tombok.map((t) => ({
        tol: t.tol, ig: t.ig, cikkId: t.cikkId, sajat: t.raktarId === gyulekezetId, enyem: t.kiadas?.partner ? partnerEgyezik(t.kiadas.partner, a.gyulekezet.nev) : t.raktarId === gyulekezetId, raktar: a.gyulekezetNevek.get(t.raktarId) ?? "",
        vetel: t.vetel, kiadas: t.kiadas, hasznalt: t.hasznalt, utolsoSzam: t.utolsoSzam, allapot: t.allapot,
      })),
    };
  });

  // ------------------------------------------------------------------------------------------------ Nyomtatványok adatai

  /** Anyagraktárkönyv: egy cikk teljes mozgásnaplója, 30 soros lapokra bontva. */
  app.get("/api/raktar/konyv", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), cikkId: z.string().min(1) }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, cikkId } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const c = (await prisma.raktarCikk.findUnique({ where: { id: cikkId } })) as unknown as CikkSor | null;
    if (!c || c.gyulekezetId !== gyulekezetId) return reply.code(404).send({ error: "Nem található" });
    const lapok = anyagraktarKonyv(await mozgasok(gyulekezetId, [cikkId]));
    const ar = baniba(c.egysegar);
    return {
      cikk: { id: c.id, megnevezes: cikkMegnevezes(c), mertekEgyseg: c.mertekEgyseg, egysegar: ar / 100 },
      lapok: lapok.map((l) => ({
        oldal: l.oldal,
        oldalDb: l.oldalDb,
        athozat: l.athozat && { mennyiseg: mennyisegSzoveg(l.athozat.milli), ertek: l.athozat.ertek / 100 },
        atvitel: l.atvitel && { mennyiseg: mennyisegSzoveg(l.atvitel.milli), ertek: l.atvitel.ertek / 100 },
        sorok: l.sorok.map((s) => ({
          sz: s.sz, datum: s.datum, irat: s.irat, magyarazat: s.magyarazat,
          bevetel: s.bevetelMilli === null ? null : mennyisegSzoveg(s.bevetelMilli),
          kiadas: s.kiadasMilli === null ? null : mennyisegSzoveg(s.kiadasMilli),
          egyenleg: mennyisegSzoveg(s.egyenlegMilli),
          bevetelErtek: s.bevetelErtek === null ? null : s.bevetelErtek / 100,
          kiadasErtek: s.kiadasErtek === null ? null : s.kiadasErtek / 100,
          egyenlegErtek: s.egyenlegErtek / 100,
        })),
      })),
    };
  });

  /** Leltárív a megadott napra (alapból: ma): 50 soros lapok, végén az összesen. */
  app.get("/api/raktar/leltar", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), datum: z.string().regex(isoNap).optional() }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const datum = parsed.data.datum ?? napSzoveg(new Date());
    if (!ervenyesNap(datum)) return reply.code(400).send({ error: "Érvénytelen dátum" });
    const cikkek = ((await prisma.raktarCikk.findMany({ where: { gyulekezetId } })) as unknown as CikkSor[]).map(cikkAdat);
    const sorok = leltarSorok(cikkek, await mozgasok(gyulekezetId), datum);
    return {
      datum,
      osszeg: leltarOsszeg(sorok) / 100,
      lapok: lapozas(sorok, LELTAR_SOR_LAPONKENT).map((l) => ({
        oldal: l.oldal, oldalDb: l.oldalDb,
        sorok: l.sorok.map((s) => ({ sz: s.sz, megnevezes: s.megnevezes, mertekEgyseg: s.mertekEgyseg, mennyiseg: mennyisegSzoveg(s.milli), egysegar: s.egysegarBani / 100, ertek: s.ertekBani / 100 })),
      })),
    };
  });

  /** Vagyonleltári jelentés tárgycsoportonként (alapból a megadott év december 31-éig / mai napig). */
  app.get("/api/raktar/vagyonleltar", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1), ev: z.coerce.number().int().min(2000).max(2100), datum: z.string().regex(isoNap).optional() }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId, ev } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const datum = parsed.data.datum ?? `${ev}-12-31`;
    if (!ervenyesNap(datum)) return reply.code(400).send({ error: "Érvénytelen dátum" });
    const cikkek = ((await prisma.raktarCikk.findMany({ where: { gyulekezetId } })) as unknown as CikkSor[]).map(cikkAdat);
    const v = vagyonleltar(cikkek, await mozgasok(gyulekezetId), `${ev}-01-01`, datum);
    const lej = (s: typeof v.osszes) => ({ targycsoport: s.targycsoport, elozoEgyenleg: s.elozoEgyenlegBani / 100, bevetel: s.bevetelBani / 100, kiadas: s.kiadasBani / 100, egyenleg: s.egyenlegBani / 100 });
    return { ev, datum, sorok: v.sorok.map(lej), osszes: lej(v.osszes) };
  });
}
