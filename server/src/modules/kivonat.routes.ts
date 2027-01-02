import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../auth/plugin.js";
import { ismertTetelKod, tetelIrany } from "../lib/szamadasTabla.js";
import { FENNTARTOTT_UZENET, egyhazmegyeTipus, tetelTiltott } from "../lib/fenntartottTetel.js";
import { devizaLejBani } from "../lib/konyvelesSeged.js";
import { BANK_TIPUS } from "../lib/iratTipus.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { baniba, ervenyesKonyvelesiNap } from "./konyvelesCalc.js";
import { atvezetesLetrehoz, hozzaferes, konyvelesKulcs, nyitoEgyenlegek, szamlaZar, utolsoSor } from "./konyveles.routes.js";
import { PdfHiba } from "./kivonatPdf.js";
import { egyezesek, ibanTisztit, kivonatOlvas, penzSzoveg, type Kivonat, type KivonatTetel, type KonyvSorJelolt } from "./kivonatCalc.js";
import { LELTAR_KODOK, leltarSzinkron } from "./leltarKonyveles.js";

/**
 * BANKI KIVONAT: a feltöltött PDF előnézete (semmit nem ír), majd a kiválasztott sorok könyvelése egy tranzakcióban. Az összeg és
 * a dátum mindig a szerveren újra beolvasott kivonatból jön; a kliens csak a sor azonosítóját, a tételt és a szövegeket küldi.
 */

const MAX_FAJL = 24;
const MAX_MERET = 5 * 1024 * 1024;

const nap = (d: Date) => d.toISOString().slice(0, 10);
const napDatum = (s: string) => new Date(`${s}T00:00:00.000Z`);
const lej = (bani: number) => bani / 100;

class Hiba extends Error {
  constructor(message: string, readonly kod = 400) {
    super(message);
  }
}

interface Feltoltes {
  mezok: Record<string, string>;
  fajlok: { nev: string; adat: Buffer }[];
}

async function feltoltes(req: FastifyRequest): Promise<Feltoltes> {
  if (!req.isMultipart()) throw new Hiba("Nem érkezett fájl");
  const ki: Feltoltes = { mezok: {}, fajlok: [] };
  try {
    for await (const r of req.parts({ limits: { fileSize: MAX_MERET, files: MAX_FAJL, fields: 4, fieldSize: 1_000_000 } })) {
      if (r.type === "file") ki.fajlok.push({ nev: r.filename, adat: await r.toBuffer() });
      else ki.mezok[r.fieldname] = String(r.value);
    }
  } catch (e) {
    const kod = (e as { statusCode?: number }).statusCode;
    if (kod === 413) throw new Hiba(`Legfeljebb ${MAX_FAJL} fájl tölthető fel egyszerre, fájlonként 5 MB-ig`, 413);
    throw e;
  }
  if (!ki.fajlok.length) throw new Hiba("Válassz ki legalább egy kivonatot (PDF)");
  if (Object.values(ki.mezok).some((v) => v.includes("\u0000") || v.includes("\\u0000"))) throw new Hiba("Érvénytelen karakter a megadott adatok között");
  return ki;
}

interface Beolvasott {
  kivonatok: (Kivonat & { fajl: string })[];
  sorok: KivonatTetel[];
  iban: string;
  valuta: string;
  figyelmeztetesek: string[];
}

