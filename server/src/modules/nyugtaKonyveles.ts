import { prisma, TORLOTTEKKEL } from "../lib/prisma.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { baniba, ervenyesKonyvelesiNap, lejSzoveg } from "./konyvelesCalc.js";
import { bukarestiNap, ervenyesNyugtaszam, kovetkezoSzam, NYUGTASZAM_HIBA, nyugtaSorok, regiBefizetes, type NyugtaTetelTipus } from "./nyugtaCalc.js";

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
}

export interface Rogzites {
  /** Hamis: a gyülekezetben még nem adták meg az első nyugtaszámot (nem könyvelődik semmi). */
  szamozas: boolean;
  nyugta: NyugtaInfo | null;
  /** A befizetés nyilvántartásának azonosítója (NyugtaTetel). */
  tetelId: string | null;
  /** Igaz: régi dátumú befizetés, ezért nem került a könyvelésbe. */
  regi: boolean;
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

/** Használták-e már ezt a nyugtaszámot (könyvelési tételen vagy másik nyugtán)? */
export async function hasznaltSzam(tx: Tx, gyulekezetId: string, szam: string, kiveveNyugtaId: string | null): Promise<boolean> {
  const masikNyugta = await tx.nyugta.count({ where: { gyulekezetId, szam, ...(kiveveNyugtaId ? { id: { not: kiveveNyugtaId } } : {}) } });
  if (masikNyugta > 0) return true;
  const sorok = await tx.konyvelesiTetel.findMany({
    where: { gyulekezetId, iratszam: szam, iratTipus: "Nyugta", irany: "BEVETEL" },
    select: { nyugtaId: true },
  });
  return sorok.some((s) => !kiveveNyugtaId || s.nyugtaId !== kiveveNyugtaId);
}

export const hasznaltUzenet = (szam: string) => `Figyelem: a(z) ${szam} nyugtaszám már szerepel egy másik nyugtán / tételen.`;

/** A következő szám kivétele a számlálóból (a számláló eggyel tovább lép). */
export async function kovetkezoKivetele(tx: Tx, gyulekezetId: string): Promise<string> {
  const sz = await tx.nyugtaSzamozas.findUnique({ where: { gyulekezetId } });
  if (!sz) throw new NyugtaHiba("A nyugtaszámozás még nincs beállítva");
  await tx.nyugtaSzamozas.update({ where: { id: sz.id }, data: { kovetkezo: kovetkezoSzam(sz.kovetkezo) } });
  return sz.kovetkezo;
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

export async function egyeztet(tx: Tx, nyugtaId: string): Promise<void> {
  const ny = await tx.nyugta.findUnique({ where: { id: nyugtaId }, include: { szamla: true } });
  if (!ny) return;
  const tetelek = ny.konyvelendo ? await tx.nyugtaTetel.findMany({ where: { nyugtaId } }) : [];
  const kellenek = nyugtaSorok(
    tetelek.map((t) => ({
      tipus: t.tipus as NyugtaTetelTipus,
      bani: baniba(t.osszeg.toString()),
      datum: t.datum.toISOString().slice(0, 10),
      ev: t.ev,
      nev: t.nev,
      leiras: t.leiras,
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
          iratTipus: kassza ? "Nyugta" : "Bankkivonat",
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
      ...(athelyez ? { szamlaId: ny.szamlaId, sor: await ujSor(ev), iratszam: kassza ? ny.szam : null, iratTipus: kassza ? "Nyugta" : "Bankkivonat" } : {}),
      // a banki sor iratszáma (pl. a kivonat száma) kézzel írható, azt nem bántjuk
      ...(!athelyez && kassza && m.iratszam !== ny.szam ? { iratszam: ny.szam } : {}),
      ...(!athelyez && kassza && m.iratTipus !== "Nyugta" ? { iratTipus: "Nyugta" } : {}),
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
  const szam = await kovetkezoKivetele(tx, gyulekezetId);
  const figyelmeztetes = (await hasznaltSzam(tx, gyulekezetId, szam, null)) ? hasznaltUzenet(szam) : null;
  const ny = await tx.nyugta.create({ data: { gyulekezetId, szamlaId: kassza.id, szam, munkamenet } });
  return { id: ny.id, figyelmeztetes };
}

export async function nyugtaInfo(tx: Tx, id: string, figyelmeztetes: string | null = null): Promise<NyugtaInfo> {
  const ny = (await tx.nyugta.findUnique({ where: { id } }))!;
  return { id: ny.id, gyulekezetId: ny.gyulekezetId, szam: ny.szam, szamlaId: ny.szamlaId, konyvelendo: ny.konyvelendo, figyelmeztetes };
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
    const lep = szamlalo === "mindig" || (szam !== null && (await utolsoKiadott(tx, ny.gyulekezetId, szam)));
    if (await hasznaltSzam(tx, ny.gyulekezetId, ujSzam, ny.id)) figyelmeztetes = hasznaltUzenet(ujSzam);
    szam = ujSzam;
    if (lep) await szamlaloBeallit(tx, ny.gyulekezetId, kovetkezoSzam(ujSzam));
  } else if (!szam) {
    szam = await kovetkezoKivetele(tx, ny.gyulekezetId);
    if (await hasznaltSzam(tx, ny.gyulekezetId, szam, ny.id)) figyelmeztetes = hasznaltUzenet(szam);
  }
  await tx.nyugta.update({ where: { id: ny.id }, data: { szam, szamlaId: szamla.id, konyvelendo } });
  await egyeztet(tx, ny.id);
  return nyugtaInfo(tx, ny.id, figyelmeztetes);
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
  /** A felület befizetés-munkamenete: az azonos munkamenet befizetései egy nyugtára kerülnek. */
  munkamenet: string;
}

/** Egy újonnan rögzített befizetés nyugtára tétele és könyvelése (a befizetéssel egy tranzakcióban hívandó). */
export async function befizetesRogzit(tx: Tx, b: UjBefizetes): Promise<Rogzites> {
  const szamozas = !!(await tx.nyugtaSzamozas.findUnique({ where: { gyulekezetId: b.gyulekezetId } }));
  const bani = baniba(b.osszeg);
  const ures: Rogzites = { szamozas, nyugta: null, tetelId: null, regi: false };
  if (bani < 1) return ures;
  const nap = bukarestiNap(b.datum);
  const regi = szamozas && regiBefizetes(nap, bukarestiNap(new Date()));
  // a korábbi tartozás törlesztésének nincs más nyoma, ezért könyvelés nélkül is nyilvántartjuk
  if ((!szamozas || regi) && b.tipus !== "NYITO") return { ...ures, regi };
  if (!ervenyesKonyvelesiNap(nap)) throw new NyugtaHiba("Érvénytelen befizetési dátum");

  const ny = szamozas && !regi ? await munkamenetNyugta(tx, b.gyulekezetId, b.munkamenet) : null;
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
    },
  });
  if (!ny) return { szamozas, nyugta: null, tetelId: tetel.id, regi };
  await egyeztet(tx, ny.id);
  return { szamozas, nyugta: await nyugtaInfo(tx, ny.id, ny.figyelmeztetes), tetelId: tetel.id, regi: false };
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
export async function nyugtaSzamok(tipus: NyugtaTetelTipus, hivatkozasIdk: string[]): Promise<Map<string, { szam: string | null; bank: boolean; kimaradt: boolean }>> {
  if (hivatkozasIdk.length === 0) return new Map();
  const sorok = await prisma.nyugtaTetel.findMany({
    where: { tipus, hivatkozasId: { in: hivatkozasIdk }, nyugtaId: { not: null } },
    select: { hivatkozasId: true, nyugta: { select: { szam: true, konyvelendo: true, szamla: { select: { tipus: true } } } } },
  });
  return new Map(
    sorok.map((s) => [s.hivatkozasId, { szam: s.nyugta!.szam, bank: s.nyugta!.szamla.tipus === "BANK", kimaradt: !s.nyugta!.konyvelendo }]),
  );
}
