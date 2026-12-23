/**
 * A lelkészi jelentés „Adatlapja” egy gyülekezetre és évre: a kézzel beírt értékek, a munkanaplóból számoltak, a
 * nyilvántartásból / könyvelésből javasoltak és az előző évből átvittek összefésülése.
 *
 * Elsőbbség: kézi érték > átvitt (ahol a munkafüzet is átvisz) / automatikus. A kézi értéket semmi nem írja felül.
 */
import { prisma } from "../lib/prisma.js";
import { ageOn } from "../lib/age.js";
import { baniba } from "./konyvelesCalc.js";
import { szamadasVegrehajtas } from "./konyveles.routes.js";
import { computeLelekszamAdatok } from "./lelekszam.routes.js";
import { suggestSigners } from "./valasztok.routes.js";
import {
  naploErtekek, szarmaztat,
  type Ertek, type Ertekek, type KatekezisSor, type LatogatasSor, type SzolgalatSor,
} from "./munkanaploCalc.js";
import { EGYHAZMEGYEK, JELENTES_MEZOK } from "./jelentesMezok.js";

export type Forras = "kezi" | "atvitt" | "naplo" | "nyilvantartas" | "konyveles";

export interface MezoAllapot {
  ertek: Ertek | null;
  forras: Forras | null;
  kezi: Ertek | null;
  /** amit kézi érték nélkül mutatna */
  auto: { ertek: Ertek; forras: Forras } | null;
  /** tájékoztató javaslatok: csak gombnyomásra kerülnek be */
  javaslatok?: { cimke: string; ertek: Ertek }[];
}

export interface EvJelentes {
  ev: number;
  mezok: Record<string, MezoAllapot>;
  ertekek: Ertekek;
  figyelmeztetesek: string[];
}

/** Legfeljebb ennyi korábbi évet láncolunk (a munkafüzet 10 évoszlopot tart). */
const LANC_MAX = 10;
/** Ezeknél az előző évből átvitt érték megelőzi a nyilvántartásból számoltat (a munkafüzet képlettel viszi át). */
const ATVITEL_ELSOBB = new Set(["elozoF", "elozoN", "elozoCsalad", "lelkipasztor", "gondnokNev", "gondnokCim", "egyhazmegye", "egyhazkozseg"]);
const NEVEK = ["lelkipasztor", "gondnokNev", "gondnokCim", "egyhazmegye", "egyhazkozseg"];

export function adatlapOlvas(szoveg: string | null | undefined): Record<string, Ertek> {
  try {
    const o = JSON.parse(szoveg || "{}");
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, Ertek>) : {};
  } catch {
    return {};
  }
}

const ekezetNelkul = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

interface Naplo {
  szolgalatok: SzolgalatSor[];
  katekezisek: KatekezisSor[];
  latogatasok: LatogatasSor[];
}

export async function naploBetolt(gyulekezetId: string, igEv: number): Promise<Naplo> {
  const where = { gyulekezetId, datum: { lte: new Date(`${igEv}-12-31T00:00:00.000Z`) } };
  const [sz, kat, lat] = await Promise.all([
    prisma.munkanaploIstentisztelet.findMany({ where, select: { datum: true, alkalom: true, napszak: true, ferfi: true, no: true, resztvevok: true, adomany: true } }),
    prisma.munkanaploKatekezis.findMany({ where, select: { datum: true, csoport: true, jelenlevok: true, adomany: true } }),
    prisma.munkanaploCsaladlatogatas.findMany({ where, select: { datum: true, jelleg: true } }),
  ]);
  const nap = (d: Date) => d.toISOString().slice(0, 10);
  const bani = (d: unknown) => (d === null || d === undefined ? null : baniba(String(d)));
  return {
    szolgalatok: sz.map((s) => ({ datum: nap(s.datum), jelleg: s.alkalom, napszak: s.napszak, ferfi: s.ferfi, no: s.no, resztvevok: s.resztvevok, perselyBani: bani(s.adomany) })),
    katekezisek: kat.map((k) => ({ datum: nap(k.datum), jelleg: k.csoport, reszt: k.jelenlevok, perselyBani: bani(k.adomany) })),
    latogatasok: lat.map((l) => ({ datum: nap(l.datum), jelleg: l.jelleg })),
  };
}

