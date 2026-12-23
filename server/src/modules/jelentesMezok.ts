/**
 * A lelkészi jelentés „Adatlap” lapjának mezői, a munkafüzet sorrendjében és megnevezéseivel, a súgó („Súgó a lelkészi
 * jelentés kitöltéséhez”) rövid magyarázataival. A felület ebből építi az űrlapot, a szerver ebből ellenőrzi a bevitt értékeket.
 */

export const EGYHAZMEGYEK = [
  "Brassói", "Dési", "Erdővidéki", "Görgényi", "Hunyadi", "Kalotaszegi", "Kézdi-Orbai", "Kolozsvári", "Küküllői", "Marosi",
  "Maros-Mezőségi", "Nagyenyedi", "Sepsi", "Székelyudvarhelyi", "Tordai",
];
const IGEN_NEM = ["IGEN", "NEM"];
const VAN_NINCS = ["VAN", "NINCS"];
export const IMAHET_VALASZTEK = ["vendégszolgálatokkal", "vendégszolgálatok nélkül", "nem volt egyetemes imahét"];
const VBH_VALASZTEK = ["KOEN program alapján", "más program alapján", "nem volt vakációs bibliahét"];
const IFJ_PROGRAM = ["FIT7 program", "más program"];

export type MezoTipus = "egesz" | "tizedes" | "penz" | "szoveg" | "valaszto" | "datum";

export interface JelentesMezo {
  kulcs: string;
  /** 0 = fejléc, 1-10 = a jelentés fejezetei */
  fej: number;
  pont?: string;
  cimke: string;
  tipus: MezoTipus;
  lehetosegek?: string[];
  max?: number;
  sugo?: string;
  negativ?: boolean;
}

export const FEJEZETEK = [
  "Fejléc és jóváhagyás",
  "I. Adatok a lélekszámról",
  "II. Istentisztelet",
  "III. Gyülekezetgondozás",
  "IV. Belmissziós tevékenységek",
  "V. Vallásos oktatás (csak gyülekezeti)",
  "VI. Szeretetszolgálat",
  "VII. Anyagi helyzet",
  "VIII. Ingatlanok",
  "IX. Az elmúlt év legjelentősebb gyülekezeti eseményei",
  "X. Missziói terv",
];

const m: JelentesMezo[] = [];
let fej = 0;
type Extra = Partial<Omit<JelentesMezo, "kulcs" | "cimke" | "tipus" | "fej">>;
const uj = (kulcs: string, tipus: MezoTipus, cimke: string, extra: Extra = {}) => m.push({ kulcs, fej, tipus, cimke, ...extra });
const egesz = (kulcs: string, cimke: string, extra: Extra = {}) => uj(kulcs, "egesz", cimke, extra);
const atl = (kulcs: string, cimke: string, extra: Extra = {}) => uj(kulcs, "tizedes", cimke, extra);
const penz = (kulcs: string, cimke: string, extra: Extra = {}) => uj(kulcs, "penz", cimke, extra);
const szoveg = (kulcs: string, cimke: string, extra: Extra = {}) => uj(kulcs, "szoveg", cimke, { max: 200, ...extra });
const valaszt = (kulcs: string, cimke: string, lehetosegek: string[], extra: Extra = {}) => uj(kulcs, "valaszto", cimke, { lehetosegek, ...extra });
const datum = (kulcs: string, cimke: string, extra: Extra = {}) => uj(kulcs, "datum", cimke, extra);

// ---------- fejléc ----------
valaszt("egyhazmegye", "Egyházmegye", EGYHAZMEGYEK);
szoveg("egyhazkozseg", "Egyházközség neve (Református Egyházközség nélkül)", { max: 120 });
szoveg("lelkipasztor", "Lelkipásztor", { max: 120, sugo: "A következő év átveszi; lelkipásztorcsere esetén javítandó." });
valaszt("gondnokCim", "Főgondnok / Gondnok", ["Főgondnok", "Gondnok"]);
szoveg("gondnokNev", "A főgondnok / gondnok neve", { max: 120 });
datum("presbiteriDatum", "Presbiteri gyűlés dátuma");
szoveg("presbiteriHatarozat", "Határozat száma (presbitérium)", { max: 30 });
datum("kozgyulesDatum", "Közgyűlés dátuma");
szoveg("kozgyulesHatarozat", "Határozat száma (közgyűlés)", { max: 30 });
szoveg("iktatoszam", "Egyházközségi iktatószám", { max: 60 });

