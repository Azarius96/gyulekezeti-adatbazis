import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { getAccessibleGyulekezetIds, canEditGyulekezet, isAdmin } from "../auth/scope.js";
import { requireAuth } from "../auth/plugin.js";
import { loadDuesContext, computeMemberDuesInfo, DIJ_SZEMELY_SELECT } from "./duesCalc.js";
import { ageOn } from "../lib/age.js";
import { kapcsolatokHaztartasbol, hazassagokHaztartasbol } from "./family.js";
import { matchesAllWords } from "../lib/search.js";
import { csaladVallasBesorolas } from "../lib/vallasTipus.js";

const memberPersonSelect = {
  id: true,
  vezeteknev: true, leanykoriNev: true,
  keresztnev: true,
  nem: true,
  csaladiAllapot: true,
  elhunyt: true,
  vallas: true,
  nyitoTartozas: true,
  marriagesA: { where: { vege: null }, select: { kulsoHazastarsVallasa: true, masVallasu: true } },
  marriagesB: { where: { vege: null }, select: { kulsoHazastarsVallasa: true, masVallasu: true } },
  positions: { where: { vege: null }, select: { tisztseg: true } },
  confirmation: { select: { id: true } },
  ...DIJ_SZEMELY_SELECT,
} as const;

interface HouseholdListQuery {
  id?: string;
  gyulekezetId?: string;
  q?: string;
  elhunyt?: string;
  nem?: string;
  korTol?: string;
  korIg?: string;
  tisztseg?: string;
  konfirmalt?: string;
}

function memberMatchesFilters(
  person: {
    vezeteknev: string;
    keresztnev: string;
    nem: string;
    elhunyt: boolean;
    szuletesiDatum: Date | null;
    positions: { tisztseg: string }[];
    confirmation: unknown;
  },
  query: HouseholdListQuery
): boolean {
  if (query.elhunyt !== undefined && person.elhunyt !== (query.elhunyt === "true")) return false;
  if ((query.nem === "FERFI" || query.nem === "NO") && person.nem !== query.nem) return false;
  if (query.tisztseg) {
    const wanted = query.tisztseg.split(",");
    if (!person.positions.some((p) => wanted.includes(p.tisztseg))) return false;
  }
  if (query.konfirmalt === "true" && !person.confirmation) return false;
  if (query.korTol !== undefined || query.korIg !== undefined) {
    if (!person.szuletesiDatum) return false;
    const age = ageOn(person.szuletesiDatum, new Date());
    if (query.korTol !== undefined && age < Number(query.korTol)) return false;
    if (query.korIg !== undefined && age > Number(query.korIg)) return false;
  }
  return true;
}

