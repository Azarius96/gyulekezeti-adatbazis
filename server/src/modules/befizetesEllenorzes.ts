/** A kettős könyvelés elleni ellenőrzés adatbázis-oldala (a szabályok: befizetesEllenorzesCalc.ts). */
import { NYUGTA_TIPUSOK } from "../lib/iratTipus.js";
import { baniba } from "./konyvelesCalc.js";
import { bukarestiNap, TIPUS_KOD, type NyugtaTetelTipus } from "./nyugtaCalc.js";
import { ellenorzes, keziUgyanaz, type Ellenorzes, type KeziTetel, type KonyvSor } from "./befizetesEllenorzesCalc.js";
import type { Tx } from "./nyugtaKonyveles.js";

/** A könyvsorhoz kapcsolt befizetések állapotai (ezek foglalják a sor összegét). */
export const KAPCSOLT = ["FEDEZETT", "LEZART"];

const napDatum = (s: string) => new Date(`${s}T00:00:00.000Z`);
const nap = (d: Date) => d.toISOString().slice(0, 10);
const eltol = (s: string, napok: number) => nap(new Date(napDatum(s).getTime() + napok * 86_400_000));

/** A sorok összegéből a még befizetéshez nem kapcsolt rész. */
export async function konyvSorokMaradekkal(tx: Tx, sorok: { id: string; datum: Date; nev: string | null; iratszam: string | null; osszeg: { toString(): string } }[]): Promise<KonyvSor[]> {
  const kapcsolt = sorok.length ? await tx.nyugtaTetel.findMany({ where: { fedezoId: { in: sorok.map((s) => s.id) }, allapot: { in: KAPCSOLT } } }) : [];
  return sorok.map((s) => {
    const osszegBani = baniba(s.osszeg.toString());
    const foglalt = kapcsolt.filter((k) => k.fedezoId === s.id).reduce((a, k) => a + baniba(k.osszeg.toString()), 0);
    return { id: s.id, datum: nap(s.datum), nev: s.nev, iratszam: s.iratszam, osszegBani, maradekBani: Math.max(0, osszegBani - foglalt) };
  });
}

/** A személynél az utóbbi napokban már rögzített, ugyanilyen befizetés napja. */
async function korabbiBefizetes(tx: Tx, tipus: NyugtaTetelTipus, hivatkozasId: string, bani: number, ev: number | null): Promise<{ personId: string | null; korabbi: string | null }> {
  const osszeg = (bani / 100).toFixed(2);
  const ota = (napok: number) => new Date(Date.now() - napok * 86_400_000);
  if (tipus === "JARULEK") {
    const p = await tx.duesPayment.findUnique({ where: { id: hivatkozasId } });
    if (!p) return { personId: null, korabbi: null };
    const m = await tx.duesPayment.findFirst({ where: { personId: p.personId, ev: ev ?? p.ev, osszeg, id: { not: p.id }, createdAt: { gte: ota(30) } }, orderBy: { createdAt: "desc" } });
    return { personId: p.personId, korabbi: m ? bukarestiNap(m.createdAt) : null };
  }
  if (tipus === "ADOMANY") {
    const d = await tx.donation.findUnique({ where: { id: hivatkozasId } });
    if (!d) return { personId: null, korabbi: null };
    const m = await tx.donation.findFirst({ where: { personId: d.personId, osszeg, celja: d.celja, id: { not: d.id }, createdAt: { gte: ota(1) } } });
    return { personId: d.personId, korabbi: m ? bukarestiNap(m.createdAt) : null };
  }
  if (tipus === "NYITO") {
    const m = await tx.nyugtaTetel.findFirst({ where: { tipus, hivatkozasId, osszeg, createdAt: { gte: ota(1) } } });
    return { personId: hivatkozasId, korabbi: m ? bukarestiNap(m.createdAt) : null };
  }
  return { personId: null, korabbi: null };
}

/** A személlyel egy háztartásban élők neve. */
async function rokonNevek(tx: Tx, personId: string | null): Promise<string[]> {
  if (!personId) return [];
  const sajat = await tx.householdMember.findMany({ where: { personId }, select: { householdId: true } });
  if (!sajat.length) return [];
  const tagok = await tx.householdMember.findMany({
    where: { householdId: { in: sajat.map((s) => s.householdId) }, personId: { not: personId } },
    select: { person: { select: { vezeteknev: true, keresztnev: true } } },
  });
  return tagok.map((t) => `${t.person.vezeteknev} ${t.person.keresztnev}`);
}

export async function befizetesEllenorzes(
  tx: Tx,
  b: { gyulekezetId: string; tipus: NyugtaTetelTipus; hivatkozasId: string; bani: number; datum: string; ev: number | null; nev: string },
): Promise<Ellenorzes | null> {
  const ma = bukarestiNap(new Date());
  const ev = Number(b.datum.slice(0, 4));
  const elso = await tx.konyvelesiTetel.findFirst({ where: { gyulekezetId: b.gyulekezetId }, orderBy: { ev: "asc" }, select: { ev: true } });
  const sorok = await tx.konyvelesiTetel.findMany({
    where: {
      gyulekezetId: b.gyulekezetId,
      irany: "BEVETEL",
      tetelKod: TIPUS_KOD[b.tipus],
      nyugtaId: null,
      datum: { gte: napDatum(`${Math.min(b.ev ?? ev, ev)}-01-01`), lte: napDatum(eltol(b.datum > ma ? b.datum : ma, 7)) },
    },
  });
  const { personId, korabbi } = await korabbiBefizetes(tx, b.tipus, b.hivatkozasId, b.bani, b.ev);
  return ellenorzes({
    tipus: b.tipus,
    bani: b.bani,
    datum: b.datum,
    ma,
    ev: b.ev,
    nev: b.nev,
    rokonok: await rokonNevek(tx, personId),
    konyvSorok: await konyvSorokMaradekkal(tx, sorok),
    korabbi,
    elsoEv: elso?.ev ?? null,
  });
}

/** A kézzel felvitt tétel már benne van-e a könyvben? (A találat sorát adja vissza.) */
export async function keziDuplikatum(tx: Tx, d: KeziTetel & { gyulekezetId: string; tetelKod: string; bani: number }) {
  if (d.bani === 0) return null;
  const ev = d.datum.slice(0, 4);
  const jeloltek = await tx.konyvelesiTetel.findMany({
    where: {
      gyulekezetId: d.gyulekezetId,
      irany: d.irany,
      tetelKod: d.tetelKod,
      osszeg: (d.bani / 100).toFixed(2),
      OR: [
        { datum: { gte: napDatum(eltol(d.datum, -3)), lte: napDatum(eltol(d.datum, 3)) } },
        ...(d.iratszam ? [{ iratszam: d.iratszam, ev: Number(ev), ...(d.irany === "BEVETEL" ? { iratTipus: { in: NYUGTA_TIPUSOK } } : {}) }] : []),
      ],
    },
  });
  return jeloltek.find((m) => keziUgyanaz(d, { datum: nap(m.datum), nev: m.nev, iratszam: m.iratszam, iratTipus: m.iratTipus, befizetesbol: !!m.nyugtaId })) ?? null;
}
