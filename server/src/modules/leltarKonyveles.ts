import { prisma, TORLOTTEKKEL } from "../lib/prisma.js";
import { napDatum, napSzoveg } from "../lib/gyulHozzaferes.js";
import { SOROS_TRANZAKCIO, sorbanAllit } from "../lib/sorbanAllit.js";
import { baniba } from "./konyvelesCalc.js";
import { mennyisegMilli } from "./raktarCalc.js";
import { egyezoVasarlas, HELYETTES_SZAMTOL } from "./leltarCalc.js";

/**
 * A könyvelés és a vagyonleltár összekapcsolása: a kis értékű leltári tárgy kiadása (201.12) magától bekerül a leltárba a
 * következő szabad számmal (a beruházás, 205.01, csak kérésre - gyakran építkezés, nem tárgy). Ha ugyanaz a vásárlás már
 * szerepel a leltárban, ahhoz kapcsolódik, nem jön létre még egyszer. A számot a (gyülekezet, szám) egyedi kulcs védi.
 */

export const LELTAR_KODOK = ["201.12", "205.01"];
const AUTO_KOD = "201.12";

/** A gyülekezet leltárát módosító műveletek egymás után futnak (számkiosztás, selejtezhető mennyiség). */
export function leltarMuvelet<T>(gyulekezetId: string, fn: (tx: any) => Promise<T>): Promise<T> {
  return sorbanAllit(`leltar:${gyulekezetId}`, () =>
    prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`leltar:${gyulekezetId}`}))::text`;
      return fn(tx);
    }, SOROS_TRANZAKCIO),
  );
}

/** A következő szabad leltári szám (a papírkosárban lévő tárgy is foglalja a magáét). */
export async function kovetkezoLeltariSzam(tx: any, gyulekezetId: string): Promise<number> {
  const max = await tx.leltarTargy.aggregate({ where: { gyulekezetId, leltariSzam: { lt: HELYETTES_SZAMTOL }, ...TORLOTTEKKEL }, _max: { leltariSzam: true } });
  return (max._max.leltariSzam ?? 0) + 1;
}

interface Kiadas {
  id: string; gyulekezetId: string; datum: Date; irany: string; osszeg: { toString(): string }; tetelKod: string | null;
  iratszam: string | null; nev: string | null; megjegyzes: string | null; magyarazat: string | null; deletedAt: Date | null;
}
type Szoveg = Pick<Kiadas, "nev" | "megjegyzes" | "magyarazat">;

const bani = (t: { osszeg: { toString(): string } }) => baniba(t.osszeg.toString());
const leltariKiadas = (t: Kiadas) => !t.deletedAt && t.irany === "KIADAS" && LELTAR_KODOK.includes(t.tetelKod ?? "") && bani(t) > 0;

/** A tárgy neve a kiadásból: a megjegyzés (a devizaátváltás nélkül), ennek híján a magyarázat vagy az eladó. */
const targyNev = (t: Szoveg) =>
  (t.megjegyzes?.split(" · ")[0]?.trim() || t.magyarazat?.trim() || (t.nev?.trim() ? `Leltári tárgy (${t.nev.trim()})` : "Leltári tárgy")).slice(0, 300);

const targyAdat = (t: { beszerzesDatuma: Date | null; mennyiseg: unknown; egysegErtek: unknown }) => ({
  beszerzesDatuma: t.beszerzesDatuma ? napSzoveg(t.beszerzesDatuma) : null, milli: mennyisegMilli(t.mennyiseg), egysegBani: baniba(String(t.egysegErtek)),
});
const egyezik = (targy: Parameters<typeof targyAdat>[0], t: Kiadas) => egyezoVasarlas(targyAdat(targy), { datum: napSzoveg(t.datum), bani: bani(t) });

const ujTargy = (t: Kiadas, leltariSzam: number) => ({
  gyulekezetId: t.gyulekezetId, leltariSzam, csoport: t.tetelKod === AUTO_KOD ? ("KIS_ERTEKU" as const) : ("INGOSAG" as const),
  megnevezes: targyNev(t), mertekEgyseg: "db", mennyiseg: 1, egysegErtek: (bani(t) / 100).toFixed(2), beszerzesDatuma: t.datum,
  beszerzesModja: "vásárlás", megjegyzes: t.iratszam ? `Irat: ${t.iratszam}` : null, konyvelesiTetelId: t.id, konyvelesAuto: true,
});

const ERVENYES_SELEJTEZES = { selejtezesek: { where: { sztorno: false }, select: { id: true } } };

/**
 * Egy könyvelési sor felvitele, módosítása, törlése vagy visszaállítása után: a hozzá tartozó leltári tárgy követi.
 * `letrehoz`: a sor most lett (leltári) kiadás, felvehető új tárgy. `regi`: a módosítás előtti sor - a tárgyon csak az
 * változik vele együtt, amit a leltárban nem írtak át. A sorhoz tartozó leltári számokat adja vissza.
 */
export async function leltarSzinkron(tetelId: string, o: { letrehoz?: boolean; regi?: Szoveg & { datum: Date; osszeg: { toString(): string } } } = {}): Promise<number[]> {
  const t = (await prisma.konyvelesiTetel.findFirst({ where: { id: tetelId, ...TORLOTTEKKEL } })) as Kiadas | null;
  if (!t) return [];
  return leltarMuvelet(t.gyulekezetId, async (tx) => {
    const kapcsolt: any[] = await tx.leltarTargy.findMany({ where: { konyvelesiTetelId: t.id, ...TORLOTTEKKEL }, include: ERVENYES_SELEJTEZES, orderBy: { leltariSzam: "asc" } });
    const elo = kapcsolt.filter((x) => !x.deletedAt);

    if (!leltariKiadas(t)) {
      // amit a könyvelés vett fel, az vele együtt megy; a korábban is meglévő tárgy csak leválik a sorról
      for (const x of elo) {
        const torolheto = x.konyvelesAuto && x.selejtezesek.length === 0;
        await tx.leltarTargy.update({ where: { id: x.id }, data: torolheto ? { deletedAt: new Date() } : { konyvelesiTetelId: null, konyvelesAuto: false } });
      }
      return [];
    }

    if (elo.length > 0) {
      const x = elo[0];
      const regi = o.regi;
      if (regi && elo.length === 1 && x.konyvelesAuto) {
        const data: Record<string, unknown> = {};
        if (bani(regi) !== bani(t) && mennyisegMilli(x.mennyiseg) === 1000 && baniba(String(x.egysegErtek)) === bani(regi)) data.egysegErtek = (bani(t) / 100).toFixed(2);
        if (x.beszerzesDatuma && napSzoveg(x.beszerzesDatuma) === napSzoveg(regi.datum) && napSzoveg(regi.datum) !== napSzoveg(t.datum)) data.beszerzesDatuma = t.datum;
        if (x.megnevezes === targyNev(regi) && targyNev(regi) !== targyNev(t)) data.megnevezes = targyNev(t);
        if (Object.keys(data).length) await tx.leltarTargy.update({ where: { id: x.id }, data });
      }
      return elo.map((e) => e.leltariSzam as number);
    }

    // a sor korábbi törlésével a papírkosárba került saját tárgy visszajön, a számával együtt
    const sajat = kapcsolt.find((x) => x.deletedAt && x.konyvelesAuto);
    if (sajat) {
      await tx.leltarTargy.update({ where: { id: sajat.id }, data: { deletedAt: null } });
      return [sajat.leltariSzam as number];
    }

    // már felvették a leltárba (kézzel vagy korábban): ahhoz kapcsoljuk
    const tartomany = { gte: new Date(t.datum.getTime() - 31 * 86_400_000), lte: new Date(t.datum.getTime() + 31 * 86_400_000) };
    const szabadok: any[] = await tx.leltarTargy.findMany({ where: { gyulekezetId: t.gyulekezetId, konyvelesiTetelId: null, beszerzesDatuma: tartomany } });
    const tavolsag = (x: any) => Math.abs(x.beszerzesDatuma.getTime() - t.datum.getTime());
    const meglevo = szabadok.filter((x) => egyezik(x, t)).sort((a, b) => tavolsag(a) - tavolsag(b) || a.leltariSzam - b.leltariSzam)[0];
    if (meglevo) {
      await tx.leltarTargy.update({ where: { id: meglevo.id }, data: { konyvelesiTetelId: t.id } });
      return [meglevo.leltariSzam as number];
    }
    if (!o.letrehoz || t.tetelKod !== AUTO_KOD) return [];

    // tévedésből törölt és újra beírt kiadás: a tárgy a régi számát kapja vissza
    const toroltek: any[] = await tx.leltarTargy.findMany({
      where: { gyulekezetId: t.gyulekezetId, konyvelesAuto: true, deletedAt: { not: null }, beszerzesDatuma: napDatum(napSzoveg(t.datum)) },
    });
    for (const x of toroltek.filter((x) => egyezik(x, t) && x.konyvelesiTetelId)) {
      const elozo = await tx.konyvelesiTetel.findFirst({ where: { id: x.konyvelesiTetelId, ...TORLOTTEKKEL } });
      if (elozo && !elozo.deletedAt) continue;
      await tx.leltarTargy.update({ where: { id: x.id }, data: { deletedAt: null, konyvelesiTetelId: t.id } });
      return [x.leltariSzam as number];
    }

    const szam = await kovetkezoLeltariSzam(tx, t.gyulekezetId);
    await tx.leltarTargy.create({ data: ujTargy(t, szam) });
    return [szam];
  });
}

/** Kézi leltárba vétel egy kiadási sorról: a megadott (meglévő vagy új) számmal, szám nélkül a következő szabaddal. */
export async function leltarbaVesz(tetelId: string, leltariSzam: number | null): Promise<{ hiba: string } | { leltariSzamok: number[] }> {
  const t = (await prisma.konyvelesiTetel.findFirst({ where: { id: tetelId } })) as Kiadas | null;
  if (!t || !leltariKiadas(t)) return { hiba: "Leltári szám csak leltári tárgy kiadásához adható" };
  return leltarMuvelet(t.gyulekezetId, async (tx) => {
    const elo: any[] = await tx.leltarTargy.findMany({ where: { konyvelesiTetelId: t.id } });
    if (elo.length > 0) return { leltariSzamok: elo.map((x) => x.leltariSzam as number) };
    if (leltariSzam !== null) {
      const x = await tx.leltarTargy.findFirst({ where: { gyulekezetId: t.gyulekezetId, leltariSzam, ...TORLOTTEKKEL } });
      if (x) {
        if (x.deletedAt) return { hiba: `A(z) ${leltariSzam}. leltári szám a papírkosárban lévő tételé („${x.megnevezes}”)` };
        const masik = x.konyvelesiTetelId ? await tx.konyvelesiTetel.findFirst({ where: { id: x.konyvelesiTetelId } }) : null;
        if (masik) return { hiba: `A(z) ${leltariSzam}. számú tárgy („${x.megnevezes}”) már egy másik kiadáshoz tartozik` };
        await tx.leltarTargy.update({ where: { id: x.id }, data: { konyvelesiTetelId: t.id, konyvelesAuto: false } });
        return { leltariSzamok: [leltariSzam] };
      }
    }
    const szam = leltariSzam ?? (await kovetkezoLeltariSzam(tx, t.gyulekezetId));
    await tx.leltarTargy.create({ data: ujTargy(t, szam) });
    return { leltariSzamok: [szam] };
  });
}
