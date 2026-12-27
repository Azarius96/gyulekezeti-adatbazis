import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { assertCanEditPerson, canEditGyulekezet, getAccessibleGyulekezetIds, isAdmin, type AuthUser } from "../auth/scope.js";
import { requireAuth } from "../auth/plugin.js";
import { getDuesBandsForYear, szemelyDijBesorolas, dijStatisztika, dijKategoria, loadDuesContext, evAllapot, tartozasElsoEv, DIJ_SZEMELY_SELECT, type DuesContext } from "./duesCalc.js";
import { baniba, lejSzoveg } from "./konyvelesCalc.js";
import { befizetesModosit, befizetesRogzit, befizetesTetel, befizetesTorol, nyugtaSzamok, nyugtaTranzakcio, type Rogzites } from "./nyugtaKonyveles.js";
import { munkamenetVagyUj, nyugtaMezok } from "./nyugta.routes.js";
import type { NyugtaTetelTipus } from "./nyugtaCalc.js";
import { egyszer, egyszerUrit } from "../lib/egyszer.js";

/** A befizetés nyugtás-könyvelési eredménye a válaszban (a felület befizetés-összesítője használja). */
const rogzitesValasz = (tipus: NyugtaTetelTipus, id: string, gyulekezetId: string, r: Rogzites) => ({
  hivatkozas: { tipus, id },
  gyulekezetId,
  szamozas: r.szamozas,
  nyugta: r.nyugta,
  ellenorzes: r.ellenorzes,
});

const nevOsszerak = (p: { vezeteknev: string; keresztnev: string }) => `${p.vezeteknev} ${p.keresztnev}`;

/** A könyvelt befizetést csak az módosíthatja, aki annak a gyülekezetnek a könyvelését is írhatja (átköltözött személynél fontos). */
async function konyveltEngedely(user: AuthUser, tipus: NyugtaTetelTipus, id: string, reply: { code: (n: number) => { send: (b: unknown) => unknown } }): Promise<boolean> {
  const t = await befizetesTetel(tipus, id);
  if (t && !canEditGyulekezet(user, t.gyulekezetId)) {
    reply.code(403).send({ error: "Ezt a befizetést egy másik gyülekezet könyvelte: csak az a gyülekezet módosíthatja" });
    return false;
  }
  return true;
}

/**
 * Egységesen eldönti, hogy a felhasználó lekérdezheti-e a kért gyülekezet (vagy az összes
 * elérhető gyülekezet) pénzügyi adatait, és előállítja a Prisma where-feltételeket mindkét
 * alakban, amire a lekérdezéseknek szükségük van:
 *   - `gyulekezetWhere`: a Gyulekezet reláción keresztüli szűréshez (pl. `person.gyulekezet`)
 *   - `gyulekezetIdFilter`: a gyulekezetIdEkkor mezőn keresztüli közvetlen szűréshez
 */
async function resolveGyulekezetScope(
  user: AuthUser,
  requestedGyulekezetId: string | undefined
): Promise<
  | { ok: true; gyulekezetWhere: Record<string, unknown>; gyulekezetIdFilter: string | { in: string[] } | undefined }
  | { ok: false }
> {
  const accessible = await getAccessibleGyulekezetIds(user);

  if (requestedGyulekezetId) {
    if (accessible !== "ALL" && !accessible.includes(requestedGyulekezetId)) return { ok: false };
    return { ok: true, gyulekezetWhere: { id: requestedGyulekezetId }, gyulekezetIdFilter: requestedGyulekezetId };
  }

  if (accessible !== "ALL" && accessible.length === 0) return { ok: false };
  return {
    ok: true,
    gyulekezetWhere: accessible === "ALL" ? {} : { id: { in: accessible } },
    gyulekezetIdFilter: accessible === "ALL" ? undefined : { in: accessible },
  };
}

interface YearlyDebt {
  ev: number;
  esedekesOsszeg: number;
  fizetve: number;
  hianyzo: number;
  /** Ha a személynek nincs rögzített születési dátuma, a pontos korsáv helyett a gyülekezet
   * sztenderd (legmagasabb) díját vettük irányadónak - ezt jelzi ez a mező, hogy a felület
   * megkülönböztethesse a pontos és a becsült tartozásokat. */
  becsult: boolean;
  /** Az adott évre rögzített (rész)befizetések - dátummal és (ha rögzítve van) nyugtaszámmal. */
  befizetesek: { osszeg: number; datum: Date | null; nyugta: string | null }[];
}

interface Debtor {
  personId: string;
  nev: string;
  /** Jelenlegi lakcím (utca házszám), ha van háztartása. */
  cim: string;
  szuletesiDatum: Date | null;
  gyulekezetId: string;
  gyulekezetNev: string;
  osszesTartozas: number;
  korabbiTartozas: number;
  evek: YearlyDebt[];
}