export async function householdRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/api/households/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const user = req.currentUser!;
    const household = await prisma.household.findUnique({
      where: { id },
      include: {
        address: true,
        // Csak a jelenlegi tagok: a lezárt tagságú és az elköltözött (kiköltözött) tagok nem szerepelnek a családban
        members: { where: { vege: null, person: { deletedAt: null, elkoltozott: false } }, include: { person: { select: memberPersonSelect } } },
      },
    });
    if (!household) return reply.code(404).send({ error: "Nem található" });
    const accessible = await getAccessibleGyulekezetIds(user);
    if (accessible !== "ALL" && !accessible.includes(household.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const duesContext = await loadDuesContext(household.gyulekezetId);
    const nevekbol = (await prisma.gyulekezet.findUnique({ where: { id: household.gyulekezetId }, select: { vegyesNevekbol: true } }))?.vegyesNevekbol ?? false;
    const vallasBesorolas = csaladVallasBesorolas(household.vallasTipusManualis, household.members.map((m) => m.person), { nevekbol });

    // Rokoni kapcsolatok tagonként: a gyereknek a szülei, a szülőnek a gyerekei ÉS a saját szülei is
    const tagIds = household.members.map((m) => m.personId);
    const rokonSelect = { id: true, vezeteknev: true, leanykoriNev: true, keresztnev: true, nem: true } as const;
    const [szuloLinkek, gyerekLinkek] = await Promise.all([
      prisma.familyLink.findMany({ where: { childId: { in: tagIds } }, include: { parent: { select: rokonSelect } } }),
      prisma.familyLink.findMany({ where: { parentId: { in: tagIds } }, include: { child: { select: rokonSelect } } }),
    ]);
    // Nagyszülők / unokák: a szülők szülei, illetve a gyermekek gyermekei (a szülő-gyermek kapcsolatokból számítva)
    const [nagyszuloLinkek, unokaLinkek] = await Promise.all([
      prisma.familyLink.findMany({ where: { childId: { in: szuloLinkek.map((l) => l.parentId) } }, include: { parent: { select: rokonSelect } } }),
      prisma.familyLink.findMany({ where: { parentId: { in: gyerekLinkek.map((l) => l.childId) } }, include: { child: { select: rokonSelect } } }),
    ]);
    // Testvérek: ugyanazon szülő(k) többi gyermeke (a rögzített szülő-gyermek kapcsolatokból, a tag saját magát nem számítva)
    const testverLinkek = await prisma.familyLink.findMany({
      where: { parentId: { in: szuloLinkek.map((l) => l.parentId) } },
      include: { child: { select: rokonSelect } },
    });
    const egyedi = <T extends { id: string }>(lista: T[]) => Array.from(new Map(lista.map((x) => [x.id, x])).values());

    // Házastársak: a rögzített (le nem zárt) házasságokból; ennek hiányában a háztartásban egyetlen családfő + egyetlen
    // házastárs szerepű tag egymás házastársa (ugyanaz a szabály, mint a személy adatlapján)
    const hazassagok = await prisma.marriage.findMany({
      where: { vege: null, OR: [{ spouseAId: { in: tagIds } }, { spouseBId: { in: tagIds } }] },
      include: { spouseA: { select: rokonSelect }, spouseB: { select: rokonSelect } },
    });
    const hazastarsak = (personId: string) => {
      const lista = hazassagok
        .filter((h) => h.spouseAId === personId || h.spouseBId === personId)
        .map((h) => (h.spouseAId === personId ? h.spouseB : h.spouseA))
        .filter((x): x is NonNullable<typeof x> => !!x);
      if (lista.length > 0) return egyedi(lista);
      const sajat = household.members.find((m) => m.personId === personId);
      if (sajat && (sajat.szerep === "CSALADFO" || sajat.szerep === "HAZASTARS")) {
        const masik = household.members.filter((m) => m.szerep === (sajat.szerep === "CSALADFO" ? "HAZASTARS" : "CSALADFO") && m.personId !== personId);
        if (masik.length === 1) return [{ id: masik[0].person.id, vezeteknev: masik[0].person.vezeteknev, leanykoriNev: masik[0].person.leanykoriNev, keresztnev: masik[0].person.keresztnev, nem: masik[0].person.nem }];
      }
      return [];
    };

    return {
      ...household,
      vallasTipus: vallasBesorolas.tipus,
      vallasForras: vallasBesorolas.forras,
      vallasIndok: vallasBesorolas.indok,
      members: household.members.map((m) => ({
        ...m,
        ...computeMemberDuesInfo(m.person, duesContext),
        hazastarsak: hazastarsak(m.personId),
        szulok: szuloLinkek.filter((l) => l.childId === m.personId).map((l) => l.parent),
        gyermekek: gyerekLinkek.filter((l) => l.parentId === m.personId).map((l) => l.child),
        nagyszulok: egyedi(
          szuloLinkek.filter((l) => l.childId === m.personId).flatMap((sz) => nagyszuloLinkek.filter((n) => n.childId === sz.parentId).map((n) => n.parent))
        ),
        testverek: egyedi(
          szuloLinkek.filter((l) => l.childId === m.personId).flatMap((sz) => testverLinkek.filter((t) => t.parentId === sz.parentId && t.childId !== m.personId).map((t) => t.child))
        ),
        unokak: egyedi(
          gyerekLinkek.filter((l) => l.parentId === m.personId).flatMap((gy) => unokaLinkek.filter((u) => u.parentId === gy.childId).map((u) => u.child))
        ),
      })),
    };
  });

  // Cím szerinti csoportosítás: egy címen hány háztartás van
  app.get("/api/households", async (req, reply) => {
    const user = req.currentUser!;
    const query = (req.query as HouseholdListQuery) ?? {};
    const accessible = await getAccessibleGyulekezetIds(user);
    if (query.gyulekezetId && accessible !== "ALL" && !accessible.includes(query.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const where: Record<string, unknown> =
      accessible === "ALL" ? {} : { gyulekezetId: { in: accessible } };
    if (query.gyulekezetId) {
      where.gyulekezetId = query.gyulekezetId;
    }
    // egyetlen háztartás frissítése (befizetés után), ugyanebben az alakban
    if (query.id) where.id = String(query.id);
    // A névre/címre kereső "q" szándékosan NEM itt, az adatbázis-szintű where-ben szűr - a
    // Postgres `contains` ékezet-érzékeny lenne (pl. "szabo" nem találná meg "Szabó"-t), ezért
    // a q-alapú illesztés lejjebb, memóriában (ld. matchesAllWords) történik.

    let households = await prisma.household.findMany({
      where,
      include: {
        address: true,
        // Csak a jelenlegi tagok: a lezárt tagságú és az elköltözött (kiköltözött) tagok nem szerepelnek a családban
        members: { where: { vege: null, person: { deletedAt: null, elkoltozott: false } }, include: { person: { select: memberPersonSelect } } },
      },
    });
    // Az a háztartás, amelynek már nincs aktív tagja (mindenki elköltözött), nem szerepel a listában
    households = households.filter((h) => h.members.length > 0);

    // Ha van bármilyen szűrő (kor, tisztség, nem, elhunyt, konfirmált, vagy névre illő keresés),
    // a háztartás csak akkor marad meg, ha van legalább egy megfelelő tagja - és a válaszban is
    // csak a ténylegesen megfelelő tagok jelennek meg (nem az egész család), hogy az áttekintőből
    // kattintva pontosan a keresett kategóriába tartozó személyek listázódjanak.
    const hasMemberFilter =
      query.elhunyt !== undefined ||
      query.nem !== undefined ||
      query.korTol !== undefined ||
      query.korIg !== undefined ||
      query.tisztseg !== undefined ||
      query.konfirmalt !== undefined;

    function personNameMatchesQ(person: { vezeteknev: string; keresztnev: string }): boolean {
      if (!query.q) return true;
      return matchesAllWords([person.vezeteknev, person.keresztnev], query.q);
    }

    function addressMatchesQ(address: { utca: string; telepules: string; hazszam: string }): boolean {
      if (!query.q) return false;
      return matchesAllWords([address.utca, address.telepules, address.hazszam], query.q);
    }

    const matchingMembersByHousehold = new Map<string, typeof households[number]["members"]>();
    if (hasMemberFilter || query.q) {
      households = households.filter((h) => {
        const matching = h.members.filter((m) => personNameMatchesQ(m.person) && memberMatchesFilters(m.person, query));
        matchingMembersByHousehold.set(h.id, matching);
        return matching.length > 0 || (query.q !== undefined && !hasMemberFilter && addressMatchesQ(h.address));
      });
    }

    // ABC sorrend utca szerint, majd házszám szerint (numerikusan, ha lehet)
    households.sort((a, b) => {
      const utcaCompare = a.address.utca.localeCompare(b.address.utca, "hu");
      if (utcaCompare !== 0) return utcaCompare;
      const aNum = parseInt(a.address.hazszam, 10);
      const bNum = parseInt(b.address.hazszam, 10);
      if (!Number.isNaN(aNum) && !Number.isNaN(bNum) && aNum !== bNum) return aNum - bNum;
      return a.address.hazszam.localeCompare(b.address.hazszam, "hu");
    });

    // hány háztartás van ugyanazon a címen
    const addressCounts = new Map<string, number>();
    for (const h of households) {
      addressCounts.set(h.addressId, (addressCounts.get(h.addressId) ?? 0) + 1);
    }

    // gyülekezetenkénti korsáv-készletek cache-elve, hogy ne kérdezzük le minden háztartásnál újra
    const bandsCache = new Map<string, Awaited<ReturnType<typeof loadDuesContext>>>();
    async function getDuesBands(gyulekezetId: string) {
      let cached = bandsCache.get(gyulekezetId);
      if (!cached) {
        cached = await loadDuesContext(gyulekezetId);
        bandsCache.set(gyulekezetId, cached);
      }
      return cached;
    }

    const nevekboliGyulekezetek = new Set((await prisma.gyulekezet.findMany({ where: { vegyesNevekbol: true }, select: { id: true } })).map((g) => g.id));
    const result = [];
    for (const h of households) {
      const vallasBesorolas = csaladVallasBesorolas(h.vallasTipusManualis, h.members.map((m) => m.person), { nevekbol: nevekboliGyulekezetek.has(h.gyulekezetId) });
      const duesContext = await getDuesBands(h.gyulekezetId);
      const matching = matchingMembersByHousehold.get(h.id);
      const membersToShow = matching && matching.length > 0 ? matching : h.members;
      result.push({
        id: h.id,
        nev: h.nev,
        gyulekezetId: h.gyulekezetId,
        address: h.address,
        tobbCsaladEzenACimen: (addressCounts.get(h.addressId) ?? 0) > 1,
        vallasTipus: vallasBesorolas.tipus,
        vallasForras: vallasBesorolas.forras,
        vallasIndok: vallasBesorolas.indok,
        tagok: membersToShow.map((m) => ({
          ...m.person,
          szerep: m.szerep,
          ...computeMemberDuesInfo(m.person, duesContext),
        })),
      });
    }
    return result;
  });

  app.post("/api/households", async (req, reply) => {
    const schema = z.object({
      nev: z.string().optional().nullable(),
      gyulekezetId: z.string(),
      address: z.object({
        iranyitoszam: z.string().optional().nullable(),
        telepules: z.string().min(1),
        utca: z.string().min(1),
        hazszam: z.string().min(1),
        emeletAjto: z.string().optional().nullable(),
      }),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, parsed.data.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság ehhez a gyülekezethez" });
    }
    const data = parsed.data;

    const address = await prisma.address.upsert({
      where: {
        telepules_utca_hazszam_emeletAjto: {
          telepules: data.address.telepules,
          utca: data.address.utca,
          hazszam: data.address.hazszam,
          emeletAjto: data.address.emeletAjto ?? "",
        },
      },
      create: {
        iranyitoszam: data.address.iranyitoszam ?? null,
        telepules: data.address.telepules,
        utca: data.address.utca,
        hazszam: data.address.hazszam,
        emeletAjto: data.address.emeletAjto ?? "",
      },
      update: {},
    });

    const household = await prisma.household.create({
      data: {
        nev: data.nev ?? null,
        addressId: address.id,
        gyulekezetId: data.gyulekezetId,
      },
    });
    return household;
  });

  app.post("/api/households/:id/members", async (req, reply) => {
    const { id } = req.params as { id: string };
    const schema = z.object({
      personId: z.string(),
      szerep: z.enum(["CSALADFO", "HAZASTARS", "GYERMEK", "EGYEB"]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const user = req.currentUser!;
    const household = await prisma.household.findUnique({ where: { id } });
    if (!household) return reply.code(404).send({ error: "Nem található" });
    if (!isAdmin(user) && !canEditGyulekezet(user, household.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const person = await prisma.person.findUnique({ where: { id: parsed.data.personId } });
    if (!person || person.gyulekezetId !== household.gyulekezetId) {
      return reply.code(400).send({ error: "A személy nem ehhez a gyülekezethez tartozik" });
    }

    const member = await prisma.householdMember.create({
      data: { householdId: id, personId: parsed.data.personId, szerep: parsed.data.szerep },
    });
    await hazassagokHaztartasbol(id);
    return member;
  });

  // Egy meglévő háztartási tagság szerepének (családfő/házastárs/gyermek/egyéb) utólagos
  // módosítása - ez a mező a személy háztartáson BELÜLI szerepét jelöli, függetlenül a
  // Person saját családi állapotától (nőtlen/házas/özvegy/elvált), ezért a kettő sosem
  // szinkronizálódik automatikusan; ha az egyik változik, a másikat külön kell frissíteni.
  app.put("/api/household-members/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const schema = z.object({ szerep: z.enum(["CSALADFO", "HAZASTARS", "GYERMEK", "EGYEB"]) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const existing = await prisma.householdMember.findUnique({ where: { id }, include: { household: true } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, existing.household.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const updated = await prisma.householdMember.update({ where: { id }, data: { szerep: parsed.data.szerep } });
    // A szerep (apa/anya/gyerek) alapján a hiányzó szülő-gyermek kapcsolatok létrejönnek
    const kapcsolatok = await kapcsolatokHaztartasbol(existing.householdId);
    return { ...updated, kapcsolatok };
  });

  // A családkönyv adatai (papír): a család folyószáma és a hivatkozás a korábbi bejegyzésre (pl. "L. 100b (2)").
  app.put("/api/households/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z
      .object({
        csaladkonyviSzam: z.string().optional().nullable(),
        csaladkonyviHivatkozas: z.string().optional().nullable(),
        // Kézi besorolás: EGYEZO / VEGYES; null = automatikus (vallás- és névalapú következtetés)
        vallasTipusManualis: z.enum(["EGYEZO", "VEGYES"]).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const household = await prisma.household.findUnique({ where: { id } });
    if (!household) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, household.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    return prisma.household.update({
      where: { id },
      data: {
        ...(parsed.data.csaladkonyviSzam !== undefined ? { csaladkonyviSzam: parsed.data.csaladkonyviSzam?.trim() || null } : {}),
        ...(parsed.data.csaladkonyviHivatkozas !== undefined ? { csaladkonyviHivatkozas: parsed.data.csaladkonyviHivatkozas?.trim() || null } : {}),
        ...(parsed.data.vallasTipusManualis !== undefined ? { vallasTipusManualis: parsed.data.vallasTipusManualis } : {}),
      },
    });
  });

  // A háztartás szerepeiből (apa/anya/gyerek) a hiányzó szülő-gyermek kapcsolatok létrehozása - meglévőt nem módosít.
  app.post("/api/households/:id/kapcsolatok", async (req, reply) => {
    const { id } = req.params as { id: string };
    const household = await prisma.household.findUnique({ where: { id } });
    if (!household) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, household.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    return kapcsolatokHaztartasbol(id);
  });
}
