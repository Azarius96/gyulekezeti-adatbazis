/**
 * A hivatalos igazolások szövege: minden fajtának saját szövege van magyarul, románul és angolul.
 *
 * Elvek: csak rögzített tényt állítunk (ami hiányzik, annak a helyén pontsor marad, hogy kézzel ki lehessen tölteni),
 * és minden adat egyszer szerepel. A dátum és a hely zárójelben áll ("(Szék, 1985. április 14.)"), így nem kell
 * ragozni a helységneveket és a dátumokat.
 *
 * Jogi alap (átiratkozás, kiiratkozás, kitérés, visszavétel): a Romániai Református Egyház 2006. évi 1. jogszabályának
 * 8. §-a (a tagság megszűnése: kitérés, lemondás, kizárás; írásos nyilatkozat) és 9. §-a (átköltözés), valamint a
 * 489/2006. számú törvény 2. § (1), 3. § (2) és 31. § (2) bekezdése. A tagság fogalma: az Egyház Alkotmánya (Statútum)
 * 3. §-a; a tagok jogai: a 2006. évi 1. jogszabály 12. §-a.
 */

export type Tipus =
  | "kereszteles"
  | "konfirmacio"
  | "hazassag"
  | "egyhaztagsag"
  | "temetes"
  | "atiratkozas"
  | "visszairatkozas"
  | "kiiratkozas"
  | "kiteres"
  | "megszunes"
  | "allampolgarsag"
  | "ajanlolevel";
export type Nyelv = "hu" | "ro" | "en";

/** A kérelmező saját nevében tett nyilatkozatok (nem a lelkész igazol bennük). */
export const NYILATKOZAT_TIPUSOK: Tipus[] = ["kiiratkozas", "kiteres", "visszairatkozas"];

/** Más felekezetre utaló megnevezés (ilyenkor nem átiratkozás, hanem kitérés történik). */
export const masFelekezet = (nev: string) => /ortodo|orthodo|katol|catolic|görög|greco|baptist|pünkösd|penticost|unit[áa]r|evang|luther|advent|jehov|iehov|nazar|muzulm|hit gyülekezet/i.test(nev);

export interface Szulo {
  nev: string;
  vallas: string;
  foglalkozas: string;
}

export interface Rokon {
  nev: string;
  kapcsolat: "hazastars" | "gyermek";
  no: boolean;
}

export interface IgazolasAdat {
  nev: string;
  no: boolean;
  szulHely: string;
  szulDatum: string;
  cim: string;
  /** A gyülekezet hivatalos neve az adott nyelven. */
  gyulekezet: string;
  apa: Szulo;
  anya: Szulo;
  hazastars: string;
  anyakonyviSzam: string;
  keresztDatum: string;
  keresztHely: string;
  keresztLelkesz: string;
  keresztszulok: string;
  konfDatum: string;
  konfHely: string;
  hazassagDatum: string;
  hazassagHely: string;
  halalDatum: string;
  temetesDatum: string;
  temeto: string;
  cel: string;
  indoklas: string;
  /** Meddig (melyik év december 31-ig) rendezte az egyházfenntartói járulékot; null = nem állítjuk. */
  rendezveEvig: number | null;
  /** Az átiratkozóval együtt átiratkozó családtagok. */
  egyutt: Rokon[];
  /** A fogadó gyülekezet, kitérésnél a másik egyház. */
  fogado: string;
}

const PONTOK = "……………";

const HONAPOK: Record<Nyelv, string[]> = {
  hu: ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"],
  ro: ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

export function fmtDatum(iso: string | null | undefined, nyelv: Nyelv): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const honap = HONAPOK[nyelv][m - 1];
  if (nyelv === "hu") return `${y}. ${honap} ${d}.`;
  if (nyelv === "ro") return `${d} ${honap} ${y}`;
  return `${d} ${honap} ${y}`;
}

/** "a" vagy "az" a következő szó elé. */
const az = (szo: string) => (/^[aáeéiíoóöőuúüű]/i.test(szo.trim()) ? "az" : "a");

/** A gyülekezet teljes magyar neve: ha csak a helységnév van megadva, "…i Református Egyházközség" lesz belőle. */
export function teljesGyulekezetNev(nev: string): string {
  const n = nev.trim();
  if (/egyházközség|gyülekezet/i.test(n)) return n;
  const melleknev = n.replace(/falva$/, "falvi").replace(/háza$/, "házi");
  return `${melleknev.endsWith("i") ? melleknev : `${melleknev}i`} Református Egyházközség`;
}

/** Elhalálozáskor betöltött életév. */
function eletkorHalalkor(szul: string, halal: string): number | null {
  if (!szul || !halal) return null;
  const [sy, sm, sd] = szul.slice(0, 10).split("-").map(Number);
  const [hy, hm, hd] = halal.slice(0, 10).split("-").map(Number);
  return hy - sy - (hm < sm || (hm === sm && hd < sd) ? 1 : 0);
}

/** "(Szék, 1985. április 14.)" - a hiányzó rész helyén pontsor. */
function helyIdo(nyelv: Nyelv, hely: string, datum: string): string {
  return `(${hely || PONTOK}, ${fmtDatum(datum, nyelv) || PONTOK})`;
}

