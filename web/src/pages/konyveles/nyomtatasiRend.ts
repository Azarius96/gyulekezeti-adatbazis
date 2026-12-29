/**
 * NYOMTATÁSI REND – az egyetlen hely, ahol le van írva, mit mikor kell nyomtatni, és ebből mi vár még nyomtatásra.
 * Csak típusokat importál (nincs React / böngésző), ezért a szerver tesztjei is futtatják.
 *
 * A nyomtatható lapok az Excel "Kimutatások" (kísérőív, főkönyv, napló, csoportnapló, résszámadás) és "Adatok"
 * (kasszakönyv, számadás, költségvetés) munkafüzetének lapjai.
 *
 * Források (csak az szerepel szabályként, ami ezekben benne van):
 *  - "Súgó a könyvelési segédlethez" – Nyomtatások
 *  - "Egyházi adminisztráció az EREK-ben" – ügykörjegyzék
 *  - "Mit kell kinyomtatni?"                        – a nyomtatványok útmutatója
 *  - "Pénzügyi vizsgálat" iratjegyzéke, Pénzügyvitel – amit a számvevőnek be kell mutatni
 *  - Törvénytár, 2006. évi 1. jogszabály 56. § m)    – költségvetés és pénzkezelés
 */
import type { Szamla, Tetel } from "./common";

export type Gyakorisag = "kifizetes" | "honap" | "ev" | "szukseg";

export type Fajta =
  | "kiseroiv" | "kasszakonyv" | "bankkivonat" | "fokonyv" | "banknaplo" | "csoportnaplo"
  | "szamadas" | "leltar" | "leltarjkv" | "anyagraktar" | "koltsegvetes" | "bizottsag" | "reszszamadas" | "egyezteto" | "kasszalap";

/** A meglévő nyomtató függvény neve; null: nincs hozzá nyomtatvány az alkalmazásban. */
export type Nyomtato = "kiseroivNap" | "szamlaNaplo" | "foKonyv" | "csoportNaploNyomtat" | "szamadasNyomtat" | "koltsegvetesNyomtat" | "extrasDeCont" | "kasszakonyvNap" | null;

export interface RendSor {
  fajta: Fajta;
  gyakorisag: Gyakorisag;
  cim: string;
  /** Egy rövid sor: mikor és hogyan. */
  leiras: string;
  /** Határidő, ha a források adnak. */
  hatarido: string | null;
  forras: string;
  nyomtatas: Nyomtato;
}

const MK = "Mit kell kinyomtatni? (útmutató)";
const PV = "Pénzügyi vizsgálat iratjegyzéke, Pénzügyvitel";
const TT = "Törvénytár, 2006. évi 1. jogszabály 56. § m)";
const SU = "Súgó a könyvelési segédlethez, Nyomtatások";
const AD = "Egyházi adminisztráció az EREK-ben";

