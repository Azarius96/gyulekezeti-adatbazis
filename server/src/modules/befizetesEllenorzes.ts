/** A kettős könyvelés elleni ellenőrzés adatbázis-oldala (a szabályok: befizetesEllenorzesCalc.ts). */
import { NYUGTA_TIPUSOK } from "../lib/iratTipus.js";
import { baniba } from "./konyvelesCalc.js";
import { keziUgyanaz, type KeziTetel, type KonyvSor } from "./befizetesEllenorzesCalc.js";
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
