/**
 * Az Erdélyi Református Egyházkerület egyházközségi költségvetési és számadási táblája (134 sor).
 *
 * Forrás: az EREK könyvelési csomagja (Adatok_2027.xlsx, "Koltsegvetes" és "Szamadas" munkalap) és az "Útmutató az Erdélyi
 * Református Egyházkerület számadásához". A sorszámok (`sor`) és a költségvetési tétel kódjai (`kod`, pl. 101.01) a
 * hivatalos nyomtatványon is így szerepelnek, ezért NEM módosíthatók.
 *
 * tipus:
 *  - "tetel":  könyvelhető bevételi (1xx.xx) vagy kiadási (2xx.xx) tétel
 *  - "csoport": a tételek összege (a `CSOPORTOK` adja meg, mely sorok tartoznak bele)
 *  - "osszeg": képlettel számított sor (`OSSZEGEK`, illetve a többletek és az egyenlegek)
 *  - "szamla": a kassza / bankszámlák egyenlegéből számolt sor (2., 3., 114., 115.)
 *  - "kezi":   év végi tartozás / kintlevőség - kézzel beírt összeg a számadás kiegészítő lapján
 * egyhazmegyei: az útmutató szerint az egyházmegye számára fenntartott tétel (csillaggal jelölt); egyházközség csak
 * kivételes esetben könyvelhet rá.
 */
export type SzamadasSorTipus = "tetel" | "csoport" | "osszeg" | "szamla" | "kezi";

export interface SzamadasSor {
  sor: number;
  kod: string;
  ro: string;
  hu: string;
  tipus: SzamadasSorTipus;
  egyhazmegyei?: boolean;
}