export const NYOMTATASI_REND: Record<Fajta, RendSor> = {
  kiseroiv: {
    fajta: "kiseroiv", gyakorisag: "kifizetes", cim: "Kiadási kísérőív",
    leiras: "Minden készpénzes és banki kifizetés mellé.", hatarido: null, forras: `Kimutatások: Kiadasi_kiseroiv; ${SU}; ${PV}`, nyomtatas: "kiseroivNap",
  },
  kasszakonyv: {
    fajta: "kasszakonyv", gyakorisag: "honap", cim: "Kasszakönyv",
    leiras: "Havonta egy példány, ezzel zárul a hónap.", hatarido: "hónap végén", forras: `Kimutatások: Naplo (kassza); ${SU}; ${PV}`, nyomtatas: "szamlaNaplo",
  },
  bankkivonat: {
    fajta: "bankkivonat", gyakorisag: "honap", cim: "Banki kivonat",
    leiras: "A bank havi extrasa a banki iratgyűjtőbe.", hatarido: "hónap végén", forras: `${SU}; ${MK}`, nyomtatas: null,
  },
  fokonyv: {
    fajta: "fokonyv", gyakorisag: "honap", cim: "Főkönyv (Registru jurnal)",
    leiras: "Hónap végén, kétoldalasan lefűzve (5 évente vagy 200 lap után beköttetni).", hatarido: "hónap végén", forras: `Kimutatások: Fo_konyv; ${SU}; ${AD}, XI.`, nyomtatas: "foKonyv",
  },
  banknaplo: {
    fajta: "banknaplo", gyakorisag: "ev", cim: "Banknapló",
    leiras: "Évente egyszer, január–december, a kivonatokkal lefűzve.", hatarido: "év végén", forras: `Kimutatások: Naplo (bank); ${MK}; ${PV}`, nyomtatas: "szamlaNaplo",
  },
  csoportnaplo: {
    fajta: "csoportnaplo", gyakorisag: "ev", cim: "Csoportnapló",
    leiras: "Az év lezárása után, tételenként.", hatarido: "az év lezárása után", forras: `Kimutatások: Csoportnaplo; ${SU}; ${MK}; ${AD}, 10. iratgyűjtő`, nyomtatas: "csoportNaploNyomtat",
  },
  szamadas: {
    fajta: "szamadas", gyakorisag: "ev", cim: "Számadás",
    leiras: "Presbiteri határozattal, egyházmegyei felülvizsgálatra.", hatarido: "az egyházmegye által kitűzött időben", forras: `Adatok: Szamadas; ${TT}; ${PV}`, nyomtatas: "szamadasNyomtat",
  },
  leltar: {
    fajta: "leltar", gyakorisag: "ev", cim: "Vagyonleltár-jelentés",
    leiras: "Évente, leltárívvel és jegyzőkönyvvel.", hatarido: "az egyházmegye által kitűzött időben", forras: `${TT}; ${PV}`, nyomtatas: null,
  },
  leltarjkv: {
    fajta: "leltarjkv", gyakorisag: "ev", cim: "Leltározási jegyzőkönyv",
    leiras: "Az év végi leltározásról, a bizottság aláírásával (Leltár, Nyomtatás fül).", hatarido: "év végén", forras: `${AD}, 6/1.; ${PV}`, nyomtatas: null,
  },
  koltsegvetes: {
    fajta: "koltsegvetes", gyakorisag: "ev", cim: "Költségvetés",
    leiras: "Évente; év közbeni kiegészítés, ha szükséges.", hatarido: "az egyházmegye által kitűzött időben", forras: `Adatok: Koltsegvetes; ${TT}; ${AD}, 8. iratgyűjtő`, nyomtatas: "koltsegvetesNyomtat",
  },
  anyagraktar: {
    fajta: "anyagraktar", gyakorisag: "ev", cim: "Anyagraktárkönyv",
    leiras: "Évente, a nyugtatömbök lapjaival együtt.", hatarido: "évente", forras: `${AD}, 6/7.; ${PV}`, nyomtatas: null,
  },
  bizottsag: {
    fajta: "bizottsag", gyakorisag: "ev", cim: "Pénzügyi bizottság jegyzőkönyve",
    leiras: "Legalább félévente.", hatarido: "félévente", forras: `${TT}; ${PV}`, nyomtatas: null,
  },
  reszszamadas: {
    fajta: "reszszamadas", gyakorisag: "szukseg", cim: "Résszámadás",
    leiras: "Év közbeni időszakra, a Számadás fülön választott dátumokkal.", hatarido: null, forras: "Kimutatások: Resz_szamadas", nyomtatas: "szamadasNyomtat",
  },
  egyezteto: {
    fajta: "egyezteto", gyakorisag: "szukseg", cim: "Extras de cont (egyeztető)",
    leiras: "Év végi kintlevőségnél (pl. bér): aláírva kérd vissza.", hatarido: null, forras: PV, nyomtatas: "extrasDeCont",
  },
  kasszalap: {
    fajta: "kasszalap", gyakorisag: "szukseg", cim: "Napi kasszalap",
    leiras: "Nem kötelező kinyomtatni.", hatarido: null, forras: `Adatok: Kasszakonyv; ${MK}`, nyomtatas: "kasszakonyvNap",
  },
};

