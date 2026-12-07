import { prisma } from "../lib/prisma.js";

/**
 * TÖRVÉNYBEN ELŐÍRT TEENDŐK
 * =========================
 * A Romániai Református Egyház törvénytára (a Zsinat 2025-ig módosított szövege) alapján. A katalógus
 * maga kódban van (nem szerkeszthető a felületen), mert ezek nem tetszőleges emlékeztetők, hanem
 * konkrét Kánon-hivatkozású kötelezettségek. Az ismétlődő teendők minden évre maguktól előállnak;
 * adatbázisban (TeendoTeljesites) csak azt tároljuk, hogy egy gyülekezet egy adott év adott
 * alkalmát teljesítette-e.
 *
 * Ahol a Kánon csak a gyakoriságot írja elő ("évente", "negyedévenként"), ott a határidő az időszak
 * utolsó napja. Ahol az időpontot más szabja meg (pl. az egyházmegye), ott nincs naptári határidő.
 */

export interface TeendoLepes {
  cim: string;
  honap: number;
  nap: number;
}

/** A teendő egy éven belüli alkalma a határidejével. */
export interface Alkalom {
  kulcs: string;
  nev: string;
  honap: number;
  nap: number;
}

export interface TeendoDefinition {
  id: string;
  cim: string;
  rovidLeiras: string;
  kanonHivatkozas: string;
  reszletes: string;
  gyakorisag: string;
  /** Ettől az évtől kérjük számon. */
  elsoEv: number;
  /** Ennyi évente ismétlődik (az elsoEv-től számolva); alapból minden évben. */
  evKoz?: number;
  /** Üres = az évben egyszer, naptári határidő nélkül. */
  alkalmak: Alkalom[];
  /** Ennyi nappal a határidő előtt kezdjük "hamarosan esedékes"-ként mutatni. */
  leadNapok: number;
  /** A teendő egymást követő lépései a határidejükkel (időrendben) - lejárat után ebből látszik, mi következik. */
  lepesek?: TeendoLepes[];
  link?: string;
}

const evente = (honap: number, nap: number): Alkalom[] => [{ kulcs: "ev", nev: "", honap, nap }];

const NEGYEDEVENTE: Alkalom[] = [
  { kulcs: "1", nev: "I. negyedév", honap: 3, nap: 31 },
  { kulcs: "2", nev: "II. negyedév", honap: 6, nap: 30 },
  { kulcs: "3", nev: "III. negyedév", honap: 9, nap: 30 },
  { kulcs: "4", nev: "IV. negyedév", honap: 12, nap: 31 },
];

const FELEVENTE: Alkalom[] = [
  { kulcs: "1", nev: "I. félév", honap: 6, nap: 30 },
  { kulcs: "2", nev: "II. félév", honap: 12, nap: 31 },
];

/** A járulék a tárgyhónapot követő hónap 25. napjáig fizetendő: januárban a decemberi. */
const HAVONTA: Alkalom[] = [
  "decemberi", "januári", "februári", "márciusi", "áprilisi", "májusi",
  "júniusi", "júliusi", "augusztusi", "szeptemberi", "októberi", "novemberi",
].map((ho, i) => ({ kulcs: String(i + 1), nev: `${/^[aáeéiíoóöőuúüű]/.test(ho) ? "az" : "a"} ${ho}`, honap: i + 1, nap: 25 }));

