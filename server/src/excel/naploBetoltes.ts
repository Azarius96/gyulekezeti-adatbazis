/** A munkanapló-munkafüzethez szükséges adatok betöltése. */
import { prisma } from "../lib/prisma.js";
import { jelentesLanc } from "../modules/munkanaplo.jelentes.js";
import type { NaploAdat } from "./naploKitoltes.js";

const nap = (d: Date) => d.toISOString().slice(0, 10);
const NAPSZAK_REND = ["", "De.2", "Du.", "Du.2"];
/** A munkafüzetben nem létező (korábbi) mezők tartalma a megjegyzés mellé kerül, hogy ne vesszen el. */
const osszefuz = (...r: (string | null | undefined)[]) => r.filter(Boolean).join("; ") || null;

export async function naploAdat(gyulekezetId: string, ev: number): Promise<NaploAdat> {
  const where = { gyulekezetId, datum: { lte: new Date(`${ev}-12-31T00:00:00.000Z`) } };
  const orderBy = [{ datum: "asc" as const }, { createdAt: "asc" as const }];
  const [sz, kat, lat] = await Promise.all([
    prisma.munkanaploIstentisztelet.findMany({ where, orderBy }),
    prisma.munkanaploKatekezis.findMany({ where, orderBy }),
    prisma.munkanaploCsaladlatogatas.findMany({ where, orderBy }),
  ]);
  const evek = [...sz, ...kat, ...lat].map((s) => s.datum.getUTCFullYear());
  const adatlapok = await jelentesLanc(gyulekezetId, ev, Math.max(Math.min(ev, ...evek), ev - 9));
  return {
    szolgalatok: sz
      .sort((a, b) => a.datum.getTime() - b.datum.getTime() || NAPSZAK_REND.indexOf(a.napszak ?? "") - NAPSZAK_REND.indexOf(b.napszak ?? ""))
      .map((s) => ({
        datum: nap(s.datum), jelleg: s.alkalom, napszak: s.napszak, ferfi: s.ferfi, no: s.no, bibliaolvasas: s.bibliaolvasas, alapige: s.igehely,
        enekek: [s.enek1, s.enek2, s.enek3, s.enek4, s.enek5, s.enek6], szolgalt: s.szolgalo, persely: s.adomany === null ? null : Number(s.adomany.toString()),
        megjegyzes: osszefuz(s.megjegyzes, s.ido && `idő: ${s.ido}`, s.hely && `hely: ${s.hely}`, s.tema && `téma: ${s.tema}`,
          s.ferfi === null && s.no === null && s.resztvevok !== null ? `résztvevők: ${s.resztvevok}` : null, s.urvacsorazok !== null ? `úrvacsorázók: ${s.urvacsorazok}` : null),
      })),
    katekezisek: kat.map((s) => ({
      datum: nap(s.datum), jelleg: s.csoport, reszt: s.jelenlevok, tananyag: s.tema, persely: s.adomany === null ? null : Number(s.adomany.toString()),
      tartotta: s.szolgalo, megjegyzes: s.megjegyzes,
    })),
    latogatasok: lat.map((s) => ({
      datum: nap(s.datum), jelleg: s.jelleg, csalad: s.csalad, cim: s.cim, jelenVolt: s.jelenVolt,
      jegyzet: osszefuz(s.megjegyzes, s.cel && `cél: ${s.cel}`, s.szolgalo && `látogatta: ${s.szolgalo}`),
    })),
    adatlapok,
  };
}