/** Mellékes adatnál a hiányzó helyet nem jelöljük pontsorral: "(1990. február 1.)". */
function ismert(nyelv: Nyelv, hely: string, datum: string): string {
  return `(${felsorol(nyelv, hely, datum)})`;
}
/** Ugyanaz zárójel nélkül (kettőspont után). */
function felsorol(nyelv: Nyelv, hely: string, datum: string): string {
  return [hely, fmtDatum(datum, nyelv)].filter(Boolean).join(", ");
}

function szuloNev(nyelv: Nyelv, s: Szulo): string {
  if (!s.nev) return "";
  const vallas = { hu: "vallása", ro: "religia", en: "religion" }[nyelv];
  const reszek = [s.vallas && `${vallas}: ${s.vallas}`, s.foglalkozas].filter(Boolean).join(", ");
  return reszek ? `${s.nev} (${reszek})` : s.nev;
}

function szulok(nyelv: Nyelv, a: IgazolasAdat): string {
  const es = { hu: " és ", ro: " și ", en: " and " }[nyelv];
  return [szuloNev(nyelv, a.apa), szuloNev(nyelv, a.anya)].filter(Boolean).join(es) || PONTOK;
}

/** Születési adatok a név után zárójelben, kérésre a lakcímmel. */
function szemelyi(nyelv: Nyelv, a: IgazolasAdat, lakcimmel: boolean): string {
  const szul = { hu: "szül.:", ro: a.no ? "născută:" : "născut:", en: "born:" }[nyelv];
  const lak = { hu: "lakcím:", ro: "domiciliul:", en: "address:" }[nyelv];
  const hely = [a.szulHely, fmtDatum(a.szulDatum, nyelv) || PONTOK].filter(Boolean).join(", ");
  return `(${szul} ${hely}${lakcimmel && a.cim ? `; ${lak} ${a.cim}` : ""})`;
}

/** A kiállítás oka, az irat megnevezésével. */
function zaroMondat(nyelv: Nyelv, a: IgazolasAdat, irat: string): string {
  if (nyelv === "hu") return `Jelen ${irat} az érintett kérésére${a.cel ? `, ${a.cel} céljából` : ""} állítottuk ki.`;
  if (nyelv === "ro") return `${irat} s-a eliberat la cererea ${a.no ? "susnumitei" : "susnumitului"}${a.cel ? `, pentru a-i servi la ${a.cel}` : ""}.`;
  return `This ${irat} is issued at the request of the person concerned${a.cel ? `, for the purpose of ${a.cel}` : ""}.`;
}

/** A 489/2006. törvény 31. § (2) bekezdése: a távozó nem támaszthat igényt az egyház vagyonára. */
const VAGYON: Record<Nyelv, string> = {
  hu: "A 489/2006. számú törvény 31. §-ának (2) bekezdése értelmében az egyházat elhagyó személy az egyház vagyonára nem támaszthat igényt.",
  ro: "Potrivit art. 31 alin. (2) din Legea nr. 489/2006, persoanele care părăsesc un cult recunoscut nu pot emite pretenții asupra patrimoniului cultului respectiv.",
  en: "Under Article 31(2) of Romanian Law no. 489/2006, persons who leave a recognised denomination may make no claim on its property.",
};

/** Temetésnél nem az elhunyt, hanem a hozzátartozói kérik az igazolást. */
function hozzatartozoZaro(nyelv: Nyelv, a: IgazolasAdat): string {
  const cel = a.cel;
  if (nyelv === "hu") return `Jelen igazolást a hozzátartozók kérésére${cel ? `, ${cel} céljából` : ""} állítottuk ki.`;
  if (nyelv === "ro") return `Prezenta adeverință s-a eliberat la cererea familiei${cel ? `, pentru a-i servi la ${cel}` : ""}.`;
  return `This certificate is issued at the request of the family${cel ? `, for the purpose of ${cel}` : ""}.`;
}

function alapjan(konyv: string, szam: string): string {
  return `${konyv}${szam ? ` ${szam}. számú bejegyzése` : ""} alapján`;
}

type Keszito = (a: IgazolasAdat) => string[];