function beolvas(fajlok: Feltoltes["fajlok"]): Beolvasott {
  const kivonatok: Beolvasott["kivonatok"] = [];
  const lattuk = new Set<string>();
  for (const f of fajlok) {
    let egy: Kivonat[];
    try {
      egy = kivonatOlvas(f.adat);
    } catch (e) {
      if (e instanceof PdfHiba) throw new Hiba(`${f.nev}: ${e.message}`);
      throw e;
    }
    for (const k of egy) {
      // ugyanaz a kivonat kétszer (pl. „... 1.PDF” másolat) csak egyszer számít
      const azon = [k.iban, k.tol, k.ig, k.nyito, k.zaro, ...k.tetelek.map((t) => t.kulcs)].join("|");
      if (lattuk.has(azon)) continue;
      lattuk.add(azon);
      kivonatok.push({ ...k, fajl: f.nev });
    }
  }
  const ibanok = [...new Set(kivonatok.map((k) => k.iban).filter(Boolean))];
  if (ibanok.length > 1) throw new Hiba("Egyszerre csak egy bankszámla kivonatait töltsd fel (a fájlok több számlához tartoznak)");
  kivonatok.sort((a, b) => a.tol.localeCompare(b.tol) || a.ig.localeCompare(b.ig));
  const figyelmeztetesek: string[] = [];
  // a folytonosságot az eddig legkésőbbre érő kivonathoz mérjük (a havi és a napi kivonatok átfedhetik egymást)
  let legkesobbi = kivonatok[0];
  for (const k of kivonatok.slice(1)) {
    if (legkesobbi.zaro !== null && k.nyito !== null && legkesobbi.zaro !== k.nyito && k.tol > legkesobbi.ig)
      figyelmeztetesek.push(`A ${legkesobbi.ig} záró egyenlege (${penzSzoveg(legkesobbi.zaro)}) nem egyezik a ${k.tol} nyitóval (${penzSzoveg(k.nyito)}): talán kimaradt egy kivonat.`);
    if (k.ig >= legkesobbi.ig) legkesobbi = k;
  }
  const sorok = [...new Map(kivonatok.flatMap((k) => k.tetelek).map((t) => [t.kulcs, t])).values()].sort((a, b) => a.datum.localeCompare(b.datum));
  return { kivonatok, sorok, iban: ibanok[0] ?? "", valuta: kivonatok[0]?.valuta || "RON", figyelmeztetesek };
}

type Szamla = Awaited<ReturnType<typeof prisma.penzSzamla.findMany>>[number];

/** A kivonat számlája: az IBAN alapján, különben a kiválasztott (amelynek még nincs más IBAN-ja, és egyezik a pénzneme). */
function szamlaKeres(szamlak: Szamla[], b: Beolvasott, valasztott: string | undefined): Szamla | null {
  const bank = szamlak.filter((s) => s.tipus === "BANK");
  const azonos = bank.filter((s) => ibanTisztit(s.iban) === b.iban);
  const talalt = azonos.find((s) => s.id === valasztott) ?? azonos.find((s) => s.aktiv) ?? azonos[0];
  let sz: Szamla | null = talalt ?? null;
  if (!sz && valasztott) {
    sz = bank.find((s) => s.id === valasztott) ?? null;
    if (!sz) throw new Hiba("Ismeretlen bankszámla");
    if (ibanTisztit(sz.iban)) throw new Hiba(`A(z) ${sz.nev} számlának más a számlaszáma (${sz.iban}), mint a kivonaté (${b.iban})`);
  }
  if (sz && sz.valuta.toUpperCase() !== b.valuta) throw new Hiba(`A(z) ${sz.nev} számla pénzneme ${sz.valuta}, a kivonaté ${b.valuta}`);
  return sz;
}

/** A sor lejben (bani): lejes számlán maga az összeg; devizánál a bank által kiírt ellenérték, ennek híján az árfolyammal. */
function sorLej(t: KivonatTetel, valuta: string, arfolyam: number | null): number | null {
  if (valuta === "RON") return t.bani;
  if (t.lejBani !== null) return t.lejBani;
  return arfolyam ? devizaLejBani(t.bani, arfolyam) : null;
}

const devizaJel = (t: KivonatTetel, valuta: string) => (valuta === "RON" ? null : `${penzSzoveg(t.bani)} ${valuta}`);

export type SorAllapot = "uj" | "konyvelve" | "benne" | "gyanus" | "torolve";

interface Allapot {
  allapot: SorAllapot;
  meglevo: { datum: string; osszeg: number; tetelKod: string | null; megjegyzes: string | null; iratszam: string | null; tetelId: string } | null;
  befizetesAznap: number | null;
}