// ---------- I. ----------
fej = 1;
egesz("elozoF", "Az előző évi lélekszám: férfi", { pont: "1.", sugo: "A kezdés évében kell beírni; a későbbi években az előző év december 31-i lélekszáma." });
egesz("elozoN", "Az előző évi lélekszám: nő", { pont: "1." });
egesz("kerF", "Keresztelésben részesült: férfi", { pont: "2.", sugo: "A munkanaplóból: „F. keresztelő” szolgálatok (személyenként külön sor)." });
egesz("kerN", "Keresztelésben részesült: nő", { pont: "2.", sugo: "A munkanaplóból: „N. keresztelő” szolgálatok." });
egesz("eltF", "Eltemettetett: férfi", { pont: "3.", sugo: "A munkanaplóból: „F. temetés” szolgálatok." });
egesz("eltN", "Eltemettetett: nő", { pont: "3.", sugo: "A munkanaplóból: „N. temetés” szolgálatok." });
egesz("tertF", "Egyházunkba tért: férfi", { pont: "6." });
egesz("tertN", "Egyházunkba tért: nő", { pont: "6." });
szoveg("tertFelekezet", "Milyen felekezetből", { pont: "6." });
egesz("kitF", "Egyházunkból kitért: férfi", { pont: "7." });
egesz("kitN", "Egyházunkból kitért: nő", { pont: "7." });
szoveg("kitFelekezet", "Milyen felekezetbe", { pont: "7." });
egesz("beF", "Beköltözött az egyházközségbe: férfi", { pont: "8." });
egesz("beN", "Beköltözött az egyházközségbe: nő", { pont: "8." });
egesz("kiF", "Kiköltözött más egyházközségbe: férfi", { pont: "9." });
egesz("kiN", "Kiköltözött más egyházközségbe: nő", { pont: "9." });
egesz("kulF", "Kiköltözött külföldre: férfi", { pont: "10." });
egesz("kulN", "Kiköltözött külföldre: nő", { pont: "10." });
egesz("valasztok", "A gyülekezet választói névjegyzékében szereplő tagjainak száma", { pont: "14.", sugo: "Az érvényben lévő választói névjegyzék szerint." });
penz("fenntartasOsszeg", "Az egyházfenntartás személyenkénti éves meghatározott összege (lej)", { pont: "15.", sugo: "A jelentés évére vonatkozó összeg, nem a következő évre megszavazott." });
egesz("nemFizetok", "Azon felnőtt egyháztagok száma, akik 5 vagy annál több éve nem fizetik az egyházfenntartói járulékot", { pont: "16." });
egesz("roman", "Más nemzetiségű egyháztagok (10 személynél több): román", { pont: "17." });
egesz("nemet", "Más nemzetiségű egyháztagok: német", { pont: "17." });
egesz("roma", "Más nemzetiségű egyháztagok: roma", { pont: "17." });
szoveg("masNemzet", "Más nemzetiség (kérjük megnevezni)", { pont: "17." });
egesz("masNemzetDb", "Más nemzetiség: tagok száma", { pont: "17." });
egesz("kulfoldon", "Külföldön élő egyháztagok száma (életvitelszerűen, vagy évi több mint 6 hónapot)", { pont: "18." });
egesz("masTelepulesen", "Más településen élő egyháztagok száma", { pont: "19." });
egesz("masGyulekezetben", "Más gyülekezetben is tagságot vállaló egyháztagok száma", { pont: "20." });
egesz("elozoCsalad", "Családok száma az előző évben", { pont: "21.", sugo: "A kezdés évében kell beírni; a későbbi években az előző év családszáma." });
egesz("csaladEgyezo", "Családok száma dec. 31-én: egyező vallású", { pont: "22." });
egesz("csaladVegyes", "Családok száma dec. 31-én: vegyes vallású", { pont: "22." });
egesz("csaladOzvegy", "Családok száma dec. 31-én: özvegy", { pont: "22." });
egesz("csaladEgyedulallo", "Családok száma dec. 31-én: egyedülálló (30 évet betöltött és nőtlen)", { pont: "22." });
egesz("hazasEgyezo", "Házassági esküt tett: egyező vallású", { pont: "23.", sugo: "A munkanaplóból: „Azonos esketés” (mindkét fél református)." });
egesz("hazasVegyes", "Házassági esküt tett: nem egyező vallású", { pont: "23.", sugo: "A munkanaplóból: „Vegyes esketés” (csak egyik fél református)." });
egesz("hazasAzonosNemz", "Házassági esküt tett: azonos nemzetiségű", { pont: "23." });
egesz("hazasNemAzonosNemz", "Házassági esküt tett: nem azonos nemzetiségű", { pont: "23." });