export const SZAMADAS_SOROK: SzamadasSor[] = [
  { sor: 1, kod: "x", ro: "Disponibil din anul precedent", hu: "Múlt évi pénztármaradvány", tipus: "osszeg" },
  { sor: 2, kod: "x", ro: "Casa", hu: "Készpénz egyenleg", tipus: "szamla" },
  { sor: 3, kod: "x", ro: "Banca", hu: "Banki egyenleg", tipus: "szamla" },
  { sor: 4, kod: "101", ro: "Venituri din activitatea de cult", hu: "Egyházi tevékenységből származó bevételek", tipus: "csoport" },
  { sor: 5, kod: "101.01", ro: "Contribuţia anuală a credincioşilor", hu: "Egyházfenntartói járulék", tipus: "tetel" },
  { sor: 6, kod: "101.02", ro: "Contribuţii pt. diverse servicii religioase", hu: "Bevételek a különböző egyházi szolgálatokért", tipus: "tetel" },
  { sor: 7, kod: "101.03", ro: "Contribuţii în lăcaşuri de cult - colecta", hu: "Perselypénz", tipus: "tetel" },
  { sor: 8, kod: "101.04", ro: "Ajutoare primite de la credincioşi şi organizaţii religioase", hu: "Adományok hívektől, egyházi intézményektől", tipus: "tetel" },
  { sor: 9, kod: "101.05", ro: "Donații pt. masa domnului", hu: "Úrasztali adományok", tipus: "tetel" },
  { sor: 10, kod: "101.06", ro: "Cont. pt. concesionarea şi îngrijirea locurilor din cimitire", hu: "Sírhelyek eladásából, bérleti díjából, gondozásából származó bevételek", tipus: "tetel" },
  { sor: 11, kod: "101.07", ro: "Contribuţia pt. susţinerea unit. Ierarhic superioare*", hu: "Központi járulékok - egyházmegyei bevétel", tipus: "tetel", egyhazmegyei: true },
  { sor: 12, kod: "101.08", ro: "Contr. pentru prestări servicii la parohii*", hu: "Egyházközségek fizetésalapja - emei bevétel", tipus: "tetel", egyhazmegyei: true },
  { sor: 13, kod: "102", ro: "Venituri pentru scopuri misionare, diaconice", hu: "Missziós és diakóniai célú bevételek", tipus: "csoport" },
  { sor: 14, kod: "102.01", ro: "Venituri cu scop misionar - tineret", hu: "Gyerek és ifjúsági tevékenységek bevételei", tipus: "tetel" },
  { sor: 15, kod: "102.02", ro: "Venituri cu scop misionar - asoc. femeilor crestine", hu: "Nőszövetségi tevékenységek bevételei", tipus: "tetel" },
  { sor: 16, kod: "102.03", ro: "Venituri cu scop misionar - asoc. presbiterilor", hu: "Presbiterszövetségi tevékenységek bevételei", tipus: "tetel" },
  { sor: 17, kod: "102.04", ro: "Donaţii pentru scopuri diaconice", hu: "Diakóniai célú adományok", tipus: "tetel" },
  { sor: 18, kod: "102.05", ro: "Donatii pt scopuri misionare", hu: "Missziós célú adományok", tipus: "tetel" },
  { sor: 19, kod: "102.06", ro: "Donatii pt studenti de la teologie", hu: "Legátumok - adományok teológiai hallgatók támogatására", tipus: "tetel" },
  { sor: 20, kod: "103", ro: "Alte venituri", hu: "Más bevételek", tipus: "csoport" },
  { sor: 21, kod: "103.01", ro: "Alte donaţii", hu: "Segélyszervezetektől, alapítványoktól, helyi szervezetektől származó adományok", tipus: "tetel" },
  { sor: 22, kod: "103.02", ro: "Incasări proiecte", hu: "Pályázatokból", tipus: "tetel" },
  { sor: 23, kod: "103.03", ro: "Din alte surse", hu: "Más bevételek", tipus: "tetel" },
  { sor: 24, kod: "103.04", ro: "Dobândă bancară, diferentă curs valutar, venituri din dividende si obligatiuni", hu: "Banki kamatok, árfolyam nyereségek, kötvények jövedelme, osztalékok", tipus: "tetel" },
  { sor: 25, kod: "103.05", ro: "Pt. participare la conferinţe", hu: "Hozzájárulás konferenciák és szeretetvendégségek szervezéséhez", tipus: "tetel" },
  { sor: 26, kod: "103.06", ro: "Distribuirea tipăriturilor", hu: "Iratterjesztés - bevétel", tipus: "tetel" },
  { sor: 27, kod: "103.07", ro: "Din valorificarea unor bunuri si vânzare unori actiuni", hu: "Javak és részvények értékesítéséből", tipus: "tetel" },
  { sor: 28, kod: "103.08", ro: "Rambursări", hu: "Számlavisszatérítések", tipus: "tetel" },
  { sor: 29, kod: "103.09", ro: "Din sponsorizări", hu: "Szponzortámogatások, adók 3,5 %-a", tipus: "tetel" },
  { sor: 30, kod: "104", ro: "Venituri din activităţi anexe", hu: "Gazdasági tevékenységből származó bevételek", tipus: "csoport" },
  { sor: 31, kod: "104.01", ro: "Activităţi agricole", hu: "Mezőgazdasági jövedelem", tipus: "tetel" },
  { sor: 32, kod: "104.02", ro: "Activităţi silvice", hu: "Erdőgazdálkodási jövedelem", tipus: "tetel" },
  { sor: 33, kod: "104.03", ro: "Alte venituri din activităţi anexe", hu: "Más gazdasági bevételek", tipus: "tetel" },
  { sor: 34, kod: "104.04", ro: "Venit din închirierea clădirilor", hu: "Épületek bérjövedelme", tipus: "tetel" },
  { sor: 35, kod: "104.05", ro: "Venit din închirierea terenurilor", hu: "Területek bérjövedelme", tipus: "tetel" },
  { sor: 36, kod: "x", ro: "Total venituri proprii", hu: "Saját bevételek összesen", tipus: "osszeg" },
  { sor: 37, kod: "105", ro: "Subvenţii primite", hu: "Szubvenciók", tipus: "csoport" },
  { sor: 38, kod: "105.01", ro: "De la unităţi din cadrul cultului", hu: "Más egyházi intézményektől kapott támogatás", tipus: "tetel" },
  { sor: 39, kod: "105.02", ro: "Subvenţii de la stat", hu: "Állami intézménytől kapott támogatás (APIA, stb.)", tipus: "tetel" },
  { sor: 40, kod: "105.03", ro: "Subvenţii primite pt. salarii*", hu: "Kongrua és járulékai", tipus: "tetel", egyhazmegyei: true },
  { sor: 41, kod: "x", ro: "Total", hu: "Összesen", tipus: "osszeg" },
  { sor: 42, kod: "106", ro: "Încasări pentru alte unităţi din cadrul cultelor", hu: "Bevételek más egyházi intézmények részére – átmeneti tételek", tipus: "csoport" },
  { sor: 43, kod: "106.01", ro: "Alte încasări", hu: "Bevételek más egyházi intézmények részére", tipus: "tetel" },
  { sor: 44, kod: "106.02", ro: "Asigurari*", hu: "Biztosítások - bevétel", tipus: "tetel", egyhazmegyei: true },
  { sor: 45, kod: "106.03", ro: "Pt. fond misionar*", hu: "Missziói segélyek", tipus: "tetel", egyhazmegyei: true },
  { sor: 46, kod: "106.04", ro: "Cota 10% din chirii*", hu: "Bérjövedelmek 10%-a", tipus: "tetel", egyhazmegyei: true },
  { sor: 47, kod: "106.05", ro: "Încasări pt. parohii*", hu: "Bevételek egyházközségek részére", tipus: "tetel", egyhazmegyei: true },
  { sor: 48, kod: "106.06", ro: "Încasări pt. unităţi ierarhice superioare*", hu: "Bevételek a felsőbb egyházi intézmények részére", tipus: "tetel", egyhazmegyei: true },
  { sor: 49, kod: "107", ro: "Credite", hu: "Hitelek", tipus: "csoport" },
  { sor: 50, kod: "107.01", ro: "Credite primite", hu: "Kapott hitelek", tipus: "tetel" },
  { sor: 51, kod: "107.02", ro: "Restituiri din credite", hu: "Visszakapott hitelek", tipus: "tetel" },
  { sor: 52, kod: "x", ro: "Total încasări", hu: "Összbevétel", tipus: "osszeg" },
  { sor: 53, kod: "201", ro: "Cheltuieli de funcţionare", hu: "Működési költégek", tipus: "csoport" },
  { sor: 54, kod: "201.01", ro: "Contr. pentru prestări servicii efectuate către protopopiat", hu: "Fizetés alap", tipus: "tetel" },
  { sor: 55, kod: "201.02", ro: "Cheltuieli de întreţinere (încălzire iluminat apă etc.)", hu: "Közköltségek (fűtés, világítás, víz stb.)", tipus: "tetel" },
  { sor: 56, kod: "201.03", ro: "Chirii", hu: "Házbérek", tipus: "tetel" },
  { sor: 57, kod: "201.04", ro: "Impozite, taxe, şi asigurări ADAS", hu: "Épületadó, földadó biztosítás", tipus: "tetel" },
  { sor: 58, kod: "201.05", ro: "Mijloace de transport", hu: "Szállítóeszközök üzemeltetési költségei", tipus: "tetel" },
  { sor: 59, kod: "201.06", ro: "Diurnă, cheltuieli de deplasare", hu: "Napidíj, utazási költségek", tipus: "tetel" },
  { sor: 60, kod: "201.07", ro: "Poştă, telefon, internet", hu: "Posta, telefon, internet", tipus: "tetel" },
  { sor: 61, kod: "201.08", ro: "Articole de birotică și papetărie", hu: "Irodaszerek, nyomtatványok", tipus: "tetel" },
  { sor: 62, kod: "201.09", ro: "Alte materiale", hu: "Fogyóanyagok, más anyagok", tipus: "tetel" },
  { sor: 63, kod: "201.10", ro: "Prestări şi servicii", hu: "Szolgáltatások költségei", tipus: "tetel" },
  { sor: 64, kod: "201.11", ro: "Protocol", hu: "Protokoll", tipus: "tetel" },
  { sor: 65, kod: "201.12", ro: "Obiecte de inventar (de  mică valoare, scurtă durată)", hu: "Kis értékű leltári tárgyak beszerzése", tipus: "tetel" },
  { sor: 66, kod: "201.13", ro: "Reparaţii curente", hu: "Karbantartási kiadások", tipus: "tetel" },
  { sor: 67, kod: "201.14", ro: "Alte drepturi de retribuţie", hu: "Más javadalmak", tipus: "tetel" },
  { sor: 68, kod: "201.15", ro: "Salarii nete*", hu: "Nettó fizetések", tipus: "tetel", egyhazmegyei: true },
  { sor: 69, kod: "201.16", ro: "Impozit asupra drepturilor de retribuire*", hu: "Javadalmak utáni adó", tipus: "tetel", egyhazmegyei: true },
  { sor: 70, kod: "201.17", ro: "Contribuţii pentru asigurări sociale*", hu: "Társadalombiztosítás", tipus: "tetel", egyhazmegyei: true },
  { sor: 71, kod: "201.18", ro: "C.A.S.S.*", hu: "Egészségügyi biztosítás", tipus: "tetel", egyhazmegyei: true },
  { sor: 72, kod: "201.19", ro: "Contribuția asiguratorie pentru muncă - 2,25%*", hu: "Munkabiztosítási hozzájárulás - 2,25%", tipus: "tetel", egyhazmegyei: true },
  { sor: 73, kod: "202", ro: "Cheltuieli pentru scopuri misionare, diaconice", hu: "Missziós és diakóniai célú kiadások", tipus: "csoport" },
  { sor: 74, kod: "202.01", ro: "Cheltuieli cu scop misionar - tineret", hu: "Gyerek és ifjúsági tevékenységek kiadásai", tipus: "tetel" },
  { sor: 75, kod: "202.02", ro: "Cheltuieli cu scop misionar - asoc. femeilor crestine", hu: "Nőszövetségi tevékenységek kiadásai", tipus: "tetel" },
  { sor: 76, kod: "202.03", ro: "Cheltuieli cu scop misionar - asoc. presbiterilor", hu: "Presbiterszövetségi tevékenységek kiadásai", tipus: "tetel" },
  { sor: 77, kod: "202.04", ro: "Plăti pentru alte parohii", hu: "Egyházközségek, vagy más egyházi intézmények támogatása", tipus: "tetel" },
  { sor: 78, kod: "202.05", ro: "Cheltuieli pentru scopuri diaconice", hu: "Kiadások diakóniai célokra", tipus: "tetel" },
  { sor: 79, kod: "202.06", ro: "Cheltuieli pentru scopuri misionare", hu: "Missziós célú kiadások", tipus: "tetel" },
  { sor: 80, kod: "202.07", ro: "Ajutoare pt studentii de la teologie", hu: "Teológiai hallgatók tanulmányi segélye - legátumok", tipus: "tetel" },
  { sor: 81, kod: "202.08", ro: "Ajutoare acordate credincioşilor", hu: "Egyháztagok segélyezése", tipus: "tetel" },
  { sor: 82, kod: "203", ro: "Alte cheltuieli privind activitatea de cult", hu: "Más egyházi tevékenységek kiadásai", tipus: "csoport" },
  { sor: 83, kod: "203.01", ro: "Sprijinirea unor acţiuni social culturale", hu: "Szociális-kulturális tevékenységek támogatása", tipus: "tetel" },
  { sor: 84, kod: "203.02", ro: "Alte cheltuieli", hu: "Más kiadások", tipus: "tetel" },
  { sor: 85, kod: "203.03", ro: "Comisioane, pierderi curs valutar, pierderi din vânzari certificate si obligatiuni", hu: "Kezelési költségek, árfolyam veszteségek, kötvényeladási veszteségek", tipus: "tetel" },
  { sor: 86, kod: "203.04", ro: "Cheltuieli pt. conferinţe", hu: "Konferenciák és szeretetvendégségek költségei", tipus: "tetel" },
  { sor: 87, kod: "203.05", ro: "Distribuirea tipăriturilor", hu: "Iratterjesztés - kiadás", tipus: "tetel" },
  { sor: 88, kod: "203.06", ro: "Contribuţii pt. susţinerea unităţii ierarhic superioare", hu: "Központi járulékok", tipus: "tetel" },
  { sor: 89, kod: "203.07", ro: "Contribuţia centrală 10% din chirii", hu: "Bérjövedelmek 10%-a központi járulékba", tipus: "tetel" },
  { sor: 90, kod: "204", ro: "Cheltuieli pentru activităţi anexe", hu: "Gazdasági tevékenységek költségei", tipus: "csoport" },
  { sor: 91, kod: "204.01", ro: "Activităţi agricole", hu: "Mezőgazdasági kiadások", tipus: "tetel" },
  { sor: 92, kod: "204.02", ro: "Activităţi silvice", hu: "Erdőgazdálkodási kiadások", tipus: "tetel" },
  { sor: 93, kod: "204.03", ro: "Alte cheltuieli din activităţi anexe", hu: "Más gazdasági kiadások", tipus: "tetel" },
  { sor: 94, kod: "204.04", ro: "Întreţinerea spaţiilor locative sau cu alte destinaţii închiriate", hu: "Bérbeadott épületek javítása és karbantartása", tipus: "tetel" },
  { sor: 95, kod: "x", ro: "Total cheltuieli pentru activitate propriu zisă", hu: "Saját tevékenységek költségei", tipus: "osszeg" },
  { sor: 96, kod: "205", ro: "Investiţii", hu: "Beruházások", tipus: "csoport" },
  { sor: 97, kod: "205.01", ro: "Investiţii noi", hu: "Új beruházások", tipus: "tetel" },
  { sor: 98, kod: "205.02", ro: "Reparaţii capitale", hu: "Általános javítások", tipus: "tetel" },
  { sor: 99, kod: "x", ro: "Total", hu: "Saját kiadások összesen", tipus: "osszeg" },
  { sor: 100, kod: "x", ro: "EXCEDENT", hu: "BEVÉTEL TÖBBLET", tipus: "osszeg" },
  { sor: 101, kod: "x", ro: "DEFICIT", hu: "KIADÁSI TÖBBLET", tipus: "osszeg" },
  { sor: 102, kod: "206", ro: "Plăţi pentru alte unităţi din cadrul cultelor", hu: "Kiadások más egyházi intézmények részére – átmeneti tételek", tipus: "csoport" },
  { sor: 103, kod: "206.01", ro: "Alte plăţi", hu: "Kiadás más egyházi intézmény részére", tipus: "tetel" },
  { sor: 104, kod: "206.02", ro: "Asigurari*", hu: "Biztosítások - kiadás", tipus: "tetel", egyhazmegyei: true },
  { sor: 105, kod: "206.03", ro: "Plăţi pt. fd. misionar*", hu: "Kifizetett missziói segélyek", tipus: "tetel", egyhazmegyei: true },
  { sor: 106, kod: "206.04", ro: "Cota 10% din chirii*", hu: "Kifizetett bérjövedelmek 10%-a", tipus: "tetel", egyhazmegyei: true },
  { sor: 107, kod: "206.05", ro: "Plăţi pt. parohii*", hu: "Kiadások egyházközségek részére", tipus: "tetel", egyhazmegyei: true },
  { sor: 108, kod: "206.06", ro: "Plăţi pt. unităţi ierarhice superioare*", hu: "Kiadások a felsőbb egyházi intézmények részére", tipus: "tetel", egyhazmegyei: true },
  { sor: 109, kod: "207", ro: "Credite", hu: "Hitelek", tipus: "csoport" },
  { sor: 110, kod: "207.01", ro: "Rambursări de credite", hu: "Törlesztett hitelek", tipus: "tetel" },
  { sor: 111, kod: "207.02", ro: "Acordări de credite", hu: "Kiadott hitelek", tipus: "tetel" },
  { sor: 112, kod: "x", ro: "Plăţi totale", hu: "Kiadások összesen", tipus: "osszeg" },
  { sor: 113, kod: "x", ro: "Sold la finele anului", hu: "Pénztári és banki egyenleg az év végén", tipus: "osszeg" },
  { sor: 114, kod: "x", ro: "Casa", hu: "Készpénz egyenleg", tipus: "szamla" },
  { sor: 115, kod: "x", ro: "Banca", hu: "Banki egyenleg", tipus: "szamla" },
  { sor: 116, kod: "x", ro: "Datorii", hu: "Tartozások", tipus: "csoport" },
  { sor: 117, kod: "x", ro: "Contribuţii pentru susţinerea unităţii ierarhic superioare", hu: "Központi járulék", tipus: "kezi" },
  { sor: 118, kod: "x", ro: "Contribuţia centrală 10% din chirii", hu: "Bérjövedelmek 10%-a központi járulékba", tipus: "kezi" },
  { sor: 119, kod: "x", ro: "Contribuţii pentru prestări servicii efectuate către protopopiat", hu: "Fizetés alap", tipus: "kezi" },
  { sor: 120, kod: "x", ro: "Întreţinere (încălzire, iluminat, apă, etc.)", hu: "Közköltségek (fűtés, világítás, víz stb.)", tipus: "kezi" },
  { sor: 121, kod: "x", ro: "Retribuţii*", hu: "Javadalmak", tipus: "kezi", egyhazmegyei: true },
  { sor: 122, kod: "x", ro: "Impozit asupra drepturilor de retribuire*", hu: "Javadalmak utáni adó", tipus: "kezi", egyhazmegyei: true },
  { sor: 123, kod: "x", ro: "Contribuţii pentru asigurări sociale*", hu: "Társadalombiztosítás", tipus: "kezi", egyhazmegyei: true },
  { sor: 124, kod: "x", ro: "C.A.S.S.*", hu: "Egészségügyi biztosítás", tipus: "kezi", egyhazmegyei: true },
  { sor: 125, kod: "x", ro: "Contribuția asiguratorie pentru muncă - 2,25%*", hu: "Munkabiztosítási hozzájárulás - 2,25%", tipus: "kezi", egyhazmegyei: true },
  { sor: 126, kod: "x", ro: "Credite primite", hu: "Kapott hitelek", tipus: "kezi" },
  { sor: 127, kod: "x", ro: "Alte datorii", hu: "Más tartozások", tipus: "kezi" },
  { sor: 128, kod: "x", ro: "Creanţe", hu: "Kintlevőségek", tipus: "csoport" },
  { sor: 129, kod: "x", ro: "Contribuţii pentru susţinerea unităţii ierarhic superioare*", hu: "Központi járulék", tipus: "kezi", egyhazmegyei: true },
  { sor: 130, kod: "x", ro: "Contribuţii pentru prestări servicii la parohii*", hu: "Bevételek az egyházközségek saját alapjából", tipus: "kezi", egyhazmegyei: true },
  { sor: 131, kod: "x", ro: "Închirieri", hu: "Bérjövedelmek", tipus: "kezi" },
  { sor: 132, kod: "x", ro: "Acordări de credite", hu: "Kiadott hitelek", tipus: "kezi" },
  { sor: 133, kod: "x", ro: "Alte creanţe", hu: "Más kinnlevőségek", tipus: "kezi" },
  { sor: 134, kod: "x", ro: "Sold", hu: "Záróegyenleg", tipus: "osszeg" },
];