type KonyvTetel = Awaited<ReturnType<typeof prisma.konyvelesiTetel.findMany>>[number];

/** Soronként: könyveltük-e már innen, vagy benne van-e kézzel (ugyanaz a számla, nap, összeg, illetve banki hivatkozás). */
async function allapotok(gyulekezetId: string, b: Beolvasott, szamla: Szamla | null, arfolyam: number | null) {
  const nyilvan = await prisma.bankKivonatSor.findMany({ where: { gyulekezetId, kulcs: { in: b.sorok.map((s) => s.kulcs) } } });
  // a puha törlés szűrője miatt a törölt könyvsorok nem jönnek vissza
  const elo = new Map((await prisma.konyvelesiTetel.findMany({ where: { id: { in: nyilvan.map((n) => n.tetelId) } } })).map((t) => [t.id, t]));
  const ki = new Map<string, Allapot>();
  const dto = (t: KonyvTetel) => ({ datum: nap(t.datum), osszeg: lej(baniba(t.osszeg.toString())), tetelKod: t.tetelKod, megjegyzes: t.megjegyzes, iratszam: t.iratszam, tetelId: t.id });
  for (const n of nyilvan) {
    const t = elo.get(n.tetelId);
    ki.set(n.kulcs, { allapot: t ? "konyvelve" : "torolve", meglevo: t ? dto(t) : null, befizetesAznap: null });
  }
  const parok = new Map<string, KonyvTetel>();
  if (szamla && b.sorok.length) {
    const hatra = b.sorok.filter((s) => ki.get(s.kulcs)?.allapot !== "konyvelve");
    const jeloltek = await prisma.konyvelesiTetel.findMany({
      where: {
        gyulekezetId,
        szamlaId: szamla.id,
        OR: [{ datum: { gte: napDatum(b.sorok[0].datum), lte: napDatum(b.sorok[b.sorok.length - 1].datum) } }, { iratszam: { in: b.sorok.map((s) => s.ref).filter(Boolean) } }],
      },
      orderBy: [{ datum: "asc" }, { sor: "asc" }],
    });
    // amit egy másik kivonatsor már lekötött, az nem fedezhet újat
    const kotott = new Set((await prisma.bankKivonatSor.findMany({ where: { gyulekezetId, tetelId: { in: jeloltek.map((j) => j.id) } }, select: { tetelId: true } })).map((x) => x.tetelId));
    const szabad = jeloltek.filter((j) => !kotott.has(j.id));
    const konyv: KonyvSorJelolt[] = szabad.map((t) => ({ id: t.id, datum: nap(t.datum), irany: t.irany, bani: baniba(t.osszeg.toString()), iratszam: t.iratszam, atvezetes: t.tetelKod === null && t.partnerSzamlaId !== null, megjegyzes: t.megjegyzes }));
    const talalt = egyezesek(hatra.map((s) => ({ kulcs: s.kulcs, datum: s.datum, irany: s.irany, ref: s.ref, lejBani: sorLej(s, b.valuta, arfolyam), devizaJel: devizaJel(s, b.valuta) })), konyv);
    const hasznalt = new Set([...talalt.values()].map((e) => e.id));
    for (const s of hatra) {
      const e = talalt.get(s.kulcs);
      if (e) {
        const t = szabad.find((x) => x.id === e.id)!;
        parok.set(s.kulcs, t);
        ki.set(s.kulcs, { allapot: e.mod === "gyanu" ? "gyanus" : "benne", meglevo: dto(t), befizetesAznap: null });
      } else {
        const befizetes = s.irany === "BEVETEL" ? szabad.filter((j) => j.nyugtaId && !hasznalt.has(j.id) && j.irany === "BEVETEL" && nap(j.datum) === s.datum) : [];
        const elozo = ki.get(s.kulcs);
        ki.set(s.kulcs, { allapot: elozo?.allapot ?? "uj", meglevo: null, befizetesAznap: befizetes.length ? lej(befizetes.reduce((a, j) => a + baniba(j.osszeg.toString()), 0)) : null });
      }
    }
  }
  return { nyilvan, allapot: (kulcs: string): Allapot => ki.get(kulcs) ?? { allapot: "uj", meglevo: null, befizetesAznap: null }, parok };
}