export const rendSorok = (gyakorisag: Gyakorisag): RendSor[] => Object.values(NYOMTATASI_REND).filter((s) => s.gyakorisag === gyakorisag);

// ---------------------------------------------------------------------------------------------------------------------
// Mi vár nyomtatásra
// ---------------------------------------------------------------------------------------------------------------------

/** Egy megjegyzett nyomtatás. `allapot`: a kinyomtatott tartalom ujjlenyomata (null: nem változhat). */
export interface Jel {
  fajta: string;
  kulcs: string;
  allapot: string | null;
}

export interface Bemenet {
  szamlak: Pick<Szamla, "id" | "kod" | "tipus">[];
  tetelek: Tetel[];
  jelek: Jel[];
  /** A nyomtatási rend bevezetése óta felvitt tételek. */
  ujTetelek: ReadonlySet<string>;
  /** Mai nap (ÉÉÉÉ-HH-NN). */
  ma: string;
  /** A bevezetés napja: a korábban lezárult, régi tételekből álló időszakok nem kérnek nyomtatást. */
  bevezetve: string;
}

export interface Teendo {
  fajta: Fajta;
  ev: number;
  /** Havi tételnél 1–12. */
  honap: number | null;
  szamlaId: string | null;
  /** Kísérőívnél a kiadások napja. */
  nap: string | null;
  /** Csoportnaplónál a költségvetési tétel. */
  tetelKod: string | null;
  /** Már ki volt nyomtatva, de azóta változott. */
  modosult: boolean;
  /** Tételek száma és összege (kísérőívnél a még nyomtatandó kiadások). */
  db: number;
  osszeg: number;
  /** Ezeket kell megjegyezni nyomtatás (vagy elrejtés) után. */
  jelek: Jel[];
}

/** Rövid ujjlenyomat (FNV-1a) egy szövegről. */
export function fnv(szoveg: string): string {
  let h = 0x811c9dc5;
  for (const c of szoveg) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return h.toString(16);
}

/** A nyomtatványon látszó mezők ujjlenyomata: ha változik, újra kell nyomtatni. */
export function ujjlenyomat(tetelek: Tetel[]): string {
  const sorok = tetelek
    .map((t) => [t.id, t.datum, t.irany, t.osszeg, t.tetelKod, t.iratszam, t.iratTipus, t.nev, t.megjegyzes, t.magyarazat].map((x) => x ?? "").join("|"))
    .sort();
  return `${tetelek.length}:${fnv(sorok.join("\n"))}`;
}

const osszead = (t: Tetel[]) => Math.round(t.reduce((o, x) => o + x.osszeg, 0) * 100) / 100;
const azonosito = (fajta: string, kulcs: string) => `${fajta}|${kulcs}`;
const jelTerkep = (jelek: Jel[]) => new Map(jelek.map((j) => [azonosito(j.fajta, j.kulcs), j]));

/** Várakozik-e: nincs jele, vagy a kinyomtatott tartalom azóta változott. */
function varakozik(jel: Jel | undefined, allapot: string | null): boolean {
  return !jel || (jel.allapot !== null && allapot !== null && jel.allapot !== allapot);
}

/** Egy nap kísérőívének jelei: a nap minden kiadása rajta van a lapon, ezért mindet megjegyezzük. */
export const kiseroivJelek = (tetelek: Tetel[], szamlaId: string, nap: string): Jel[] =>
  tetelek
    .filter((t) => t.irany === "KIADAS" && t.tetelKod !== null && t.szamlaId === szamlaId && t.datum === nap)
    .map((t) => ({ fajta: "kiseroiv", kulcs: t.id, allapot: ujjlenyomat([t]) }));