/**
 * Azok a személyek és éveik, akikre a megadott évtartományban nem lett (teljesen) befizetve
 * az esedékes egyházfenntartó - kiegészítve azokkal, akiknél a rendszer bevezetése előttről
 * egy korábbi (nyitó) tartozás van rögzítve.
 *
 * Egy évet csak akkor veszünk figyelembe egy személynél, ha arra az évre ISMERT (vagy - ha
 * nincs rögzített születési dátuma - a gyülekezet sztenderd díja alapján BECSÜLT) a díjszabás -
 * ellenkező esetben az adott év egyszerűen kimarad a számításból. A hiányzó születési dátum
 * SOHA nem jelenti azt, hogy valaki ne szerepelhessen a tartozók között - ha egy évre nincs
 * hozzá rögzített befizetés, a sztenderd díj alapján akkor is bekerül, csak "becsült" jelzéssel
 * (ld. `resolveDuesForYearOrEstimate` a duesCalc.ts-ben).
 */
export async function computeDebtors(gyulekezetWhere: Record<string, unknown>, evTol: number, evIg: number, personId?: string): Promise<Debtor[]> {
  const persons = await prisma.person.findMany({
    where: { gyulekezet: gyulekezetWhere, elhunyt: false, ...(personId ? { id: personId } : {}) },
    select: {
      id: true,
      vezeteknev: true, leanykoriNev: true,
      keresztnev: true,
      szuletesiDatum: true,
      gyulekezetId: true,
      nyitoTartozas: true,
      gyulekezet: { select: { nev: true } },
      householdMemberships: { where: { vege: null }, select: { household: { select: { address: { select: { utca: true, hazszam: true } } } } } },
      hatralekKezdete: true,
      createdAt: true,
      duesEvStatuszok: { select: { ev: true, tipus: true } },
      duesPayments: {
        where: { deletedAt: null, ev: { gte: evTol, lte: evIg } },
        select: { id: true, ev: true, osszeg: true, fizetesDatuma: true, megjegyzes: true },
      },
    },
  });

  const contextCache = new Map<string, DuesContext>();
  async function contextFor(gyulekezetId: string) {
    let cached = contextCache.get(gyulekezetId);
    if (!cached) {
      cached = await loadDuesContext(gyulekezetId);
      contextCache.set(gyulekezetId, cached);
    }
    return cached;
  }

  const debtors: Debtor[] = [];
  const szamok = await nyugtaSzamok("JARULEK", persons.flatMap((p) => p.duesPayments.map((d) => d.id)));

  for (const person of persons) {
    const ctx = await contextFor(person.gyulekezetId);
    const evek: YearlyDebt[] = [];
    for (let ev = evTol; ev <= evIg; ev++) {
      const a = evAllapot(person, ev, ctx);
      if (a.allapot !== "hianyzik") continue;
      const befizetesek = person.duesPayments
        .filter((p) => p.ev === ev)
        .sort((x, y) => x.fizetesDatuma.getTime() - y.fizetesDatuma.getTime())
        .map((p) => ({
          osszeg: Number(p.osszeg),
          // Átvett nyilvántartásnál a befizetés napja nem ismert - ne jelenjen meg valódi dátumként
          datum: p.megjegyzes?.includes("a befizetés napja nem ismert") ? null : p.fizetesDatuma,
          // a rendszer nyugtaszáma; régi befizetésnél a megjegyzésbe írt "Nyugta: N"
          nyugta: szamok.get(p.id)?.szam || p.megjegyzes?.match(/Nyugta:\s*([^|(]*)/)?.[1]?.trim() || null,
        }));
      evek.push({ ev, esedekesOsszeg: a.esedekesOsszeg, fizetve: a.fizetve, hianyzo: a.hianyzo, becsult: a.becsult, befizetesek });
    }

    const korabbiTartozas = Number(person.nyitoTartozas);
    if (evek.length === 0 && korabbiTartozas <= 0.01) continue;

    debtors.push({
      personId: person.id,
      nev: `${person.vezeteknev} ${person.keresztnev}${person.leanykoriNev ? ` (${person.leanykoriNev})` : ""}`,
      szuletesiDatum: person.szuletesiDatum,
      cim: (() => { const a = person.householdMemberships[0]?.household.address; return a ? `${a.utca} ${a.hazszam}` : ""; })(),
      gyulekezetId: person.gyulekezetId,
      gyulekezetNev: person.gyulekezet.nev,
      osszesTartozas: evek.reduce((sum, e) => sum + e.hianyzo, 0) + korabbiTartozas,
      korabbiTartozas,
      evek,
    });
  }

  debtors.sort((a, b) => b.osszesTartozas - a.osszesTartozas);
  return debtors;
}

/**
 * Az élő tagok a megadott évre vonatkozó díj-besorolásukkal (mentes / kedvezményes / teljes) - EGYETLEN közös forrás az összesítő
 * statisztikának és a hozzá tartozó névsoroknak (a besorolás a duesCalc.szemelyDijBesorolas-ból jön, ugyanaz, mint a befizetéseknél).
 */
async function tagokDijBesorolassal(gyulekezetWhere: Record<string, unknown>, ev: number) {
  const persons = await prisma.person.findMany({
    where: { gyulekezet: gyulekezetWhere, elhunyt: false },
    select: {
      id: true, vezeteknev: true, leanykoriNev: true, keresztnev: true, szuletesiDatum: true, gyulekezetId: true,
      gyulekezet: { select: { nev: true } },
      householdMemberships: { where: { vege: null }, select: { household: { select: { address: { select: { utca: true, hazszam: true } } } } } },
      duesEvStatuszok: { where: { ev, tipus: "MENTES" }, select: { ev: true } },
    },
  });
  const bandCache = new Map<string, Awaited<ReturnType<typeof getDuesBandsForYear>>>();
  const out = [];
  for (const person of persons) {
    let bands = bandCache.get(person.gyulekezetId);
    if (!bands) {
      bands = await getDuesBandsForYear(person.gyulekezetId, ev);
      bandCache.set(person.gyulekezetId, bands);
    }
    const a = person.householdMemberships[0]?.household.address;
    const besorolas = szemelyDijBesorolas(person.szuletesiDatum, ev, bands);
    if (person.duesEvStatuszok.length > 0) besorolas.dues = { ismertDijszabas: true, esedekesOsszeg: 0, mentes: true, kedvezmenyes: false, korsav: null };
    out.push({ person, cim: a ? `${a.utca} ${a.hazszam}` : "", besorolas });
  }
  return out;
}

const yearQuerySchema = z.object({
  gyulekezetId: z.string().optional(),
  ev: z.coerce.number().int().min(1900).max(3000).optional(),
});

export async function duesRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  // Azok listázása, akik nem fizették be (teljesen) az egyházfenntartói járulékot
  // a megadott évtől a megadott évig terjedő időszak valamelyik évére.
  app.get("/api/dues-debtors", async (req, reply) => {
    const currentYear = new Date().getFullYear();
    const schema = z.object({
      gyulekezetId: z.string().optional(),
      evTol: z.coerce.number().int().min(1900).max(3000).optional(),
      evIg: z.coerce.number().int().min(1900).max(3000).optional(),
    });
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const evIg = parsed.data.evIg ?? currentYear;
    const evTol = parsed.data.evTol ?? evIg;
    if (evTol > evIg) return reply.code(400).send({ error: "Az 'évtől' nem lehet nagyobb, mint az 'évig'" });

    const scope = await resolveGyulekezetScope(req.currentUser!, parsed.data.gyulekezetId);
    if (!scope.ok) return reply.code(403).send({ error: "Nincs jogosultság" });

    const debtors = await computeDebtors(scope.gyulekezetWhere, evTol, evIg);
    return { evTol, evIg, debtors };
  });

  // Egy személy hiányzó (nem, vagy nem teljesen befizetett) egyházfenntartói évei az utolsó
  // néhány évre visszamenőleg - a befizetés-rögzítő űrlap ezzel ajánlja fel a konkrét éveket
  // és a hozzájuk tartozó (helyes, akkor érvényes) összeget, ahelyett hogy a felhasználónak
  // találgatnia kéne, melyik évre és mennyivel tartozik még valaki.
  app.get("/api/persons/:id/hianyzo-evek", async (req, reply) => {
    const { id } = req.params as { id: string };
    const user = req.currentUser!;
    if (!isAdmin(user) && !(await assertCanEditPerson(user, id))) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const person = await prisma.person.findUnique({
      where: { id },
      select: { gyulekezetId: true, ...DIJ_SZEMELY_SELECT },
    });
    if (!person) return reply.code(404).send({ error: "Nem található" });

    const ctx = await loadDuesContext(person.gyulekezetId);
    const currentYear = new Date().getFullYear();
    const elsoEv = ctx.szabaly.aktualisDijon ? tartozasElsoEv(ctx.szabaly, currentYear) : currentYear - 5;
    const evek: { ev: number; esedekesOsszeg: number; fizetve: number; hianyzo: number; becsult: boolean }[] = [];
    for (let ev = elsoEv; ev <= currentYear; ev++) {
      const a = evAllapot(person, ev, ctx, currentYear);
      if (a.allapot === "hianyzik") evek.push({ ev, esedekesOsszeg: a.esedekesOsszeg, fizetve: a.fizetve, hianyzo: a.hianyzo, becsult: a.becsult });
    }
    return { evek };
  });

  // Az összesítő "mentes" / "kedvezményes" számához tartozó névsor (ugyanabból a besorolásból, mint a szám).
  app.get("/api/dues-kategoria", async (req, reply) => {
    const parsed = z
      .object({ gyulekezetId: z.string().optional(), ev: z.coerce.number().int().min(1900).max(3000).optional(), kategoria: z.enum(["mentes", "kedvezmenyes"]) })
      .safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const scope = await resolveGyulekezetScope(req.currentUser!, parsed.data.gyulekezetId);
    if (!scope.ok) return reply.code(403).send({ error: "Nincs jogosultság" });
    const ev = parsed.data.ev ?? new Date().getFullYear();
    const tagok = await tagokDijBesorolassal(scope.gyulekezetWhere, ev);
    return {
      ev,
      kategoria: parsed.data.kategoria,
      szemelyek: tagok
        .filter(({ besorolas: b }) => dijKategoria(b) === parsed.data.kategoria)
        .map(({ person, cim, besorolas: b }) => ({
          id: person.id,
          nev: `${person.vezeteknev} ${person.keresztnev}${person.leanykoriNev ? ` (${person.leanykoriNev})` : ""}`,
          szuletesiDatum: person.szuletesiDatum,
          cim,
          gyulekezetNev: person.gyulekezet.nev,
          esedekesOsszeg: b.dues.esedekesOsszeg ?? 0,
        }))
        .sort((x, y) => x.nev.localeCompare(y.nev, "hu")),
    };
  });

  // Egy adott év befizetéseinek/adományainak és a hátralékok összesítése - a pénzügyek áttekintéséhez.
  app.get("/api/penzugyi-osszesito", async (req, reply) => {
    const currentYear = new Date().getFullYear();
    const parsed = yearQuerySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const scope = await resolveGyulekezetScope(req.currentUser!, parsed.data.gyulekezetId);
    if (!scope.ok) return reply.code(403).send({ error: "Nincs jogosultság" });

    const ev = parsed.data.ev ?? currentYear;

    const [duesSum, donationSum, persons, debtors, payers] = await Promise.all([
      prisma.duesPayment.aggregate({ _sum: { osszeg: true }, where: { ev, gyulekezetIdEkkor: scope.gyulekezetIdFilter } }),
      prisma.donation.aggregate({ _sum: { osszeg: true }, where: { ev, gyulekezetIdEkkor: scope.gyulekezetIdFilter } }),
      tagokDijBesorolassal(scope.gyulekezetWhere, ev),
      computeDebtors(scope.gyulekezetWhere, ev, ev),
      // Ki fizetett ténylegesen erre az évre - ez pusztán tényadat, nem függ attól, hogy ismerjük-e
      // az akkori díjszabást (ellentétben a "fizetendő"/"mentes"/"kedvezményes" besorolással).
      prisma.duesPayment.findMany({
        where: { ev, gyulekezetIdEkkor: scope.gyulekezetIdFilter },
        distinct: ["personId"],
        select: { personId: true },
      }),
    ]);

    // Ugyanabból a díj-besorolásból számol, mint a befizetések/tartozások (duesCalc.szemelyDijBesorolas).
    const besorolasok = persons.map((x) => x.besorolas);
    const { mentes: mentesSzemelyek, fizetendo: fizetendoSzemelyek, kedvezmenyes: kedvezmenyesSzemelyek, esedekesOsszeg: esedekesOsszesen } = dijStatisztika(besorolasok);

    // A "korábbi (nyitó) tartozás" nem az adott évhez kötött összeg, hanem egy állandó, a rendszer
    // bevezetése előttről áthozott hátralék - ezért külön kell kezelni, nem szabad belekeverni az
    // adott évi fizetendő/fizetők arányába (különben a "fizetők száma" negatívba fordulhatna olyan
    // évekre, amikre nincs ismert díjszabás, de van nyitótartozással rendelkező személy).
    const tartozokSzama = debtors.filter((d) => d.evek.length > 0).length;
    const osszesTartozas = debtors.reduce((sum, d) => sum + d.evek.reduce((s, e) => s + e.hianyzo, 0), 0);
    const nyitoTartozasSzemelyek = debtors.filter((d) => d.korabbiTartozas > 0).length;

    // Tartozás évek szerint a MAI állapot szerint (nem a kiválasztott évtől függően): idei, tavalyi és a régebbi
    // évek az utolsó 5 évből (folyó évi díjas hátralék-szabálynál a szabály teljes időszakából). A régebbiek közé
    // számít a rendszer bevezetése előtti (nyitó) tartozás is.
    const szabalyosak = await prisma.gyulekezet.findMany({
      where: { ...scope.gyulekezetWhere, hatralekAktualisDijon: true },
      select: { id: true, hatralekMaxEv: true },
    });
    const elsoEv = Math.min(
      currentYear - 4,
      ...szabalyosak.map((g) => tartozasElsoEv({ aktualisDijon: true, maxEv: g.hatralekMaxEv }, currentYear))
    );
    const szabalyosIds = new Set(szabalyosak.map((g) => g.id));
    const elmaradasok = (await computeDebtors(scope.gyulekezetWhere, elsoEv, currentYear)).map((d) => {
      if (szabalyosIds.has(d.gyulekezetId)) return d;
      const evek = d.evek.filter((e) => e.ev >= currentYear - 4);
      return { ...d, evek, osszesTartozas: evek.reduce((s, e) => s + e.hianyzo, 0) + d.korabbiTartozas };
    });
    const csoport = () => ({ fo: 0, osszeg: 0 });
    // Egy személy több csoportban is szerepelhet; az összegek viszont nem fednek át, és kiadják az összesent.
    const elmaradasEvSzerint = { idei: csoport(), tavalyi: csoport(), korabbi: csoport(), osszes: csoport() };
    for (const d of elmaradasok) {
      const hianyzik = (illik: (e: number) => boolean) => d.evek.filter((e) => illik(e.ev)).reduce((s, e) => s + e.hianyzo, 0);
      const reszek = {
        idei: hianyzik((e) => e === currentYear),
        tavalyi: hianyzik((e) => e === currentYear - 1),
        korabbi: hianyzik((e) => e < currentYear - 1) + d.korabbiTartozas,
      };
      for (const kulcs of ["idei", "tavalyi", "korabbi"] as const) {
        if (reszek[kulcs] <= 0.01) continue;
        elmaradasEvSzerint[kulcs].fo++;
        elmaradasEvSzerint[kulcs].osszeg += reszek[kulcs];
      }
      const egyutt = reszek.idei + reszek.tavalyi + reszek.korabbi;
      if (egyutt <= 0.01) continue;
      elmaradasEvSzerint.osszes.fo++;
      elmaradasEvSzerint.osszes.osszeg += egyutt;
    }
    const nyitoTartozasOsszeg = debtors.reduce((sum, d) => sum + d.korabbiTartozas, 0);

    return {
      ev,
      egyhazfenntartoBefolyt: Number(duesSum._sum.osszeg ?? 0),
      adomanyBefolyt: Number(donationSum._sum.osszeg ?? 0),
      fizetendoSzemelyek,
      esedekesOsszesen,
      // "Már fizettek" a ténylegesen befizetett tranzakciókból számít, NEM a fizetendő/tartozik
      // különbségéből - így olyan évekre is helyes marad, amikre nem ismert a díjszabás (pl. a
      // rendszer bevezetése előtti évek), ahol a fizetendő/tartozik számítás nem is végezhető el.
      fizetokSzama: payers.length,
      tartozokSzama,
      osszesTartozas,
      nyitoTartozasSzemelyek,
      nyitoTartozasOsszeg,
      mentesSzemelyek,
      kedvezmenyesSzemelyek,
      elmaradasEvSzerint,
      elmaradasEvek: currentYear - elsoEv + 1,
    };
  });

  // Egy adott év egyházfenntartói befizetéseinek listája - a könyveléssel való összevetéshez.
  app.get("/api/dues-payments", async (req, reply) => {
    const currentYear = new Date().getFullYear();
    const parsed = yearQuerySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const scope = await resolveGyulekezetScope(req.currentUser!, parsed.data.gyulekezetId);
    if (!scope.ok) return reply.code(403).send({ error: "Nincs jogosultság" });

    const ev = parsed.data.ev ?? currentYear;
    const payments = await prisma.duesPayment.findMany({
      where: { ev, gyulekezetIdEkkor: scope.gyulekezetIdFilter },
      include: { person: { select: { id: true, vezeteknev: true, leanykoriNev: true, keresztnev: true } } },
      orderBy: { fizetesDatuma: "desc" },
    });

    const szamok = await nyugtaSzamok("JARULEK", payments.map((p) => p.id));
    return payments.map((p) => ({
      id: p.id,
      nyugta: szamok.get(p.id) ?? null,
      personId: p.person.id,
      nev: `${p.person.vezeteknev} ${p.person.keresztnev}`,
      ev: p.ev,
      osszeg: Number(p.osszeg),
      celja: p.megjegyzes,
      fizetesDatuma: p.fizetesDatuma,
    }));
  });

  // Egy adott év adományainak listája - a könyveléssel való összevetéshez.
  app.get("/api/donations", async (req, reply) => {
    const currentYear = new Date().getFullYear();
    const parsed = yearQuerySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const scope = await resolveGyulekezetScope(req.currentUser!, parsed.data.gyulekezetId);
    if (!scope.ok) return reply.code(403).send({ error: "Nincs jogosultság" });

    const ev = parsed.data.ev ?? currentYear;
    const donations = await prisma.donation.findMany({
      where: { ev, gyulekezetIdEkkor: scope.gyulekezetIdFilter },
      include: { person: { select: { id: true, vezeteknev: true, leanykoriNev: true, keresztnev: true } } },
      orderBy: { fizetesDatuma: "desc" },
    });

    const szamok = await nyugtaSzamok("ADOMANY", donations.map((d) => d.id));
    return donations.map((d) => ({
      id: d.id,
      nyugta: szamok.get(d.id) ?? null,
      personId: d.person.id,
      nev: `${d.person.vezeteknev} ${d.person.keresztnev}`,
      ev: d.ev,
      osszeg: Number(d.osszeg),
      celja: d.celja,
      fizetesDatuma: d.fizetesDatuma,
    }));
  });

  // Egy év megjelölése befizetés nélkül: MENTES (felmentve) vagy RENDEZVE (elfogadott kisebb összeg / elengedve).
  app.put("/api/persons/:id/dij-statusz/:ev", async (req, reply) => {
    const { id } = req.params as { id: string };
    const ev = Number((req.params as { ev: string }).ev);
    const parsed = z
      .object({ tipus: z.enum(["MENTES", "RENDEZVE"]), megjegyzes: z.string().max(500).optional().nullable() })
      .safeParse(req.body);
    if (!parsed.success || !Number.isInteger(ev) || ev < 1900 || ev > 3000) return reply.code(400).send({ error: "Hibás adatok" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !(await assertCanEditPerson(user, id))) return reply.code(403).send({ error: "Nincs jogosultság" });
    const adat = { tipus: parsed.data.tipus, megjegyzes: parsed.data.megjegyzes?.trim() || null };
    return prisma.duesEvStatusz.upsert({
      where: { personId_ev: { personId: id, ev } },
      create: { personId: id, ev, ...adat },
      update: adat,
    });
  });

  app.delete("/api/persons/:id/dij-statusz/:ev", async (req, reply) => {
    const { id } = req.params as { id: string };
    const ev = Number((req.params as { ev: string }).ev);
    if (!Number.isInteger(ev)) return reply.code(400).send({ error: "Hibás adatok" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !(await assertCanEditPerson(user, id))) return reply.code(403).send({ error: "Nincs jogosultság" });
    const existing = await prisma.duesEvStatusz.findUnique({ where: { personId_ev: { personId: id, ev } } });
    if (existing) await prisma.duesEvStatusz.delete({ where: { id: existing.id } });
    return { ok: true };
  });

  // Egyházfenntartói járulék - szándékosan külön végpont, nem keverhető az adománnyal.
  // Tartozás kifizetése: a befizetett összeget a legrégebbi hátralékra számolja el - előbb a
  // nyitó (rendszer előtti) tartozásra, majd évenként növekvő sorrendben az egyes évek hiányzó
  // összegére (évenkénti DuesPayment rekordként) -, így a tartozók listája mindig pontosan a
  // maradék tartozást mutatja.
  app.post("/api/dues-debtors/pay", async (req, reply) => {
    const schema = z.object({
      personId: z.string(),
      osszeg: z.number().positive(),
      evTol: z.number().int().min(1900).max(3000),
      evIg: z.number().int().min(1900).max(3000),
      ...nyugtaMezok,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !(await assertCanEditPerson(user, parsed.data.personId))) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const person = await prisma.person.findUnique({ where: { id: parsed.data.personId }, select: { gyulekezetId: true, nyitoTartozas: true, elhunyt: true } });
    if (!person) return reply.code(404).send({ error: "Nem található" });
    if (person.elhunyt) return reply.code(400).send({ error: "Elhunyt személyhez nem rögzíthető egyházfenntartói befizetés" });

    const [debtor] = await computeDebtors({ id: person.gyulekezetId }, parsed.data.evTol, parsed.data.evIg, parsed.data.personId);
    if (!debtor) return reply.code(400).send({ error: "Ennek a személynek nincs tartozása a megadott időszakra" });
    if (parsed.data.osszeg - debtor.osszesTartozas > 0.01) {
      return reply.code(400).send({ error: `A befizetés (${parsed.data.osszeg} lej) nagyobb a tartozásnál (${debtor.osszesTartozas} lej)` });
    }

    const { nyugtaszam, szamlaId, konyvelendo } = parsed.data;
    const nyugta = { nyugtaszam, szamlaId, konyvelendo, munkamenet: munkamenetVagyUj(parsed.data.munkamenet) };
    // a nyitó tartozás, az évenkénti befizetések és a könyvelés EGY tranzakcióban változik
    return egyszer(`tartozas|${user.id}|${JSON.stringify(parsed.data)}`, () => nyugtaTranzakcio(person.gyulekezetId, async (tx) => {
      const p = (await tx.person.findUnique({ where: { id: parsed.data.personId }, select: { vezeteknev: true, keresztnev: true, nyitoTartozas: true } }))!;
      const nev = nevOsszerak(p);
      const befizetesek: ({ ev: number | null; osszeg: number } & ReturnType<typeof rogzitesValasz>)[] = [];
      let remaining = baniba(parsed.data.osszeg);
      const nyito = Math.min(remaining, baniba(p.nyitoTartozas.toString()));
      if (nyito > 0) {
        await tx.person.update({ where: { id: parsed.data.personId }, data: { nyitoTartozas: lejSzoveg(baniba(p.nyitoTartozas.toString()) - nyito) } });
        const r = await befizetesRogzit(tx, { gyulekezetId: person.gyulekezetId, tipus: "NYITO", hivatkozasId: parsed.data.personId, osszeg: nyito / 100, datum: new Date(), nev, ...nyugta });
        befizetesek.push({ ev: null, osszeg: nyito / 100, ...rogzitesValasz("NYITO", r.tetelId!, person.gyulekezetId, r) });
        remaining -= nyito;
      }
      for (const e of [...debtor.evek].sort((a, b) => a.ev - b.ev)) {
        if (remaining <= 0) break;
        const pay = Math.min(remaining, baniba(e.hianyzo));
        if (pay <= 0) continue;
        const payment = await tx.duesPayment.create({
          data: { personId: parsed.data.personId, ev: e.ev, osszeg: lejSzoveg(pay), fizetesDatuma: new Date(), gyulekezetIdEkkor: person.gyulekezetId },
        });
        const r = await befizetesRogzit(tx, { gyulekezetId: person.gyulekezetId, tipus: "JARULEK", hivatkozasId: payment.id, osszeg: pay / 100, datum: payment.fizetesDatuma, ev: e.ev, nev, ...nyugta });
        befizetesek.push({ ev: e.ev, osszeg: pay / 100, ...rogzitesValasz("JARULEK", payment.id, person.gyulekezetId, r) });
        remaining -= pay;
      }
      return { ok: true, kifizetve: parsed.data.osszeg, maradek: Math.max(0, Math.round((debtor.osszesTartozas - parsed.data.osszeg) * 100) / 100), befizetesek };
    }));
  });

  app.post("/api/dues-payments", async (req, reply) => {
    const schema = z.object({
      personId: z.string(),
      ev: z.number().int().min(1900).max(3000),
      osszeg: z.number().positive(),
      megjegyzes: z.string().optional().nullable(),
      fizetesDatuma: z.string().optional().nullable(),
      ...nyugtaMezok,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const user = req.currentUser!;
    if (!isAdmin(user) && !(await assertCanEditPerson(user, parsed.data.personId))) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const person = await prisma.person.findUnique({ where: { id: parsed.data.personId } });
    if (!person) return reply.code(404).send({ error: "Nem található" });
    if (person.elhunyt) return reply.code(400).send({ error: "Elhunyt személyhez nem rögzíthető egyházfenntartói befizetés" });

    return egyszer(`jarulek|${user.id}|${JSON.stringify(parsed.data)}`, () => nyugtaTranzakcio(person.gyulekezetId, async (tx) => {
      const payment = await tx.duesPayment.create({
        data: {
          personId: parsed.data.personId,
          ev: parsed.data.ev,
          osszeg: parsed.data.osszeg,
          megjegyzes: parsed.data.megjegyzes?.trim() || null,
          fizetesDatuma: parsed.data.fizetesDatuma ? new Date(parsed.data.fizetesDatuma) : new Date(),
          gyulekezetIdEkkor: person.gyulekezetId,
        },
      });
      const r = await befizetesRogzit(tx, {
        gyulekezetId: person.gyulekezetId, tipus: "JARULEK", hivatkozasId: payment.id, osszeg: parsed.data.osszeg,
        datum: payment.fizetesDatuma, ev: payment.ev, nev: nevOsszerak(person), munkamenet: munkamenetVagyUj(parsed.data.munkamenet),
        nyugtaszam: parsed.data.nyugtaszam, szamlaId: parsed.data.szamlaId, konyvelendo: parsed.data.konyvelendo,
      });
      return { ...payment, ...rogzitesValasz("JARULEK", payment.id, person.gyulekezetId, r) };
    }));
  });

  // Adomány - szándékosan külön végpont, nem keverhető az egyházfenntartói járulékkal.
  app.post("/api/donations", async (req, reply) => {
    const schema = z.object({
      personId: z.string(),
      ev: z.number().int().min(1900).max(3000),
      osszeg: z.number().positive(),
      celja: z.string().optional().nullable(),
      fizetesDatuma: z.string().optional().nullable(),
      ...nyugtaMezok,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const user = req.currentUser!;
    if (!isAdmin(user) && !(await assertCanEditPerson(user, parsed.data.personId))) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const person = await prisma.person.findUnique({ where: { id: parsed.data.personId } });
    if (!person) return reply.code(404).send({ error: "Nem található" });
    if (person.elhunyt) return reply.code(400).send({ error: "Elhunyt személyhez nem rögzíthető adomány" });

    return egyszer(`adomany|${user.id}|${JSON.stringify(parsed.data)}`, () => nyugtaTranzakcio(person.gyulekezetId, async (tx) => {
      const donation = await tx.donation.create({
        data: {
          personId: parsed.data.personId,
          ev: parsed.data.ev,
          osszeg: parsed.data.osszeg,
          celja: parsed.data.celja ?? null,
          fizetesDatuma: parsed.data.fizetesDatuma ? new Date(parsed.data.fizetesDatuma) : new Date(),
          gyulekezetIdEkkor: person.gyulekezetId,
        },
      });
      const r = await befizetesRogzit(tx, {
        gyulekezetId: person.gyulekezetId, tipus: "ADOMANY", hivatkozasId: donation.id, osszeg: parsed.data.osszeg,
        datum: donation.fizetesDatuma, ev: donation.ev, nev: nevOsszerak(person), leiras: donation.celja, munkamenet: munkamenetVagyUj(parsed.data.munkamenet),
        nyugtaszam: parsed.data.nyugtaszam, szamlaId: parsed.data.szamlaId, konyvelendo: parsed.data.konyvelendo,
      });
      return { ...donation, ...rogzitesValasz("ADOMANY", donation.id, person.gyulekezetId, r) };
    }));
  });

  // törlés / módosítás után ugyanaz a befizetés azonnal újra rögzíthető
  app.addHook("onResponse", async (req) => {
    if (req.method === "DELETE" || req.method === "PUT") egyszerUrit();
  });

  async function assertPaymentEditable(userIsAdmin: boolean, canEdit: boolean, reply: any): Promise<boolean> {
    if (!userIsAdmin && !canEdit) {
      reply.code(403).send({ error: "Nincs jogosultság" });
      return false;
    }
    return true;
  }

  const editSchema = z.object({
    ev: z.number().int().min(1900).max(3000).optional(),
    osszeg: z.number().positive().optional(),
    fizetesDatuma: z.string().optional().nullable(),
  });

  app.put("/api/dues-payments/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = editSchema.extend({ megjegyzes: z.string().optional().nullable() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const existing = await prisma.duesPayment.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!(await assertPaymentEditable(isAdmin(user), await assertCanEditPerson(user, existing.personId), reply))) return;
    if (!(await konyveltEngedely(user, "JARULEK", id, reply))) return;
    const konyvelt = await befizetesTetel("JARULEK", id);
    const updated = await nyugtaTranzakcio(konyvelt?.gyulekezetId ?? existing.gyulekezetIdEkkor, async (tx) => {
      const uj = await tx.duesPayment.update({
      where: { id },
      data: {
        ...(parsed.data.ev !== undefined ? { ev: parsed.data.ev } : {}),
        ...(parsed.data.osszeg !== undefined ? { osszeg: parsed.data.osszeg } : {}),
        ...(parsed.data.megjegyzes !== undefined ? { megjegyzes: parsed.data.megjegyzes?.trim() || null } : {}),
        ...(parsed.data.fizetesDatuma !== undefined
          ? { fizetesDatuma: parsed.data.fizetesDatuma ? new Date(parsed.data.fizetesDatuma) : new Date() }
          : {}),
      },
      });
      await befizetesModosit(tx, "JARULEK", id, {
        osszeg: parsed.data.osszeg,
        ev: parsed.data.ev,
        datum: parsed.data.fizetesDatuma !== undefined ? uj.fizetesDatuma : undefined,
      });
      return uj;
    });
    return updated;
  });

  app.delete("/api/dues-payments/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.duesPayment.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!(await assertPaymentEditable(isAdmin(user), await assertCanEditPerson(user, existing.personId), reply))) return;
    if (!(await konyveltEngedely(user, "JARULEK", id, reply))) return;
    const konyvelt = await befizetesTetel("JARULEK", id);
    await nyugtaTranzakcio(konyvelt?.gyulekezetId ?? existing.gyulekezetIdEkkor, async (tx) => {
      await tx.duesPayment.update({ where: { id }, data: { deletedAt: new Date() } });
      await befizetesTorol(tx, "JARULEK", id);
    });
    return { ok: true };
  });

  app.put("/api/donations/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = editSchema.extend({ celja: z.string().optional().nullable() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const existing = await prisma.donation.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!(await assertPaymentEditable(isAdmin(user), await assertCanEditPerson(user, existing.personId), reply))) return;
    if (!(await konyveltEngedely(user, "ADOMANY", id, reply))) return;
    const konyvelt = await befizetesTetel("ADOMANY", id);
    const updated = await nyugtaTranzakcio(konyvelt?.gyulekezetId ?? existing.gyulekezetIdEkkor, async (tx) => {
      const uj = await tx.donation.update({
      where: { id },
      data: {
        ...(parsed.data.ev !== undefined ? { ev: parsed.data.ev } : {}),
        ...(parsed.data.osszeg !== undefined ? { osszeg: parsed.data.osszeg } : {}),
        ...(parsed.data.celja !== undefined ? { celja: parsed.data.celja?.trim() || null } : {}),
        ...(parsed.data.fizetesDatuma !== undefined
          ? { fizetesDatuma: parsed.data.fizetesDatuma ? new Date(parsed.data.fizetesDatuma) : new Date() }
          : {}),
      },
      });
      await befizetesModosit(tx, "ADOMANY", id, {
        osszeg: parsed.data.osszeg,
        ev: parsed.data.ev,
        datum: parsed.data.fizetesDatuma !== undefined ? uj.fizetesDatuma : undefined,
        ...(parsed.data.celja !== undefined ? { leiras: uj.celja } : {}),
      });
      return uj;
    });
    return updated;
  });

  app.delete("/api/donations/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.donation.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!(await assertPaymentEditable(isAdmin(user), await assertCanEditPerson(user, existing.personId), reply))) return;
    if (!(await konyveltEngedely(user, "ADOMANY", id, reply))) return;
    const konyvelt = await befizetesTetel("ADOMANY", id);
    await nyugtaTranzakcio(konyvelt?.gyulekezetId ?? existing.gyulekezetIdEkkor, async (tx) => {
      await tx.donation.update({ where: { id }, data: { deletedAt: new Date() } });
      await befizetesTorol(tx, "ADOMANY", id);
    });
    return { ok: true };
  });
}