/** Csoportsor -> [első, utolsó] sorszám: a csoport összege a közbeeső sorok összege. */
export const CSOPORTOK: Record<number, [number, number]> = {
  4: [5, 12],
  13: [14, 19],
  20: [21, 29],
  30: [31, 35],
  37: [38, 40],
  42: [43, 48],
  49: [50, 51],
  53: [54, 72],
  73: [74, 81],
  82: [83, 89],
  90: [91, 94],
  96: [97, 98],
  102: [103, 108],
  109: [110, 111],
  116: [117, 127],
  128: [129, 133],
};

/** Összegző sor -> a belefoglalt sorok. */
export const OSSZEGEK: Record<number, number[]> = {
  1: [2, 3],
  36: [4, 13, 20, 30],
  41: [36, 37],
  52: [41, 42, 49],
  95: [53, 73, 82, 90],
  99: [95, 96],
  112: [99, 102, 109],
};

/** Az 1xx.xx / 2xx.xx kód -> a tábla sora. */
export const SOR_KOD_SZERINT: Map<string, SzamadasSor> = new Map(
  SZAMADAS_SOROK.filter((s) => s.tipus === "tetel").map((s) => [s.kod, s]),
);

/** Könyvelhető tétel-e (létezik ilyen kódú bevételi/kiadási tétel). */
export function ismertTetelKod(kod: string): boolean {
  return SOR_KOD_SZERINT.has(kod);
}

/** A tétel bevételi (1xx) vagy kiadási (2xx) oldalon van-e. */
export function tetelIrany(kod: string): "BEVETEL" | "KIADAS" | null {
  if (!ismertTetelKod(kod)) return null;
  return kod.startsWith("1") ? "BEVETEL" : "KIADAS";
}
