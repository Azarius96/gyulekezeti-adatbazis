/**
 * Az egyházközségi ügykörjegyzék 2024-től (az Iktato.xlsx "Ugykorjegyzek_2024tol" lapja, az Erdélyi Református Egyházkerület
 * iratkezelési rendje): B. szálas iratok (iratgyűjtők) és A. kötetes anyag. Egyetlen forrás a szervernek és a felületnek
 * (GET /api/iktato/ugykorok). A forrás két nyilvánvaló elírását ("csatoma", "szerzdődések") javítottuk.
 *
 * Az iktatóban csak azok az ügykörök választhatók, amelyekhez az Excelben rövid név (lenyíló) tartozik: ezek az IRATGYUJTOK
 * (13 db). A lap szövege szerint "a többi iratot iktató szám nélkül fűzzük le a megfelelő iratgyűjtőbe".
 */

export type Megorzes = "EA" | "FA" | null; // É.Á. = évente állandó (évente lezárjuk), F.Á. = folyamatosan állandó

export interface Ugykor {
  szint: "B" | "A"; // B. szálas iratok, A. kötetes anyag
  szam: string; // pl. "1", "6/1", "III/2"
  nev: string;
  megorzes: Megorzes;
}

export const UGYKOR_JEGYZEK: Ugykor[] = [
  { szint: "B", szam: "1", nev: "Levelezés (egyházkerületi, egyházmegyei, egyházközségi, világi hatóságokkal, magánszemélyekkel)", megorzes: "EA" },
  { szint: "B", szam: "2", nev: "Anya- és családkönyvi levelezés és adatvédelmi nyilatkozatok", megorzes: "FA" },
  { szint: "B", szam: "3", nev: "Jelentések", megorzes: "FA" },
  { szint: "B", szam: "4", nev: "Választók névjegyzéke", megorzes: "FA" },
  { szint: "B", szam: "5", nev: "Egyházi alkalmazottak személyi iratgyűjtői", megorzes: "FA" },
  { szint: "B", szam: "6", nev: "Leltári ügyek", megorzes: null },
  { szint: "B", szam: "6/1", nev: "Vagyonleltári jelentések, leltárívek, selejtezési jegyzőkönyvek", megorzes: "EA" },
  { szint: "B", szam: "6/2", nev: "Birtokívek, birtoklevelek, telekkönyvi kivonatok, adóazonosítókivonat („cod fiscal”), gépkocsik törzskönyve", megorzes: "FA" },
  { szint: "B", szam: "6/3", nev: "Alapeszközök nyilvántartó lapjai", megorzes: "FA" },
  { szint: "B", szam: "6/4", nev: "Ingatlanadók, felértékelések, kockázatfelmérések, biztosítások", megorzes: "FA" },
  { szint: "B", szam: "6/5", nev: "Részvények és banki kötvények", megorzes: "FA" },
  { szint: "B", szam: "6/6", nev: "Pecsétnyomók nyilvántartása", megorzes: "FA" },
  { szint: "B", szam: "6/7", nev: "Anyagraktári ügyek", megorzes: "FA" },
  { szint: "B", szam: "7", nev: "Műemlékek, műkincsek, történeti értékű tárgyak", megorzes: "FA" },
  { szint: "B", szam: "8", nev: "Költségvetések, költségvetés-módosítások, számadások", megorzes: "FA" },
  { szint: "B", szam: "9", nev: "Pénzügyi igazoló iratok", megorzes: null },
  { szint: "B", szam: "9/1", nev: "Pénztári igazoló iratok (készpénz): kifizetési bizonylat (nyugta), számla, pénztárnapló („kasszakönyv”), kifizetést kísérő irat", megorzes: "EA" },
  { szint: "B", szam: "9/2", nev: "Banki igazoló iratok: átutalási szelvény, számla, számlakivonat, banknapló, megrendelőlap", megorzes: "EA" },
  { szint: "B", szam: "10", nev: "Csoportnapló", megorzes: "EA" },
  { szint: "B", szam: "11", nev: "Fizetési jegyzékek", megorzes: "FA" },
  { szint: "B", szam: "12", nev: "Munkavédelem, tűzvédelem", megorzes: "FA" },
  { szint: "B", szam: "13", nev: "Szerződések", megorzes: null },
  { szint: "B", szam: "13/1", nev: "Bérleti szerződések", megorzes: "FA" },
  { szint: "B", szam: "13/2", nev: "Közüzemi szerződések (energia, telekommunikáció, víz és csatorna)", megorzes: "FA" },
  { szint: "B", szam: "13/3", nev: "Szolgáltatási és támogatási szerződések", megorzes: "FA" },
  { szint: "B", szam: "14", nev: "Pályázatok", megorzes: "FA" },
  { szint: "B", szam: "15", nev: "Ellenőrzési jegyzőkönyvek (belső, gazdasági bizottsági és felsőbb hatósági)", megorzes: "FA" },
  { szint: "B", szam: "16", nev: "Egyházközségi egyesületek és alapítványok – statútuma, hivatalos adatai, bírósági kivonatok", megorzes: "FA" },
  { szint: "B", szam: "17", nev: "Temetőügyek", megorzes: "FA" },
  { szint: "B", szam: "18", nev: "Gyülekezeti kiadványok, aprónyomtatványok, rendezvények dokumentumai", megorzes: "FA" },
  { szint: "A", szam: "I", nev: "Presbiteri gyűlések jegyzőkönyvei", megorzes: null },
  { szint: "A", szam: "II", nev: "Közgyűlési jegyzőkönyvek", megorzes: null },
  { szint: "A", szam: "III", nev: "Anyakönyvek", megorzes: null },
  { szint: "A", szam: "III/1", nev: "Keresztelési anyakönyv", megorzes: null },
  { szint: "A", szam: "III/2", nev: "Konfirmálási anyakönyv", megorzes: null },
  { szint: "A", szam: "III/3", nev: "Esketési anyakönyv", megorzes: null },
  { szint: "A", szam: "III/4", nev: "Temetési anyakönyv", megorzes: null },
  { szint: "A", szam: "III/5", nev: "Át- és kitértek anyakönyve", megorzes: null },
  { szint: "A", szam: "IV", nev: "Családkönyv és az elektronikus nyilvántartás nyomtatott és bekötött lapjai", megorzes: null },
  { szint: "A", szam: "V", nev: "Be- és kiköltözöttek nyilvántartása", megorzes: null },
  { szint: "A", szam: "VI", nev: "Lelkipásztori munkanapló", megorzes: null },
  { szint: "A", szam: "VII", nev: "Iktatókönyv", megorzes: null },
  { szint: "A", szam: "VIII", nev: "Aranykönyv", megorzes: null },
  { szint: "A", szam: "IX", nev: "Historia Domus", megorzes: null },
  { szint: "A", szam: "X", nev: "Leltárak – (Registrul numerelor de inventar)", megorzes: null },
  { szint: "A", szam: "XI", nev: "Főkönyv (Registru jurnal)", megorzes: null },
  { szint: "A", szam: "XII", nev: "Belmissziós szövetségek jegyző- vagy emlékkönyvei", megorzes: null },
  { szint: "A", szam: "XII/1", nev: "Nőszövetség", megorzes: null },
  { szint: "A", szam: "XII/2", nev: "IKE", megorzes: null },
  { szint: "A", szam: "XII/3", nev: "Dalárdák, dalkörök, zenekarok", megorzes: null },
];