const HU: Record<Tipus, Keszito> = {
  kereszteles: (a) => [
    `${alapjan("Keresztelési anyakönyvünk", a.anyakonyviSzam)} tisztelettel igazolom, hogy ${a.nev}, ${szulok("hu", a)} ${a.no ? "leánya" : "fia"} ${szemelyi("hu", a, false)}, az Atya, a Fiú és a Szentlélek nevében a keresztség sákramentumában részesült ${helyIdo("hu", a.keresztHely, a.keresztDatum)}${a.keresztLelkesz ? `, ${a.keresztLelkesz} lelkipásztor szolgálatával` : ""}.`,
    ...(a.keresztszulok ? [`Keresztszülei: ${a.keresztszulok.replace(/\.$/, "")}.`] : []),
    zaroMondat("hu", a, "keresztelési igazolást"),
    "„Valaki hiszen és megkeresztelkedik, idvezül.” (Márk 16,16) Isten tartsa meg őt a keresztség szövetségében!",
  ],
  konfirmacio: (a) => [
    `${alapjan("Konfirmáltak anyakönyvünk", a.anyakonyviSzam)} tisztelettel igazolom, hogy ${a.nev}, ${szulok("hu", a)} ${a.no ? "leánya" : "fia"} ${szemelyi("hu", a, false)}, a református egyház hite szerint vallást és fogadalmat tett (konfirmált) ${helyIdo("hu", a.konfHely, a.konfDatum)}, és ezzel az úrvacsorával élő gyülekezet tagja lett.`,
    ...(a.keresztDatum ? [`Megkeresztelték ${ismert("hu", a.keresztHely, a.keresztDatum)}.`] : []),
    zaroMondat("hu", a, "konfirmációi igazolást"),
    "„Légy hív mind halálig, és néked adom az életnek koronáját.” (Jelenések 2,10)",
  ],
  hazassag: (a) => [
    `${alapjan("Házassági anyakönyvünk", a.anyakonyviSzam)} tisztelettel igazolom, hogy ${a.nev} ${szemelyi("hu", a, false)} és ${a.hazastars || PONTOK} Isten és a gyülekezet színe előtt házassági esküt tettek, házasságukat pedig a református egyház rendje szerint megáldottuk ${helyIdo("hu", a.hazassagHely, a.hazassagDatum)}.`,
    zaroMondat("hu", a, "házasságkötési igazolást"),
    "„Amit azért az Isten egybeszerkesztett, ember el ne válassza.” (Máté 19,6) Isten áldása kísérje házaséletüket!",
  ],
  egyhaztagsag: (a) => [
    `Tisztelettel igazolom, hogy ${a.nev} ${szemelyi("hu", a, true)} az Egyház Alkotmányának 3. §-a értelmében ${az(a.gyulekezet)} ${a.gyulekezet} nyilvántartott tagja.`,
    ...(a.rendezveEvig ? [`Egyházfenntartói járulékát ${a.rendezveEvig}. december 31-ig rendezte.`] : []),
    zaroMondat("hu", a, "egyháztagsági igazolást"),
    "Isten áldása kísérje életét!",
  ],
  temetes: (a) => {
    const kor = eletkorHalalkor(a.szulDatum, a.halalDatum);
    return [
      `${alapjan("Halotti anyakönyvünk", a.anyakonyviSzam)} tisztelettel igazolom, hogy ${a.nev} ${szemelyi("hu", a, false)}${a.hazastars ? `, házastársa: ${a.hazastars},` : ""} elhunyt${kor !== null ? ` életének ${kor + 1}. évében` : ""} (${fmtDatum(a.halalDatum, "hu") || PONTOK}). Temetése a református egyház szertartása szerint történt ${helyIdo("hu", a.temeto, a.temetesDatum)}.`,
      hozzatartozoZaro("hu", a),
      "Nyugodjék békességben, emléke legyen áldott!",
    ];
  },
  atiratkozas: (a) => {
    const egyutt = a.egyutt.map((r) => `${r.kapcsolat === "hazastars" ? (r.no ? "felesége" : "férje") : r.no ? "leánya" : "fia"}: ${r.nev}`).join(", ");
    return [
      `Tisztelettel igazolom, hogy ${a.nev} ${szemelyi("hu", a, true)}${egyutt ? `, vele együtt ${egyutt},` : ""} ${az(a.gyulekezet)} ${a.gyulekezet} nyilvántartott ${egyutt ? "tagjai voltak" : "tagja volt"}.${a.rendezveEvig ? ` Egyházfenntartói kötelezettség${egyutt ? "üknek" : "ének"} ${a.rendezveEvig}. december 31-ig eleget tett${egyutt ? "ek" : ""}.` : ""}`,
      ...(a.keresztDatum || a.konfDatum
        ? [[a.keresztDatum && `Keresztelése: ${felsorol("hu", a.keresztHely, a.keresztDatum)}`, a.konfDatum && `Konfirmációja: ${felsorol("hu", a.konfHely, a.konfDatum)}`].filter(Boolean).join(" ")]
        : []),
      "Az átiratkozás a Romániai Református Egyház 2006. évi 1. jogszabályának 9. §-a alapján történik: a véglegesen átköltözött egyháztag hathetes helybenlakás után az új lakóhelye szerint illetékes egyházközség tagja, és az egyházi közterheket ott az odaköltözést követő évtől viseli.",
      `Testvéri szeretettel kérem, szíveskedjenek ${egyutt ? "őket" : "őt"} gyülekezeti közösségükbe befogadni, nyilvántartásukba felvenni és lelkipásztori gondozásukban részesíteni.`,
      `Jelen átiratkozó irat ${a.fogado ? `${az(a.fogado)} ${a.fogado} közösségébe` : "az új gyülekezetbe"} való átiratkozást szolgálja.`,
      `Isten áldása kísérje ${egyutt ? "életüket" : "életét"} és a befogadó gyülekezetet!`,
    ];
  },
  visszairatkozas: (a) => [
    `Korábban ${az(a.gyulekezet)} ${a.gyulekezet} tagja voltam, tagságom azonban megszűnt.${a.indoklas ? ` ${a.indoklas.replace(/\.$/, "")}.` : ""}`,
    ...(a.keresztDatum || a.konfDatum
      ? [[a.keresztDatum && `Keresztelésem: ${felsorol("hu", a.keresztHely, a.keresztDatum)}`, a.konfDatum && `Konfirmációm: ${felsorol("hu", a.konfHely, a.konfDatum)}`].filter(Boolean).join(" ")]
      : []),
    "Döntésemet átgondoltam, és tisztelettel kérem a gyülekezet tagjai közé való visszavételemet.",
    "Tudomásul veszem, hogy a 2006. évi 1. jogszabály 8. §-a értelmében a visszatérés írásos nyilatkozat alapján, illetve a presbitérium vizsgálatát követő határozata szerint történik.",
    "Vállalom, hogy a presbitérium előtt hitvallásomat és fogadalmamat megerősítem, a református egyház rendje szerint élek, részt veszek a gyülekezet életében, és az egyházfenntartói járulékot befizetem.",
  ],
  kiiratkozas: (a) => [
    `Bejelentem, hogy egyháztagságomról lemondok, és tisztelettel kérem ${az(a.gyulekezet)} ${a.gyulekezet} nyilvántartásából való törlésemet.${a.indoklas ? ` Kiiratkozásom oka: ${a.indoklas.replace(/\.$/, "")}.` : ""}`,
    "Tudomásul veszem, hogy a 2006. évi 1. jogszabály 8. §-a értelmében egyháztagságom ezzel az írásos nyilatkozattal megszűnik, és vele együtt megszűnnek a 12. § szerinti tagsági jogaim: a választói és választhatósági jog, az egyházi szolgálatok tagként való igénylése és az egyházi hatóságok védelmének igénybevétele.",
    VAGYON.hu,
    "Ezt a nyilatkozatot saját akaratomból, kényszer nélkül teszem.",
  ],
  kiteres: (a) => [
    `Bejelentem, hogy a Romániai Református Egyházból kitérek, és a következő egyház közösségéhez csatlakozom: ${a.fogado || PONTOK}. Kérem ${az(a.gyulekezet)} ${a.gyulekezet} nyilvántartásából való törlésemet.${a.indoklas ? ` Döntésem oka: ${a.indoklas.replace(/\.$/, "")}.` : ""}`,
    "Döntésemet a 489/2006. számú törvény 2. §-ának (1) bekezdésében biztosított vallásszabadságom alapján, a 2006. évi 1. jogszabály 8. §-ának megfelelően írásban teszem.",
    "Tudomásul veszem, hogy ezzel református egyháztagságom és az ahhoz kötött valamennyi jogom (választói és választhatósági jog, egyházi szolgálatok tagként való igénylése) megszűnik.",
    VAGYON.hu,
    "Ezt a nyilatkozatot saját akaratomból, kényszer nélkül teszem.",
  ],
  megszunes: (a) => [
    `Tisztelettel igazolom, hogy ${a.nev} ${szemelyi("hu", a, true)} ${az(a.gyulekezet)} ${a.gyulekezet} nyilvántartott tagja volt.${a.keresztDatum ? ` Megkeresztelték ${ismert("hu", a.keresztHely, a.keresztDatum)}.` : ""}`,
    `Egyháztagsága a 2006. évi 1. jogszabály 8. §-a értelmében megszűnt${a.fogado ? `; a következő egyház közösségéhez csatlakozott: ${a.fogado}` : ""}.`,
    ...(a.rendezveEvig ? [`Egyházfenntartói kötelezettségének ${a.rendezveEvig}. december 31-ig eleget tett, gyülekezetünk felé tartozása nincs.`] : []),
    `Tagsága megszűnésével a tagsághoz kötött jogai is megszűntek. ${VAGYON.hu}`,
    zaroMondat("hu", a, "megszűnési igazolást"),
  ],
  allampolgarsag: (a) => [
    `Anyakönyveink alapján tisztelettel igazolom, hogy ${a.nev}, ${szulok("hu", a)} ${a.no ? "leánya" : "fia"} ${szemelyi("hu", a, false)}, a keresztség sákramentumában részesült ${helyIdo("hu", a.keresztHely, a.keresztDatum)}; keresztelési anyakönyvi száma: ${a.anyakonyviSzam || PONTOK}.`,
    `Jelen igazolást az érintett kérésére, ${a.cel || "a magyar állampolgársággal kapcsolatos ügyintézés"} céljából állítottuk ki.`,
  ],
  ajanlolevel: (a) => [
    `Alulírott, ${az(a.gyulekezet)} ${a.gyulekezet} lelkipásztora, szeretettel és tisztelettel ajánlom gyülekezetünk tagját: ${a.nev} ${szemelyi("hu", a, false)}.`,
    ...(a.keresztDatum || a.konfDatum
      ? [[a.keresztDatum && `Megkeresztelték ${ismert("hu", a.keresztHely, a.keresztDatum)}.`, a.konfDatum && `Konfirmációi fogadalmat tett ${ismert("hu", a.konfHely, a.konfDatum)}.`].filter(Boolean).join(" ")]
      : []),
    `Hitéletét és magatartását ismerve bizalommal ajánlom${a.cel ? ` (${a.cel})` : ""}. Kérem, fogadják szeretettel és nyújtsanak számára segítséget.`,
    "Isten áldását kívánom életére és szolgálatára!",
  ],
};

