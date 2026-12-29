import { prisma, TORLOTTEKKEL } from "../lib/prisma.js";
import { BANK_TIPUS, NYUGTA_TIPUS, NYUGTA_TIPUSOK, nyugtaIratTipus } from "../lib/iratTipus.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { konyvSorokMaradekkal } from "./befizetesEllenorzes.js";
import type { Ellenorzes } from "./befizetesEllenorzesCalc.js";
import { baniba, ervenyesKonyvelesiNap, lejSzoveg } from "./konyvelesCalc.js";
import { bukarestiNap, ervenyesNyugtaszam, kovetkezoSzam, NYUGTASZAM_HIBA, nyugtaSorok, TIPUS_KOD, type NyugtaTetelTipus } from "./nyugtaCalc.js";
import { tombSzerintiSzam } from "./nyugtatomb.js";

/**
 * A BEFIZETÉSEK KÖNYVELÉSE ÉS A NYUGTASZÁMOZÁS
 * =============================================
 * Egy befizetés-munkamenet = egy nyugta (gyülekezetenként), egy számmal. A befizetés sorai (DuesPayment, Donation, ...) nem
 * változnak: a nyugta tartalmát a NyugtaTetel tartja nyilván, ebből az `egyeztet` állítja elő a könyvelési sorokat (nyugta +
 * tételkód + számla + nap). A befizetés és a könyvelés mindig EGY tranzakcióban változik (nyugtaTranzakcio).
 */

export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** A felhasználónak megmutatandó (400-as) hiba: a tranzakció visszagördül, a befizetés sem rögzül. */
export class NyugtaHiba extends Error {
  statusCode = 400;
  name = "NyugtaHiba";
}

export interface NyugtaInfo {
  id: string;
  gyulekezetId: string;
  szam: string | null;
  szamlaId: string;
  konyvelendo: boolean;
  figyelmeztetes: string | null;
  /** A nyugtán lévő befizetések együtt (lej) - ennyit kell a papírnyugtára írni. */
  osszesen: number;
}

export interface Rogzites {
  /** Hamis: nincs se megadott, se a könyvekből folytatható nyugtaszám (a befizetés szám nélkül könyvelődik). */
  szamozas: boolean;
  nyugta: NyugtaInfo | null;
  /** A befizetés nyilvántartásának azonosítója (NyugtaTetel). */
  tetelId: string | null;
  /** Nem könyveltük még egyszer: a beírt nyugtaszámmal már benne van a könyvben. */
  ellenorzes: (Ellenorzes & { tetelId: string }) | null;
}

/**
 * A nyugtaszámot kiosztó / könyvelési sort író műveletek gyülekezetenként sorba állnak (a tranzakció ELŐTT a folyamaton belül,
 * a tranzakcióban az adatbázis zárával), így két eszköz sosem kaphatja ugyanazt a számot.
 */