/** Az iktatóban választható iratgyűjtők (az Excel "Nevek" lenyílója). A `kulcs` az Excel belső betűjele - ez kerül az adatbázisba. */
export interface Iratgyujto {
  kulcs: string;
  rovid: string; // a lenyílóban látszó név
  szam: string; // az ügykör száma (irattári jel első fele)
  nev: string; // a teljes ügykör-megnevezés
}

export const IRATGYUJTOK: Iratgyujto[] = [
  { kulcs: "a", rovid: "Levelezés", szam: "1", nev: "Levelezés (egyházkerületi, egyházmegyei, egyházközségi, világi hatóságokkal, magánszemélyekkel)" },
  { kulcs: "b", rovid: "Anya- és családkönyvi levelezés", szam: "2", nev: "Anya- és családkönyvi levelezés és adatvédelmi nyilatkozatok" },
  { kulcs: "d", rovid: "Jelentések", szam: "3", nev: "Jelentések" },
  { kulcs: "e", rovid: "Választók névjegyzéke", szam: "4", nev: "Választók névjegyzéke" },
  { kulcs: "f", rovid: "Vagyonleltári jelentések", szam: "6/1", nev: "Vagyonleltári jelentések, leltárívek, selejtezési jegyzőkönyvek" },
  { kulcs: "g", rovid: "Ingatlanadók, felértékelések …", szam: "6/4", nev: "Ingatlanadók, felértékelések, kockázatfelmérések, biztosítások" },
  { kulcs: "h", rovid: "Költségvetések, számadások", szam: "8", nev: "Költségvetések, költségvetés-módosítások, számadások" },
  { kulcs: "i", rovid: "Bérleti szerződések", szam: "13/1", nev: "Bérleti szerződések" },
  { kulcs: "j", rovid: "Közüzemi szerződések …", szam: "13/2", nev: "Közüzemi szerződések (energia, telekommunikáció, víz és csatorna)" },
  { kulcs: "k", rovid: "Szolgáltatási és támogatási szerz. …", szam: "13/3", nev: "Szolgáltatási és támogatási szerződések" },
  { kulcs: "l", rovid: "Pályázatok", szam: "14", nev: "Pályázatok" },
  { kulcs: "m", rovid: "Ellenőrzési jegyzőkönyvek …", szam: "15", nev: "Ellenőrzési jegyzőkönyvek (belső, gazdasági bizottsági és felsőbb hatósági)" },
  { kulcs: "n", rovid: "Temetőügyek", szam: "17", nev: "Temetőügyek" },
];

export const iratgyujtoKulcsok = new Set(IRATGYUJTOK.map((g) => g.kulcs));
export const iratgyujtoKulcsSzerint = new Map(IRATGYUJTOK.map((g) => [g.kulcs, g]));