const RO: Record<Tipus, Keszito> = {
  kereszteles: (a) => [
    `Prin prezenta se adeverește că ${a.nev}, ${a.no ? "fiica" : "fiul"} lui ${szulok("ro", a)} ${szemelyi("ro", a, false)}, a primit taina Sfântului Botez în numele Tatălui, al Fiului și al Sfântului Duh ${helyIdo("ro", a.keresztHely, a.keresztDatum)}${a.keresztLelkesz ? `, oficiant: preot ${a.keresztLelkesz}` : ""}. Botezul este înregistrat în Registrul Botezaților al parohiei noastre${a.anyakonyviSzam ? ` sub nr. ${a.anyakonyviSzam}` : ""}.`,
    ...(a.keresztszulok ? [`Nași de botez: ${a.keresztszulok.replace(/\.$/, "")}.`] : []),
    zaroMondat("ro", a, "Prezenta adeverință de botez"),
    "„Cine va crede și se va boteza va fi mântuit.” (Marcu 16,16) Dumnezeu să îl păstreze în legământul botezului!",
  ],
  konfirmacio: (a) => [
    `Prin prezenta se adeverește că ${a.nev}, ${a.no ? "fiica" : "fiul"} lui ${szulok("ro", a)} ${szemelyi("ro", a, false)}, a depus mărturisirea de credință și făgăduința de confirmare după învățătura Bisericii Reformate ${helyIdo("ro", a.konfHely, a.konfDatum)}, devenind ${a.no ? "membră" : "membru"} cu drept de împărtășire al parohiei. Confirmarea este înregistrată în Registrul Confirmaților${a.anyakonyviSzam ? ` sub nr. ${a.anyakonyviSzam}` : ""}.`,
    ...(a.keresztDatum ? [`Botezul: ${felsorol("ro", a.keresztHely, a.keresztDatum)}.`] : []),
    zaroMondat("ro", a, "Prezenta adeverință de confirmare"),
    "„Fii credincios până la moarte și îți voi da cununa vieții.” (Apocalipsa 2,10)",
  ],
  hazassag: (a) => [
    `Prin prezenta se adeverește că ${a.nev} ${szemelyi("ro", a, false)} și ${a.hazastars || PONTOK} au depus jurământul de căsătorie înaintea lui Dumnezeu și a comunității, iar căsătoria lor a fost binecuvântată după rânduiala Bisericii Reformate ${helyIdo("ro", a.hazassagHely, a.hazassagDatum)}. Cununia religioasă este înregistrată în Registrul Căsătoriților al parohiei noastre${a.anyakonyviSzam ? ` sub nr. ${a.anyakonyviSzam}` : ""}.`,
    zaroMondat("ro", a, "Prezenta adeverință de căsătorie"),
    "„Ce a unit Dumnezeu, omul să nu despartă.” (Matei 19,6) Binecuvântarea lui Dumnezeu să le însoțească viața de familie!",
  ],
  egyhaztagsag: (a) => [
    `Prin prezenta se adeverește că ${a.nev} ${szemelyi("ro", a, true)} este ${a.no ? "membră înregistrată" : "membru înregistrat"} în ${a.gyulekezet}, în sensul art. 3 din Statutul Bisericii Reformate din România.`,
    ...(a.rendezveEvig ? [`Contribuția de întreținere a bisericii este achitată până la 31 decembrie ${a.rendezveEvig}.`] : []),
    zaroMondat("ro", a, "Prezenta adeverință de apartenență"),
    `Binecuvântarea lui Dumnezeu să ${a.no ? "o" : "îl"} însoțească!`,
  ],
  temetes: (a) => {
    const kor = eletkorHalalkor(a.szulDatum, a.halalDatum);
    return [
      `Prin prezenta se adeverește că ${a.nev} ${szemelyi("ro", a, false)}${a.hazastars ? `, ${a.no ? "soția" : "soțul"} lui ${a.hazastars},` : ""} ${a.no ? "decedată" : "decedat"} la data de ${fmtDatum(a.halalDatum, "ro") || PONTOK}${kor !== null ? `, în vârstă de ${kor} de ani` : ""}, a fost ${a.no ? "înmormântată" : "înmormântat"} după rânduiala Bisericii Reformate ${helyIdo("ro", a.temeto, a.temetesDatum)}. Înmormântarea este înregistrată în Registrul Decedaților${a.anyakonyviSzam ? ` sub nr. ${a.anyakonyviSzam}` : ""}.`,
      hozzatartozoZaro("ro", a),
      "Odihnească-se în pace, memoria să-i fie binecuvântată!",
    ];
  },
  atiratkozas: (a) => {
    const egyutt = a.egyutt.map((r) => `${r.kapcsolat === "hazastars" ? (r.no ? "soția" : "soțul") : r.no ? "fiica" : "fiul"}: ${r.nev}`).join(", ");
    return [
      `Prin prezenta se adeverește că ${a.nev} ${szemelyi("ro", a, true)}${egyutt ? `, împreună cu ${egyutt},` : ""} ${egyutt ? "au fost membri" : a.no ? "a fost membră" : "a fost membru"} în ${a.gyulekezet}.${a.rendezveEvig ? ` Obligațiile față de parohie au fost îndeplinite până la 31 decembrie ${a.rendezveEvig}.` : ""}`,
      ...(a.keresztDatum || a.konfDatum
        ? [[a.keresztDatum && `Botez: ${felsorol("ro", a.keresztHely, a.keresztDatum)}.`, a.konfDatum && `Confirmare: ${felsorol("ro", a.konfHely, a.konfDatum)}.`].filter(Boolean).join(" ")]
        : []),
      "Transferul se face în temeiul § 9 din Legea bisericească nr. 1/2006 a Bisericii Reformate din România: credinciosul mutat definitiv devine, după șase săptămâni de domiciliere, membru al parohiei competente după noul domiciliu și contribuie acolo la susținerea bisericii începând cu anul următor mutării.",
      `Vă rugăm frățește să binevoiți ${egyutt ? "a-i primi" : a.no ? "a o primi" : "a-l primi"} în comunitatea parohiei dumneavoastră, ${egyutt ? "a-i înscrie" : a.no ? "a o înscrie" : "a-l înscrie"} în evidențe și ${egyutt ? "a-i păstori" : a.no ? "a o păstori" : "a-l păstori"} cu grijă.`,
      `Prezentul act de transfer servește la înscrierea în noua parohie${a.fogado ? ` (${a.fogado})` : ""}.`,
      `Binecuvântarea lui Dumnezeu să ${egyutt ? "îi" : a.no ? "o" : "îl"} însoțească și să fie peste parohia primitoare!`,
    ];
  },
  visszairatkozas: (a) => [
    `Am fost ${a.no ? "membră" : "membru"} în ${a.gyulekezet}, însă această calitate a încetat.${a.indoklas ? ` ${a.indoklas.replace(/\.$/, "")}.` : ""}`,
    ...(a.keresztDatum || a.konfDatum
      ? [[a.keresztDatum && `Botezul meu: ${felsorol("ro", a.keresztHely, a.keresztDatum)}.`, a.konfDatum && `Confirmarea mea: ${felsorol("ro", a.konfHely, a.konfDatum)}.`].filter(Boolean).join(" ")]
      : []),
    "Am reflectat asupra deciziei mele și vă rog respectuos să dispuneți reprimirea mea în rândul membrilor parohiei.",
    "Am luat la cunoștință că, potrivit § 8 din Legea bisericească nr. 1/2006, revenirea se face pe baza unei declarații scrise, respectiv prin hotărârea consiliului presbiterial.",
    "Mă angajez să îmi reafirm mărturisirea de credință și făgăduința în fața consiliului presbiterial, să trăiesc potrivit rânduielilor Bisericii Reformate, să particip la viața comunității și să achit contribuția de întreținere.",
  ],
  kiiratkozas: (a) => [
    `Declar că renunț la calitatea de membru și vă rog respectuos să dispuneți radierea mea din evidența ${a.gyulekezet.replace(/^Parohia Reformată/, "Parohiei Reformate")}.${a.indoklas ? ` Motivul retragerii: ${a.indoklas.replace(/\.$/, "")}.` : ""}`,
    "Am luat la cunoștință că, potrivit § 8 din Legea bisericească nr. 1/2006, calitatea mea de membru încetează prin această declarație scrisă, împreună cu drepturile prevăzute la § 12: dreptul de a alege și de a fi ales, dreptul de a solicita servicii religioase în calitate de membru și dreptul la protecția autorităților bisericești.",
    VAGYON.ro,
    "Fac această declarație din proprie voință, fără nicio constrângere.",
  ],
  kiteres: (a) => [
    `Declar că părăsesc Biserica Reformată din România și trec în comunitatea următorului cult: ${a.fogado || PONTOK}. Vă rog să dispuneți radierea mea din evidența ${a.gyulekezet.replace(/^Parohia Reformată/, "Parohiei Reformate")}.${a.indoklas ? ` Motivul deciziei: ${a.indoklas.replace(/\.$/, "")}.` : ""}`,
    "Iau această hotărâre în temeiul libertății religioase garantate de art. 2 alin. (1) din Legea nr. 489/2006 și o exprim în scris, potrivit § 8 din Legea bisericească nr. 1/2006.",
    "Am luat la cunoștință că prin aceasta încetează calitatea mea de membru al Bisericii Reformate, împreună cu toate drepturile legate de aceasta (dreptul de a alege și de a fi ales, solicitarea de servicii religioase în calitate de membru).",
    VAGYON.ro,
    "Fac această declarație din proprie voință, fără nicio constrângere.",
  ],
  megszunes: (a) => [
    `Prin prezenta se adeverește că ${a.nev} ${szemelyi("ro", a, true)} a fost ${a.no ? "membră" : "membru"} în ${a.gyulekezet}.${a.keresztDatum ? ` Botez: ${felsorol("ro", a.keresztHely, a.keresztDatum)}.` : ""}`,
    `Calitatea de membru a încetat potrivit § 8 din Legea bisericească nr. 1/2006${a.fogado ? `; ${a.no ? "susnumita" : "susnumitul"} a trecut în comunitatea următorului cult: ${a.fogado}` : ""}.`,
    ...(a.rendezveEvig ? [`${a.no ? "Susnumita" : "Susnumitul"} și-a îndeplinit obligațiile față de parohie până la 31 decembrie ${a.rendezveEvig} și nu are datorii față de aceasta.`] : []),
    `Odată cu încetarea calității de membru, au încetat și drepturile legate de aceasta. ${VAGYON.ro}`,
    zaroMondat("ro", a, "Prezenta adeverință privind încetarea calității de membru"),
  ],
  allampolgarsag: (a) => [
    `Pe baza registrelor noastre se adeverește că ${a.nev}, ${a.no ? "fiica" : "fiul"} lui ${szulok("ro", a)} ${szemelyi("ro", a, false)}, a primit taina Sfântului Botez ${helyIdo("ro", a.keresztHely, a.keresztDatum)}; numărul din Registrul Botezaților: ${a.anyakonyviSzam || PONTOK}.`,
    `Prezenta adeverință s-a eliberat la cererea ${a.no ? "susnumitei" : "susnumitului"}, pentru a-i servi la ${a.cel || "demersurile privind cetățenia maghiară"}.`,
  ],
  ajanlolevel: (a) => [
    `Subsemnatul, preot paroh în ${a.gyulekezet}, recomand cu drag și cu respect pe ${a.no ? "membra" : "membrul"} parohiei noastre: ${a.nev} ${szemelyi("ro", a, false)}.`,
    ...(a.keresztDatum || a.konfDatum
      ? [[a.keresztDatum && `Botez: ${felsorol("ro", a.keresztHely, a.keresztDatum)}.`, a.konfDatum && `Confirmare: ${felsorol("ro", a.konfHely, a.konfDatum)}.`].filter(Boolean).join(" ")]
      : []),
    `Cunoscând viața de credință și conduita ${a.no ? "susnumitei" : "susnumitului"}, ${a.no ? "o" : "îl"} recomand cu încredere${a.cel ? ` (${a.cel})` : ""}. Vă rog să ${a.no ? "o" : "îl"} primiți cu dragoste și să ${a.no ? "o" : "îl"} sprijiniți.`,
    "Binecuvântarea lui Dumnezeu să-i însoțească viața și slujirea!",
  ],
};