export const TEENDO_KATALOGUS: TeendoDefinition[] = [
  {
    id: "valasztoi-nevjegyzek",
    cim: "Választói névjegyzék elkészítése",
    rovidLeiras:
      "A presbitériumnak minden évben választói névjegyzéket kell összeállítania, közszemlére tennie, majd az esperesi hivatalhoz felterjesztenie.",
    kanonHivatkozas: "A Romániai Református Egyház törvénytára, 37-39. §.",
    reszletes: [
      "Jogosultak köre (12. §. a) pont): választói jog illeti meg minden konfirmált és 18. életévét betöltött egyháztagot, aki részt vesz az egyházi köztehervi­selésben - azaz az előző évi december 31-ig esedékes egyházfenntartói járulékát a névjegyzék összeállításáig befizette.",
      "1. Összeállítás: a presbitérium állítja össze, a lelkészi hivatal két egyező példányban készíti el, legkésőbb május 15-ig. Mindkét példányt a lelkész és a gondnok (vagy főgondnok) írja alá.",
      "2. Közszemle: május 15-23. között a lelkészi/egyházi hivatalban közszemlére kell tenni. Eddig az időpontig lehet ellene fellebbezést (felszólamlást) benyújtani.",
      "3. Fellebbezés elbírálása: a presbitérium (vagy az erre kiküldött 5 tagú bizottsága) legkésőbb június 3-ig határoz a beérkezett fellebbezésekről.",
      "4. Felterjesztés: mindkét eredeti példányt legkésőbb június 5-ig fel kell terjeszteni az esperesi hivatalhoz.",
      "5. Esperesi fellebbezés: az espereshez legkésőbb június 20-ig lehet fellebbezést benyújtani.",
      "6. Esperesi jóváhagyás: az esperes legkésőbb június 30-ig végérvényesen határoz, és ezzel a dátummal hitelesíti mindkét példányt. Az egyiket az esperesi hivatal irattárában őrzi, a másikat visszaküldi a gyülekezetnek.",
      "Érvényesség: a hitelesített névjegyzék a hitelesítést követő július 1-től a következő év június 30-ig érvényes és jogerős.",
      "A rendszer a Háztartások/Személyek adatai alapján automatikusan összeállítja a jogosultak listáját - ezt a Választók névjegyzéke oldalon lehet ellenőrizni, szükség esetén kiegészíteni, és nyomtatható formában (aláírási sorokkal, esperesi záradékkal) letölteni.",
    ].join("\n\n"),
    gyakorisag: "évente",
    elsoEv: 2026,
    alkalmak: evente(5, 15),
    leadNapok: 45,
    lepesek: [
      { cim: "Választói névjegyzék összeállítása", honap: 5, nap: 15 },
      { cim: "A névjegyzék közszemléjének vége (fellebbezési határidő)", honap: 5, nap: 23 },
      { cim: "A fellebbezések elbírálása a presbitériumban", honap: 6, nap: 3 },
      { cim: "A névjegyzék felterjesztése az esperesi hivatalhoz", honap: 6, nap: 5 },
      { cim: "Fellebbezési határidő az espereshez", honap: 6, nap: 20 },
      { cim: "Esperesi jóváhagyás és hitelesítés", honap: 6, nap: 30 },
    ],
    link: "/valasztoi-nevjegyzek",
  },
  {
    id: "presbiteri-gyules",
    cim: "Presbiteri gyűlés",
    rovidLeiras: "A presbitérium legalább negyedévenként ülésezik.",
    kanonHivatkozas: "2006. évi 1. jogszabály, 49–54. §.",
    reszletes: [
      "A meghívót a hellyel, időponttal és napirenddel legalább 3 nappal a gyűlés előtt kell elküldeni (51. §).",
      "Határozatképes, ha a választott presbiterek fele jelen van; ha másodszori meghívásra sem, a jelenlevők határoznak (52. §).",
      "A gyűlésről jegyzőkönyv készül, amelyet az elnökség, a jegyző és két megnevezett presbiter hitelesít (54. §).",
      "A gyűlések megtartásáért a lelkipásztor, a főgondnok és a gondnok személyesen felelős (49. §).",
    ].join("\n\n"),
    gyakorisag: "negyedévente",
    elsoEv: 2027,
    alkalmak: NEGYEDEVENTE,
    leadNapok: 21,
  },
  {
    id: "misszioi-presbiteri-gyulesek",
    cim: "Két missziói, diakóniai és nevelési presbiteri gyűlés",
    rovidLeiras: "Évente legalább két presbiteri gyűlés főleg missziói, diakóniai és vallásos nevelési kérdésekkel foglalkozik.",
    kanonHivatkozas: "2006. évi 1. jogszabály, 49. §. és 18. §. e) pont.",
    reszletes: [
      "Ezeken vagy külön gyűléseken a presbiterképzésnek, továbbképzésnek is helyet kell kapnia (49. §).",
      "A presbiterképzést a lelkipásztor szervezi, és gondoskodik arról, hogy a presbiterek részt vegyenek az egyházmegyei, körzeti és egyházkerületi konferenciákon (18. §. e).",
      "Akkor jelölje teljesítettnek, amikor mindkét gyűlés megvolt.",
    ].join("\n\n"),
    gyakorisag: "évente",
    elsoEv: 2027,
    alkalmak: evente(12, 31),
    leadNapok: 60,
  },
  {
    id: "penzforgalom-szambavetele",
    cim: "Pénzforgalom számbavétele (pénzügyi bizottság)",
    rovidLeiras: "A pénzügyi bizottság az elnökséggel legalább félévenként számba veszi a pénzforgalmat.",
    kanonHivatkozas: "2006. évi 1. jogszabály, 56. §. m) pont.",
    reszletes: [
      "A számbavételt jegyzőkönyvezni kell, és az eredményről a bizottság beszámol a presbitériumnak.",
    ].join("\n\n"),
    gyakorisag: "félévente",
    elsoEv: 2027,
    alkalmak: FELEVENTE,
    leadNapok: 21,
  },
  {
    id: "nyugdijjarulek",
    cim: "Nyugdíjjárulék befizetése",
    rovidLeiras: "A munkaadó egyházközség havonta kiszámolja és átutalja a Nyugdíjintézetnek.",
    kanonHivatkozas: "A Romániai Református Egyház Nyugdíjintézetének alapszabálya, 24. §.; 2006. évi 1. jogszabály, 56. §. m) pont.",
    reszletes: [
      "Határidő: a tárgyhónapot követő hónap 25. napja.",
      "Az alkalmazottak egyéni társadalombiztosítási járulékaival együtt kell átutalni. A presbitérium gondoskodik a központi járulékok időben való kifizetéséről is.",
    ].join("\n\n"),
    gyakorisag: "havonta",
    elsoEv: 2027,
    alkalmak: HAVONTA,
    leadNapok: 7,
  },
  {
    id: "egyhazkozsegi-kozgyules",
    cim: "Rendes egyházközségi közgyűlés",
    rovidLeiras: "Évente legalább egyszer rendes közgyűlést kell tartani (a választói közgyűléseken kívül).",
    kanonHivatkozas: "2006. évi 1. jogszabály, 61–63. §.",
    reszletes: [
      "Megvitatja az egyházközség életéről, a presbitérium és a gyülekezeti, missziói szervezetek munkájáról, a diakóniáról és a katekézisről szóló jelentéseket (62. §).",
      "Megvitatja a presbitérium ingatlanra, kölcsönre és egyházi teherviselésre (járulék) vonatkozó határozatait (62. §).",
      "Összehívása a közgyűlést megelőző két vasárnapon szószéki hirdetéssel történik; a megjelentek számától függetlenül határozatképes (63. §).",
    ].join("\n\n"),
    gyakorisag: "évente",
    elsoEv: 2027,
    alkalmak: evente(12, 31),
    leadNapok: 60,
  },
  {
    id: "csaladlatogatas",
    cim: "Évi családlátogatás",
    rovidLeiras: "A lelkipásztor évente meglátogatja az egyházközség családjait.",
    kanonHivatkozas: "2006. évi 1. jogszabály, 18. §. b) pont és 28. §. f) pont.",
    reszletes: [
      "Ha a gyülekezet nagysága miatt nem tudja mindet, legalább 200 családot látogat meg a presbiterek bevonásával.",
      "A gyülekezet betegeit felkeresi, kérésükre az úrvacsorát házuknál kiszolgáltatja.",
      "A presbiterek a rájuk bízott egyháztagokat rendszeresen látogatják, és erről jelentést tesznek a lelkipásztornak (28. §. f).",
    ].join("\n\n"),
    gyakorisag: "évente",
    elsoEv: 2027,
    alkalmak: evente(12, 31),
    leadNapok: 90,
    link: "/haztartasok",
  },
  {
    id: "koltsegvetes-vagyonleltar",
    cim: "Éves költségvetés, számadás és vagyonleltári jelentés",
    rovidLeiras:
      "A presbitérium évente elkészíti a költségvetést és a számadást, és az egyházmegye által megszabott időpontban felterjeszti egyházmegyei felülvizsgálatra, a vagyonleltári jelentéssel együtt.",
    kanonHivatkozas: "A Romániai Református Egyház törvénytára, a presbitérium hatásköréről szóló szakasz, m) pont.",
    reszletes: [
      "A presbitérium az egyházközség költségvetését évenként elkészíti, és jóváhagyás után végrehajtja.",
      "Pénzügyi bizottságot szervez, amely az egyházközség pénzforgalmát legalább félévenként számba veszi, jegyzőkönyvezi, és az eredményről a presbitériumnak beszámol.",
      "Az egyházmegye rendelkezései szerint kitűzött időben fel kell terjeszteni egyházmegyei felülvizsgálatra a költségvetést, a számadást, valamint az évenkénti vagyonleltári jelentést.",
      "Mivel a pontos határidőt az egyházmegye szabja meg (nem egységes a Kánonban), ezt a helyi egyházmegyei gyakorlat szerint kell tisztázni - ez a teendő ezért naptári határidő nélkül szerepel.",
      "Az egyházfenntartói járulék és az egyházi közterhek megállapítása is a presbitérium feladata (56. §. m); a teherviselésre vonatkozó határozatot a közgyűlés is megvitatja (62. §. c).",
    ].join("\n\n"),
    gyakorisag: "évente",
    elsoEv: 2026,
    alkalmak: [],
    leadNapok: 0,
  },
  {
    id: "lelkeszi-evi-jelentes",
    cim: "Lelkészi évi jelentés",
    rovidLeiras:
      "A lelkipásztor évente jelentést készít a gyülekezet életéről és állapotáról, amelyet a presbitériummal és a közgyűléssel megtárgyal.",
    kanonHivatkozas: "A Romániai Református Egyház törvénytára, a lelkipásztor kötelességeiről szóló szakasz.",
    reszletes: [
      "A lelkipásztor a gyülekezet életéről és állapotáról rendszeresen beszámol a presbitériumnak, és évi jelentést készít.",
      "Az évi jelentést a presbitériummal és a közgyűléssel is meg kell tárgyalni - ez jellemzően az év végi/év eleji közgyűlésen történik.",
      "A Kánon nem rögzít egységes naptári határidőt erre, ezért ez a teendő naptári határidő nélkül szerepel.",
    ].join("\n\n"),
    gyakorisag: "évente",
    elsoEv: 2026,
    alkalmak: [],
    leadNapok: 0,
  },
  {
    id: "nyilvantartasok",
    cim: "Anyakönyvek és egyházi nyilvántartások vezetése",
    rovidLeiras: "Jegyzőkönyvek, anyakönyvek, családkönyvek, szolgálati napló, aranykönyv, Historia Domus és a leltár.",
    kanonHivatkozas: "2006. évi 1. jogszabály, 18. §. d) pont és 56. §. k), p) pont.",
    reszletes: [
      "A lelkipásztor gondoskodik a jegyzőkönyvek, aranykönyvek, Historia Domus, szolgálati napló, egyházi anyakönyvek, családkönyvek és egyéb nyilvántartások előírás szerinti vezetéséről, és az igényelt jelentéseket időben elkészíti (18. §. d).",
      "A presbitérium pontos leltárt vezet az ingó és ingatlan javakról (56. §. k), és biztosítja a levéltár és irattár rendjét (56. §. p).",
    ].join("\n\n"),
    gyakorisag: "folyamatosan",
    elsoEv: 2027,
    alkalmak: [],
    leadNapok: 0,
  },
  {
    id: "presbitervalasztas",
    cim: "Presbiterválasztás",
    rovidLeiras: "Háromévente választást kell tartani; a presbiterek fele ekkor lép ki.",
    kanonHivatkozas: "2006. évi 1. jogszabály, 40–47. §.",
    reszletes: [
      "A presbiterek szolgálati ideje 6 év, felük 3 évente kilép; a főgondnokot, gondnokot és pótpresbitereket 3 évre választják (42. §).",
      "A presbitérium kitűzi a választás helyét és idejét, azt két vasárnapon kihirdeti, és választási bizottságot nevez ki (41. §).",
      "A választás titkos, szavazólapokkal, az érvényes választói névjegyzék alapján, jegyzőkönyv mellett (45–47. §).",
      "Fellebbezni a választás napját követő 15 napon belül lehet; a lelkész-elnök a presbitérium észrevételeivel 8 napon belül juttatja az espereshez (47. §).",
      "A jogerőre emelkedést követő vasárnap a névsort kihirdetik, a megválasztottak esküt tesznek (46. §).",
      "A főgondnokot és a gondnokot a presbitérium titkos szavazással választja (40. §).",
    ].join("\n\n"),
    gyakorisag: "háromévente",
    elsoEv: 2026,
    evKoz: 3,
    alkalmak: [],
    leadNapok: 0,
  },
];

