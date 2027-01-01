import type { FastifyInstance } from "fastify";
import { egysegesVallas } from "../lib/vallasTipus.js";
import { z } from "zod";
import { prisma, TORLOTTEKKEL } from "../lib/prisma.js";
import { getAccessibleGyulekezetIds, canEditGyulekezet, assertCanEditPerson, isAdmin, type AuthUser } from "../auth/scope.js";
import { requireAuth } from "../auth/plugin.js";
import { getFamilyOverview, applyWidowhoodCascade, endPositionsOnDeath, javasoltHaztartasiSzerep, kapcsolatokHaztartasbol, szulokNevbolKapcsol, szuloKapcsolatLetrehoz, masikSzuloHazastarsbol } from "./family.js";
import { bejegyzesekKiegeszitese } from "./szarmazas.js";
import { ageOn } from "../lib/age.js";
import { loadDuesContext, computeMemberDuesInfo } from "./duesCalc.js";
import { nyugtaSzamok } from "./nyugtaKonyveles.js";
import { matchesAllWords } from "../lib/search.js";
import { optStr, szovegesSema, szovegesMezok } from "../lib/anyakonyvMezok.js";


const sacramentSchema = z.object({
  datuma: z.string(),
  helye: optStr,
  lelkeszNeve: optStr,
});

// A papír anyakönyvek bejegyzéseinek további mezői (keresztelés / konfirmáció) - mind nem kötelező.
// A szülők neve, a szülők vallása/foglalkozása és a keresztelés helye/ideje (a konfirmációnál) NEM itt tárolódik: a szülők a
// szülő-gyermek kapcsolatból (ld. szarmazas.ts), a keresztelés a keresztelési bejegyzésből következik - egy adat egy helyen.
const KERESZTELES_MEZOK = [
  "keresztszulok", "anyakonyviSzam", "lapszam", "torvenyes", "szulokLakhelye", "allamiAnyakonyviSzam", "csaladkonyviSzam", "jegyzet",
] as const;
const KONFIRMACIO_MEZOK = ["anyakonyviSzam", "lapszam", "iskolaiVegzettseg", "lakcim", "jegyzet"] as const;
const keresztelesSchema = sacramentSchema.merge(szovegesSema(KERESZTELES_MEZOK)).extend({ anyakonyviEv: z.number().int().optional().nullable() });
const konfirmacioSchema = sacramentSchema.merge(szovegesSema(KONFIRMACIO_MEZOK));


const personCreateSchema = z.object({
  vezeteknev: z.string().min(1),
  keresztnev: z.string().min(1),
  leanykoriNev: z.string().optional().nullable(),
  nem: z.enum(["FERFI", "NO"]),
  szuletesiDatum: z.string().optional().nullable(),
  szuletesiHely: z.string().optional().nullable(),
  vallas: z.string().optional().nullable(),
  csaladiAllapot: z.enum(["NOTLEN_HAJADON", "HAZAS", "OZVEGY", "ELVALT"]).optional().nullable(),
  elhunyt: z.boolean().optional(),
  elhunytDatuma: z.string().optional().nullable(),
  megjegyzes: z.string().optional().nullable(),
  nyitoTartozas: z.number().min(0).optional(),
  /** Folyó évi díjas hátralék-szabálynál: ettől az évtől számolunk elmaradást. */
  hatralekKezdete: z.number().int().min(1900).max(3000).optional().nullable(),
  gyulekezetId: z.string().min(1),
  foglalkozas: optStr,
  telefon: optStr,
  /** A szülő neve, ha nincs az adatbázisban (vagy még nincs összekapcsolva): egyetlen helyen, a személyen tárolódik. */
  szuloApaNeve: optStr,
  szuloAnyaNeve: optStr,
  kereszteles: keresztelesSchema.optional().nullable(),
  konfirmacio: konfirmacioSchema.optional().nullable(),
  koltozottHonnan: z.string().optional().nullable(),
  tisztseg: z.enum(["PRESBITER", "POTPRESBITER", "GONDNOK", "FOGONDNOK", "NOSZOVETSEGI_TAG", "NOSZOVETSEGI_ELNOK"]).optional().nullable(),
});

// A házasság módosítása, lezárása és törlése mindkét fél adatlapjára hat, ezért mindkettőt szerkeszteni kell tudni.
// A papírkosárban lévő fél is számít, különben a tévesen rögzített házasságát csak rendszergazda törölhetné.
async function szerkesztheti(user: AuthUser, hazassag: { spouseAId: string; spouseBId: string | null }): Promise<boolean> {
  if (isAdmin(user)) return true;
  for (const id of [hazassag.spouseAId, hazassag.spouseBId]) {
    if (!id) continue;
    const fel = await prisma.person.findUnique({ where: { id, ...TORLOTTEKKEL }, select: { gyulekezetId: true } });
    if (!fel || !canEditGyulekezet(user, fel.gyulekezetId)) return false;
  }
  return true;
}

