/** A nyugtatömbök adatbázis-oldala: raktármozgások + a könyvekben szereplő nyugtaszámok (a szabályok: nyugtatombCalc.ts). */
import { prisma } from "../lib/prisma.js";
import { NYUGTA_TIPUSOK } from "../lib/iratTipus.js";
import { napSzoveg } from "../lib/gyulHozzaferes.js";
import { keszletek, mennyisegMilli } from "./raktarCalc.js";
import { nyugtatombCikk, partnerEgyezik, tartomany, tombhozIgazit, tombok, type Tomb, type TombMozgas } from "./nyugtatombCalc.js";

type Db = Pick<typeof prisma, "raktarCikk" | "raktarSor" | "konyvelesiTetel" | "gyulekezet">;

export async function nyugtatombAdat(db: Db, gyulekezetId: string) {
  const gy = await db.gyulekezet.findUnique({ where: { id: gyulekezetId }, select: { id: true, nev: true } });
  if (!gy) return null;
  // a nyugtatömb-anyagok minden raktárban: a tömböt egy másik gyülekezet raktára is kiadhatta ennek a gyülekezetnek
  const cikkek = (await db.raktarCikk.findMany({ select: { id: true, gyulekezetId: true, nev: true, megjegyzes: true } })).filter((c) => nyugtatombCikk(c.nev));
  const sorok = cikkek.length
    ? await db.raktarSor.findMany({
        where: { cikkId: { in: cikkek.map((c) => c.id) }, deletedAt: null, bizonylat: { sztorno: false } },
        include: { bizonylat: true },
      })
    : [];
  const cikkMap = new Map(cikkek.map((c) => [c.id, c]));
  const mozgasok: TombMozgas[] = sorok.flatMap((s) => {
    // bevételnél a tartomány a cikk megjegyzésében is állhat
    const t = tartomany(s.megjegyzes) ?? (s.bizonylat.irany === "BEVETEL" ? tartomany(cikkMap.get(s.cikkId)?.megjegyzes) : null);
    if (!t) return [];
    return [{ gyulekezetId: s.gyulekezetId, cikkId: s.cikkId, irany: s.bizonylat.irany, datum: napSzoveg(s.bizonylat.datum), partner: s.bizonylat.partner, tartomany: t }];
  });
  const erintett = mozgasok.filter((m) => m.gyulekezetId === gyulekezetId || (m.irany === "KIADAS" && partnerEgyezik(m.partner, gy.nev)));
  // az érintett tömbök: a saját raktáré és amit más raktár ennek a gyülekezetnek adott ki
  const kulcsok = new Set(erintett.flatMap((m) => {
    const ki: string[] = [];
    for (let e = m.tartomany.tol; e <= m.tartomany.ig; e += 50) ki.push(`${m.gyulekezetId}|${e}`);
    return ki;
  }));

  const gyulekezetek = await db.gyulekezet.findMany({ select: { id: true, nev: true } });
  const nyugtaSorok = await db.konyvelesiTetel.findMany({
    where: { irany: "BEVETEL", iratTipus: { in: NYUGTA_TIPUSOK }, iratszam: { not: null }, deletedAt: null },
    select: { gyulekezetId: true, iratszam: true },
  });
  const szamok = new Map<string, number[]>();
  for (const s of nyugtaSorok) {
    const sz = s.iratszam!.trim();
    if (!/^\d{1,9}$/.test(sz)) continue;
    const l = szamok.get(s.gyulekezetId) ?? [];
    l.push(Number(sz));
    szamok.set(s.gyulekezetId, l);
  }
  const lista = tombok(mozgasok, ({ raktarId, kiadasPartner }) => {
    const idk = new Set([raktarId, gyulekezetId, ...gyulekezetek.filter((g) => partnerEgyezik(kiadasPartner, g.nev)).map((g) => g.id)]);
    return [...idk].flatMap((id) => szamok.get(id) ?? []);
  }).filter((t) => kulcsok.has(`${t.raktarId}|${t.tol}`));

  // a raktáron lévő tömbök száma a saját készletlap szerint (ez az irányadó, akkor is, ha valahol hiányzik a tartomány)
  const sajat = cikkek.filter((c) => c.gyulekezetId === gyulekezetId);
  let raktaron: number | null = null;
  if (sajat.length) {
    const ks = keszletek(sorok.filter((s) => s.gyulekezetId === gyulekezetId).map((s) => ({
      id: s.id, cikkId: s.cikkId, irany: s.bizonylat.irany, datum: napSzoveg(s.bizonylat.datum), sorrend: 0, milli: mennyisegMilli(s.mennyiseg), egysegarBani: 0, irat: "", magyarazat: "",
    })));
    raktaron = sajat.reduce((o, c) => o + (ks.get(c.id) ?? 0), 0) / 1000;
  }
  return { gyulekezet: gy, tombok: lista, raktaron, gyulekezetNevek: new Map(gyulekezetek.map((g) => [g.id, g.nev])) };
}

/** A javasolt következő nyugtaszám a tömbhatárokat figyelembe véve. */
export async function tombSzerintiSzam(db: Db, gyulekezetId: string, szam: string): Promise<{ szam: string; ugras: { elozo: number; tomb: Tomb } | null }> {
  const a = await nyugtatombAdat(db, gyulekezetId);
  return a ? tombhozIgazit(szam, a.tombok, a.gyulekezet) : { szam, ugras: null };
}