export interface Javaslat {
  tipus: "tetel" | "atvezetes";
  tetelKod: string | null;
  partnerSzamlaId: string | null;
  megjegyzes: string;
  nev: string;
  /** bejövő pénz, amelyet a kiadási tételen negatív összegként könyvelünk (visszatérítés) */
  visszaterites: boolean;
  forras: "korabbi" | "szabaly" | null;
}

/** A korábbi könyvelések partnerenként: a kivonatból könyveltek, és a mostani kivonatban már könyvben talált sorok. */
async function tanultak(gyulekezetId: string, sorok: KivonatTetel[], parok: Map<string, KonyvTetel>) {
  const kulcsok = [...new Set(sorok.map((s) => s.partnerKulcs).filter(Boolean))];
  const regi = await prisma.bankKivonatSor.findMany({ where: { gyulekezetId, partnerKulcs: { in: kulcsok } }, orderBy: [{ datum: "desc" }, { createdAt: "desc" }], take: 2000 });
  const tetelek = new Map((await prisma.konyvelesiTetel.findMany({ where: { gyulekezetId, id: { in: regi.map((r) => r.tetelId) } } })).map((t) => [t.id, t]));
  const ki = new Map<string, KonyvTetel>();
  for (const r of regi) {
    const t = tetelek.get(r.tetelId);
    if (t && r.partnerKulcs && !ki.has(r.partnerKulcs)) ki.set(r.partnerKulcs, t);
  }
  for (const s of sorok) {
    const t = parok.get(s.kulcs);
    // ha a partnert innen még nem könyveltük, a kézzel beírt párja is jó minta
    if (t && s.partnerKulcs && !ki.has(s.partnerKulcs)) ki.set(s.partnerKulcs, t);
  }
  return ki;
}

const DEVIZA_UTOTAG = /(^| · )[\d\s\u00a0\u202f.,-]+ [A-Z]{3} × [\d.,]+$/;

function javasol(t: KivonatTetel, b: Beolvasott, szamla: Szamla | null, szamlak: Szamla[], minta: KonyvTetel | undefined, tiltott: (kod: string) => boolean): Javaslat {
  const j: Javaslat = { tipus: "tetel", tetelKod: null, partnerSzamlaId: null, megjegyzes: "", nev: "", visszaterites: false, forras: null };
  const masik = szamlak.filter((s) => s.aktiv && s.id !== szamla?.id);
  const sajat = masik.find((s) => {
    const i = ibanTisztit(s.iban);
    return i && i !== b.iban && (i === t.partnerIban || t.ibanok.some((x) => x === i || (x.length >= 12 && i.endsWith(x))));
  });
  const atvezetes = (s: Szamla | undefined) => {
    if (!s) return false;
    j.tipus = "atvezetes";
    j.partnerSzamlaId = s.id;
    j.forras = "szabaly";
    return true;
  };

  if (t.fajta === "KESZPENZ_BE" || t.fajta === "KESZPENZ_KI") {
    if (atvezetes(masik.find((s) => s.tipus === "KASSZA"))) return j;
  }
  if (t.fajta === "VALTAS") {
    // a devizás oldalon a bank lej-ellenértéke a ténylegesen átvezetett lej; a második kivonatnál a sor „már benne van” lesz
    const mas = masik.filter((s) => s.tipus === "BANK" && s.valuta.toUpperCase() !== b.valuta);
    j.megjegyzes = "Valutaváltás";
    atvezetes(sajat ?? (mas.length === 1 ? mas[0] : undefined));
    return j;
  }
  if (atvezetes(sajat)) return j;

  // alapértelmezett szövegek a kivonatból
  if (t.fajta === "KARTYA" || t.fajta === "VISSZATERITES") j.megjegyzes = t.partner;
  else if (t.fajta === "DIJ") j.megjegyzes = "Banki költség";
  else if (t.fajta === "KAMAT") j.megjegyzes = "Banki kamat";
  else j.megjegyzes = t.kozlemeny || t.partner || t.cim;
  if (t.irany === "BEVETEL" && (t.fajta === "ATUTALAS" || t.fajta === "EGYEB")) j.nev = t.partner;
  if (t.fajta === "VISSZATERITES") j.visszaterites = true;
  const irany = j.visszaterites ? "KIADAS" : t.irany;

  if (minta) {
    if (minta.tetelKod === null && minta.partnerSzamlaId && masik.some((s) => s.id === minta.partnerSzamlaId)) {
      j.tipus = "atvezetes";
      j.partnerSzamlaId = minta.partnerSzamlaId;
      j.forras = "korabbi";
    } else if (minta.tetelKod && tetelIrany(minta.tetelKod) === irany && !tiltott(minta.tetelKod)) {
      j.tetelKod = minta.tetelKod;
      j.forras = "korabbi";
    }
    if (j.forras) {
      const szoveg = (minta.megjegyzes ?? "").replace(DEVIZA_UTOTAG, "").trim();
      if (szoveg) j.megjegyzes = szoveg;
      if (minta.nev && t.irany === "BEVETEL") j.nev = minta.nev;
      return j;
    }
  }
  const alap = t.fajta === "DIJ" ? "203.03" : t.fajta === "KAMAT" ? (t.irany === "BEVETEL" ? "103.04" : "203.03") : null;
  if (alap && tetelIrany(alap) === irany) {
    j.tetelKod = alap;
    j.forras = "szabaly";
  }
  return j;
}

