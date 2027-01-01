import { randomUUID } from "node:crypto";
import { szamlaSorrend } from "../lib/atvezetesKod.js";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { canEditGyulekezet } from "../auth/scope.js";
import { gyulHozzaferes, napSzoveg, nulSzuro } from "../lib/gyulHozzaferes.js";
import { baniba, lejSzoveg } from "./konyvelesCalc.js";
import { bukarestiNap, ervenyesNyugtaszam, kovetkezoSzam, NYUGTASZAM_HIBA } from "./nyugtaCalc.js";
import { tombSzerintiSzam } from "./nyugtatomb.js";
import { egyszer, egyszerUrit } from "../lib/egyszer.js";
import {
  befizetesRogzit, befizetesTetel, celNyugta, egyeztet, hasznaltSzam, kasszaSzamla, munkamenetNyugta, nyugtaInfo, nyugtaModosit, szamozasBiztosit, nyugtaTranzakcio, szamlaloBeallit,
  type NyugtaInfo, type Tx, type UjBefizetes,
} from "./nyugtaKonyveles.js";

/**
 * NYUGTÁK ÉS NYUGTASZÁMOZÁS, valamint a korábbi (nyitó) tartozás törlesztése. Ugyanaz írhatja, aki a gyülekezetben befizetést
 * rögzíthet (canEditGyulekezet); más gyülekezet könyvelésébe semmi sem kerülhet.
 */

export const munkamenetSema = z.string().trim().min(8).max(100).optional();
export const munkamenetVagyUj = (m: string | undefined) => m ?? randomUUID();

const nyugtaszam = z.string().trim().refine(ervenyesNyugtaszam, NYUGTASZAM_HIBA);

/** A befizetést rögzítő végpontok nyugta-mezői. */
export const nyugtaMezok = {
  munkamenet: munkamenetSema,
  nyugtaszam: z.union([nyugtaszam, z.literal("")]).optional().nullable(),
  szamlaId: z.string().min(1).optional().nullable(),
  konyvelendo: z.boolean().optional(),
};

const csatolSema = z.object({ tipus: z.enum(["JARULEK", "ADOMANY", "AJANDEK", "SIRHELY", "NYITO"]), id: z.string().min(1) });

const nevOsszerak = (p: { vezeteknev: string; keresztnev: string }) => `${p.vezeteknev} ${p.keresztnev}`;

/**
 * Az első szám megadásakor a mostani befizetés-munkamenet (még nyugta nélküli) befizetései is a nyugtára kerülnek. Csak a
 * gyülekezet saját, ma rögzített befizetése csatolható - régi befizetés sosem könyvelődik utólag.
 */
async function csatolando(tx: Tx, gyulekezetId: string, munkamenet: string, c: z.infer<typeof csatolSema>): Promise<UjBefizetes | { tetelId: string } | null> {
  const ma = bukarestiNap(new Date());
  if (c.tipus === "NYITO") {
    const t = await tx.nyugtaTetel.findFirst({ where: { id: c.id, gyulekezetId, tipus: "NYITO", nyugtaId: null, allapot: null } });
    return t && bukarestiNap(t.createdAt) === ma ? { tetelId: t.id } : null;
  }
  if (await befizetesTetel(c.tipus, c.id, tx)) return null;
  const alap = { gyulekezetId, tipus: c.tipus, hivatkozasId: c.id, munkamenet };
  if (c.tipus === "JARULEK" || c.tipus === "ADOMANY") {
    const include = { person: { select: { vezeteknev: true, keresztnev: true } } } as const;
    if (c.tipus === "JARULEK") {
      const p = await tx.duesPayment.findFirst({ where: { id: c.id, gyulekezetIdEkkor: gyulekezetId }, include });
      if (!p || bukarestiNap(p.createdAt) !== ma) return null;
      return { ...alap, osszeg: p.osszeg.toString(), datum: p.fizetesDatuma, ev: p.ev, nev: nevOsszerak(p.person) };
    }
    const d = await tx.donation.findFirst({ where: { id: c.id, gyulekezetIdEkkor: gyulekezetId }, include });
    if (!d || bukarestiNap(d.createdAt) !== ma) return null;
    return { ...alap, osszeg: d.osszeg.toString(), datum: d.fizetesDatuma, ev: d.ev, nev: nevOsszerak(d.person), leiras: d.celja };
  }
  if (c.tipus === "AJANDEK") {
    const r = await tx.giftRecipient.findFirst({
      where: { id: c.id, gyulekezetId, fizetett: true },
      include: { person: { select: { vezeteknev: true, keresztnev: true } }, occasion: { select: { nev: true } } },
    });
    if (!r || r.fizetettOsszeg === null) return null;
    return { ...alap, osszeg: r.fizetettOsszeg.toString(), datum: new Date(), nev: nevOsszerak(r.person), leiras: r.occasion.nev };
  }
  const g = await tx.gravePurchase.findFirst({ where: { id: c.id, sirhely: { parcella: { cemetery: { gyulekezetId } } } } });
  if (!g || g.osszeg === null) return null;
  return { ...alap, osszeg: g.osszeg.toString(), datum: g.datuma ?? new Date(), nev: g.megvaltoNeve };
}