interface App {
  auto: Record<string, { ertek: Ertek; forras: Forras }>;
  javaslat: Record<string, { cimke: string; ertek: Ertek }[]>;
}

const vag = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1)}…`);

/** Amit a nyilvántartás, a könyvelés és a leltár az adott évről tud. */
async function appAdatok(gyulekezetId: string, ev: number, kezdoEv: boolean, teljes: boolean): Promise<App> {
  const auto: App["auto"] = {};
  const javaslat: App["javaslat"] = {};
  const nyilv = (kulcs: string, ertek: Ertek | null | undefined) => {
    if (ertek !== null && ertek !== undefined && ertek !== "") auto[kulcs] = { ertek, forras: "nyilvantartas" };
  };
  const darab = (kulcs: string, n: number) => {
    if (n > 0) nyilv(kulcs, n);
  };
  const tipp = (kulcs: string, cimke: string, ertek: Ertek) => {
    (javaslat[kulcs] ??= []).push({ cimke, ertek });
  };

  const tol = new Date(Date.UTC(ev, 0, 1));
  const ig = new Date(Date.UTC(ev + 1, 0, 1));
  const evben = { gte: tol, lt: ig };
  const evVege = new Date(Date.UTC(ev, 11, 31));

  const gy = await prisma.gyulekezet.findUnique({ where: { id: gyulekezetId }, select: { nev: true, egyhazmegye: { select: { nev: true } } } });
  if (!gy) return { auto, javaslat };
  // a nyilvántartásban „Enyedi Egyházmegye” is szerepelhet a listabeli „Nagyenyedi” helyett
  const megyeNev = ekezetNelkul(gy.egyhazmegye.nev.trim().split(/\s+/)[0]);
  const megye = EGYHAZMEGYEK.find((m) => [megyeNev, `nagy${megyeNev}`].includes(ekezetNelkul(m)));
  nyilv("egyhazmegye", megye);
  nyilv("egyhazkozseg", gy.nev.replace(/\s*(Református\s+|Ref\.\s*)?(Anya|Leány|Társ)?[Ee]gyházközség.*$/u, "").replace(/\s+(Református|Ref\.)$/u, "").trim());

  const [alairok, l, koltozesek, tisztsegek, konfirmaltak, szamadas, targyak] = await Promise.all([
    suggestSigners(gyulekezetId),
    computeLelekszamAdatok(gyulekezetId, ev),
    prisma.movingRequest.findMany({
      where: {
        kezdemenyezve: evben,
        OR: [
          { celGyulekezetId: gyulekezetId, status: "ELFOGADVA" },
          { forrasGyulekezetId: gyulekezetId, status: { in: ["ELFOGADVA", "ISMERETLEN_CELBA"] } },
        ],
      },
      select: {
        celGyulekezetId: true, forrasGyulekezetId: true, fajta: true, celEgyhaz: true, status: true,
        person: { select: { nem: true, elkoltozott: true, gyulekezetId: true, deletedAt: true } },
      },
    }),
    prisma.position.findMany({
      where: {
        gyulekezetId,
        tisztseg: { in: ["PRESBITER", "POTPRESBITER", "GONDNOK", "FOGONDNOK"] },
        kezdete: { lt: ig },
        OR: [{ vege: null }, { vege: { gt: evVege } }],
        person: { deletedAt: null, elhunyt: false },
      },
      select: { personId: true, tisztseg: true },
    }),
    prisma.confirmation.findMany({
      where: { datuma: evben, person: { gyulekezetId, deletedAt: null } },
      select: { datuma: true, person: { select: { nem: true, szuletesiDatum: true } } },
    }),
    szamadasVegrehajtas(gyulekezetId, ev),
    prisma.leltarTargy.findMany({
      where: { gyulekezetId },
      select: { megnevezes: true, csoport: true, mennyiseg: true, egysegErtek: true, beszerzesDatuma: true, beszerzesModja: true, selejtezesek: { where: { sztorno: false }, select: { mennyiseg: true, hatarozatDatuma: true } } },
    }),
  ]);

  nyilv("lelkipasztor", alairok.lelkeszNev);
  if (alairok.gondnokNev) {
    nyilv("gondnokNev", alairok.gondnokNev);
    nyilv("gondnokCim", alairok.fogondnok ? "Főgondnok" : "Gondnok");
  }

  // I. fejezet
  if (kezdoEv) {
    darab("elozoF", l.elozoEviLelekszam.ferfi);
    darab("elozoN", l.elozoEviLelekszam.no);
  }
  darab("valasztok", l.valasztoiNevjegyzekLetszam);
  darab("fenntartasOsszeg", l.egyhazfenntartoOsszeg);
  darab("nemFizetok", l.otEveNemFizetok);
  darab("masTelepulesen", l.masTelepulesenElo);
  const cs = l.jelentesCsaladok;
  if (cs.egyezo + cs.vegyes + cs.ozvegy + cs.egyedulallo > 0) {
    nyilv("csaladEgyezo", cs.egyezo);
    nyilv("csaladVegyes", cs.vegyes);
    nyilv("csaladOzvegy", cs.ozvegy);
    nyilv("csaladEgyedulallo", cs.egyedulallo);
  }

  // be-, kiköltözés, kitérés (a visszavont kiköltözés nem számít)
  const mozgas: Record<string, number> = {};
  const szamol = (elotag: "be" | "ki" | "kit", nem: "FERFI" | "NO") => {
    const k = `${elotag}${nem === "FERFI" ? "F" : "N"}`;
    mozgas[k] = (mozgas[k] ?? 0) + 1;
  };
  for (const k of koltozesek) {
    if (k.person.deletedAt) continue;
    if (k.celGyulekezetId === gyulekezetId) {
      szamol("be", k.person.nem);
      continue;
    }
    if (k.status === "ISMERETLEN_CELBA" && !k.person.elkoltozott && k.person.gyulekezetId === gyulekezetId) continue;
    const reformatusCel = !!k.celGyulekezetId || /reform/i.test(k.celEgyhaz ?? "");
    const kitert = k.fajta === "KIIRATKOZAS" || (k.fajta === "ATIRATKOZAS" && !reformatusCel);
    szamol(kitert ? "kit" : "ki", k.person.nem);
  }
  for (const [k, n] of Object.entries(mozgas)) darab(k, n);

  // III.7. presbiterek
  const presbiterek = new Set(tisztsegek.filter((t) => t.tisztseg !== "POTPRESBITER").map((t) => t.personId));
  darab("presbiterek", presbiterek.size);
  darab("potpresbiterek", new Set(tisztsegek.filter((t) => t.tisztseg === "POTPRESBITER").map((t) => t.personId)).size);

  // V. konfirmáltak
  if (konfirmaltak.length) {
    nyilv("konfFiu", konfirmaltak.filter((k) => k.person.nem === "FERFI").length);
    nyilv("konfLany", konfirmaltak.filter((k) => k.person.nem === "NO").length);
  }

  // VII-VIII. a számadásból
  if (szamadas) {
    for (const [kulcs, sor] of [
      ["fenntartasEves", 5], ["perselyEves", 7], ["elozoEgyenleg", 1], ["osszbevetel", 52], ["osszkiadas", 112],
      ["tartozasok", 116], ["kintlevosegek", 128], ["altalanosJavitas", 98], ["karbantartas", 66],
    ] as const) {
      auto[kulcs] = { ertek: szamadas[sor] ?? 0, forras: "konyveles" };
    }
    if (szamadas[97]) tipp("ujBeruhazas", "Számadás 97. sor (új beruházások, az ingatlan rész leválasztandó)", szamadas[97]);
  }

  // VIII. a vagyonleltárból
  const megvan = (t: (typeof targyak)[number]) =>
    Number(t.mennyiseg) - t.selejtezesek.filter((s) => s.hatarozatDatuma < ig).reduce((n, s) => n + Number(s.mennyiseg), 0) > 0;
  const epuletek = targyak.filter((t) => t.csoport === "INGATLAN" && (!t.beszerzesDatuma || t.beszerzesDatuma < ig) && megvan(t));
  if (epuletek.length) nyilv("epuletek", vag(epuletek.map((t) => t.megnevezes).join(", "), 200));
  const beszerzett = targyak.filter((t) => t.beszerzesDatuma && t.beszerzesDatuma >= tol && t.beszerzesDatuma < ig);
  const adomany = (t: (typeof targyak)[number]) => /adom[aá]ny|aj[aá]nd[eé]k/i.test(t.beszerzesModja ?? "");
  const ertek = (lista: typeof targyak) => Math.round(lista.reduce((n, t) => n + Number(t.mennyiseg) * Number(t.egysegErtek), 0) * 100) / 100;
  const alapeszkoz = beszerzett.filter((t) => t.csoport !== "INGATLAN" && !adomany(t) && Number(t.egysegErtek) > 2500);
  if (alapeszkoz.length) {
    nyilv("alapeszkoz", ertek(alapeszkoz));
    nyilv("alapeszkozLista", vag(alapeszkoz.map((t) => t.megnevezes).join(", "), 200));
  }
  const ajandek = beszerzett.filter(adomany);
  if (ajandek.length) {
    nyilv("adomanyErtek", ertek(ajandek));
    nyilv("adomanyLista", vag(ajandek.map((t) => t.megnevezes).join(", "), 200));
  }

  if (!teljes) return { auto, javaslat };

  // ---------- javaslatok (csak gombnyomásra kerülnek be) ----------
  const reg = "Anyakönyv / nyilvántartás szerint";
  tipp("kerF", reg, l.keresztelt.ferfi);
  tipp("kerN", reg, l.keresztelt.no);
  tipp("eltF", reg, l.eltemetett.ferfi);
  tipp("eltN", reg, l.eltemetett.no);
  if (l.hazassagokSzama) {
    tipp("hazasEgyezo", reg, l.hazassagEgyezoVallasu);
    tipp("hazasVegyes", reg, l.hazassagNemEgyezoVallasu);
  }
  if (!kezdoEv) {
    tipp("elozoF", "A nyilvántartásból becsülve", l.elozoEviLelekszam.ferfi);
    tipp("elozoN", "A nyilvántartásból becsülve", l.elozoEviLelekszam.no);
  }
  const felnottKonf = konfirmaltak.filter((k) => k.person.szuletesiDatum && ageOn(k.person.szuletesiDatum, k.datuma) >= 18).length;
  if (felnottKonf) tipp("atteroKonf", "Az évben konfirmált felnőttek", felnottKonf);

  const [gyerekek, jarulek, selejtek, esemenyek] = await Promise.all([
    prisma.person.count({ where: { gyulekezetId, elhunyt: false, szuletesiDatum: { gte: new Date(Date.UTC(ev - 12, 0, 1)), lt: new Date(Date.UTC(ev - 2, 0, 1)) } } }),
    prisma.duesPayment.aggregate({ where: { gyulekezetIdEkkor: gyulekezetId, fizetesDatuma: evben }, _sum: { osszeg: true } }),
    prisma.leltarSelejtezes.findMany({ where: { gyulekezetId, sztorno: false, hatarozatDatuma: evben }, select: { targy: { select: { megnevezes: true } } } }),
    prisma.event.findMany({ where: { gyulekezetId, datuma: evben }, orderBy: { datuma: "asc" }, select: { cim: true } }),
  ]);
  if (gyerekek) tipp("vallasorasKoruak", "3–12 éves tagok a nyilvántartásban", gyerekek);
  if (jarulek._sum.osszeg) tipp("fenntartasEves", "Az évben befizetett járulék a nyilvántartásban", Number(jarulek._sum.osszeg));
  if (selejtek.length) tipp("elidegenitesLista", "Az év leltári selejtezései", vag(selejtek.map((s) => s.targy.megnevezes).join(", "), 200));
  if (esemenyek.length) tipp("esemenyek1", "Az eseménynaptárból", vag(esemenyek.map((e) => e.cim).join(", "), 400));
  return { auto, javaslat };
}

/** Az `igEv`-ig láncolt évek jelentés-adatai (az előző évi értékek átvitele miatt). */
export async function jelentesLanc(gyulekezetId: string, igEv: number, tolEv = igEv): Promise<EvJelentes[]> {
  const [naplo, lapok] = await Promise.all([
    naploBetolt(gyulekezetId, igEv),
    prisma.lelkesziAdatlap.findMany({ where: { gyulekezetId, ev: { lte: igEv } } }),
  ]);
  const kezi = new Map(lapok.map((a) => [a.ev, adatlapOlvas(a.adatok)]));
  const adatEvek = [
    ...[...kezi].filter(([, v]) => Object.keys(v).length > 0).map(([ev]) => ev),
    ...[naplo.szolgalatok, naplo.katekezisek, naplo.latogatasok].flatMap((l) => l.map((s) => Number(s.datum.slice(0, 4)))),
  ];
  const kezdet = Math.max(Math.min(tolEv, ...adatEvek), igEv - LANC_MAX);

  const eredmeny: EvJelentes[] = [];
  let elozo: EvJelentes | null = null;
  for (let ev = kezdet; ev <= igEv; ev++) {
    const n = naploErtekek(ev, naplo.szolgalatok, naplo.katekezisek, naplo.latogatasok);
    const app = await appAdatok(gyulekezetId, ev, ev === kezdet, ev === igEv);
    const sajat = kezi.get(ev) ?? {};

    const atvitt: Record<string, Ertek> = {};
    if (elozo) {
      const d = szarmaztat(elozo.ertekek);
      if (d.lelekF) atvitt.elozoF = d.lelekF;
      if (d.lelekN) atvitt.elozoN = d.lelekN;
      if (d.csaladOsszes) atvitt.elozoCsalad = d.csaladOsszes;
      if (["elozoEgyenleg", "osszbevetel", "osszkiadas"].some((k) => elozo!.ertekek[k] !== undefined)) atvitt.elozoEgyenleg = d.egyenleg;
      // a neveket csak akkor visszük tovább, ha valaki beírta (különben a nyilvántartás aktuális adata érvényes)
      for (const k of NEVEK) {
        const a = elozo.mezok[k];
        if (a && (a.forras === "kezi" || a.forras === "atvitt") && a.ertek !== null) atvitt[k] = a.ertek;
      }
    }

    const mezok: Record<string, MezoAllapot> = {};
    const ertekek: Ertekek = {};
    for (const { kulcs } of JELENTES_MEZOK) {
      const k = sajat[kulcs] ?? null;
      const naploAuto = kulcs in n.ertekek ? { ertek: n.ertekek[kulcs] as Ertek, forras: "naplo" as Forras } : null;
      const atv = kulcs in atvitt ? { ertek: atvitt[kulcs], forras: "atvitt" as Forras } : null;
      const sajatAuto = naploAuto ?? app.auto[kulcs] ?? null;
      const auto = ATVITEL_ELSOBB.has(kulcs) ? (atv ?? sajatAuto) : (sajatAuto ?? atv);
      const ertek = k ?? auto?.ertek ?? null;
      const m: MezoAllapot = { ertek, forras: k !== null ? "kezi" : (auto?.forras ?? null), kezi: k, auto };
      if (app.javaslat[kulcs]) m.javaslatok = app.javaslat[kulcs];
      // az automatikus érték a munkafüzet képlete; a súgó szerinti, eltérő szám csak javaslat
      if (kulcs in n.sugo) m.javaslatok = [...(m.javaslatok ?? []), { cimke: "A súgó szerint (a munkafüzet képlete mást ad)", ertek: n.sugo[kulcs] }];
      mezok[kulcs] = m;
      if (ertek !== null) ertekek[kulcs] = ertek;
    }
    if (ev === igEv) {
      if (n.perselyBani > 0) (mezok.perselyEves.javaslatok ??= []).push({ cimke: "A munkanaplóban rögzített perselypénz", ertek: n.perselyBani / 100 });
      const csoportDb = new Set(naplo.katekezisek.filter((s) => s.datum.startsWith(`${ev}-`) && s.jelleg.startsWith("Vallásóra")).map((s) => s.jelleg)).size;
      if (csoportDb) (mezok.csoportok.javaslatok ??= []).push({ cimke: "A katekézis naplóban szereplő vallásórás csoportok", ertek: csoportDb });
    }
    elozo = { ev, mezok, ertekek, figyelmeztetesek: n.figyelmeztetesek };
    eredmeny.push(elozo);
  }
  return eredmeny;
}
