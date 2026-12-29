/**
 * ÉVZÁRÁSI TEENDŐLISTA – mit kell elvégezni az év lezárásához és az új év megnyitásához.
 *
 * Csak olyan tétel kerülhet ide, amely a forrásokban benne van (a tétel `forras` mezője mondja meg, hol).
 * A kézi pipát a TeendoTeljesites tárolja (gyülekezet + év), így a telefon és a számítógép ugyanazt mutatja.
 * A nyomtatási tételek (`nyomtatas`) állapotát a felület számolja a nyomtatási naplóból (nyomtatasiRend.ts).
 */

const TT = "Törvénytár, 2006. évi 1. jogszabály";
const AD = "Egyházi adminisztráció az EREK-ben (ügykörjegyzék)";
const SU = "Súgó a könyvelési segédlethez";
const UT = "Útmutató az EREK számadásához";
const PV = "Pénzügyi vizsgálat iratjegyzéke";

export type NyomtatasFajta = "kiseroiv" | "kasszakonyv" | "bankkivonat" | "fokonyv" | "banknaplo" | "csoportnaplo" | "leltarjkv" | "anyagraktar";

export const EVZARAS_CSOPORTOK = [
  { id: "elokeszites", cim: "Novemberben" },
  { id: "evvege", cim: "December 31-ig" },
  { id: "zaras", cim: "A könyvelés zárása" },
  { id: "nyomtatas", cim: "Nyomtatás és lefűzés" },
  { id: "szamadas", cim: "Számadás, felterjesztés (az egyházmegye határidejéig)" },
  { id: "jelentes", cim: "Jelentések, közgyűlés" },
  { id: "tavasz", cim: "Március 31-ig" },
] as const;

export type EvzarasCsoport = (typeof EVZARAS_CSOPORTOK)[number]["id"];

/** Amit az adatbázisból maga a program meg tud állapítani az `ev` lezárásáról. */
export interface EvzarasAdatok {
  /** Lezárult-e már az év (elmúlt december 31.). */
  lezarult: boolean;
  vanBank: boolean;
  vanDeviza: boolean;
  atertekelve: boolean;
  /** Átmeneti bevétel − átmeneti kiadás lejben; null: nem volt átmeneti tétel. */
  atmenetiElteres: number | null;
  /** Azok a számlák, amelyek következő évi nyitóegyenlege eltér a zárástól. */
  nyitoElteres: string[];
  koltsegvetesKesz: boolean;
  koltsegvetesHatarozat: boolean;
  szamadasHatarozat: boolean;
  szamadasEsperesiSzam: boolean;
  jarulekMegallapitva: boolean;
}

interface Def {
  id: string;
  csoport: EvzarasCsoport;
  cim: (ev: number) => string;
  forras: string;
  /** Határidő: [évek a lezárt évhez képest, hónap, nap]. */
  hatarido?: [number, number, number];
  link?: (ev: number) => string;
  nyomtatas?: NyomtatasFajta;
  /** Ha az általános (törvényi) teendőlistán is szerepel, ott is ugyanez a pipa. */
  kozosId?: string;
  /** Csak akkor kérjük, ha ez igaz. */
  kell?: (a: EvzarasAdatok) => boolean;
  /** A program látja, hogy kész. */
  kesz?: (a: EvzarasAdatok) => boolean;
  reszlet?: (a: EvzarasAdatok) => string | null;
}

const konyveles = (ful: string, evEltolas = 0) => (ev: number) => `/konyveles?ful=${ful}&ev=${ev + evEltolas}`;