/** Kísérőívek: számlánként és naponként, legrégebbi elöl. Átvezetéshez nem kell (a kísérőíven sem szerepel). */
export function kiseroivTeendok(b: Bemenet): Teendo[] {
  const jelek = jelTerkep(b.jelek);
  const napok = new Map<string, Tetel[]>();
  for (const t of b.tetelek) {
    if (t.irany !== "KIADAS" || t.tetelKod === null) continue;
    const kulcs = `${t.datum}|${t.szamlaId}`;
    napok.set(kulcs, [...(napok.get(kulcs) ?? []), t]);
  }
  const ki: Teendo[] = [];
  for (const [kulcs, sorok] of [...napok].sort(([a], [c]) => a.localeCompare(c))) {
    const [nap, szamlaId] = kulcs.split("|");
    const varok = sorok.filter((t) => {
      const jel = jelek.get(azonosito("kiseroiv", t.id));
      // a bevezetés előtti, sosem nyomtatott tétel nem kér nyomtatást
      return (jel || b.ujTetelek.has(t.id)) && varakozik(jel, ujjlenyomat([t]));
    });
    if (varok.length === 0) continue;
    ki.push({
      fajta: "kiseroiv", ev: Number(nap.slice(0, 4)), honap: null, szamlaId, nap, tetelKod: null,
      modosult: varok.some((t) => jelek.has(azonosito("kiseroiv", t.id))),
      db: varok.length, osszeg: osszead(varok),
      jelek: kiseroivJelek(sorok, szamlaId, nap),
    });
  }
  return ki;
}

/** Egy időszak egy nyomtatványa, ha nyomtatásra vár. */
function idoszakTeendo(
  b: Bemenet, jelek: Map<string, Jel>, veg: string,
  o: { fajta: Fajta; kulcs: string; tetelek: Tetel[]; valtozhat: boolean; ev: number; honap: number | null; szamlaId: string | null; tetelKod: string | null },
): Teendo | null {
  if (b.ma <= veg || o.tetelek.length === 0) return null; // még nem zárult le
  const jel = jelek.get(azonosito(o.fajta, o.kulcs));
  if (!jel && veg < b.bevezetve && !o.tetelek.some((t) => b.ujTetelek.has(t.id))) return null;
  const allapot = o.valtozhat ? ujjlenyomat(o.tetelek) : null;
  if (!varakozik(jel, allapot)) return null;
  return {
    fajta: o.fajta, ev: o.ev, honap: o.honap, szamlaId: o.szamlaId, nap: null, tetelKod: o.tetelKod,
    modosult: !!jel, db: o.tetelek.length, osszeg: osszead(o.tetelek),
    jelek: [{ fajta: o.fajta, kulcs: o.kulcs, allapot }],
  };
}

/** A lezárult hónapok és évek még ki nem nyomtatott lapjai, időrendben. */
export function idoszakTeendok(b: Bemenet): Teendo[] {
  const jelek = jelTerkep(b.jelek);
  const ki: Teendo[] = [];
  const hozzaad = (veg: string, o: Parameters<typeof idoszakTeendo>[3]) => {
    const t = idoszakTeendo(b, jelek, veg, o);
    if (t) ki.push(t);
  };
  const honapok = [...new Set(b.tetelek.map((t) => t.datum.slice(0, 7)))].sort();
  for (const ym of honapok) {
    const havi = b.tetelek.filter((t) => t.datum.startsWith(ym));
    const veg = `${ym}-31`;
    const alap = { ev: Number(ym.slice(0, 4)), honap: Number(ym.slice(5, 7)), tetelKod: null };
    for (const s of b.szamlak) {
      const sajat = havi.filter((t) => t.szamlaId === s.id);
      const fajta = s.tipus === "KASSZA" ? "kasszakonyv" : "bankkivonat";
      // a bank kivonata nem az alkalmazásból való: a tételek módosítása nem avítja el
      hozzaad(veg, { ...alap, fajta, kulcs: `${ym}|${s.id}`, tetelek: sajat, valtozhat: fajta === "kasszakonyv", szamlaId: s.id });
    }
    hozzaad(veg, { ...alap, fajta: "fokonyv", kulcs: ym, tetelek: havi, valtozhat: true, szamlaId: null });
  }
  const evek = [...new Set(b.tetelek.map((t) => Number(t.datum.slice(0, 4))))].sort();
  for (const ev of evek) {
    const evi = b.tetelek.filter((t) => t.datum.startsWith(`${ev}-`));
    const veg = `${ev}-12-31`;
    const alap = { ev, honap: null };
    for (const s of b.szamlak.filter((x) => x.tipus === "BANK")) {
      hozzaad(veg, { ...alap, fajta: "banknaplo", kulcs: `${ev}|${s.id}`, tetelek: evi.filter((t) => t.szamlaId === s.id), valtozhat: true, szamlaId: s.id, tetelKod: null });
    }
    for (const kod of [...new Set(evi.map((t) => t.tetelKod).filter((k): k is string => !!k))].sort()) {
      hozzaad(veg, { ...alap, fajta: "csoportnaplo", kulcs: `${ev}|${kod}`, tetelek: evi.filter((t) => t.tetelKod === kod), valtozhat: true, szamlaId: null, tetelKod: kod });
    }
    // ezeket a saját oldalukon nyomtatják, itt csak emlékeztetünk
    for (const fajta of ["szamadas", "leltar"] as const) {
      hozzaad(veg, { ...alap, fajta, kulcs: String(ev), tetelek: evi, valtozhat: false, szamlaId: null, tetelKod: null });
    }
  }
  return ki;
}