// ---------- II. ----------
fej = 2;
const szolgalat = "A munkanaplóból (szolgálati alkalmak).";
egesz("szVasDe", "Közönséges vasárnapon tartott istentiszteletek: de.", { pont: "1.a", sugo: szolgalat });
egesz("szVasDu", "Közönséges vasárnapon: du.", { pont: "1.a" });
egesz("szUnnDe", "Ünnepnapokon: de.", { pont: "1.b", sugo: "Ünnepi, karácsonyi, húsvéti és pünkösdi istentiszteletek." });
egesz("szUnnDu", "Ünnepnapokon: du.", { pont: "1.b" });
egesz("szHetDe", "Rendszeres hétköznapi istentiszteletek: de.", { pont: "1.c", sugo: "Az alkalmi hétköznapi istentiszteletek nem kerülhetnek ide." });
egesz("szHetDu", "Rendszeres hétköznapi: du.", { pont: "1.c" });
egesz("szBunDe", "Bűnbánati héten: de.", { pont: "1.d" });
egesz("szBunDu", "Bűnbánati héten: du.", { pont: "1.d" });
egesz("szBibliaora", "Bibliaórák", { pont: "1.e" });
egesz("szKazualia", "Kazuáliák és felkészítők", { pont: "1.f", sugo: "Keresztelő, temetés, esketés, keresztelői felkészítő, jegyesbeszélgetés, virrasztó." });
egesz("szMas", "Más alkalmak", { pont: "1.g", sugo: "Vallásos ünnepély, szeretetvendégség, imahét, úrvacsora templomban, betegúrvacsora, egyéb szolgálat." });
egesz("szDigitalis", "Digitális alkalmak", { pont: "1.h", sugo: "Csak a kizárólag digitális alkalmak (a közvetítetteket nem)." });
atl("atlVasDe", "Vasárnapi istentiszteleteken részt vett átlag egy alkalommal: de.", { pont: "2.", sugo: "A de.2 / du.2 alkalom résztvevői hozzáadódnak, az alkalmak számát nem növelik." });
atl("atlVasDu", "Vasárnapi istentiszteletek átlaga: du.", { pont: "2." });
atl("atlUnnDe", "Ünnepi istentiszteletek átlaga: de.", { pont: "3.", sugo: "Újév, Böjtfő, Virágvasárnap, Nagypéntek, Mennybemenetel, Újkenyér, Reformáció, Advent, Óév." });
atl("atlUnnDu", "Ünnepi istentiszteletek átlaga: du.", { pont: "3." });
for (const [k, nev] of [["karI", "Karácsony I."], ["karII", "Karácsony II."], ["karIII", "Karácsony III."], ["husI", "Húsvét I."], ["husII", "Húsvét II."], ["husIII", "Húsvét III."], ["punI", "Pünkösd I."], ["punII", "Pünkösd II."], ["punIII", "Pünkösd III."]]) {
  atl(`${k}De`, `${nev}: de.`, { pont: "4." });
  atl(`${k}Du`, `${nev}: du.`, { pont: "4." });
}
atl("atlHetDe", "Rendszeres hétköznapi istentiszteletek átlaga: de.", { pont: "5." });
atl("atlHetDu", "Rendszeres hétköznapi istentiszteletek átlaga: du.", { pont: "5." });
atl("atlBunDe", "Bűnbánati istentiszteletek átlaga: de.", { pont: "6.", sugo: "A bűnbánati alkalmak általában délutániak: a napszakot ki kell tölteni." });
atl("atlBunDu", "Bűnbánati istentiszteletek átlaga: du.", { pont: "6." });
egesz("urvAlkalom", "Hány alkalommal volt úrvacsoraosztás az év folyamán?", { pont: "7.", sugo: "A munkanaplóból: „Úrvacsora templomban”." });
atl("urvF", "Úrvacsorával élt átlag egy alkalommal: férfi", { pont: "8." });
atl("urvN", "Úrvacsorával élt átlag egy alkalommal: nő", { pont: "8." });