export async function personRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  // Lista + keresés
  app.get("/api/persons", async (req, reply) => {
    const user = req.currentUser!;
    const query = (req.query as {
      q?: string;
      gyulekezetId?: string;
      elhunyt?: string;
      nem?: string;
      korTol?: string;
      korIg?: string;
      tisztseg?: string;
      konfirmalt?: string;
    }) ?? {};
    const accessible = await getAccessibleGyulekezetIds(user);

    if (query.gyulekezetId && accessible !== "ALL" && !accessible.includes(query.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const where: Record<string, unknown> = {};
    if (accessible !== "ALL") {
      where.gyulekezetId = { in: accessible };
    }
    if (query.gyulekezetId) {
      where.gyulekezetId = query.gyulekezetId;
    }
    // A "q" (név/cím) szűrés szándékosan NEM itt, az adatbázis-szintű where-ben történik - a
    // Postgres `contains` ékezet-érzékeny lenne (pl. "szabo" nem találná meg "Szabó"-t), ezért
    // lejjebb, a lekérdezett listán, memóriában szűrünk (ld. matchesAllWords).
    if (query.elhunyt !== undefined) {
      where.elhunyt = query.elhunyt === "true";
    }
    if (query.nem === "FERFI" || query.nem === "NO") {
      where.nem = query.nem;
    }
    if (query.tisztseg) {
      where.positions = {
        some: { tisztseg: { in: query.tisztseg.split(",") }, vege: null },
      };
    }
    if (query.konfirmalt === "true") {
      where.confirmation = { isNot: null };
    }

    const personsRaw = await prisma.person.findMany({
      where,
      orderBy: [{ vezeteknev: "asc" }, { keresztnev: "asc" }],
      select: {
        id: true,
        vezeteknev: true, leanykoriNev: true,
        keresztnev: true,
        nem: true,
        szuletesiDatum: true,
        elhunyt: true,
        gyulekezetId: true,
        householdMemberships: {
          select: { vege: true, household: { select: { address: { select: { utca: true, telepules: true, hazszam: true } } } } },
        },
      },
      take: 1000,
    });

    let persons = query.q
      ? personsRaw.filter((p) => {
          if (matchesAllWords([p.vezeteknev, p.keresztnev, p.leanykoriNev ?? ""], query.q!)) return true;
          return p.householdMemberships.some((hm) =>
            matchesAllWords([hm.household.address.utca, hm.household.address.telepules, hm.household.address.hazszam], query.q!)
          );
        })
      : personsRaw;

    if (query.korTol !== undefined || query.korIg !== undefined) {
      const now = new Date();
      const korTol = query.korTol !== undefined ? Number(query.korTol) : 0;
      const korIg = query.korIg !== undefined ? Number(query.korIg) : 999;
      persons = persons.filter((p) => {
        if (!p.szuletesiDatum) return false;
        const age = ageOn(p.szuletesiDatum, now);
        return age >= korTol && age <= korIg;
      });
    }

    // A keresőben a név mellé a jelenlegi (nem lezárt) lakcím is kerül.
    return persons.slice(0, 500).map(({ householdMemberships, ...p }) => {
      const hm = householdMemberships.find((m) => !m.vege) ?? householdMemberships[0];
      const a = hm?.household.address;
      return { ...p, cim: a ? `${a.utca} ${a.hazszam}, ${a.telepules}` : null };
    });
  });

  // A személy háztartásában élő többi tag - a családi kapcsolatok (szülő, gyerek, házastárs) gyors kiválasztásához.
  app.get("/api/persons/:id/haztartas-tagjai", async (req, reply) => {
    const { id } = req.params as { id: string };
    const user = req.currentUser!;
    const person = await prisma.person.findUnique({ where: { id }, select: { gyulekezetId: true } });
    if (!person) return reply.code(404).send({ error: "Nem található" });
    const accessible = await getAccessibleGyulekezetIds(user);
    if (accessible !== "ALL" && !accessible.includes(person.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });
    const sajat = await prisma.householdMember.findMany({ where: { personId: id, vege: null }, select: { householdId: true } });
    if (sajat.length === 0) return [];
    const tagok = await prisma.householdMember.findMany({
      where: { householdId: { in: sajat.map((s) => s.householdId) }, vege: null, personId: { not: id }, person: { deletedAt: null, elkoltozott: false } },
      include: { person: { select: { id: true, vezeteknev: true, leanykoriNev: true, keresztnev: true, nem: true, szuletesiDatum: true, elhunyt: true } } },
      orderBy: { szerep: "asc" },
    });
    return tagok.map((t) => ({ ...t.person, szerep: t.szerep }));
  });

  app.get("/api/persons/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const user = req.currentUser!;
    const person = await prisma.person.findUnique({
      where: { id },
      include: {
        baptism: true,
        confirmation: true,
        householdMemberships: {
          include: { household: { include: { address: true, _count: { select: { members: { where: { vege: null, person: { deletedAt: null, elkoltozott: false } } } } } } } },
        },
        positions: true,
        duesPayments: { where: { deletedAt: null }, orderBy: { ev: "desc" } },
        duesEvStatuszok: { orderBy: { ev: "desc" } },
        gyulekezet: { select: { hatralekAktualisDijon: true, hatralekMaxEv: true } },
        donations: { where: { deletedAt: null }, orderBy: { ev: "desc" } },
        burial: { include: { sirhely: { include: { parcella: { include: { cemetery: true } } } }, cemetery: true } },
        movingHistory: {
          orderBy: { kezdemenyezve: "desc" },
          include: { forrasGyulekezet: { select: { nev: true } }, celGyulekezet: { select: { nev: true } } },
        },
      },
    });
    if (!person) return reply.code(404).send({ error: "Nem található" });

    const accessible = await getAccessibleGyulekezetIds(user);
    if (accessible !== "ALL" && !accessible.includes(person.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const csalad = await getFamilyOverview(id);
    const duesInfo = computeMemberDuesInfo(person, await loadDuesContext(person.gyulekezetId));
    // a szülők és a keresztelés adatai a családi kapcsolatokból/keresztelési bejegyzésből következnek (nem a bejegyzésben tároltak)
    const [baptism] = person.baptism ? await bejegyzesekKiegeszitese("keresztelés", [person.baptism]) : [null];
    const [confirmation] = person.confirmation ? await bejegyzesekKiegeszitese("konfirmáció", [person.confirmation]) : [null];
    // a visszaállított (törölt) temetés nem látszik: a beágyazott lekérdezés a papírkosárba tett sort is visszaadná
    const [burial] = person.burial && !person.burial.deletedAt ? await bejegyzesekKiegeszitese("halotti", [person.burial]) : [null];
    // a befizetések nyugtaszámai és a korábbi tartozás törlesztései (ezeknek nincs külön befizetés-soruk)
    const [jarulekSzamok, adomanySzamok, nyito] = await Promise.all([
      nyugtaSzamok("JARULEK", person.duesPayments.map((d) => d.id)),
      nyugtaSzamok("ADOMANY", person.donations.map((d) => d.id)),
      prisma.nyugtaTetel.findMany({ where: { tipus: "NYITO", hivatkozasId: id }, orderBy: { createdAt: "desc" }, include: { nyugta: { select: { szam: true, konyvelendo: true, szamla: { select: { tipus: true } } } } } }),
    ]);
    const nyitoBefizetesek = nyito.map((t) => ({
      id: t.id,
      osszeg: Number(t.osszeg),
      datum: t.datum,
      nyugta: t.nyugta ? { szam: t.nyugta.szam, bank: t.nyugta.szamla.tipus === "BANK", kimaradt: !t.nyugta.konyvelendo } : null,
    }));
    return {
      ...person,
      duesPayments: person.duesPayments.map((d) => ({ ...d, nyugta: jarulekSzamok.get(d.id) ?? null })),
      donations: person.donations.map((d) => ({ ...d, nyugta: adomanySzamok.get(d.id) ?? null })),
      nyitoBefizetesek,
      baptism, confirmation, burial, csalad, ...duesInfo,
    };
  });

  // A személy foglalkozásának változásai időrendben (a változás-naplóból): egy új foglalkozás rögzítésekor a régi nem vész el, követhető marad.
  // Az utolsó elem az aktuális érték; "mikortol": mikor került rögzítésre (null: a napló előtti, ismeretlen időpontú érték).
  app.get("/api/persons/:id/foglalkozas-tortenet", async (req, reply) => {
    const { id } = req.params as { id: string };
    const user = req.currentUser!;
    const person = await prisma.person.findUnique({ where: { id }, select: { gyulekezetId: true } });
    if (!person) return reply.code(404).send({ error: "Nem található" });
    const accessible = await getAccessibleGyulekezetIds(user);
    if (accessible !== "ALL" && !accessible.includes(person.gyulekezetId)) return reply.code(403).send({ error: "Nincs jogosultság" });

    const sorok = await prisma.auditLog.findMany({ where: { entity: "Person", entityId: id, action: { in: ["CREATE", "UPDATE"] } }, orderBy: { createdAt: "asc" } });
    const ertek = (snap: unknown): string | null => {
      const v = (snap as { foglalkozas?: unknown } | null)?.foglalkozas;
      return typeof v === "string" && v.trim() ? v.trim() : null;
    };
    const valtozasok: { foglalkozas: string | null; mikortol: Date | null; ki: string | null }[] = [];
    let elozo: string | null | undefined;
    for (const s of sorok) {
      // a napló kezdete előtt már rögzített érték (az első módosítás "előtte" állapota)
      if (elozo === undefined) {
        elozo = s.action === "UPDATE" ? ertek(s.before) : null;
        if (elozo) valtozasok.push({ foglalkozas: elozo, mikortol: null, ki: null });
      }
      const uj = ertek(s.after);
      if (uj !== elozo) {
        valtozasok.push({ foglalkozas: uj, mikortol: s.createdAt, ki: s.userNev });
        elozo = uj;
      }
    }
    return valtozasok;
  });

  app.post("/api/persons", async (req, reply) => {
    const parsed = personCreateSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const user = req.currentUser!;
    if (!canEditGyulekezet(user, parsed.data.gyulekezetId) && !isAdmin(user)) {
      return reply.code(403).send({ error: "Nincs jogosultság ehhez a gyülekezethez" });
    }
    const data = parsed.data;
    const person = await prisma.person.create({
      data: {
        vezeteknev: data.vezeteknev,
        keresztnev: data.keresztnev,
        leanykoriNev: data.leanykoriNev?.trim() || null,
        nem: data.nem,
        szuletesiDatum: data.szuletesiDatum ? new Date(data.szuletesiDatum) : null,
        szuletesiHely: data.szuletesiHely ?? null,
        vallas: egysegesVallas(data.vallas),
        csaladiAllapot: data.csaladiAllapot ?? null,
        megjegyzes: data.megjegyzes ?? null,
        hatralekKezdete: data.hatralekKezdete ?? null,
        ...(data.nyitoTartozas !== undefined ? { nyitoTartozas: data.nyitoTartozas } : {}),
        gyulekezetId: data.gyulekezetId,
        foglalkozas: data.foglalkozas?.trim() || null,
        telefon: data.telefon?.trim() || null,
      },
    });

    if (data.kereszteles) {
      await prisma.baptism.create({
        data: {
          personId: person.id,
          datuma: new Date(data.kereszteles.datuma),
          helye: data.kereszteles.helye ?? null,
          lelkeszNeve: data.kereszteles.lelkeszNeve ?? null,
          anyakonyviEv: data.kereszteles.anyakonyviEv ?? null,
          ...szovegesMezok(data.kereszteles, KERESZTELES_MEZOK),
        },
      });
    }
    if (data.konfirmacio) {
      await prisma.confirmation.create({
        data: {
          personId: person.id,
          datuma: new Date(data.konfirmacio.datuma),
          helye: data.konfirmacio.helye ?? null,
          lelkeszNeve: data.konfirmacio.lelkeszNeve ?? null,
          ...szovegesMezok(data.konfirmacio, KONFIRMACIO_MEZOK),
        },
      });
    }
    // a megadott szülő-nevek alapján a szülő-gyermek kapcsolatok automatikusan létrejönnek; ha a szülő nincs az adatbázisban,
    // a neve a személyen marad
    if (data.szuloApaNeve || data.szuloAnyaNeve) await szulokNevbolKapcsol(person.id, { apa: data.szuloApaNeve, anya: data.szuloAnyaNeve });
    if (data.koltozottHonnan) {
      await prisma.movingRequest.create({
        data: {
          personId: person.id,
          regiCim: data.koltozottHonnan,
          ujCim: "Jelenlegi gyülekezet",
          celGyulekezetId: data.gyulekezetId,
          status: "ELFOGADVA",
          elbiralva: new Date(),
        },
      });
    }
    if (data.tisztseg) {
      await prisma.position.create({
        data: { personId: person.id, gyulekezetId: data.gyulekezetId, tisztseg: data.tisztseg },
      });
    }

    return person;
  });

  // Egy személy lakcímének megváltoztatása / elköltözésének rögzítése. Két eset:
  //  - koltozott = true: a tag elköltözött - kikerül a családból (háztartásból) és a statisztikából, a Kiköltözöttek
  //    nyilvántartásába (Elköltözések) kerül. A "régi cím" a jelenlegi (az elköltözés előtti) cím; az új cím opcionális -
  //    ha nincs megadva, ismeretlen;
  //  - koltozott = false: címjavítás - a tagság egyszerűen az új címhez kerül, a régi címről semmilyen nyom nem marad.
  // `egeszHaztartas`: a háztartás többi (aktív) tagja is vele megy.
  app.post("/api/persons/:id/cim", async (req, reply) => {
    const { id } = req.params as { id: string };
    const schema = z.object({
      telepules: z.string().trim().optional().nullable(),
      utca: z.string().trim().optional().nullable(),
      hazszam: z.string().trim().optional().nullable(),
      emeletAjto: z.string().trim().optional().nullable(),
      koltozott: z.boolean(),
      // Kilépés fajtája (koltozott = true esetén): elköltözés (alap), átiratkozás (másik egyházhoz, a cím maradhat), kiiratkozás
      fajta: z.enum(["ELKOLTOZES", "ATIRATKOZAS", "KIIRATKOZAS"]).optional(),
      celEgyhaz: z.string().trim().optional().nullable(),
      datum: z.string().optional().nullable(),
      indoklas: z.string().optional().nullable(),
      egeszHaztartas: z.boolean().optional(),
      // Egy konkrét, már meglévő háztartásba kerüljön (pl. a háztartás oldaláról felvett új tag); a cím ekkor a háztartás címe
      householdId: z.string().optional().nullable(),
      // A háztartásbeli szerep (apa/anya = családfő, házastárs, gyermek, egyéb); ha nincs megadva, a rendszer próbálja megállapítani,
      // és ha nem tudja, "szerepKerdes" választ ad (módosítás nélkül) - ilyenkor a felhasználó válaszával kell újra hívni.
      szerep: z.enum(["CSALADFO", "HAZASTARS", "GYERMEK", "EGYEB"]).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const data = parsed.data;
    const vanCim = !!(data.telepules && data.utca && data.hazszam);
    const fajta = data.fajta ?? "ELKOLTOZES";
    if (!data.koltozott && !vanCim) return reply.code(400).send({ error: "Hibás adatok - a település, az utca és a házszám kötelező" });

    const person = await prisma.person.findUnique({ where: { id } });
    if (!person) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!canEditGyulekezet(user, person.gyulekezetId) && !isAdmin(user)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    if (data.koltozott) {
      const mikor = data.datum ? new Date(data.datum) : new Date();
      const own = await prisma.householdMember.findFirst({ where: { personId: id, vege: null }, include: { household: true } });
      // A költöző tagok: csak ő, vagy a háztartás összes (élő) aktív tagja
      const tagsagok = own
        ? data.egeszHaztartas
          ? await prisma.householdMember.findMany({ where: { householdId: own.householdId, vege: null, person: { deletedAt: null } }, include: { person: true, household: { include: { address: true } } } })
          : await prisma.householdMember.findMany({ where: { id: own.id }, include: { person: true, household: { include: { address: true } } } })
        : [];
      // átiratkozásnál / kiiratkozásnál a lakcím maradhat: új cím csak akkor van, ha megadták (különben a régi marad); elköltözésnél a hiányzó új cím "ismeretlen"
      const ujCim = vanCim ? [data.telepules, `${data.utca} ${data.hazszam}${data.emeletAjto ? `, ${data.emeletAjto}` : ""}`].join(", ") : fajta === "ELKOLTOZES" ? "ismeretlen" : "";
      const koltozok = tagsagok.length > 0 ? tagsagok.filter((m) => !m.person.elhunyt) : [{ person, id: null as string | null, household: null as null | { address: { telepules: string; utca: string; hazszam: string } }, kezdete: mikor }];
      for (const m of koltozok) {
        const a = m.household?.address;
        // régi cím = a jelenlegi (elköltözés előtti) cím
        const regiCim = a ? [a.telepules, a.utca, a.hazszam].filter(Boolean).join(", ") : "";
        await prisma.$transaction([
          ...(m.id ? [prisma.householdMember.update({ where: { id: m.id }, data: { vege: mikor < m.kezdete ? m.kezdete : mikor } })] : []),
          prisma.movingRequest.create({
            data: {
              personId: m.person.id,
              regiCim,
              ujCim,
              indoklas: data.indoklas?.trim() || null,
              fajta,
              celEgyhaz: data.celEgyhaz?.trim() || null,
              forrasGyulekezetId: person.gyulekezetId,
              celGyulekezetId: null,
              status: "ISMERETLEN_CELBA",
              kezdemenyezve: mikor,
              elbiralva: new Date(),
            },
          }),
          prisma.person.update({ where: { id: m.person.id }, data: { elkoltozott: true } }),
        ]);
      }
      return { ok: true, valtozott: true, elkoltozott: koltozok.length };
    }

    const address = await prisma.address.upsert({
      where: {
        telepules_utca_hazszam_emeletAjto: {
          telepules: data.telepules!,
          utca: data.utca!,
          hazszam: data.hazszam!,
          emeletAjto: data.emeletAjto ?? "",
        },
      },
      create: { telepules: data.telepules!, utca: data.utca!, hazszam: data.hazszam!, emeletAjto: data.emeletAjto ?? "" },
      update: {},
    });
    let target = data.householdId
      ? await prisma.household.findFirst({ where: { id: data.householdId, gyulekezetId: person.gyulekezetId } })
      : await prisma.household.findFirst({ where: { addressId: address.id, gyulekezetId: person.gyulekezetId } });
    if (data.householdId && !target) return reply.code(400).send({ error: "A háztartás nem található ebben a gyülekezetben" });
    const own = await prisma.householdMember.findFirst({ where: { personId: id, vege: null }, include: { household: true } });
    if (own && target && own.householdId === target.id) return { ok: true, valtozott: false };

    // Szerep az új háztartásban: megadott, különben automatikusan megállapított; ha nem állapítható meg, rákérdezünk (még nincs módosítás).
    // Új (üres) háztartásban ő a családfő. Teljes háztartás költöztetésekor a tagok szerepe nem változik.
    const egyediBesorolas = !own || !data.egeszHaztartas;
    let szerep: "CSALADFO" | "HAZASTARS" | "GYERMEK" | "EGYEB" | null = null;
    let szerepIndok = "";
    if (egyediBesorolas) {
      const vanMasTag = target ? (await prisma.householdMember.count({ where: { householdId: target.id, vege: null, personId: { not: id }, person: { deletedAt: null, elkoltozott: false } } })) > 0 : false;
      if (data.szerep) {
        szerep = data.szerep;
        szerepIndok = "Megadott szerep";
      } else if (!vanMasTag) {
        szerep = own ? own.szerep : "CSALADFO";
        szerepIndok = "Új háztartás, nincs más tag";
      } else {
        const javaslat = await javasoltHaztartasiSzerep(id, target!.id);
        // A háztartási szerep belső adat (a felhasználónak nem kell megadnia): ha nem állapítható meg, "egyéb", és nem kérdezünk rá.
        szerep = javaslat.szerep ?? "EGYEB";
        szerepIndok = javaslat.indok;
      }
    }
    if (!target) target = await prisma.household.create({ data: { addressId: address.id, gyulekezetId: person.gyulekezetId } });

    if (!own) {
      // még nincs háztartása - az új címen kap egyet, a (felismert vagy megadott) szerepével
      await prisma.householdMember.create({ data: { householdId: target.id, personId: id, szerep: szerep ?? "EGYEB" } });
      // A szerepből szülő-gyermek kapcsolat: a gyerek szülei / a szülő gyerekei ezen a családon belül
      const kapcsolatok = await kapcsolatokHaztartasbol(target.id);
      return { ok: true, valtozott: true, szerep, szerepIndok, kapcsolatok };
    }

    const tagok = data.egeszHaztartas
      ? await prisma.householdMember.findMany({ where: { householdId: own.householdId, vege: null } })
      : [own];
    // Címjavítás: a tagság egyszerűen az új címhez kerül, a régi címről nem marad nyom
    for (const m of tagok) {
      await prisma.householdMember.update({
        where: { id: m.id },
        data: { householdId: target.id, ...(m.id === own.id && szerep ? { szerep } : {}) },
      });
    }
    // Az üresen maradt régi háztartás nem marad szellemként a listákban
    const maradt = await prisma.householdMember.count({ where: { householdId: own.householdId } });
    if (maradt === 0) await prisma.household.delete({ where: { id: own.householdId } });
    const kapcsolatok = szerep ? await kapcsolatokHaztartasbol(target.id) : undefined;
    return { ok: true, valtozott: true, szerep, szerepIndok, kapcsolatok };
  });

  app.put("/api/persons/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = personCreateSchema.partial().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const existing = await prisma.person.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });

    const user = req.currentUser!;
    if (!canEditGyulekezet(user, existing.gyulekezetId) && !isAdmin(user)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const data = parsed.data;
    const person = await prisma.person.update({
      where: { id },
      data: {
        ...(data.vezeteknev !== undefined ? { vezeteknev: data.vezeteknev } : {}),
        ...(data.keresztnev !== undefined ? { keresztnev: data.keresztnev } : {}),
        ...(data.leanykoriNev !== undefined ? { leanykoriNev: data.leanykoriNev?.trim() || null } : {}),
        ...(data.nem !== undefined ? { nem: data.nem } : {}),
        ...(data.szuletesiDatum !== undefined
          ? { szuletesiDatum: data.szuletesiDatum ? new Date(data.szuletesiDatum) : null }
          : {}),
        ...(data.szuletesiHely !== undefined ? { szuletesiHely: data.szuletesiHely } : {}),
        ...(data.vallas !== undefined ? { vallas: egysegesVallas(data.vallas) } : {}),
        ...(data.csaladiAllapot !== undefined ? { csaladiAllapot: data.csaladiAllapot } : {}),
        ...(data.elhunyt !== undefined ? { elhunyt: data.elhunyt } : {}),
        ...(data.elhunytDatuma !== undefined
          ? { elhunytDatuma: data.elhunytDatuma ? new Date(data.elhunytDatuma) : null }
          : {}),
        ...(data.megjegyzes !== undefined ? { megjegyzes: data.megjegyzes } : {}),
        ...(data.nyitoTartozas !== undefined ? { nyitoTartozas: data.nyitoTartozas } : {}),
        ...(data.hatralekKezdete !== undefined ? { hatralekKezdete: data.hatralekKezdete } : {}),
        ...(data.foglalkozas !== undefined ? { foglalkozas: data.foglalkozas?.trim() || null } : {}),
        ...(data.telefon !== undefined ? { telefon: data.telefon?.trim() || null } : {}),
      },
    });

    if (data.elhunyt === true && !existing.elhunyt) {
      await applyWidowhoodCascade(id, person.elhunytDatuma);
      await endPositionsOnDeath(id, person.elhunytDatuma);
    }

    if (data.kereszteles) {
      await prisma.baptism.upsert({
        where: { personId: id },
        create: {
          personId: id,
          datuma: new Date(data.kereszteles.datuma),
          helye: data.kereszteles.helye ?? null,
          lelkeszNeve: data.kereszteles.lelkeszNeve ?? null,
          anyakonyviEv: data.kereszteles.anyakonyviEv ?? null,
          ...szovegesMezok(data.kereszteles, KERESZTELES_MEZOK),
        },
        update: {
          datuma: new Date(data.kereszteles.datuma),
          helye: data.kereszteles.helye ?? null,
          lelkeszNeve: data.kereszteles.lelkeszNeve ?? null,
          ...(data.kereszteles.anyakonyviEv !== undefined ? { anyakonyviEv: data.kereszteles.anyakonyviEv } : {}),
          ...szovegesMezok(data.kereszteles, KERESZTELES_MEZOK),
        },
      });
    }
    if (data.konfirmacio) {
      await prisma.confirmation.upsert({
        where: { personId: id },
        create: {
          personId: id,
          datuma: new Date(data.konfirmacio.datuma),
          helye: data.konfirmacio.helye ?? null,
          lelkeszNeve: data.konfirmacio.lelkeszNeve ?? null,
          ...szovegesMezok(data.konfirmacio, KONFIRMACIO_MEZOK),
        },
        update: {
          datuma: new Date(data.konfirmacio.datuma),
          helye: data.konfirmacio.helye ?? null,
          lelkeszNeve: data.konfirmacio.lelkeszNeve ?? null,
          ...szovegesMezok(data.konfirmacio, KONFIRMACIO_MEZOK),
        },
      });
    }
    // A szülő neve (ha nincs az adatbázisban): üres = törlés; egyébként megpróbálja összekapcsolni a névhez illő személlyel
    // (utána a születési dátum / nem javítása is elindítja a rokoni kapcsolatok felismerését a háztartásban)
    for (const [kulcs, mezo, nem] of [["szuloApaNeve", "szuloApaNeve", "FERFI"], ["szuloAnyaNeve", "szuloAnyaNeve", "NO"]] as const) {
      const v = data[kulcs];
      if (v === undefined) continue;
      if (!v?.trim()) await prisma.person.update({ where: { id }, data: { [mezo]: null } });
      else await szulokNevbolKapcsol(id, nem === "FERFI" ? { apa: v } : { anya: v });
    }
    if (data.szuletesiDatum !== undefined || data.nem !== undefined) {
      for (const t of await prisma.householdMember.findMany({ where: { personId: id, vege: null }, select: { householdId: true } })) {
        await kapcsolatokHaztartasbol(t.householdId);
      }
    }

    return person;
  });

  // Rokoni kapcsolat hozzáadása (szülő-gyerek)
  app.post("/api/family-links", async (req, reply) => {
    const schema = z.object({ parentId: z.string(), childId: z.string() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const user = req.currentUser!;
    if (
      !isAdmin(user) &&
      (!(await assertCanEditPerson(user, parsed.data.parentId)) ||
        !(await assertCanEditPerson(user, parsed.data.childId)))
    ) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    if (parsed.data.parentId === parsed.data.childId) return reply.code(400).send({ error: "Valaki nem lehet a saját szülője" });
    const fordito = await prisma.familyLink.findFirst({ where: { parentId: parsed.data.childId, childId: parsed.data.parentId } });
    if (fordito) return reply.code(400).send({ error: "Ez a kapcsolat ellentmond egy meglévőnek (fordított szülő-gyermek viszony)" });
    const letezo = await prisma.familyLink.findFirst({ where: parsed.data });
    if (letezo) return letezo;
    const link = await szuloKapcsolatLetrehoz(parsed.data.parentId, parsed.data.childId);
    // a szülő házastársa (ha a gyerekkel egy háztartásban él) automatikusan a másik szülő lesz
    await masikSzuloHazastarsbol(parsed.data.parentId, parsed.data.childId);
    return link;
  });

  // Rokoni kapcsolat (szülő-gyerek) törlése - pl. tévesen rögzített kapcsolat visszavonása.
  app.delete("/api/family-links/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const link = await prisma.familyLink.findUnique({ where: { id } });
    if (!link) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (
      !isAdmin(user) &&
      (!(await assertCanEditPerson(user, link.parentId)) || !(await assertCanEditPerson(user, link.childId)))
    ) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    await prisma.familyLink.delete({ where: { id } });
    return { ok: true };
  });

  // Házasság rögzítése - a házastárs vagy egy meglévő Person (spouseBId), vagy egy
  // nem gyülekezeti tag külső személy (kulsoHazastarsNeve), de a kettő közül pontosan az egyik kötelező.
  app.post("/api/marriages", async (req, reply) => {
    const schema = z
      .object({
        spouseAId: z.string(),
        kulso: z.boolean(),
        spouseBId: z.string().optional().nullable(),
        kulsoHazastarsNeve: z.string().optional().nullable(),
        kulsoHazastarsVallasa: z.string().optional().nullable(),
        masVallasu: z.boolean().optional(),
        datuma: z.string().optional().nullable(),
        helye: z.string().optional().nullable(),
        lelkeszNeve: z.string().optional().nullable(),
        anyakonyviSzam: z.string().optional().nullable(),
        tanuk: z.string().optional().nullable(),
      })
      .refine((d) => (d.kulso ? !d.spouseBId : !!d.spouseBId), {
        message: "Ha meglévő személyt választ, ne jelölje külsőnek; ha külső, ne adjon meg meglévő személyt",
      });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const user = req.currentUser!;
    const data = parsed.data;
    if (
      !isAdmin(user) &&
      (!(await assertCanEditPerson(user, data.spouseAId)) ||
        (data.spouseBId && !(await assertCanEditPerson(user, data.spouseBId))))
    ) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }
    const marriage = await prisma.marriage.create({
      data: {
        spouseAId: data.spouseAId,
        spouseBId: data.kulso ? null : data.spouseBId ?? null,
        kulsoHazastarsNeve: data.kulso ? data.kulsoHazastarsNeve ?? null : null,
        kulsoHazastarsVallasa: data.kulso ? data.kulsoHazastarsVallasa ?? null : null,
        masVallasu: data.masVallasu ?? false,
        datuma: data.datuma ? new Date(data.datuma) : null,
        helye: data.helye ?? null,
        lelkeszNeve: data.lelkeszNeve ?? null,
        anyakonyviSzam: data.anyakonyviSzam?.trim() || null,
        tanuk: data.tanuk?.trim() || null,
      },
    });

    // Ha a házasság rögzítésekor mindkét fél él, a családi állapotukat "házas"-ra állítjuk (ha még nincs megadva mást felülíró okuk).
    await prisma.person.update({ where: { id: data.spouseAId }, data: { csaladiAllapot: "HAZAS" } });
    if (!data.kulso && data.spouseBId) {
      await prisma.person.update({ where: { id: data.spouseBId }, data: { csaladiAllapot: "HAZAS" } });
    }

    return marriage;
  });

  // Egy házasság anyakönyvi adatainak módosítása: esketés ideje és helye, lelkész, anyakönyvi sorszám, tanúk.
  app.put("/api/marriages/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z
      .object({ datuma: optStr, helye: optStr, lelkeszNeve: optStr, anyakonyviSzam: optStr, tanuk: optStr, masVallasu: z.boolean().optional() })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });
    const marriage = await prisma.marriage.findUnique({ where: { id } });
    if (!marriage) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!(await szerkesztheti(user, marriage))) return reply.code(403).send({ error: "Nincs jogosultság" });
    const d = parsed.data;
    const s = (v: string | null | undefined) => (v?.trim() ? v.trim() : null);
    return prisma.marriage.update({
      where: { id },
      data: {
        ...(d.datuma !== undefined ? { datuma: d.datuma ? new Date(d.datuma) : null } : {}),
        ...(d.helye !== undefined ? { helye: s(d.helye) } : {}),
        ...(d.lelkeszNeve !== undefined ? { lelkeszNeve: s(d.lelkeszNeve) } : {}),
        ...(d.anyakonyviSzam !== undefined ? { anyakonyviSzam: s(d.anyakonyviSzam) } : {}),
        ...(d.tanuk !== undefined ? { tanuk: s(d.tanuk) } : {}),
        ...(d.masVallasu !== undefined ? { masVallasu: d.masVallasu } : {}),
      },
    });
  });

  // Házasság lezárása: válás esetén mindkét fél (ha ismert) "elvált" státuszba kerül.
  // Elhalálozás esetén ez automatikusan megtörténik (lásd applyWidowhoodCascade), ide csak kézi felülírásra van szükség.
  app.put("/api/marriages/:id/end", async (req, reply) => {
    const { id } = req.params as { id: string };
    const schema = z.object({ vegeOka: z.enum(["HALALOZAS", "VALAS"]), datuma: z.string().optional().nullable() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Hibás adatok" });

    const marriage = await prisma.marriage.findUnique({ where: { id } });
    if (!marriage) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!(await szerkesztheti(user, marriage))) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    const vege = parsed.data.datuma ? new Date(parsed.data.datuma) : new Date();
    const updated = await prisma.marriage.update({
      where: { id },
      data: { vege, vegeOka: parsed.data.vegeOka },
    });

    if (parsed.data.vegeOka === "VALAS") {
      await prisma.person.update({ where: { id: marriage.spouseAId }, data: { csaladiAllapot: "ELVALT" } });
      if (marriage.spouseBId) {
        await prisma.person.update({ where: { id: marriage.spouseBId }, data: { csaladiAllapot: "ELVALT" } });
      }
    }

    return updated;
  });

  // Házasság végleges törlése - tévesen rögzített bejegyzés eltávolítására (nem ugyanaz, mint a
  // lezárás: az elválás/elhalálozás megtörtént eseményt jelöl, itt viszont maga a bejegyzés hibás).
  // A törlés után mindkét félnél újraszámoljuk a családi állapotot a MARADÉK házasságaik alapján -
  // ha van másik aktív házasságuk, marad "házas"; ha nincs, de van egy korábbi lezárt házasságuk,
  // annak oka alapján "özvegy"/"elvált" lesz; ha egyáltalán nem maradt házasságuk, "nőtlen/hajadon".
  app.delete("/api/marriages/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const marriage = await prisma.marriage.findUnique({ where: { id } });
    if (!marriage) return reply.code(404).send({ error: "Nem található" });
    const user = req.currentUser!;
    if (!(await szerkesztheti(user, marriage))) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    await prisma.marriage.update({ where: { id }, data: { deletedAt: new Date() } });

    for (const spouseId of [marriage.spouseAId, marriage.spouseBId]) {
      if (!spouseId) continue;
      const remaining = await prisma.marriage.findMany({
        where: { OR: [{ spouseAId: spouseId }, { spouseBId: spouseId }] },
        orderBy: [{ vege: "desc" }],
      });
      const active = remaining.find((m) => !m.vege);
      if (active) {
        await prisma.person.update({ where: { id: spouseId }, data: { csaladiAllapot: "HAZAS" } });
      } else if (remaining.length > 0) {
        const csaladiAllapot = remaining[0].vegeOka === "HALALOZAS" ? "OZVEGY" : "ELVALT";
        await prisma.person.update({ where: { id: spouseId }, data: { csaladiAllapot } });
      } else {
        await prisma.person.update({ where: { id: spouseId }, data: { csaladiAllapot: "NOTLEN_HAJADON" } });
      }
    }

    return { ok: true };
  });

  // Személy törlése - NEM végleges: a személy (minden hozzá kapcsolódó adatával, rokoni
  // kapcsolatokkal, házasságokkal, befizetésekkel, háztartási tagsággal együtt, kaszkád nélkül)
  // a papírkosárba kerül, onnan bármikor visszaállítható (ld. trash.routes.ts).
  app.delete("/api/persons/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const existing = await prisma.person.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: "Nem található" });

    const user = req.currentUser!;
    if (!isAdmin(user) && !canEditGyulekezet(user, existing.gyulekezetId)) {
      return reply.code(403).send({ error: "Nincs jogosultság" });
    }

    await prisma.person.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  });
}