export interface Idoszak {
  ev: number;
  honap: number | null;
  teendok: Teendo[];
}

/** A teendők lezárt hónaponként, illetve évenként (az év a decembere után), legrégebbi elöl. */
export function idoszakonkent(teendok: Teendo[]): Idoszak[] {
  const m = new Map<string, Idoszak>();
  for (const t of teendok) {
    const kulcs = `${t.ev}-${String(t.honap ?? 13).padStart(2, "0")}`;
    const i = m.get(kulcs) ?? { ev: t.ev, honap: t.honap, teendok: [] };
    i.teendok.push(t);
    m.set(kulcs, i);
  }
  return [...m].sort(([a], [c]) => a.localeCompare(c)).map(([, i]) => i);
}

/** Az évzárási listához: egy év összes lapja fajtánként – minden jel (`mind`) és ami még hiányzik (`hianyzik`). */
export function evNyomtatasai(
  b: Pick<Bemenet, "szamlak" | "tetelek" | "jelek">,
  ev: number,
): Partial<Record<Fajta, { mind: Jel[]; hianyzik: Jel[] }>> {
  const tetelek = b.tetelek.filter((t) => t.datum.startsWith(`${ev}-`));
  // itt minden hónap számít, a bevezetés előtti és a még le nem zárt is
  const alap = { szamlak: b.szamlak, tetelek, ujTetelek: new Set(tetelek.map((t) => t.id)), ma: "9999-12-31", bevezetve: "0000-00-00" };
  const osszes = (jelek: Jel[]) => [...kiseroivTeendok({ ...alap, jelek }), ...idoszakTeendok({ ...alap, jelek })];
  const ki: Partial<Record<Fajta, { mind: Jel[]; hianyzik: Jel[] }>> = {};
  for (const t of osszes([])) (ki[t.fajta] ??= { mind: [], hianyzik: [] }).mind.push(...t.jelek);
  const jelek = jelTerkep(b.jelek);
  for (const t of osszes(b.jelek)) {
    // kísérőívnél a nap minden jele jön vissza: csak a ténylegesen hiányzók számítanak
    ki[t.fajta]!.hianyzik.push(...t.jelek.filter((j) => varakozik(jelek.get(azonosito(j.fajta, j.kulcs)), j.allapot)));
  }
  // a leltár és az anyagraktár nyomtatványai nem a könyvelési tételektől függnek; a leltározáshoz a leltárív is kell
  for (const [fajta, lapok] of [["leltarjkv", ["leltariv", "leltarjkv"]], ["anyagraktar", ["anyagraktar"]]] as const) {
    const mind = lapok.map((l) => ({ fajta: l, kulcs: String(ev), allapot: null }));
    ki[fajta] = { mind, hianyzik: mind.filter((j) => !jelek.has(azonosito(j.fajta, j.kulcs))) };
  }
  return ki;
}