export interface Teljesites {
  teendoId: string;
  ev: number;
  teljesitve: Date;
}

export interface TeendoStatus
  extends Pick<TeendoDefinition, "cim" | "rovidLeiras" | "kanonHivatkozas" | "reszletes" | "gyakorisag" | "link"> {
  /** Az alkalom azonosítója - a teljesítés ezzel és az évvel tárolódik. */
  id: string;
  teendoId: string;
  ev: number;
  hataridoDatum: string | null;
  allapot: "lejart" | "hamarosan" | "folyamatos" | "tavoli" | "teljesitve";
  teljesitveDatuma: string | null;
  /** Lejárt teendőnél a soron következő lépés vagy alkalom. */
  kovetkezo: { cim: string; datum: string } | null;
  /** A teendő korábbi, nem teljesített alkalmai (a harang alatt). */
  elmaradt: { id: string; ev: number; nev: string }[];
}

/** "ÉÉÉÉ-HH-NN" formátumú dátum a naptári év/hónap/nap alapján - szándékosan nem
 * `Date.toISOString()`-tal, mert az UTC-re konvertálna, és UTC-nél keletebbi időzónában
 * (pl. Románia) egy nappal korábbi dátumot adna vissza. */
function ymd(year: number, month1based: number, day: number): string {
  return `${year}-${String(month1based).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** A határidő napja még időben van: csak a következő naptól számít lejártnak. */
const hataridoVege = (ev: number, honap: number, nap: number) => new Date(ev, honap - 1, nap, 23, 59, 59);

const esedekes = (t: TeendoDefinition, ev: number) => ev >= t.elsoEv && (ev - t.elsoEv) % (t.evKoz ?? 1) === 0;

export function kovetkezoLepes(lepesek: TeendoLepes[], most: Date): { cim: string; datum: string } {
  const ev = most.getFullYear();
  const idei = lepesek.find((l) => hataridoVege(ev, l.honap, l.nap) >= most);
  const lepes = idei ?? lepesek[0];
  return { cim: lepes.cim, datum: ymd(idei ? ev : ev + 1, lepes.honap, lepes.nap) };
}

/** Egy teendő adott évi alkalmai az állapotukkal. */
function alkalmai(t: TeendoDefinition, ev: number, teljesitesek: Teljesites[], most: Date): (TeendoStatus & { nev: string })[] {
  if (!esedekes(t, ev)) return [];
  return (t.alkalmak.length ? t.alkalmak : [null]).map((a) => {
    const id = t.alkalmak.length > 1 ? `${t.id}:${a!.kulcs}` : t.id;
    const teljesites = teljesitesek.find((c) => c.teendoId === id && c.ev === ev);
    let allapot: TeendoStatus["allapot"] = "folyamatos";
    if (teljesites) allapot = "teljesitve";
    else if (a) {
      const napok = (hataridoVege(ev, a.honap, a.nap).getTime() - most.getTime()) / (24 * 60 * 60 * 1000);
      allapot = napok < 0 ? "lejart" : napok <= t.leadNapok ? "hamarosan" : "tavoli";
    }
    return {
      id,
      teendoId: t.id,
      ev,
      nev: a?.nev ?? "",
      cim: a?.nev ? `${t.cim} – ${a.nev}` : t.cim,
      rovidLeiras: t.rovidLeiras,
      kanonHivatkozas: t.kanonHivatkozas,
      reszletes: t.reszletes,
      gyakorisag: t.gyakorisag,
      link: t.link,
      hataridoDatum: a ? ymd(ev, a.honap, a.nap) : null,
      allapot,
      teljesitveDatuma: teljesites ? teljesites.teljesitve.toISOString() : null,
      kovetkezo: null,
      elmaradt: [],
    };
  });
}

function kovetkezoja(t: TeendoDefinition, teljesitesek: Teljesites[], most: Date): TeendoStatus["kovetkezo"] {
  if (t.lepesek) return kovetkezoLepes(t.lepesek, most);
  const ev = most.getFullYear();
  const a = [ev, ev + 1].flatMap((e) => alkalmai(t, e, teljesitesek, most)).find((x) => x.allapot === "hamarosan" || x.allapot === "tavoli");
  return a ? { cim: a.cim, datum: a.hataridoDatum! } : null;
}

const nevNelkul = ({ nev: _, ...s }: TeendoStatus & { nev: string }): TeendoStatus => s;

/** Egy év teljes teendőlistája határidő szerint; a határidő nélküliek a végén. */
export function evTeendoi(ev: number, teljesitesek: Teljesites[], most: Date, katalogus = TEENDO_KATALOGUS): TeendoStatus[] {
  return katalogus
    .flatMap((t) => alkalmai(t, ev, teljesitesek, most).map((a) => ({ ...nevNelkul(a), kovetkezo: a.allapot === "lejart" && t.lepesek ? kovetkezoLepes(t.lepesek, most) : null })))
    .sort((a, b) => (a.hataridoDatum ?? "9999").localeCompare(b.hataridoDatum ?? "9999"));
}

/**
 * A harang alatt: teendőnként egy bejegyzés. Ha van hamarosan esedékes alkalom, az látszik (a korábbi
 * elmaradtakkal együtt), különben a legutóbb lejárt, a soron következővel.
 */
export function surgosTeendok(teljesitesek: Teljesites[], most: Date, katalogus = TEENDO_KATALOGUS): TeendoStatus[] {
  const ev = most.getFullYear();
  return katalogus.flatMap((t) => {
    const mind = [ev - 1, ev, ev + 1].flatMap((e) => alkalmai(t, e, teljesitesek, most));
    const lejart = mind.filter((a) => a.allapot === "lejart");
    const kozelgo = mind.find((a) => a.allapot === "hamarosan");
    const fo = kozelgo ?? lejart.at(-1);
    if (!fo) return [];
    return [
      {
        ...nevNelkul(fo),
        kovetkezo: kozelgo ? null : kovetkezoja(t, teljesitesek, most),
        elmaradt: lejart.filter((a) => a !== fo).map((a) => ({ id: a.id, ev: a.ev, nev: a.nev ? `${a.nev} (${a.ev})` : `${a.ev}. évi` })),
      },
    ];
  });
}

/** Létezik-e ilyen alkalom az adott évben (a teljesítés bejelölése előtt ellenőrizzük). */
export function vanAlkalom(id: string, ev: number): boolean {
  return evTeendoi(ev, [], new Date()).some((t) => t.id === id);
}

const teljesitesei = (gyulekezetId: string, evek: number[]) =>
  prisma.teendoTeljesites.findMany({ where: { gyulekezetId, ev: { in: evek } } });

export async function getEvTeendoi(gyulekezetId: string, ev: number): Promise<TeendoStatus[]> {
  return evTeendoi(ev, await teljesitesei(gyulekezetId, [ev]), new Date());
}

export async function getSurgosTeendok(gyulekezetId: string): Promise<TeendoStatus[]> {
  const most = new Date();
  const ev = most.getFullYear();
  return surgosTeendok(await teljesitesei(gyulekezetId, [ev - 1, ev, ev + 1]), most);
}