export const EVZARAS_KATALOGUS: Def[] = [
  {
    id: "koltsegvetes", csoport: "elokeszites", cim: (ev) => `A ${ev + 1}. évi költségvetés elkészítése`,
    forras: `${AD}, 8. iratgyűjtő; ${TT} 56. § m)`, hatarido: [0, 11, 30], link: konyveles("koltsegvetes", 1), kesz: (a) => a.koltsegvetesKesz,
  },
  {
    id: "koltsegvetes-hatarozat", csoport: "elokeszites", cim: () => "A presbitérium elfogadta a költségvetést (határozatszám beírva)",
    forras: `${PV}; ${AD}, 8. iratgyűjtő`, hatarido: [0, 11, 30], link: konyveles("koltsegvetes", 1), kesz: (a) => a.koltsegvetesHatarozat,
  },
  {
    id: "jarulek", csoport: "elokeszites", cim: (ev) => `A ${ev + 1}. évi egyházfenntartói járulék megállapítása`,
    forras: `${TT} 56. § m)`, kesz: (a) => a.jarulekMegallapitva,
  },
  {
    id: "atertekeles", csoport: "evvege", cim: () => "Devizaszámla átértékelése a december 31-i árfolyammal",
    forras: `${SU} (valutás számlák)`, hatarido: [0, 12, 31], link: konyveles("konyv"), kell: (a) => a.vanDeviza, kesz: (a) => a.atertekelve,
  },
  {
    id: "leltarozas", csoport: "evvege", nyomtatas: "leltarjkv", cim: () => "Év végi leltározás: leltárív és jegyzőkönyv",
    forras: `${AD}, 6/1. iratgyűjtő; ${PV}, Leltár; ${TT} 56. § k)`, hatarido: [0, 12, 31], link: () => "/leltar?ful=nyomtatas",
  },
  {
    id: "iktato-zaras", csoport: "evvege", cim: () => "Iktatókönyv lezárása és aláírása",
    forras: `${AD}, VII. Iktatókönyv`, hatarido: [0, 12, 31], link: (ev) => `/iktato?ful=nyomtatas&ev=${ev}`,
  },
  {
    id: "bank-egyezik", csoport: "zaras", cim: () => "Minden banki tétel felkönyvelve, az év végi kivonat baniig egyezik",
    forras: `${UT}, pénztármaradvány`, link: konyveles("kivonat"), kell: (a) => a.vanBank,
  },
  {
    id: "atmeneti", csoport: "zaras", cim: () => "Átmeneti tételek: bevétel = kiadás, az eltérés a tartozások közé",
    forras: `${UT}, átmeneti tételek`, link: konyveles("szamadas"),
    kell: (a) => a.atmenetiElteres !== null,
    kesz: (a) => a.lezarult && a.atmenetiElteres === 0,
    reszlet: (a) => (a.atmenetiElteres ? `eltérés: ${a.atmenetiElteres.toLocaleString("hu-HU", { minimumFractionDigits: 2 })} lej` : null),
  },
  {
    id: "nyito", csoport: "zaras", cim: (ev) => `A ${ev + 1}. évi nyitóegyenleg egyezik a zárással`,
    forras: `${UT}, pénztármaradvány`, link: konyveles("konyv", 1),
    kesz: (a) => a.lezarult && a.nyitoElteres.length === 0,
    reszlet: (a) => (a.nyitoElteres.length ? `eltér: ${a.nyitoElteres.join(", ")}` : null),
  },
  { id: "p-kiseroiv", csoport: "nyomtatas", nyomtatas: "kiseroiv", cim: () => "Kiadási kísérőívek minden kifizetéshez", forras: `${SU}; ${PV}`, link: konyveles("nyomtatas") },
  { id: "p-kasszakonyv", csoport: "nyomtatas", nyomtatas: "kasszakonyv", cim: () => "Havi kasszakönyvek", forras: `${SU}; ${PV}`, link: konyveles("nyomtatas") },
  { id: "p-bankkivonat", csoport: "nyomtatas", nyomtatas: "bankkivonat", cim: () => "Havi banki kivonatok a banki iratgyűjtőben", forras: SU, link: konyveles("nyomtatas") },
  { id: "p-fokonyv", csoport: "nyomtatas", nyomtatas: "fokonyv", cim: () => "Főkönyv minden hónapja, lefűzve", forras: `${SU}; ${AD}, XI. Főkönyv`, link: konyveles("nyomtatas") },
  { id: "p-banknaplo", csoport: "nyomtatas", nyomtatas: "banknaplo", cim: () => "Banknapló január–december, a kivonatokkal", forras: `Mit kell kinyomtatni?; ${PV}`, link: konyveles("nyomtatas") },
  { id: "p-csoportnaplo", csoport: "nyomtatas", nyomtatas: "csoportnaplo", cim: () => "Csoportnaplók tételenként", forras: `${SU}; ${AD}, 10. iratgyűjtő`, link: konyveles("nyomtatas") },
  {
    id: "anyagraktar", csoport: "nyomtatas", nyomtatas: "anyagraktar", cim: () => "Anyagraktárkönyv lapjai (nyugtatömbök is)",
    forras: `${AD}, 6/7. Anyagraktári ügyek; ${PV}`, link: () => "/raktar?ful=nyomtatas",
  },
  { id: "penzugyi-dosszie", csoport: "nyomtatas", cim: () => "Pénztári és banki iratgyűjtő lezárása, irattárba", forras: `${AD}, 9. Pénzügyi igazoló iratok` },
  { id: "levelezes", csoport: "nyomtatas", cim: () => "Levelezési dosszié: iktatószám szerint, iratjegyzékkel lezárva", forras: `${AD}, B/1. Levelezés` },
  {
    id: "munkanaplo", csoport: "nyomtatas", cim: () => "Munkanapló lezárása és összesítése",
    forras: `${AD}, VI. Lelkipásztori munkanapló`, link: (ev) => `/munkanaplo?ful=statisztika&ev=${ev}`,
  },
  {
    id: "szamadas-hatarozat", csoport: "szamadas", cim: () => "A presbitérium elfogadta a számadást (határozatszám beírva)",
    forras: `${PV}; ${AD}, 8. iratgyűjtő`, link: konyveles("szamadas"), kesz: (a) => a.szamadasHatarozat,
  },
  { id: "tartozasok", csoport: "szamadas", cim: () => "A határozatban benne vannak a tartozások (vagy hogy nincs)", forras: `${UT}, tartozások` },
  {
    id: "szamadas-felterjesztve", csoport: "szamadas", cim: () => "Számadás és költségvetés két példányban az egyházmegyére",
    forras: `${AD}, 8. iratgyűjtő; ${TT} 56. § m)`, link: konyveles("szamadas"), kesz: (a) => a.szamadasEsperesiSzam,
  },
  {
    id: "leltarjelentes", csoport: "szamadas", cim: () => "Vagyonleltár-jelentés felterjesztése",
    forras: `${TT} 56. § m); ${PV}`, link: () => "/leltar?ful=nyomtatas",
  },
  { id: "kintlevoseg", csoport: "szamadas", cim: () => "Év végi kintlevőségek visszaigazoltatása (Extras de cont)", forras: PV, link: konyveles("nyomtatas") },
  {
    id: "bizottsag", csoport: "szamadas", cim: () => "Pénzügyi bizottság II. félévi jegyzőkönyve",
    forras: `${TT} 56. § m); ${PV}`, kozosId: "penzforgalom-szambavetele:2",
  },
  {
    id: "lelkeszi-jelentes", csoport: "jelentes", cim: () => "Lelkészi évi jelentés a presbitérium és a közgyűlés elé",
    forras: `${TT} 18. § b)`, link: (ev) => `/munkanaplo?ful=jelentes&ev=${ev}`, kozosId: "lelkeszi-evi-jelentes",
  },
  {
    id: "jelentesek", csoport: "jelentes", cim: () => "Lélekszám- és egyéb jelentések aláírt másolata a dossziéban",
    forras: `${AD}, B/3. Jelentések`, link: () => "/lelekszam-jelentes",
  },
  { id: "kozgyules", csoport: "jelentes", cim: () => "A számadás adatai a közgyűlés jegyzőkönyvében", forras: PV },
  { id: "aranykonyv", csoport: "jelentes", cim: () => "Aranykönyv és Historia Domus: az év adományozói, eseményei", forras: `${AD}, VIII–IX.` },
  { id: "szabadsag", csoport: "tavasz", cim: () => "Alkalmazottak: a ki nem vett szabadság eddig kérhető", forras: PV, hatarido: [1, 3, 31] },
];

