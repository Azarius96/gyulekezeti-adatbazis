import { prisma } from "../lib/prisma.js";

/**
 * Az anyakönyvi bejegyzések (keresztelés, konfirmáció, halotti) szülő-, házastárs- és keresztelési adatai NEM tárolódnak a
 * bejegyzésben: a szülők a szülő-gyermek kapcsolatból (FamilyLink), a házastárs a házasságból (Marriage), a keresztelés
 * ideje/helye a keresztelési bejegyzésből következik. Ez a modul ezeket számolja ki, hogy a megjelenítés (adatlap,
 * anyakönyv-kereső, hivatalos igazolás) ugyanúgy mutassa őket, mint korábban - egyetlen tárolt forrásból.
 */

const nev = (p: { vezeteknev: string; keresztnev: string }) => `${p.vezeteknev} ${p.keresztnev}`.trim();
/** Az anyakönyvben az anya leánykori néven áll ("Polgár Rozália"); ha a leánykori név csak családnév, a keresztnevet hozzátesszük. */
const anyaNev = (p: { vezeteknev: string; keresztnev: string; leanykoriNev: string | null }) => {
  const leany = p.leanykoriNev?.trim();
  if (!leany) return nev(p);
  return leany.includes(" ") ? leany : `${leany} ${p.keresztnev}`.trim();
};

export interface LevezetettSzemely {
  apa: string | null;
  anya: string | null;
  /** A (összekapcsolt) szülő foglalkozása a saját személyi adatai szerint - nem tároljuk újra a bejegyzésben. */
  apaFoglalkozasa: string | null;
  anyaFoglalkozasa: string | null;
  hazastars: string | null;
}

/** Személyenként: az apa és az anya neve (összekapcsolt szülő, különben a személyen rögzített név) és a (legutóbbi) házastárs neve. */
export async function levezetettAdatok(personIds: string[]): Promise<Map<string, LevezetettSzemely>> {
  const ki = new Map<string, LevezetettSzemely>();
  if (personIds.length === 0) return ki;
  const [szemelyek, linkek, hazassagok] = await Promise.all([
    prisma.person.findMany({ where: { id: { in: personIds } }, select: { id: true, szuloApaNeve: true, szuloAnyaNeve: true } }),
    prisma.familyLink.findMany({ where: { childId: { in: personIds } }, include: { parent: { select: { nem: true, vezeteknev: true, keresztnev: true, leanykoriNev: true, foglalkozas: true, deletedAt: true } } } }),
    prisma.marriage.findMany({
      where: { deletedAt: null, OR: [{ spouseAId: { in: personIds } }, { spouseBId: { in: personIds } }] },
      include: { spouseA: { select: { vezeteknev: true, keresztnev: true } }, spouseB: { select: { vezeteknev: true, keresztnev: true } } },
      orderBy: { datuma: "desc" },
    }),
  ]);
  for (const p of szemelyek) ki.set(p.id, { apa: p.szuloApaNeve ?? null, anya: p.szuloAnyaNeve ?? null, apaFoglalkozasa: null, anyaFoglalkozasa: null, hazastars: null });
  for (const l of linkek) {
    if (l.parent.deletedAt) continue;
    const e = ki.get(l.childId);
    if (!e) continue;
    if (l.parent.nem === "FERFI") {
      e.apa = nev(l.parent);
      e.apaFoglalkozasa = l.parent.foglalkozas?.trim() || null;
    } else {
      e.anya = anyaNev(l.parent);
      e.anyaFoglalkozasa = l.parent.foglalkozas?.trim() || null;
    }
  }
  for (const m of hazassagok) {
    for (const [sajatId, masik, kulso] of [[m.spouseAId, m.spouseB, m.kulsoHazastarsNeve], [m.spouseBId, m.spouseA, null]] as const) {
      if (!sajatId || !personIds.includes(sajatId)) continue;
      const e = ki.get(sajatId);
      if (!e || e.hazastars) continue;
      const szoveg = masik ? nev(masik) : kulso;
      if (szoveg) e.hazastars = szoveg;
    }
  }
  return ki;
}

/** "Helye, éééé-hh-nn" - ahogy a konfirmációs anyakönyvben a keresztelés helye és ideje megjelenik. */
export function keresztelesSzoveg(b: { datuma: Date; helye: string | null } | null | undefined): string | null {
  if (!b) return null;
  const nap = b.datuma.toISOString().slice(0, 10);
  return b.helye ? `${b.helye}, ${nap}` : nap;
}

type Eseny = Record<string, unknown> & { personId: string };

/**
 * A bejegyzések (keresztelés/konfirmáció/halotti) kiegészítése a levezetett adatokkal (szuloApaNev, szuloAnyaNev; konfirmációnál
 * keresztelesHelyeIdeje). Nem mentett, csak megjelenítendő értékek - az űrlapok nem mentik vissza őket.
 */
export async function bejegyzesekKiegeszitese<T extends Eseny>(fajta: "keresztelés" | "konfirmáció" | "halotti", rekordok: T[]): Promise<T[]> {
  if (rekordok.length === 0) return rekordok;
  const ids = [...new Set(rekordok.map((r) => r.personId))];
  const adatok = await levezetettAdatok(ids);
  const keresztelesek =
    fajta === "konfirmáció"
      ? new Map((await prisma.baptism.findMany({ where: { personId: { in: ids } }, select: { personId: true, datuma: true, helye: true } })).map((b) => [b.personId, b]))
      : new Map<string, { datuma: Date; helye: string | null }>();
  return rekordok.map((r) => {
    const e = adatok.get(r.personId);
    const ki: Record<string, unknown> = { ...r, szuloApaNev: e?.apa ?? null, szuloAnyaNev: e?.anya ?? null, szuloApaFoglalkozasa: e?.apaFoglalkozasa ?? null, szuloAnyaFoglalkozasa: e?.anyaFoglalkozasa ?? null };
    if (fajta === "konfirmáció") ki.keresztelesHelyeIdeje = keresztelesSzoveg(keresztelesek.get(r.personId));
    return ki as T;
  });
}