export function nyugtaTranzakcio<T>(gyulekezetId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sorbanAllit(`nyugta:${gyulekezetId}`, () =>
    prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`nyugta:${gyulekezetId}`}))::text`;
      return fn(tx as unknown as Tx);
    }, SOROS_TRANZAKCIO),
  );
}

export async function kasszaSzamla(tx: Tx, gyulekezetId: string) {
  return tx.penzSzamla.upsert({
    where: { gyulekezetId_kod: { gyulekezetId, kod: "K" } },
    create: { gyulekezetId, tipus: "KASSZA", kod: "K", nev: "Kassza (készpénz)" },
    update: {},
  });
}

/**
 * Van-e számozás? Ha még nem adták meg az első számot, a könyvekben szereplő legutóbbi nyugtaszám után folytatjuk, így a
 * befizetés beállítás nélkül is azonnal könyvelődik. Hamis: a könyvekben sincs nyugtaszám (a sor szám nélkül kerül be).
 */
export async function szamozasBiztosit(tx: Tx, gyulekezetId: string): Promise<boolean> {
  if (await tx.nyugtaSzamozas.findUnique({ where: { gyulekezetId } })) return true;
  const utolsok = await tx.konyvelesiTetel.findMany({
    where: { gyulekezetId, irany: "BEVETEL", iratTipus: { in: NYUGTA_TIPUSOK }, iratszam: { not: null }, deletedAt: null },
    orderBy: [{ datum: "desc" }, { sor: "desc" }],
    select: { iratszam: true },
    take: 20,
  });
  const szam = utolsok.map((t) => t.iratszam!.trim()).find(ervenyesNyugtaszam);
  if (!szam) return false;
  await tx.nyugtaSzamozas.upsert({ where: { gyulekezetId }, create: { gyulekezetId, kovetkezo: kovetkezoSzam(szam) }, update: {} });
  return true;
}

/** Használták-e már ezt a nyugtaszámot (könyvelési tételen vagy másik nyugtán)? */
export async function hasznaltSzam(tx: Tx, gyulekezetId: string, szam: string, kiveveNyugtaId: string | null): Promise<boolean> {
  const masikNyugta = await tx.nyugta.count({ where: { gyulekezetId, szam, ...(kiveveNyugtaId ? { id: { not: kiveveNyugtaId } } : {}) } });
  if (masikNyugta > 0) return true;
  const sorok = await tx.konyvelesiTetel.findMany({
    where: { gyulekezetId, iratszam: szam, iratTipus: { in: NYUGTA_TIPUSOK }, irany: "BEVETEL" },
    select: { nyugtaId: true },
  });
  return sorok.some((s) => !kiveveNyugtaId || s.nyugtaId !== kiveveNyugtaId);
}

export const hasznaltUzenet = (szam: string) => `Figyelem: a(z) ${szam} nyugtaszám már szerepel egy másik nyugtán / tételen.`;

/** A következő még nem használt szám kivétele a számlálóból (a számláló utána lép tovább). */
export async function kovetkezoKivetele(tx: Tx, gyulekezetId: string): Promise<string> {
  const sz = await tx.nyugtaSzamozas.findUnique({ where: { gyulekezetId } });
  if (!sz) throw new NyugtaHiba("A nyugtaszámozás még nincs beállítva");
  // ha a nyugtatömb elfogyott, a számozás a következő tömb első lapjával folytatódik
  let szam = (await tombSzerintiSzam(tx, gyulekezetId, sz.kovetkezo)).szam;
  for (let i = 0; i < 1000 && (await hasznaltSzam(tx, gyulekezetId, szam, null)); i++) szam = kovetkezoSzam(szam);
  await tx.nyugtaSzamozas.update({ where: { id: sz.id }, data: { kovetkezo: kovetkezoSzam(szam) } });
  return szam;
}

/** A számláló beállítása: a következő javasolt szám. */
export async function szamlaloBeallit(tx: Tx, gyulekezetId: string, kovetkezo: string) {
  if (!ervenyesNyugtaszam(kovetkezo)) throw new NyugtaHiba(NYUGTASZAM_HIBA);
  await tx.nyugtaSzamozas.upsert({ where: { gyulekezetId }, create: { gyulekezetId, kovetkezo }, update: { kovetkezo } });
}

/** A nyugta számát adta-e legutóbb a számláló? Ha igen, a visszaadható / javítható. */
async function utolsoKiadott(tx: Tx, gyulekezetId: string, szam: string): Promise<boolean> {
  const sz = await tx.nyugtaSzamozas.findUnique({ where: { gyulekezetId } });
  return !!sz && sz.kovetkezo === kovetkezoSzam(szam);
}

// ---------------------------------------------------------------------------------------------------------------------
// Egyeztetés: a nyugta befizetéseiből a könyvelési sorok
// ---------------------------------------------------------------------------------------------------------------------

/** A nyugta befizetőinek lakcíme (befizetés-azonosító -> "utca házszám"; más településnél a településsel). */
async function befizetoCimek(tx: Tx, gyulekezetId: string, tetelek: { id: string; tipus: string; hivatkozasId: string }[]): Promise<Map<string, string>> {
  const idk = (tipus: NyugtaTetelTipus) => tetelek.filter((t) => t.tipus === tipus).map((t) => t.hivatkozasId);
  const szemely = new Map<string, string>(); // hivatkozás -> személy
  if (idk("JARULEK").length) for (const p of await tx.duesPayment.findMany({ where: { id: { in: idk("JARULEK") } }, select: { id: true, personId: true } })) szemely.set(p.id, p.personId);
  if (idk("ADOMANY").length) for (const d of await tx.donation.findMany({ where: { id: { in: idk("ADOMANY") } }, select: { id: true, personId: true } })) szemely.set(d.id, d.personId);
  if (idk("AJANDEK").length) for (const g of await tx.giftRecipient.findMany({ where: { id: { in: idk("AJANDEK") } }, select: { id: true, personId: true } })) szemely.set(g.id, g.personId);
  if (idk("SIRHELY").length) {
    for (const s of await tx.gravePurchase.findMany({ where: { id: { in: idk("SIRHELY") } }, select: { id: true, megvaltoPersonId: true } })) {
      if (s.megvaltoPersonId) szemely.set(s.id, s.megvaltoPersonId);
    }
  }
  for (const id of idk("NYITO")) szemely.set(id, id);
  if (!szemely.size) return new Map();

  const [tagsagok, gyulekezet] = await Promise.all([
    tx.householdMember.findMany({ where: { personId: { in: [...szemely.values()] }, vege: null }, include: { household: { include: { address: true } } }, orderBy: { kezdete: "asc" } }),
    tx.gyulekezet.findUnique({ where: { id: gyulekezetId }, select: { telepulesHu: true } }),
  ]);
  const cimek = new Map(
    tagsagok.map((m) => {
      const a = m.household.address;
      const utca = [`${a.utca} ${a.hazszam}`.trim(), a.emeletAjto].filter(Boolean).join(", ");
      const telepules = a.telepules.trim();
      // a saját településen elég az utca; utcanév nélküli falunál az utca helyén már a falu neve áll
      const sajat = telepules === gyulekezet?.telepulesHu?.trim() || telepules === a.utca.trim();
      return [m.personId, sajat ? utca : `${telepules}, ${utca}`] as const;
    }),
  );
  return new Map(tetelek.flatMap((t) => (cimek.has(szemely.get(t.hivatkozasId) ?? "") ? [[t.id, cimek.get(szemely.get(t.hivatkozasId)!)!] as const] : [])));
}

export async function egyeztet(tx: Tx, nyugtaId: string): Promise<void> {
  const ny = await tx.nyugta.findUnique({ where: { id: nyugtaId }, include: { szamla: true } });
  if (!ny) return;
  const tetelek = ny.konyvelendo ? await tx.nyugtaTetel.findMany({ where: { nyugtaId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }) : [];
  const cimek = await befizetoCimek(tx, ny.gyulekezetId, tetelek);
  const kellenek = nyugtaSorok(
    tetelek.map((t) => ({
      tipus: t.tipus as NyugtaTetelTipus,
      bani: baniba(t.osszeg.toString()),
      datum: t.datum.toISOString().slice(0, 10),
      ev: t.ev,
      nev: t.nev,
      leiras: t.leiras,
      cim: cimek.get(t.id) ?? null,
    })),
  ).filter((s) => s.bani > 0);
  const meglevok = await tx.konyvelesiTetel.findMany({ where: { nyugtaId, ...TORLOTTEKKEL }, orderBy: [{ createdAt: "asc" }] });
  const kassza = ny.szamla.tipus === "KASSZA";

  // Az új helyre kerülő sorok számlazárai előre, rögzített sorrendben (ld. konyveles.routes.ts: szamlaZar)
  const evek = [...new Set(kellenek.map((s) => Number(s.datum.slice(0, 4))))].sort((a, b) => a - b);
  for (const ev of evek) await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`konyveles:${ny.szamlaId}:${ev}`}))::text`;
  const ujSor = async (ev: number) => {
    const r = await tx.konyvelesiTetel.aggregate({ where: { gyulekezetId: ny.gyulekezetId, ev, szamlaId: ny.szamlaId, ...TORLOTTEKKEL }, _max: { sor: true } });
    return (r._max.sor ?? 0) + 1;
  };

  const felhasznalt = new Set<string>();
  for (const k of kellenek) {
    const azonos = meglevok.filter((m) => !felhasznalt.has(m.id) && m.tetelKod === k.tetelKod && m.datum.toISOString().slice(0, 10) === k.datum);
    const m = azonos.find((x) => !x.deletedAt) ?? azonos[azonos.length - 1];
    const ev = Number(k.datum.slice(0, 4));
    const osszeg = lejSzoveg(k.bani);
    if (!m) {
      await tx.konyvelesiTetel.create({
        data: {
          gyulekezetId: ny.gyulekezetId,
          szamlaId: ny.szamlaId,
          ev,
          datum: new Date(`${k.datum}T00:00:00.000Z`),
          sor: await ujSor(ev),
          irany: "BEVETEL",
          osszeg,
          tetelKod: k.tetelKod,
          iratszam: kassza ? ny.szam : null,
          iratTipus: kassza ? NYUGTA_TIPUS : BANK_TIPUS,
          nev: k.nev || null,
          megjegyzes: k.megjegyzes || null,
          nyugtaId,
        },
      });
      continue;
    }
    felhasznalt.add(m.id);
    const athelyez = m.szamlaId !== ny.szamlaId;
    const data = {
      ...(athelyez ? { szamlaId: ny.szamlaId, sor: await ujSor(ev), iratszam: kassza ? ny.szam : null, iratTipus: kassza ? NYUGTA_TIPUS : BANK_TIPUS } : {}),
      // a banki sor iratszáma (pl. a kivonat száma) kézzel írható, azt nem bántjuk
      ...(!athelyez && kassza && m.iratszam !== ny.szam ? { iratszam: ny.szam } : {}),
      ...(!athelyez && kassza && !nyugtaIratTipus(m.iratTipus) ? { iratTipus: NYUGTA_TIPUS } : {}),
      ...(baniba(m.osszeg.toString()) !== k.bani ? { osszeg } : {}),
      ...(!m.nevKezi && (m.nev ?? "") !== k.nev ? { nev: k.nev || null } : {}),
      ...(!m.megjegyzesKezi && (m.megjegyzes ?? "") !== k.megjegyzes ? { megjegyzes: k.megjegyzes || null } : {}),
      ...(m.deletedAt ? { deletedAt: null, autoTorolve: false } : {}),
    };
    if (Object.keys(data).length) await tx.konyvelesiTetel.update({ where: { id: m.id }, data });
  }
  for (const m of meglevok) {
    if (felhasznalt.has(m.id) || m.deletedAt) continue;
    await tx.konyvelesiTetel.update({ where: { id: m.id }, data: { deletedAt: new Date(), autoTorolve: true } });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// A nyugta
// ---------------------------------------------------------------------------------------------------------------------

/** A munkamenet mai nyugtája a gyülekezetben; ha nincs, újat nyit a kasszára a következő számmal. */
export async function munkamenetNyugta(tx: Tx, gyulekezetId: string, munkamenet: string): Promise<{ id: string; figyelmeztetes: string | null }> {
  const van = await tx.nyugta.findFirst({ where: { gyulekezetId, munkamenet }, orderBy: { createdAt: "desc" } });
  // egy papírnyugtát nem írnak több napon át: a korábbi napon nyitott nyugtára nem kerül új befizetés
  if (van && bukarestiNap(van.createdAt) === bukarestiNap(new Date())) return { id: van.id, figyelmeztetes: null };
  const kassza = await kasszaSzamla(tx, gyulekezetId);
  const szam = (await szamozasBiztosit(tx, gyulekezetId)) ? await kovetkezoKivetele(tx, gyulekezetId) : null;
  const figyelmeztetes = szam && (await hasznaltSzam(tx, gyulekezetId, szam, null)) ? hasznaltUzenet(szam) : null;
  const ny = await tx.nyugta.create({ data: { gyulekezetId, szamlaId: kassza.id, szam, munkamenet } });
  return { id: ny.id, figyelmeztetes };
}

export async function nyugtaInfo(tx: Tx, id: string, figyelmeztetes: string | null = null): Promise<NyugtaInfo> {
  const ny = (await tx.nyugta.findUnique({ where: { id } }))!;
  const tetelek = await tx.nyugtaTetel.findMany({ where: { nyugtaId: id }, select: { osszeg: true } });
  const osszesen = tetelek.reduce((a, t) => a + baniba(t.osszeg.toString()), 0) / 100;
  return { id: ny.id, gyulekezetId: ny.gyulekezetId, szam: ny.szam, szamlaId: ny.szamlaId, konyvelendo: ny.konyvelendo, figyelmeztetes, osszesen };
}

/** A felületen megadott nyugta: a száma, a számla, és hogy kerüljön-e a könyvelésbe. */
export interface NyugtaValasztas {
  nyugtaszam?: string | null;
  szamlaId?: string | null;
  konyvelendo?: boolean;
}

/**
 * Melyik nyugtára kerüljön a befizetés? AZONOS SZÁM = AZONOS NYUGTA (ugyanazon a napon), ezért aki egyszerre kerül rögzítésre,
 * egy nyugtán lesz. Az új szám után a számozás onnan folytatódik. Szám nélkül (pl. régi kliens) a munkamenet nyugtája.
 */
export async function celNyugta(tx: Tx, gyulekezetId: string, munkamenet: string, v: NyugtaValasztas): Promise<{ id: string; figyelmeztetes: string | null }> {
  const kassza = await kasszaSzamla(tx, gyulekezetId);
  let szamla: { id: string; tipus: string } = kassza;
  if (v.szamlaId && v.szamlaId !== kassza.id) {
    const s = await tx.penzSzamla.findUnique({ where: { id: v.szamlaId } });
    if (!s || s.gyulekezetId !== gyulekezetId) throw new NyugtaHiba("Ismeretlen számla");
    if (!s.aktiv) throw new NyugtaHiba("A számla ki van kapcsolva: arra nem lehet könyvelni");
    if (s.valuta !== "RON") throw new NyugtaHiba("Devizaszámlára a befizetés nem könyvelhető: azt a Könyvelésben, átszámítva vidd fel");
    szamla = s;
  }
  const konyvelendo = v.konyvelendo ?? true;
  const szamozott = konyvelendo && szamla.tipus === "KASSZA";
  const szam = szamozott ? v.nyugtaszam?.trim() || null : null;

  if (szam) {
    if (!ervenyesNyugtaszam(szam)) throw new NyugtaHiba(NYUGTASZAM_HIBA);
    const van = await tx.nyugta.findFirst({ where: { gyulekezetId, szam, szamlaId: szamla.id, konyvelendo: true }, orderBy: { createdAt: "desc" } });
    // egy papírnyugtát nem írnak több napon át: a korábbi napi nyugta nem bővül
    if (van && bukarestiNap(van.createdAt) === bukarestiNap(new Date())) return { id: van.id, figyelmeztetes: null };
    const figyelmeztetes = (await hasznaltSzam(tx, gyulekezetId, szam, null)) ? hasznaltUzenet(szam) : null;
    await szamlaloBeallit(tx, gyulekezetId, kovetkezoSzam(szam));
    const ny = await tx.nyugta.create({ data: { gyulekezetId, szamlaId: szamla.id, szam, munkamenet } });
    return { id: ny.id, figyelmeztetes };
  }
  if (szamla.id === kassza.id && konyvelendo) return munkamenetNyugta(tx, gyulekezetId, munkamenet);

  // banki vagy könyvelésen kívüli befizetés: nincs nyugtaszáma
  const van = await tx.nyugta.findFirst({ where: { gyulekezetId, munkamenet, szamlaId: szamla.id, konyvelendo }, orderBy: { createdAt: "desc" } });
  if (van && bukarestiNap(van.createdAt) === bukarestiNap(new Date())) return { id: van.id, figyelmeztetes: null };
  const ny = await tx.nyugta.create({ data: { gyulekezetId, szamlaId: szamla.id, szam: null, munkamenet, konyvelendo } });
  return { id: ny.id, figyelmeztetes: null };
}

/** A beírt számú, még befizetéshez nem kapcsolt könyvsor, amely fedezi az összeget (pl. a Könyvelésben már felvitt nyugta). */
async function szamSzerintFedezve(tx: Tx, gyulekezetId: string, szam: string, tipus: NyugtaTetelTipus, bani: number, nap: string) {
  const sorok = await tx.konyvelesiTetel.findMany({
    where: {
      gyulekezetId,
      ev: Number(nap.slice(0, 4)),
      irany: "BEVETEL",
      iratTipus: { in: NYUGTA_TIPUSOK },
      iratszam: szam,
      tetelKod: TIPUS_KOD[tipus],
      nyugtaId: null,
    },
  });
  if (!sorok.length) return null;
  const fedezo = (await konyvSorokMaradekkal(tx, sorok)).find((s) => s.maradekBani >= bani);
  return fedezo ? { allapot: "FEDEZETT" as const, fedezoId: fedezo.id, ok: `Már szerepel a könyvben: ${szam}. nyugta` } : null;
}

export interface NyugtaValtozas {
  szam?: string;
  szamlaId?: string;
  konyvelendo?: boolean;
}

/**
 * A nyugta száma / számlája / "könyvelendő" jelölése. `mindig`: a befizetés-összesítőben átírt szám után a számozás onnan
 * folytatódik; `haUtolso` (javítás a Könyvelésben): csak akkor lép a számláló, ha a javított nyugta volt a legutóbbi.
 */
export async function nyugtaModosit(tx: Tx, nyugtaId: string, v: NyugtaValtozas, szamlalo: "mindig" | "haUtolso"): Promise<NyugtaInfo> {
  const ny = await tx.nyugta.findUnique({ where: { id: nyugtaId }, include: { szamla: true } });
  if (!ny) throw new NyugtaHiba("A nyugta nem található");
  let szamla = ny.szamla;
  if (v.szamlaId !== undefined && v.szamlaId !== ny.szamlaId) {
    const uj = await tx.penzSzamla.findUnique({ where: { id: v.szamlaId } });
    if (!uj || uj.gyulekezetId !== ny.gyulekezetId) throw new NyugtaHiba("Ismeretlen számla");
    if (!uj.aktiv) throw new NyugtaHiba("A számla ki van kapcsolva: arra nem lehet könyvelni");
    if (uj.valuta !== "RON") throw new NyugtaHiba("Devizaszámlára a befizetés nem könyvelhető: azt a Könyvelésben, átszámítva vidd fel");
    szamla = uj;
  }
  const konyvelendo = v.konyvelendo ?? ny.konyvelendo;
  const szamozott = konyvelendo && szamla.tipus === "KASSZA";
  let szam = ny.szam;
  let figyelmeztetes: string | null = null;
  const ujSzam = v.szam?.trim();
  if (ujSzam !== undefined && !ervenyesNyugtaszam(ujSzam)) throw new NyugtaHiba(NYUGTASZAM_HIBA);

  if (!szamozott) {
    if (ujSzam !== undefined) throw new NyugtaHiba("Ennek a befizetésnek nincs nyugtaszáma (banki, vagy nem kerül a könyvelésbe)");
    // a saját (még nem követett) számot visszaadjuk; a Könyvelésben törölt sor (haUtolso) megtartja a számát
    if (szam && (v.szamlaId !== undefined || v.konyvelendo !== undefined)) {
      if (await utolsoKiadott(tx, ny.gyulekezetId, szam)) await szamlaloBeallit(tx, ny.gyulekezetId, szam);
      else figyelmeztetes = `A(z) ${szam} szám nem adható vissza (közben újabb nyugta készült), a sorból kimarad.`;
      szam = null;
    }
  } else if (ujSzam !== undefined && ujSzam !== szam) {
    const konyvben = await konyvbeliSzam(tx, ny, ujSzam);
    if (konyvben) return konyvben;
    if ((await tx.nyugta.count({ where: { gyulekezetId: ny.gyulekezetId, szam: ujSzam, id: { not: ny.id } } })) > 0) {
      return nyugtaInfo(tx, ny.id, `A(z) ${ujSzam} nyugtaszámot már egy másik befizetés kapta, ezért nem írtam át.`);
    }
    const lep = szamlalo === "mindig" || (szam !== null && (await utolsoKiadott(tx, ny.gyulekezetId, szam)));
    if (await hasznaltSzam(tx, ny.gyulekezetId, ujSzam, ny.id)) figyelmeztetes = hasznaltUzenet(ujSzam);
    szam = ujSzam;
    if (lep) await szamlaloBeallit(tx, ny.gyulekezetId, kovetkezoSzam(ujSzam));
  } else if (!szam && (await szamozasBiztosit(tx, ny.gyulekezetId))) {
    szam = await kovetkezoKivetele(tx, ny.gyulekezetId);
    if (await hasznaltSzam(tx, ny.gyulekezetId, szam, ny.id)) figyelmeztetes = hasznaltUzenet(szam);
  }
  await tx.nyugta.update({ where: { id: ny.id }, data: { szam, szamlaId: szamla.id, konyvelendo } });
  await egyeztet(tx, ny.id);
  return nyugtaInfo(tx, ny.id, figyelmeztetes);
}

/**
 * A beírt nyugtaszám már szerepel a könyvben (kézzel felvitt / betöltött soron): ha az összeg fedezi a befizetéseket, ezek
 * ahhoz a sorhoz kapcsolódnak és nem könyvelődnek még egyszer; ha nem egyezik, a szám nem íródik át. Null: nincs ilyen sor.
 */
async function konyvbeliSzam(tx: Tx, ny: { id: string; gyulekezetId: string; szam: string | null; munkamenet: string | null }, szam: string): Promise<NyugtaInfo | null> {
  const sorok = await tx.konyvelesiTetel.findMany({
    where: { gyulekezetId: ny.gyulekezetId, irany: "BEVETEL", iratTipus: { in: NYUGTA_TIPUSOK }, iratszam: szam, nyugtaId: null },
  });
  if (!sorok.length) return null;
  const tetelek = await tx.nyugtaTetel.findMany({ where: { nyugtaId: ny.id } });
  const fedezettek: { id: string; fedezoId: string }[] = [];
  for (const kod of new Set(tetelek.map((t) => TIPUS_KOD[t.tipus as NyugtaTetelTipus]))) {
    const azonos = sorok.filter((s) => s.tetelKod === kod);
    if (!azonos.length) continue; // ugyanazon a papírnyugtán másik tétel is lehet
    const maradek = await konyvSorokMaradekkal(tx, azonos);
    const sajat = tetelek.filter((t) => TIPUS_KOD[t.tipus as NyugtaTetelTipus] === kod);
    const kell = sajat.reduce((a, t) => a + baniba(t.osszeg.toString()), 0);
    const van = maradek.reduce((a, s) => a + s.maradekBani, 0);
    if (kell > van) {
      return nyugtaInfo(tx, ny.id, `A(z) ${szam} nyugta a könyvben más összeggel szerepel (még ${van / 100} lej fedezhető, te ${kell / 100} lejt írtál be). Ellenőrizd a számot.`);
    }
    fedezettek.push(...sajat.map((t) => ({ id: t.id, fedezoId: maradek[0].id })));
  }
  if (!fedezettek.length) return null;
  for (const f of fedezettek) {
    await tx.nyugtaTetel.update({ where: { id: f.id }, data: { nyugtaId: null, allapot: "FEDEZETT", fedezoId: f.fedezoId, ok: `Már szerepel a könyvben: ${szam}. nyugta` } });
  }
  const maradt = tetelek.length - fedezettek.length;
  // a kiosztott, fel nem használt szám visszaadása
  if (ny.szam && (await utolsoKiadott(tx, ny.gyulekezetId, ny.szam))) await szamlaloBeallit(tx, ny.gyulekezetId, ny.szam);
  await tx.nyugta.update({ where: { id: ny.id }, data: maradt ? { szam } : { szam: null, munkamenet: `${ny.munkamenet ?? ny.id}:lezart` } });
  await egyeztet(tx, ny.id);
  return nyugtaInfo(tx, ny.id, `A(z) ${szam} nyugta már a könyvben van - nem írtam be újra.`);
}

// ---------------------------------------------------------------------------------------------------------------------
// A befizetések
// ---------------------------------------------------------------------------------------------------------------------

export interface UjBefizetes {
  gyulekezetId: string;
  tipus: NyugtaTetelTipus;
  /** A befizetés sorának azonosítója (a korábbi tartozásnál a személyé). */
  hivatkozasId: string;
  osszeg: number | string;
  datum: Date;
  ev?: number | null;
  nev: string;
  leiras?: string | null;
  /** A felület egy mentése: szám nélkül az azonos munkamenet befizetései kerülnek egy nyugtára. */
  munkamenet: string;
  nyugtaszam?: string | null;
  szamlaId?: string | null;
  konyvelendo?: boolean;
}

/** Egy újonnan rögzített befizetés nyugtára tétele és könyvelése (a befizetéssel egy tranzakcióban hívandó). */
export async function befizetesRogzit(tx: Tx, b: UjBefizetes): Promise<Rogzites> {
  const szamozas = await szamozasBiztosit(tx, b.gyulekezetId);
  const bani = baniba(b.osszeg);
  const ures: Rogzites = { szamozas, nyugta: null, tetelId: null, ellenorzes: null };
  if (bani < 1) return ures;
  const nap = bukarestiNap(b.datum);
  if (!ervenyesKonyvelesiNap(nap)) throw new NyugtaHiba("Érvénytelen befizetési dátum");

  const beirt = b.nyugtaszam?.trim() || null;
  // Minden beírt összeg a könyvbe kerül, rákérdezés nélkül. Egyetlen kivétel: a beírt számú nyugta ezzel az összeggel
  // már szerepel a könyvben (kézzel felvitt / betöltött sor) - azt nem írjuk be még egyszer.
  const gond = beirt ? await szamSzerintFedezve(tx, b.gyulekezetId, beirt, b.tipus, bani, nap) : null;
  const ny = gond ? null : await celNyugta(tx, b.gyulekezetId, b.munkamenet, b);
  const tetel = await tx.nyugtaTetel.create({
    data: {
      gyulekezetId: b.gyulekezetId,
      nyugtaId: ny?.id ?? null,
      tipus: b.tipus,
      hivatkozasId: b.hivatkozasId,
      osszeg: lejSzoveg(bani),
      datum: new Date(`${nap}T00:00:00.000Z`),
      ev: b.ev ?? null,
      nev: b.nev,
      leiras: b.leiras?.trim() || null,
      ...(gond ? { allapot: gond.allapot, fedezoId: gond.fedezoId, ok: gond.ok } : {}),
    },
  });
  if (!ny) return { szamozas, nyugta: null, tetelId: tetel.id, ellenorzes: { ...gond!, tetelId: tetel.id } };
  await egyeztet(tx, ny.id);
  return { szamozas, nyugta: await nyugtaInfo(tx, ny.id, ny.figyelmeztetes), tetelId: tetel.id, ellenorzes: null };
}

/** A befizetés élő nyilvántartása (ha van). */
export function befizetesTetel(tipus: NyugtaTetelTipus, hivatkozasId: string, tx: Tx | typeof prisma = prisma) {
  return (tx as typeof prisma).nyugtaTetel.findFirst({ where: { tipus, hivatkozasId } });
}

/** A módosított befizetés átvezetése a nyugtára; ahol nincs nyilvántartás (régi befizetés), ott semmi sem könyvelődik. */
export async function befizetesModosit(
  tx: Tx,
  tipus: NyugtaTetelTipus,
  hivatkozasId: string,
  v: { osszeg?: number | string; datum?: Date; ev?: number; nev?: string; leiras?: string | null },
): Promise<void> {
  const t = await befizetesTetel(tipus, hivatkozasId, tx);
  if (!t) return;
  if (v.osszeg !== undefined && baniba(v.osszeg) < 1) return befizetesTorol(tx, tipus, hivatkozasId);
  const ujOsszeg = !!t.allapot && v.osszeg !== undefined && baniba(v.osszeg) !== baniba(t.osszeg.toString());
  const nap = v.datum ? bukarestiNap(v.datum) : null;
  if (nap && !ervenyesKonyvelesiNap(nap)) throw new NyugtaHiba("Érvénytelen befizetési dátum");
  await tx.nyugtaTetel.update({
    where: { id: t.id },
    data: {
      ...(v.osszeg !== undefined ? { osszeg: lejSzoveg(baniba(v.osszeg)) } : {}),
      ...(nap ? { datum: new Date(`${nap}T00:00:00.000Z`) } : {}),
      ...(v.ev !== undefined ? { ev: v.ev } : {}),
      ...(v.nev !== undefined ? { nev: v.nev } : {}),
      ...(v.leiras !== undefined ? { leiras: v.leiras?.trim() || null } : {}),
      ...(ujOsszeg ? { allapot: "ELLENORZENDO", ok: "Módosult az összeg - nézd meg a könyvben" } : {}),
    },
  });
  if (t.nyugtaId) await egyeztet(tx, t.nyugtaId);
}

/** A törölt befizetés kikerül a nyugtáról (a nyugta száma foglalt marad). */
export async function befizetesTorol(tx: Tx, tipus: NyugtaTetelTipus, hivatkozasId: string): Promise<void> {
  const t = await befizetesTetel(tipus, hivatkozasId, tx);
  if (!t) return;
  await tx.nyugtaTetel.update({ where: { id: t.id }, data: { deletedAt: new Date() } });
  if (t.nyugtaId) await egyeztet(tx, t.nyugtaId);
}

/** A papírkosárból visszaállított befizetés visszakerül a nyugtájára. */
export async function befizetesVisszaallit(tx: Tx, tipus: NyugtaTetelTipus, hivatkozasId: string): Promise<void> {
  if (await befizetesTetel(tipus, hivatkozasId, tx)) return;
  const t = await tx.nyugtaTetel.findFirst({ where: { tipus, hivatkozasId, deletedAt: { not: null } }, orderBy: { deletedAt: "desc" } });
  if (!t) return;
  await tx.nyugtaTetel.update({ where: { id: t.id }, data: { deletedAt: null } });
  if (t.nyugtaId) await egyeztet(tx, t.nyugtaId);
}

/** A befizetések listáihoz: befizetés-azonosító -> nyugtaszám (banki befizetésnél `bank`, könyvelésen kívülinél `kimaradt`). */
export async function nyugtaSzamok(tipus: NyugtaTetelTipus, hivatkozasIdk: string[]): Promise<Map<string, { id?: string; szam: string | null; bank: boolean; kimaradt: boolean }>> {
  if (hivatkozasIdk.length === 0) return new Map();
  const sorok = await prisma.nyugtaTetel.findMany({
    where: { tipus, hivatkozasId: { in: hivatkozasIdk } },
    select: { hivatkozasId: true, allapot: true, fedezoId: true, nyugta: { select: { id: true, szam: true, konyvelendo: true, szamla: { select: { tipus: true } } } } },
  });
  const fedezoIdk = sorok.flatMap((s) => (!s.nyugta && s.fedezoId && s.allapot !== "ELLENORZENDO" ? [s.fedezoId] : []));
  const fedezok = fedezoIdk.length ? await prisma.konyvelesiTetel.findMany({ where: { id: { in: fedezoIdk } }, select: { id: true, iratszam: true } }) : [];
  const ki = new Map<string, { id?: string; szam: string | null; bank: boolean; kimaradt: boolean }>();
  for (const s of sorok) {
    if (s.nyugta) ki.set(s.hivatkozasId, { id: s.nyugta.id, szam: s.nyugta.szam, bank: s.nyugta.szamla.tipus === "BANK", kimaradt: !s.nyugta.konyvelendo });
    else if (s.allapot !== "ELLENORZENDO") {
      const f = fedezok.find((x) => x.id === s.fedezoId);
      if (f) ki.set(s.hivatkozasId, { szam: f.iratszam, bank: false, kimaradt: false });
    }
  }
  return ki;
}