/** A könyv szerinti és a bank szerinti egyenleg a legutolsó kivonat zárónapján (csak lejes számlán vethető össze). */
async function egyenleg(gyulekezetId: string, b: Beolvasott, szamla: Szamla | null) {
  const utolso = [...b.kivonatok].sort((x, y) => y.ig.localeCompare(x.ig))[0];
  if (!szamla || b.valuta !== "RON" || !utolso || utolso.zaro === null || !utolso.ig) return null;
  const ev = Number(utolso.ig.slice(0, 4));
  const { kezdo } = await nyitoEgyenlegek(gyulekezetId, ev, [szamla.id]);
  const tetelek = await prisma.konyvelesiTetel.findMany({ where: { gyulekezetId, szamlaId: szamla.id, ev, datum: { lte: napDatum(utolso.ig) } }, select: { irany: true, osszeg: true } });
  const konyv = tetelek.reduce((a, t) => a + (t.irany === "BEVETEL" ? 1 : -1) * baniba(t.osszeg.toString()), kezdo[szamla.id] ?? 0);
  return { nap: utolso.ig, konyv: lej(konyv), bank: lej(utolso.zaro) };
}

async function tiltottE(gyulekezetId: string) {
  const gy = await prisma.gyulekezet.findUnique({ where: { id: gyulekezetId }, include: { egyhazmegye: { include: { kerulet: true } } } });
  const { ismert, tipus } = egyhazmegyeTipus(gy?.egyhazmegye?.nev, gy?.egyhazmegye?.kerulet?.nev);
  return (kod: string) => ismert && tetelTiltott(kod, tipus);
}

const arfolyamErtek = z.number().positive().max(1_000_000).nullish();