// ---------- III. ----------
fej = 3;
egesz("bibFelnott", "Felnőtt bibliaóra", { pont: "1." });
egesz("bibIfj", "Ifjúsági bibliaóra", { pont: "1." });
egesz("bibPresb", "Presbiteri bibliaóra", { pont: "1." });
egesz("bibNoszov", "Nőszövetségi bibliaóra", { pont: "1." });
egesz("bibHazas", "Házasok bibliaórája", { pont: "1." });
szoveg("bibMas1Nev", "Más bibliaóra 1 (kérjük megnevezni)", { pont: "1.", sugo: "A naplóban „Más bibliaóra 1” jellegként kell bevezetni, a megnevezése ide írandó." });
egesz("bibMas1", "Más bibliaóra 1: alkalmak száma", { pont: "1." });
szoveg("bibMas2Nev", "Más bibliaóra 2 (kérjük megnevezni)", { pont: "1." });
egesz("bibMas2", "Más bibliaóra 2: alkalmak száma", { pont: "1." });
egesz("unnepelyek", "Hány vallásos ünnepély volt az év folyamán?", { pont: "2." });
egesz("szeretetvendegsegek", "Hány szeretetvendégség volt?", { pont: "3." });
valaszt("imahet", "Az egyetemes imahetet megtartották", IMAHET_VALASZTEK, { pont: "4." });
szoveg("imahetOk", "Ha vendégszolgálatok nélkül tartották, mi az oka?", { pont: "4." });
atl("imahetAtlag", "Az imahéten részt vett átlag egy alkalommal összesen", { pont: "4." });
egesz("latogatasCsalad", "A lelkipásztor az év folyamán meglátogatott: családot", { pont: "5.", sugo: "A családlátogatási naplóból (CsL)." });
egesz("latogatasBeteg", "A lelkipásztor az év folyamán meglátogatott: beteget", { pont: "5.", sugo: "A családlátogatási naplóból (BL)." });
valaszt("presbLatogat", "A presbiterek végeztek-e családlátogatást?", IGEN_NEM, { pont: "6." });
egesz("presbiterek", "Választott presbiterek száma", { pont: "7.", sugo: "Lelkipásztor nélkül, a gondnokot és főgondnokot beleszámolva." });
egesz("potpresbiterek", "Pótpresbiterek száma", { pont: "7.", sugo: "A betöltött tisztségek száma, nem a keret." });
egesz("presbFelkeszito", "Hány presbiteri felkészítőt tartottak az év folyamán?", { pont: "8." });
egesz("fegyelmiDb", "Fegyelmi esetek száma", { pont: "9." });
szoveg("fegyelmiOk", "Fegyelmi esetek oka (vadházasság, iszákosság stb.)", { pont: "9." });
egesz("korzetek", "Hány körzetre van osztva a gyülekezet?", { pont: "10." });
egesz("kozgyulesek", "Hány közgyűlést tartottak az év folyamán?", { pont: "11." });
datum("vizitEsperesi", "Az utolsó esperesi vizitáció dátuma", { pont: "12." });
datum("vizitGeneralis", "Az utolsó generális vizitáció dátuma", { pont: "12." });
valaszt("testver", "Van-e testvérgyülekezete az egyházközségnek?", VAN_NINCS, { pont: "13." });
szoveg("testverNevek", "Ha van, kérjük megnevezni, felsorolni", { pont: "13." });

