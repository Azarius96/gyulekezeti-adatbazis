import { prisma } from "../lib/prisma.js";
import { baniba } from "./konyvelesCalc.js";
import { nyitoEgyenlegek } from "./konyveles.routes.js";
import type { EvzarasAdatok } from "./evzaras.js";

/** Az évzárási lista magától megállapítható tényei a könyvelésből és a beállításokból (csak olvas). */
export async function evzarasAdatok(gyulekezetId: string, ev: number, most = new Date()): Promise<EvzarasAdatok> {
  const [szamlak, tetelek, koltsegvetesSorok, jovahagyasok, jarulek] = await Promise.all([
    prisma.penzSzamla.findMany({ where: { gyulekezetId }, select: { id: true, kod: true, tipus: true, valuta: true } }),
    prisma.konyvelesiTetel.findMany({ where: { gyulekezetId, ev }, select: { szamlaId: true, datum: true, irany: true, osszeg: true, tetelKod: true, nev: true } }),
    prisma.koltsegvetesSor.count({ where: { gyulekezetId, ev: ev + 1 } }),
    prisma.koltsegvetesJovahagyas.findMany({ where: { gyulekezetId, ev: { in: [ev, ev + 1] } } }),
    prisma.churchDuesConfig.count({ where: { gyulekezetId, ervenyesEttolEv: ev + 1, deletedAt: null } }),
  ]);
  const ids = szamlak.map((s) => s.id);
  const [idei, kovetkezo] = await Promise.all([nyitoEgyenlegek(gyulekezetId, ev, ids), nyitoEgyenlegek(gyulekezetId, ev + 1, ids)]);

  const elojeles = (t: (typeof tetelek)[number]) => (t.irany === "BEVETEL" ? 1 : -1) * baniba(t.osszeg.toString());
  const zaro = new Map(ids.map((id) => [id, idei.kezdo[id] ?? 0]));
  for (const t of tetelek) zaro.set(t.szamlaId, (zaro.get(t.szamlaId) ?? 0) + elojeles(t));

  const hasznalt = (id: string) => (idei.kezdo[id] ?? 0) !== 0 || tetelek.some((t) => t.szamlaId === id);
  const bankok = szamlak.filter((s) => s.tipus === "BANK" && hasznalt(s.id));
  // 106.xx: átmeneti bevételek, 206.xx: átmeneti kiadások
  const atmeneti = tetelek.filter((t) => t.tetelKod?.startsWith("106.") || t.tetelKod?.startsWith("206."));
  const szamadas = jovahagyasok.find((j) => j.ev === ev && j.tipus === "SZAMADAS");
  const kv = jovahagyasok.find((j) => j.ev === ev + 1 && j.tipus === "KV0");

  return {
    lezarult: most >= new Date(ev + 1, 0, 1),
    vanBank: bankok.length > 0,
    vanDeviza: bankok.some((s) => s.valuta.toUpperCase() !== "RON"),
    atertekelve: tetelek.some((t) => t.nev === "Év végi átértékelés" && t.datum.toISOString().startsWith(`${ev}-12-31`)),
    atmenetiElteres: atmeneti.length ? atmeneti.reduce((o, t) => o + elojeles(t), 0) / 100 : null,
    nyitoElteres: szamlak.filter((s) => (kovetkezo.kezdo[s.id] ?? 0) !== (zaro.get(s.id) ?? 0)).map((s) => s.kod),
    koltsegvetesKesz: koltsegvetesSorok > 0,
    koltsegvetesHatarozat: !!(kv?.gyulesDatuma && kv.hatarozatSzam),
    szamadasHatarozat: !!(szamadas?.gyulesDatuma && szamadas.hatarozatSzam),
    szamadasEsperesiSzam: !!szamadas?.emeiIktatoszam,
    jarulekMegallapitva: jarulek > 0,
  };
}