const konyvelAdat = z.object({
  szamlaId: z.string().min(1),
  arfolyam: arfolyamErtek,
  sorok: z
    .array(
      z.object({
        kulcs: z.string().min(1).max(64),
        tipus: z.enum(["tetel", "atvezetes"]),
        tetelKod: z.string().max(10).nullish(),
        partnerSzamlaId: z.string().max(40).nullish(),
        visszaterites: z.boolean().optional(),
        megjegyzes: z.string().trim().max(1900).nullish(),
        nev: z.string().trim().max(2000).nullish(),
        // a felhasználó látta, hogy hasonló tétel már van a könyvben, és mégis könyveli
        megis: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(2000),
});

export async function kivonatRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  const valaszHiba = (e: unknown, reply: FastifyReply) => {
    if (e instanceof Hiba) return reply.code(e.kod).send({ error: e.message });
    throw e;
  };

  app.post("/api/kivonat/elonezet", async (req, reply) => {
    try {
      const f = await feltoltes(req);
      const q = z.object({ gyulekezetId: z.string().min(1), szamlaId: z.string().max(40).optional(), arfolyam: z.coerce.number().positive().max(1_000_000).optional() }).safeParse(f.mezok);
      if (!q.success) return reply.code(400).send({ error: "Hibás adatok" });
      const { gyulekezetId, szamlaId, arfolyam } = q.data;
      if (!(await hozzaferes(req, reply, gyulekezetId, true))) return reply;
      const b = beolvas(f.fajlok);
      const szamlak = await prisma.penzSzamla.findMany({ where: { gyulekezetId }, orderBy: { kod: "asc" } });
      const szamla = szamlaKeres(szamlak, b, szamlaId || undefined);
      const { allapot, parok } = await allapotok(gyulekezetId, b, szamla, arfolyam ?? null);
      const mintak = await tanultak(gyulekezetId, b.sorok, parok);
      const tiltott = await tiltottE(gyulekezetId);
      return {
        iban: b.iban,
        valuta: b.valuta,
        szamlaId: szamla?.id ?? null,
        ibanIsmert: !!szamla && ibanTisztit(szamla.iban) === b.iban,
        szamlak: szamlak.filter((s) => s.aktiv).map((s) => ({ id: s.id, kod: s.kod, nev: s.nev, tipus: s.tipus, valuta: s.valuta, iban: s.iban })),
        rendben: b.kivonatok.every((k) => k.rendben),
        figyelmeztetesek: b.figyelmeztetesek,
        egyenleg: await egyenleg(gyulekezetId, b, szamla),
        kivonatok: b.kivonatok.map((k) => ({
          fajl: k.fajl, szam: k.szam, tol: k.tol, ig: k.ig,
          nyito: k.nyito === null ? null : lej(k.nyito), zaro: k.zaro === null ? null : lej(k.zaro),
          jovairas: lej(k.jovairas), terheles: lej(k.terheles), db: k.tetelek.length, rendben: k.rendben,
          hibak: k.ellenorzesek.filter((e) => !e.ok), fuggoben: k.fuggoben,
        })),
        sorok: b.sorok.map((t) => {
          const a = allapot(t.kulcs);
          const javaslat = javasol(t, b, szamla, szamlak, mintak.get(t.partnerKulcs), tiltott);
          const lejBani = sorLej(t, b.valuta, arfolyam ?? null);
          return {
            kulcs: t.kulcs, datum: t.datum, irany: t.irany, osszeg: lej(t.bani), lej: lejBani === null ? null : lej(lejBani),
            lejBanktol: b.valuta !== "RON" && t.lejBani !== null,
            fajta: t.fajta, cim: t.cim, partner: t.partner, kozlemeny: t.kozlemeny, leiras: t.leiras, ref: t.ref, partnerKulcs: t.partnerKulcs,
            ...a,
            javaslat,
            kijelolve: a.allapot === "uj",
          };
        }),
      };
    } catch (e) {
      return valaszHiba(e, reply);
    }
  });

  app.post("/api/kivonat/konyvel", async (req, reply) => {
    try {
      const f = await feltoltes(req);
      const gyulekezetId = f.mezok.gyulekezetId;
      let nyers: unknown = null;
      try {
        nyers = JSON.parse(f.mezok.adat ?? "");
      } catch {
        // a sémaellenőrzés adja a hibaüzenetet
      }
      const q = konyvelAdat.safeParse(nyers);
      if (!gyulekezetId || !q.success) return reply.code(400).send({ error: "Hibás adatok" });
      if (!(await hozzaferes(req, reply, gyulekezetId, true))) return reply;
      const d = q.data;
      const b = beolvas(f.fajlok);
      const rossz = b.kivonatok.find((k) => !k.rendben);
      if (rossz) throw new Hiba(`A(z) ${rossz.fajl} kivonat nem egyezik (${rossz.ellenorzesek.find((e) => !e.ok)?.nev}), ezért nem könyvelhető`, 409);

      return await sorbanAllit(`kivonat:${gyulekezetId}`, async () => {
        const szamlak = await prisma.penzSzamla.findMany({ where: { gyulekezetId } });
        const szamla = szamlaKeres(szamlak, b, d.szamlaId);
        if (!szamla) throw new Hiba("Válaszd ki a bankszámlát");
        if (!szamla.aktiv) throw new Hiba("A számla ki van kapcsolva: arra nem lehet új tételt könyvelni");
        const tiltott = await tiltottE(gyulekezetId);
        const sorSzerint = new Map(b.sorok.map((s) => [s.kulcs, s]));
        const valasztas = new Map(d.sorok.map((s) => [s.kulcs, s]));

        // minden kiválasztott sort ellenőrzünk, mielőtt bármit írnánk
        const tervek = [...valasztas.values()].map((v) => {
          const t = sorSzerint.get(v.kulcs);
          if (!t) throw new Hiba("A kiválasztott sor nincs a feltöltött kivonatban: töltsd fel újra", 409);
          const ki = `${t.datum}, ${penzSzoveg(t.bani)} ${b.valuta}`;
          if (!ervenyesKonyvelesiNap(t.datum)) throw new Hiba(`${ki}: érvénytelen dátum`);
          const bani = sorLej(t, b.valuta, d.arfolyam ?? null);
          if (bani === null) throw new Hiba(`${ki}: add meg az árfolyamot`);
          if (v.tipus === "atvezetes") {
            const masik = szamlak.find((s) => s.id === v.partnerSzamlaId && s.aktiv);
            if (!masik || masik.id === szamla.id) throw new Hiba(`${ki}: válaszd ki az átvezetés másik számláját`);
            if (bani < 1) throw new Hiba(`${ki}: átvezetés csak pozitív összeggel könyvelhető`);
            return { t, v, bani, masik, irany: t.irany };
          }
          const irany = v.visszaterites && t.irany === "BEVETEL" ? ("KIADAS" as const) : t.irany;
          if (!v.tetelKod) throw new Hiba(`${ki}: válassz költségvetési tételt`);
          if (!ismertTetelKod(v.tetelKod) || tetelIrany(v.tetelKod) !== irany) throw new Hiba(`${ki}: a tétel nem ${irany === "BEVETEL" ? "bevételi" : "kiadási"} tétel`);
          if (tiltott(v.tetelKod)) throw new Hiba(`${v.tetelKod}: ${FENNTARTOTT_UZENET}`);
          return { t, v, bani: irany === t.irany ? bani : -bani, masik: null, irany };
        });
        tervek.sort((x, y) => x.t.datum.localeCompare(y.t.datum) || b.sorok.indexOf(x.t) - b.sorok.indexOf(y.t));

        const { nyilvan, allapot } = await allapotok(gyulekezetId, b, szamla, d.arfolyam ?? null);
        const regi = new Map(nyilvan.map((n) => [n.kulcs, n]));
        const kihagyva: { datum: string; osszeg: number; ok: string }[] = [];
        const konyvelendo = tervek.filter(({ t, v }) => {
          const a = allapot(t.kulcs).allapot;
          if (a === "uj" || (a !== "konyvelve" && v.megis)) return true;
          kihagyva.push({ datum: t.datum, osszeg: lej(t.bani), ok: a === "konyvelve" ? "ezt a sort már lekönyvelted" : a === "torolve" ? "korábban törölted a könyvből" : "hasonló tétel már van a könyvben" });
          return false;
        });

        const leltarba: string[] = []; // a most könyvelt leltári kiadások
        const ir = () =>
          prisma.$transaction(async (tx) => {
            // több szerverpéldány esetén is csak egy kivonatkönyvelés fut egy gyülekezetnél
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`kivonat:${gyulekezetId}`}))::text`;
            const kozben = await tx.bankKivonatSor.findMany({ where: { gyulekezetId, kulcs: { in: konyvelendo.map((k) => k.t.kulcs) } } });
            if (kozben.some((n) => regi.get(n.kulcs)?.tetelId !== n.tetelId)) throw new Hiba("Közben valaki lekönyvelte ezt a kivonatot: töltsd fel újra", 409);
            for (const { t, v, bani, masik, irany } of konyvelendo) {
              const arfolyam = b.valuta !== "RON" ? Math.abs(bani) / Math.abs(t.bani) : null;
              const deviza = arfolyam === null ? null : `${devizaJel(t, b.valuta)} × ${arfolyam.toLocaleString("hu-HU", { maximumFractionDigits: 6 })}`;
              const megjegyzes = [v.megjegyzes?.trim(), deviza].filter(Boolean).join(" · ") || null;
              let tetelId: string;
              if (masik) {
                const [honnan, hova] = t.irany === "BEVETEL" ? [masik, szamla] : [szamla, masik];
                const [ki, be] = await atvezetesLetrehoz(tx, { gyulekezetId, honnan, hova, datum: t.datum, bani, iratszam: t.ref.slice(0, 60), iratTipus: BANK_TIPUS, megjegyzes });
                tetelId = t.irany === "BEVETEL" ? be.id : ki.id;
              } else {
                const ev = Number(t.datum.slice(0, 4));
                await szamlaZar(tx, szamla.id, ev);
                const utolso = await utolsoSor(tx, { gyulekezetId, ev, szamlaId: szamla.id });
                const uj = await tx.konyvelesiTetel.create({
                  data: {
                    gyulekezetId, szamlaId: szamla.id, ev, datum: napDatum(t.datum), sor: utolso + 1, irany, osszeg: (bani / 100).toFixed(2),
                    tetelKod: v.tetelKod!, iratszam: t.ref.slice(0, 60) || null, iratTipus: BANK_TIPUS, nev: v.nev?.trim() || null, megjegyzes, magyarazat: null,
                  },
                });
                tetelId = uj.id;
                if (LELTAR_KODOK.includes(uj.tetelKod ?? "")) leltarba.push(uj.id);
              }
              const adat = { iban: b.iban, datum: napDatum(t.datum), irany: t.irany, osszeg: (t.bani / 100).toFixed(2), ref: t.ref, partnerKulcs: t.partnerKulcs || null, tetelId };
              const volt = regi.get(t.kulcs);
              if (volt) await tx.bankKivonatSor.update({ where: { id: volt.id }, data: adat });
              else await tx.bankKivonatSor.create({ data: { gyulekezetId, kulcs: t.kulcs, ...adat } });
            }
            // a számlaszámot megjegyezzük, hogy legközelebb magától ide kerüljön
            if (!ibanTisztit(szamla.iban) && b.iban) await tx.penzSzamla.update({ where: { id: szamla.id }, data: { iban: b.iban } });
          }, SOROS_TRANZAKCIO);

        // az érintett évek sorszámkulcsai (növekvő sorrendben, hogy ne legyen holtpont)
        const evek = [...new Set(konyvelendo.map((k) => Number(k.t.datum.slice(0, 4))))].sort();
        if (konyvelendo.length) await evek.reduceRight<() => Promise<unknown>>((kovetkezo, ev) => () => sorbanAllit(konyvelesKulcs(gyulekezetId, ev), kovetkezo), ir)();
        for (const id of leltarba) await leltarSzinkron(id, { letrehoz: true }).catch((err) => app.log.error(err));
        return { konyvelt: konyvelendo.length, kihagyva, evek, egyenleg: await egyenleg(gyulekezetId, b, szamla) };
      });
    } catch (e) {
      return valaszHiba(e, reply);
    }
  });
}