// ---------- IV. ----------
fej = 4;
szoveg("gyerekFoglalkozas", "A gyülekezet (vallásórákon kívüli) rendszeres gyerekfoglalkozásai", { pont: "1.a" });
valaszt("vbh", "Vakációs bibliahetet megtartották", VBH_VALASZTEK, { pont: "1.b", sugo: "KOEN: a Keresztyén Oktatásért Erkölcsi Nevelésért Alapítvány Vakációs Bibliahét programja." });
szoveg("vbhMas", "Ha más, milyen program alapján tartották", { pont: "1.b" });
valaszt("gyerekTabor", "A gyülekezet szervezett gyerektábort", IGEN_NEM, { pont: "1.c" });
valaszt("gyerekMasTabor", "A gyerekek részt vettek más gyülekezeti vagy egyházmegyei táborban", IGEN_NEM, { pont: "1.d" });
szoveg("gyerekMas", "Más belmissziós gyerektevékenység, rendezvény", { pont: "1.e" });
szoveg("ifjFoglalkozas", "A gyülekezet ifjúsági bibliaórákon kívüli rendszeres foglalkozásai", { pont: "2.a" });
valaszt("ifjProgram", "Az ifjúsági tevékenységben használják", IFJ_PROGRAM, { pont: "2.b", sugo: "FIT7: Fiatal Tanítványok hete (az Erdélyi Református Egyházkerület Ifjúsági Szövetsége)." });
szoveg("ifjProgramMas", "Ha más, milyen programokat használnak", { pont: "2.b" });
valaszt("ifjTalalkozo", "A gyülekezet szervezett regionális vagy egyházmegyei ifjúsági találkozót", IGEN_NEM, { pont: "2.c" });
valaszt("ifjTabor", "A gyülekezet szervezett ifitábort", IGEN_NEM, { pont: "2.d" });
valaszt("ifjMasTabor", "Az ifjak részt vettek más gyülekezeti vagy egyházmegyei táborban", IGEN_NEM, { pont: "2.e" });
valaszt("ifjKepzo", "Az ifjak részt vettek munkatársképzőn", IGEN_NEM, { pont: "2.f" });
szoveg("ifjMas", "Más belmissziós ifjúsági tevékenység, rendezvény", { pont: "2.g" });
szoveg("noszovFoglalkozas", "A gyülekezet nőszövetségi bibliaórákon kívüli rendszeres foglalkozásai", { pont: "3.a" });
szoveg("noszovDiakonia", "Nőszövetségi diakóniai munka", { pont: "3.b" });
valaszt("noszovTalalkozo", "A gyülekezet szervezett regionális vagy egyházmegyei nőszövetségi találkozót", IGEN_NEM, { pont: "3.c" });
szoveg("noszovTalalkozoLista", "Ha szervezett, kérjük felsorolni", { pont: "3.c" });
valaszt("vilagimanap", "A gyülekezetben megszervezték az Ökumenikus Világimanapot", IGEN_NEM, { pont: "3.d" });
valaszt("vilagimanapReszt", "… vagy részt vettek más gyülekezet által szervezett Ökumenikus Világimanapon", IGEN_NEM, { pont: "3.d" });
valaszt("karpatImanap", "A gyülekezetben megszervezték a Kárpát-medencei imanapot", IGEN_NEM, { pont: "3.e" });
valaszt("karpatImanapReszt", "… vagy részt vettek más gyülekezet által szervezett Kárpát-medencei imanapon", IGEN_NEM, { pont: "3.e" });
szoveg("noszovMas", "Más nőszövetségi tevékenység, rendezvény", { pont: "3.f" });
szoveg("presbszov", "A gyülekezet presbiterszövetségi tevékenységei, eseményei", { pont: "4.a" });
valaszt("presbKepzes", "A gyülekezet szervezett presbiterképző alkalmakat", IGEN_NEM, { pont: "4.b" });
valaszt("presbKepzesReszt", "… vagy részt vettek más gyülekezet vagy egyházmegyei képzéseken", IGEN_NEM, { pont: "4.b" });
valaszt("presbTalalkozo", "A gyülekezet szervezett regionális vagy egyházmegyei presbiterszövetségi találkozót", IGEN_NEM, { pont: "4.c" });
szoveg("presbTalalkozoLista", "Ha szervezett, kérjük felsorolni", { pont: "4.c" });
szoveg("presbMas", "Más presbiterszövetségi tevékenység, rendezvény", { pont: "4.d" });
szoveg("korus", "Egyházközségi kórus vagy énekkar tevékenysége (tömören)", { pont: "5." });
szoveg("belmisszioMas", "Más belmissziós tevékenységek (tömören)", { pont: "6." });