export interface EvzarasTetel {
  id: string;
  csoport: EvzarasCsoport;
  cim: string;
  forras: string;
  hatarido: string | null;
  link: string | null;
  /** A felület a nyomtatási naplóból állapítja meg, hogy kész-e. */
  nyomtatas: NyomtatasFajta | null;
  /** Kézzel kipipálva. */
  pipalva: boolean;
  /** A program látja, hogy kész. */
  latja: boolean;
  reszlet: string | null;
}

/** A pipa tárolási kulcsa (TeendoTeljesites.teendoId). */
export const evzarasKulcs = (d: Pick<Def, "id" | "kozosId">) => d.kozosId ?? `evzaras:${d.id}`;

export function evzarasLista(ev: number, adatok: EvzarasAdatok, pipak: ReadonlySet<string>): EvzarasTetel[] {
  return EVZARAS_KATALOGUS.filter((d) => d.kell?.(adatok) ?? true).map((d) => ({
    id: d.id,
    csoport: d.csoport,
    cim: d.cim(ev),
    forras: d.forras,
    hatarido: d.hatarido ? `${ev + d.hatarido[0]}-${String(d.hatarido[1]).padStart(2, "0")}-${String(d.hatarido[2]).padStart(2, "0")}` : null,
    link: d.link?.(ev) ?? null,
    nyomtatas: d.nyomtatas ?? null,
    pipalva: pipak.has(evzarasKulcs(d)),
    latja: d.kesz?.(adatok) ?? false,
    reszlet: d.reszlet?.(adatok) ?? null,
  }));
}