export async function nyugtaRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  nulSzuro(app);

  /** A gyülekezet számozása (a következő javasolt szám) és a befizetéshez választható számlák. */
  app.get("/api/nyugtak/allapot", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1) }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    if (canEditGyulekezet(req.currentUser!, gyulekezetId)) {
      await kasszaSzamla(prisma as unknown as Tx, gyulekezetId);
      await szamozasBiztosit(prisma as unknown as Tx, gyulekezetId);
    }
    const [sz, szamlak] = await Promise.all([
      prisma.nyugtaSzamozas.findUnique({ where: { gyulekezetId } }),
      prisma.penzSzamla.findMany({ where: { gyulekezetId, aktiv: true, valuta: "RON" }, select: { id: true, kod: true, nev: true, tipus: true } }),
    ]);
    // a javasolt szám: elfogyott tömb után a következő tömb első lapja, a már használtakat átugorva
    let kovetkezo = sz ? (await tombSzerintiSzam(prisma, gyulekezetId, sz.kovetkezo)).szam : null;
    for (let i = 0; kovetkezo && i < 200 && (await hasznaltSzam(prisma as unknown as Tx, gyulekezetId, kovetkezo, null)); i++) kovetkezo = kovetkezoSzam(kovetkezo);
    // a mai készpénzes nyugták végösszege: az űrlap mutatja, mennyi van már az adott számon
    const ma = bukarestiNap(new Date());
    const nyugtak = await prisma.nyugta.findMany({
      where: { gyulekezetId, konyvelendo: true, szam: { not: null }, createdAt: { gte: new Date(Date.now() - 36 * 3_600_000) } },
      orderBy: { createdAt: "asc" },
    });
    const maiak = nyugtak.filter((n) => bukarestiNap(n.createdAt) === ma);
    const tetelek = maiak.length ? await prisma.nyugtaTetel.findMany({ where: { nyugtaId: { in: maiak.map((n) => n.id) } }, select: { nyugtaId: true, osszeg: true, nev: true } }) : [];
    const mai = maiak.flatMap((n) => {
      const sajat = tetelek.filter((t) => t.nyugtaId === n.id);
      return sajat.length
        ? [{ szam: n.szam!, osszesen: sajat.reduce((a, t) => a + baniba(t.osszeg.toString()), 0) / 100, nevek: [...new Set(sajat.map((t) => t.nev))] }]
        : [];
    });
    return {
      kovetkezo,
      mai,
      szamlak: szamlak.sort((a, b) => szamlaSorrend(a.kod, b.kod)),
    };
  });

  app.get("/api/nyugtak/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const ny = await prisma.nyugta.findUnique({ where: { id } });
    if (!ny) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, ny.gyulekezetId, false))) return;
    const [tetelek, sorok] = await Promise.all([
      prisma.nyugtaTetel.findMany({ where: { nyugtaId: id }, orderBy: { createdAt: "asc" } }),
      prisma.konyvelesiTetel.findMany({ where: { nyugtaId: id }, select: { osszeg: true } }),
    ]);
    return {
      id: ny.id,
      gyulekezetId: ny.gyulekezetId,
      szam: ny.szam,
      szamlaId: ny.szamlaId,
      konyvelendo: ny.konyvelendo,
      // a nyugta napja román idő szerint (ugyanígy dől el, bővülhet-e még)
      datum: bukarestiNap(ny.createdAt),
      konyvelve: sorok.reduce((s, t) => s + baniba(t.osszeg.toString()), 0) / 100,
      tetelek: tetelek.map((t) => ({ id: t.id, tipus: t.tipus, hivatkozasId: t.hivatkozasId, nev: t.nev, leiras: t.leiras, ev: t.ev, osszeg: Number(t.osszeg) })),
    };
  });

  /** Az első / a következő nyugtaszám beállítása. `csatol`: a mostani (még nyugta nélküli) befizetések erre a számra kerülnek. */
  app.put("/api/nyugtak/szamozas", async (req, reply) => {
    const parsed = z
      .object({ gyulekezetId: z.string().min(1), kovetkezo: nyugtaszam, munkamenet: munkamenetSema, csatol: z.array(csatolSema).max(200).optional() })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message === NYUGTASZAM_HIBA ? NYUGTASZAM_HIBA : "Hibás adatok" });
    const d = parsed.data;
    if (!(await gyulHozzaferes(req, reply, d.gyulekezetId, true))) return;
    const munkamenet = munkamenetVagyUj(d.munkamenet);
    return nyugtaTranzakcio(d.gyulekezetId, async (tx) => {
      await szamlaloBeallit(tx, d.gyulekezetId, d.kovetkezo);
      let nyugta: NyugtaInfo | null = null;
      for (const c of d.csatol ?? []) {
        const b = await csatolando(tx, d.gyulekezetId, munkamenet, c);
        if (!b) continue;
        if ("tetelId" in b) {
          // a korábbi tartozás már nyilvántartott törlesztése: a meglévő bejegyzés kerül a nyugtára
          const ny = await munkamenetNyugta(tx, d.gyulekezetId, munkamenet);
          await tx.nyugtaTetel.update({ where: { id: b.tetelId }, data: { nyugtaId: ny.id } });
          await egyeztet(tx, ny.id);
          nyugta = await nyugtaInfo(tx, ny.id, ny.figyelmeztetes);
        } else {
          nyugta = (await befizetesRogzit(tx, b)).nyugta ?? nyugta;
        }
      }
      const sz = await tx.nyugtaSzamozas.findUnique({ where: { gyulekezetId: d.gyulekezetId } });
      return { kovetkezo: sz!.kovetkezo, nyugta };
    });
  });

  /** A nyugta száma (a további számozás innen folytatódik), számlája, "Ne kerüljön a könyvelésbe". */
  app.patch("/api/nyugtak/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ szam: nyugtaszam.optional(), szamlaId: z.string().min(1).optional(), konyvelendo: z.boolean().optional() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message === NYUGTASZAM_HIBA ? NYUGTASZAM_HIBA : "Hibás adatok" });
    const ny = await prisma.nyugta.findUnique({ where: { id } });
    if (!ny) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, ny.gyulekezetId, true))) return;
    return nyugtaTranzakcio(ny.gyulekezetId, (tx) => nyugtaModosit(tx, id, parsed.data, "mindig"));
  });

  // A korábbi (nyitó) tartozás törlesztése: a nyitó egyenleg csökken, és a befizetés a nyugtára / könyvelésbe kerül.
  app.post("/api/persons/:id/nyito-befizetes", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ osszeg: z.number().positive().max(1_000_000_000), ...nyugtaMezok }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const person = await prisma.person.findUnique({ where: { id }, select: { gyulekezetId: true } });
    if (!person) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, person.gyulekezetId, true))) return;
    const bani = baniba(parsed.data.osszeg);
    if (bani < 1) return reply.code(400).send({ error: "Az összeg legalább 0,01 lej legyen" });
    return egyszer(`nyito|${req.currentUser!.id}|${id}|${JSON.stringify(parsed.data)}`, () => nyugtaTranzakcio(person.gyulekezetId, async (tx) => {
      const p = (await tx.person.findUnique({ where: { id }, select: { vezeteknev: true, keresztnev: true, nyitoTartozas: true } }))!;
      const tartozas = baniba(p.nyitoTartozas.toString());
      if (bani > tartozas) return reply.code(400).send({ error: `A befizetés nagyobb a korábbi tartozásnál (${tartozas / 100} lej)` });
      await tx.person.update({ where: { id }, data: { nyitoTartozas: lejSzoveg(tartozas - bani) } });
      const r = await befizetesRogzit(tx, {
        gyulekezetId: person.gyulekezetId,
        tipus: "NYITO",
        hivatkozasId: id,
        osszeg: bani / 100,
        datum: new Date(),
        nev: nevOsszerak(p),
        munkamenet: munkamenetVagyUj(parsed.data.munkamenet),
        nyugtaszam: parsed.data.nyugtaszam,
        szamlaId: parsed.data.szamlaId,
        konyvelendo: parsed.data.konyvelendo,
      });
      return { ok: true, hivatkozas: { tipus: "NYITO", id: r.tetelId! }, gyulekezetId: person.gyulekezetId, szamozas: r.szamozas, nyugta: r.nyugta, ellenorzes: r.ellenorzes };
    }));
  });

  // ---------- kettős könyvelés elleni ellenőrzés: ami nem (még egyszer) került a könyvelésbe ----------
  app.get("/api/nyugtak/ellenorzendo", async (req, reply) => {
    const parsed = z.object({ gyulekezetId: z.string().min(1) }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const { gyulekezetId } = parsed.data;
    if (!(await gyulHozzaferes(req, reply, gyulekezetId, false))) return;
    const tetelek = await prisma.nyugtaTetel.findMany({
      where: { gyulekezetId, allapot: { in: ["ELLENORZENDO", "FEDEZETT", "LEZART"] } },
      orderBy: { createdAt: "desc" },
    });
    const idk = tetelek.flatMap((t) => (t.fedezoId ? [t.fedezoId] : []));
    const sorok = idk.length ? await prisma.konyvelesiTetel.findMany({ where: { id: { in: idk } }, select: { id: true } }) : [];
    const el = new Set(sorok.map((s) => s.id));
    const friss = Date.now() - 30 * 86_400_000;
    return {
      tetelek: tetelek.flatMap((t) => {
        // ha a fedező sort közben törölték, a befizetés kimaradna a könyvből: ismét dönteni kell
        const arva = t.allapot !== "ELLENORZENDO" && !!t.fedezoId && !el.has(t.fedezoId);
        if (!arva && (t.allapot === "LEZART" || (t.allapot === "FEDEZETT" && t.createdAt.getTime() < friss))) return [];
        const dontendo = arva || t.allapot === "ELLENORZENDO";
        return [{
          id: t.id,
          tipus: t.tipus,
          hivatkozasId: t.hivatkozasId,
          nev: t.nev,
          ev: t.ev,
          osszeg: Number(t.osszeg),
          datum: napSzoveg(t.datum),
          dontendo,
          ok: arva ? "A befizetést fedező könyvelési sort törölték" : (t.ok ?? ""),
          // a személynél van kétszer (nem a könyvben találtuk): a felesleges bejegyzés törölhető
          szemelynelKetszer: !arva && !t.fedezoId && /személynél/.test(t.ok ?? ""),
        }];
      }),
    };
  });

  /** "Ez külön, új befizetés": bekerül a könyvelésbe. "Ugyanaz": lezárva, nem könyvelődik. */
  app.post("/api/nyugtak/ellenorzendo/:id/:dontes", async (req, reply) => {
    const { id, dontes } = req.params as { id: string; dontes: string };
    if (dontes !== "konyvel" && dontes !== "ugyanaz") return reply.code(404).send({ error: "Nem található" });
    const parsed = z.object(nyugtaMezok).safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const t = await prisma.nyugtaTetel.findFirst({ where: { id } });
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, t.gyulekezetId, true))) return;
    return nyugtaTranzakcio(t.gyulekezetId, async (tx) => {
      // a zár alatt újraolvasva: kétszeri kattintás nem könyvel kétszer
      const elo = await tx.nyugtaTetel.findFirst({ where: { id } });
      if (!elo || !elo.allapot || elo.nyugtaId) return { ok: true, nyugta: null };
      if (dontes === "ugyanaz") {
        await tx.nyugtaTetel.update({ where: { id }, data: { allapot: "LEZART" } });
        return { ok: true, nyugta: null };
      }
      const ny = await celNyugta(tx, t.gyulekezetId, munkamenetVagyUj(parsed.data.munkamenet), parsed.data);
      await tx.nyugtaTetel.update({ where: { id }, data: { nyugtaId: ny.id, allapot: null, fedezoId: null, ok: null } });
      await egyeztet(tx, ny.id);
      return { ok: true, nyugta: await nyugtaInfo(tx, ny.id, ny.figyelmeztetes) };
    });
  });

  /** Tévesen rögzített törlesztés visszavonása: a tartozás visszaáll, a könyvelésből kikerül (a papírkosárból visszaállítható). */
  app.delete("/api/nyito-befizetesek/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const t = await prisma.nyugtaTetel.findFirst({ where: { id, tipus: "NYITO" } });
    if (!t) return reply.code(404).send({ error: "Nem található" });
    if (!(await gyulHozzaferes(req, reply, t.gyulekezetId, true))) return;
    egyszerUrit();
    return nyugtaTranzakcio(t.gyulekezetId, async (tx) => {
      const elo = await tx.nyugtaTetel.findFirst({ where: { id } });
      if (!elo) return { ok: true };
      const p = await tx.person.findUnique({ where: { id: elo.hivatkozasId }, select: { nyitoTartozas: true } });
      if (p) await tx.person.update({ where: { id: elo.hivatkozasId }, data: { nyitoTartozas: lejSzoveg(baniba(p.nyitoTartozas.toString()) + baniba(elo.osszeg.toString())) } });
      await tx.nyugtaTetel.update({ where: { id }, data: { deletedAt: new Date() } });
      if (elo.nyugtaId) await egyeztet(tx, elo.nyugtaId);
      return { ok: true };
    });
  });
}