// ---------- V. ----------
fej = 5;
egesz("vallasorasKoruak", "A gyülekezeti vallásórás korú gyermekek összlétszáma (az I. és II. éves konfirmandusok nélkül)", { pont: "1." });
atl("vallasoraAtlag", "Ebből vallásórára jár átlag egy alkalommal", { pont: "2.", sugo: "Az összes vallásórás csoport résztvevői / a vallásórás hetek száma (= a „Vallásóra 1. csoport” óráinak száma)." });
egesz("csoportok", "Hány csoportban folyt a vallásóra?", { pont: "3." });
egesz("vallasorak", "Hány vallásóra volt az év folyamán?", { pont: "4." });
egesz("gyermekIt", "Hány gyermekistentisztelet (liturgikus szolgálattal) volt az év folyamán?", { pont: "5." });
egesz("vasarnapiIskola", "Hány vasárnapi iskola volt az év folyamán?", { pont: "5." });
egesz("konfI", "A konfirmációi felkészítés I. évén résztvevők száma", { pont: "6.", sugo: "A résztvevők száma, nem az átlag." });
valaszt("kiskonf", "A gyülekezetben van-e kiskonfirmáció?", VAN_NINCS, { pont: "6." });
egesz("kiskonfReszt", "A kiskonfirmáción, kikérdezésen részt vett", { pont: "6." });
egesz("konfII", "A konfirmációi felkészítés II. évén résztvevők száma", { pont: "7." });
egesz("konfFiu", "Ebből konfirmált az év folyamán: fiú", { pont: "7." });
egesz("konfLany", "Ebből konfirmált az év folyamán: lány", { pont: "7." });
egesz("atteroKonf", "Áttérő, illetve felnőtt konfirmáltak száma", { pont: "8." });

// ---------- VI. ----------
fej = 6;
valaszt("diakIntezmeny", "Működik-e az egyházközség keretén belül állandó diakóniai intézmény? (gyerekotthon, idősotthon, beteggondozás stb.)", IGEN_NEM, { pont: "1." });
szoveg("diakIntezmenyNev", "Ha igen, kérjük megnevezni, felsorolni", { pont: "1." });
penz("diakIntezmenyOsszeg", "Az állandó diakóniai szolgálatra költött összeg (lej)", { pont: "1." });
valaszt("diakRendszeres", "Van-e rendszeres diakóniai szolgálat? (beteglátogatás, betegek, idősek rendszeres segélyezése)", VAN_NINCS, { pont: "2." });
szoveg("diakRendszeresNev", "Ha van, kérjük megnevezni, felsorolni", { pont: "2." });
penz("diakRendszeresOsszeg", "A rendszeres diakóniai szolgálatra költött összeg (lej)", { pont: "2." });
valaszt("diakAlkalmi", "Van-e alkalmi diakóniai szolgálat?", VAN_NINCS, { pont: "3." });
szoveg("diakAlkalmiNev", "Ha van, kérjük megnevezni, felsorolni", { pont: "3." });
penz("diakAlkalmiOsszeg", "Az alkalmi diakóniai szolgálatra költött összeg (lej)", { pont: "3." });
szoveg("diakMas", "Más diakóniai szolgálat", { pont: "4." });
valaszt("nemEgyhaziIntezmeny", "Működik-e a gyülekezet területén nem egyházközségi, szeretetszolgálatot végző intézmény?", IGEN_NEM, { pont: "5." });
szoveg("nemEgyhaziIntezmenyNev", "Ha igen, kérjük megnevezni, felsorolni", { pont: "5." });

// ---------- VII. ----------
fej = 7;
const szamadas = "A számadással azonos számot kell tartalmaznia.";
penz("fenntartasEves", "Egyházfenntartói járulék éves összege", { pont: "1.", sugo: `${szamadas} (a számadás 5. sora)` });
penz("perselyEves", "A perselypénz éves összege", { pont: "2.", sugo: `${szamadas} (a számadás 7. sora)` });
penz("elozoEgyenleg", "Előző évi egyenleg", { pont: "3.a", negativ: true, sugo: "A számadás 1. sora." });
penz("osszbevetel", "Összbevétel", { pont: "3.b", sugo: "A számadás 52. sora." });
penz("osszkiadas", "Összkiadás", { pont: "3.c", sugo: "A számadás 112. sora." });
penz("kintlevosegek", "Kintlévőségek", { pont: "3.e", sugo: "A számadás kintlevőségei." });
penz("tartozasok", "Tartozások", { pont: "3.f", sugo: "A számadás tartozásai." });
valaszt("idobenFizetett", "Eleget tudott-e tenni időben a kifizetési kötelességeinek? (fizetések, közüzemi és más számlák)", IGEN_NEM, { pont: "4." });
szoveg("tartozasReszletek", "Ha az egyházközségnek tartozása van, kérjük részletezni", { pont: "5." });