const EN: Record<Tipus, Keszito> = {
  kereszteles: (a) => [
    `This is to certify that ${a.nev}, ${a.no ? "daughter" : "son"} of ${szulok("en", a)} ${szemelyi("en", a, false)}, received the sacrament of Holy Baptism in the name of the Father, the Son and the Holy Spirit ${helyIdo("en", a.keresztHely, a.keresztDatum)}${a.keresztLelkesz ? `, administered by the Reverend ${a.keresztLelkesz}` : ""}. The baptism is recorded in the Register of Baptisms of our congregation${a.anyakonyviSzam ? ` under entry no. ${a.anyakonyviSzam}` : ""}.`,
    ...(a.keresztszulok ? [`Godparents: ${a.keresztszulok.replace(/\.$/, "")}.`] : []),
    zaroMondat("en", a, "certificate of baptism"),
    "\"He that believeth and is baptized shall be saved.\" (Mark 16:16)",
  ],
  konfirmacio: (a) => [
    `This is to certify that ${a.nev}, ${a.no ? "daughter" : "son"} of ${szulok("en", a)} ${szemelyi("en", a, false)}, made a public profession of faith and the vow of confirmation according to the teaching of the Reformed Church ${helyIdo("en", a.konfHely, a.konfDatum)}, and was thereby received as a communicant member. The confirmation is recorded in the Register of Confirmations${a.anyakonyviSzam ? ` under entry no. ${a.anyakonyviSzam}` : ""}.`,
    ...(a.keresztDatum ? [`Baptism: ${felsorol("en", a.keresztHely, a.keresztDatum)}.`] : []),
    zaroMondat("en", a, "certificate of confirmation"),
    "\"Be thou faithful unto death, and I will give thee a crown of life.\" (Revelation 2:10)",
  ],
  hazassag: (a) => [
    `This is to certify that ${a.nev} ${szemelyi("en", a, false)} and ${a.hazastars || PONTOK} exchanged their marriage vows before God and the congregation, and their marriage was blessed according to the order of the Reformed Church ${helyIdo("en", a.hazassagHely, a.hazassagDatum)}. The marriage is recorded in the Register of Marriages of our congregation${a.anyakonyviSzam ? ` under entry no. ${a.anyakonyviSzam}` : ""}.`,
    zaroMondat("en", a, "certificate of marriage"),
    "\"What therefore God hath joined together, let not man put asunder.\" (Matthew 19:6)",
  ],
  egyhaztagsag: (a) => [
    `This is to certify that ${a.nev} ${szemelyi("en", a, true)} is a registered member of the ${a.gyulekezet} within the meaning of Article 3 of the Statute of the Reformed Church in Romania.`,
    ...(a.rendezveEvig ? [`Church membership dues are paid up to 31 December ${a.rendezveEvig}.`] : []),
    zaroMondat("en", a, "certificate of membership"),
    "May God's blessing be upon this life.",
  ],
  temetes: (a) => {
    const kor = eletkorHalalkor(a.szulDatum, a.halalDatum);
    return [
      `This is to certify that ${a.nev} ${szemelyi("en", a, false)}${a.hazastars ? `, spouse of ${a.hazastars}` : ""}, who died on ${fmtDatum(a.halalDatum, "en") || PONTOK}${kor !== null ? ` at the age of ${kor}` : ""}, was buried according to the rites of the Reformed Church ${helyIdo("en", a.temeto, a.temetesDatum)}. The funeral is recorded in the Register of Burials${a.anyakonyviSzam ? ` under entry no. ${a.anyakonyviSzam}` : ""}.`,
      hozzatartozoZaro("en", a),
      "May they rest in peace; their memory be blessed.",
    ];
  },
  atiratkozas: (a) => {
    const egyutt = a.egyutt.map((r) => `${r.kapcsolat === "hazastars" ? (r.no ? "wife" : "husband") : r.no ? "daughter" : "son"}: ${r.nev}`).join(", ");
    return [
      `This is to certify that ${a.nev} ${szemelyi("en", a, true)}${egyutt ? `, together with ${egyutt},` : ""} ${egyutt ? "were members" : "was a member"} of the ${a.gyulekezet}.${a.rendezveEvig ? ` All membership obligations were met up to 31 December ${a.rendezveEvig}.` : ""}`,
      ...(a.keresztDatum || a.konfDatum
        ? [[a.keresztDatum && `Baptism: ${felsorol("en", a.keresztHely, a.keresztDatum)}.`, a.konfDatum && `Confirmation: ${felsorol("en", a.konfHely, a.konfDatum)}.`].filter(Boolean).join(" ")]
        : []),
      "The transfer is made under section 9 of Act no. 1/2006 of the Reformed Church in Romania: a member who has moved permanently belongs, after six weeks of residence, to the congregation of the new domicile and contributes there from the following year.",
      `We kindly ask you to receive ${egyutt ? "them" : a.no ? "her" : "him"} into the fellowship of your congregation, to enter ${egyutt ? "them" : a.no ? "her" : "him"} in your records and to provide pastoral care.`,
      `This letter of transfer serves for registration with ${a.fogado || "the new congregation"}.`,
      `May God's blessing accompany ${egyutt ? "them" : a.no ? "her" : "him"} and rest upon the receiving congregation.`,
    ];
  },
  visszairatkozas: (a) => [
    `I was previously a member of the ${a.gyulekezet}, and my membership ended.${a.indoklas ? ` ${a.indoklas.replace(/\.$/, "")}.` : ""}`,
    ...(a.keresztDatum || a.konfDatum
      ? [[a.keresztDatum && `My baptism: ${felsorol("en", a.keresztHely, a.keresztDatum)}.`, a.konfDatum && `My confirmation: ${felsorol("en", a.konfHely, a.konfDatum)}.`].filter(Boolean).join(" ")]
      : []),
    "I have reconsidered my decision and respectfully request to be readmitted as a member of the congregation.",
    "I understand that under section 8 of Act no. 1/2006 of the Reformed Church in Romania, return takes place on the basis of a written declaration and by decision of the presbytery.",
    "I undertake to reaffirm my confession of faith and vow before the presbytery, to live according to the order of the Reformed Church, to take part in congregational life and to pay the membership dues.",
  ],
  kiiratkozas: (a) => [
    `I hereby resign my church membership and respectfully request that my name be removed from the register of the ${a.gyulekezet}.${a.indoklas ? ` Reason for withdrawal: ${a.indoklas.replace(/\.$/, "")}.` : ""}`,
    "I understand that under section 8 of Act no. 1/2006 of the Reformed Church in Romania my membership ends by this written declaration, together with my right to vote and stand for church office and to request church services as a member.",
    VAGYON.en,
    "I make this declaration of my own free will, without any pressure.",
  ],
  kiteres: (a) => [
    `I hereby declare that I am leaving the Reformed Church in Romania and joining the following denomination: ${a.fogado || PONTOK}. I request that my name be removed from the register of the ${a.gyulekezet}.${a.indoklas ? ` Reason: ${a.indoklas.replace(/\.$/, "")}.` : ""}`,
    "I take this decision in exercise of the religious freedom guaranteed by Article 2(1) of Romanian Law no. 489/2006, and state it in writing as required by section 8 of Act no. 1/2006 of the Reformed Church in Romania.",
    "I understand that my membership of the Reformed Church thereby ends, together with all rights attached to it.",
    VAGYON.en,
    "I make this declaration of my own free will, without any pressure.",
  ],
  megszunes: (a) => [
    `This is to certify that ${a.nev} ${szemelyi("en", a, true)} was a member of the ${a.gyulekezet}.${a.keresztDatum ? ` Baptism: ${felsorol("en", a.keresztHely, a.keresztDatum)}.` : ""}`,
    `The membership has ended under section 8 of Act no. 1/2006 of the Reformed Church in Romania${a.fogado ? `; the person has joined the following denomination: ${a.fogado}` : ""}.`,
    ...(a.rendezveEvig ? [`All obligations towards the congregation were met up to 31 December ${a.rendezveEvig}.`] : []),
    `The rights attached to membership ended with it. ${VAGYON.en}`,
    zaroMondat("en", a, "certificate of termination of membership"),
  ],
  allampolgarsag: (a) => [
    `According to our registers, this is to certify that ${a.nev}, ${a.no ? "daughter" : "son"} of ${szulok("en", a)} ${szemelyi("en", a, false)}, received the sacrament of Holy Baptism ${helyIdo("en", a.keresztHely, a.keresztDatum)}; entry in the Register of Baptisms: ${a.anyakonyviSzam || PONTOK}.`,
    `This certificate is issued at the request of the person concerned, for the purpose of ${a.cel || "Hungarian citizenship proceedings"}.`,
  ],
  ajanlolevel: (a) => [
    `As minister of the ${a.gyulekezet}, I warmly and respectfully recommend a member of our congregation: ${a.nev} ${szemelyi("en", a, false)}.`,
    ...(a.keresztDatum || a.konfDatum
      ? [[a.keresztDatum && `Baptism: ${felsorol("en", a.keresztHely, a.keresztDatum)}.`, a.konfDatum && `Confirmation: ${felsorol("en", a.konfHely, a.konfDatum)}.`].filter(Boolean).join(" ")]
      : []),
    `Knowing ${a.no ? "her" : "his"} life of faith and conduct, I recommend ${a.no ? "her" : "him"} with confidence${a.cel ? ` (${a.cel})` : ""}. Please receive ${a.no ? "her" : "him"} kindly and offer your support.`,
    "May God bless this life and service.",
  ],
};

export function igazolasSzoveg(tipus: Tipus, nyelv: Nyelv, adat: IgazolasAdat): string {
  const szoveg = { hu: HU, ro: RO, en: EN }[nyelv][tipus](adat).join("\n\n");
  return szoveg.charAt(0).toUpperCase() + szoveg.slice(1);
}