// ---------- VIII. ----------
fej = 8;
szoveg("epuletek", "Milyen épületei vannak az egyházközségnek?", { pont: "1." });
penz("ujBeruhazas", "A. Új ingatlanberuházás (új építkezés, ingatlanvásárlás) értéke", { pont: "2.A", sugo: "A számadás 97. sorából az ingatlanokra vonatkozó rész (csoportnapló)." });
szoveg("ujBeruhazasLeiras", "Milyen új ingatlanberuházás történt?", { pont: "2.A" });
penz("altalanosJavitas", "B. Épületek általános javítására költött összeg", { pont: "2.B", sugo: "A számadás 98. sora." });
szoveg("altalanosJavitasLeiras", "Milyen általános javítás történt?", { pont: "2.B" });
penz("karbantartas", "C. Épületek karbantartására fordított összeg", { pont: "2.C", sugo: "A számadás 66. sora." });
szoveg("karbantartasLeiras", "Jelentősebb munkálatok", { pont: "2.C" });
penz("alapeszkoz", "Alapeszközök beszerzésére fordított összeg (2500 lejnél drágább, nem ingatlan jellegű)", { pont: "3.", sugo: "Alapeszköz: a kormány által megállapított küszöbnél (2026-ban 2500 lej) drágább, egy évnél tovább használt leltári tárgy." });
szoveg("alapeszkozLista", "Kérjük felsorolni (alapeszközök)", { pont: "3." });
penz("adomanyErtek", "Adományba kapott ingatlanok, alapeszközök értéke", { pont: "4." });
szoveg("adomanyLista", "Kérjük felsorolni (adományok)", { pont: "4." });
valaszt("elidegenites", "Történt-e ingatlanok, jelentős tárgyak elidegenítése, épületek lebontása?", IGEN_NEM, { pont: "5." });
szoveg("elidegenitesLista", "Ha igen, kérjük felsorolni", { pont: "5." });

// ---------- IX., X. ----------
fej = 9;
szoveg("esemenyek1", "Az elmúlt év legjelentősebb gyülekezeti eseményei (1. rész)", { max: 400, sugo: "Ami nincs benne az előző fejezetekben; az előző év missziói tervének megvalósulása." });
szoveg("esemenyek2", "Események (folytatás)", { max: 400 });
fej = 10;
szoveg("terv1", "A lelkipásztor és a presbitérium elgondolásai, javaslatai a gyülekezet lelki, erkölcsi, szellemi, anyagi életének jobbítására (1. rész)", { max: 400 });
szoveg("terv2", "Missziói terv (folytatás)", { max: 400 });

export const JELENTES_MEZOK: readonly JelentesMezo[] = m;
export const MEZO_KULCS_SZERINT = new Map(m.map((x) => [x.kulcs, x]));

/** A mező értékének ellenőrzése és egységesítése; `null` = a kézi érték törlése; hiba esetén hibaüzenet. */
export function mezoErtek(mezo: JelentesMezo, nyers: unknown): { ertek: number | string | null } | { hiba: string } {
  const hiba = (s: string) => ({ hiba: `${mezo.cimke}: ${s}` });
  if (nyers === null || nyers === undefined || nyers === "") return { ertek: null };
  if (mezo.tipus === "egesz" || mezo.tipus === "tizedes" || mezo.tipus === "penz") {
    if (typeof nyers !== "number" || !Number.isFinite(nyers)) return hiba("számot kell megadni");
    const max = mezo.tipus === "penz" ? 1_000_000_000 : 1_000_000;
    if (nyers > max || nyers < (mezo.negativ ? -max : 0)) return hiba("a szám kívül esik a megengedett tartományon");
    const tizedes = mezo.tipus === "egesz" ? 0 : 2;
    if (Math.abs(nyers * 10 ** tizedes - Math.round(nyers * 10 ** tizedes)) > 1e-6) return hiba(tizedes === 0 ? "egész szám kell" : "legfeljebb két tizedes");
    return { ertek: nyers };
  }
  if (typeof nyers !== "string") return hiba("szöveget kell megadni");
  const s = nyers.trim();
  if (s === "") return { ertek: null };
  if (mezo.tipus === "valaszto") return mezo.lehetosegek!.includes(s) ? { ertek: s } : hiba("a listából kell választani");
  if (mezo.tipus === "datum") {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00.000Z`) : null;
    return d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && s >= "1900-01-01" && s <= "2100-12-31" ? { ertek: s } : hiba("érvénytelen dátum");
  }
  return s.length <= (mezo.max ?? 200) ? { ertek: s } : hiba(`legfeljebb ${mezo.max ?? 200} karakter`);
}
