/**
 * Rövid könyvelési szabályok költségvetési tételenként (az „Útmutató az EREK számadásához" alapján). Csak az egyértelműen
 * hozzárendelhető tételek szerepelnek; a többinél nincs súgósor.
 */
export const TETEL_SUGO: Record<string, string> = {
  "101.01": "Az egyháztagok által az egyházfenntartásra befizetett összegek.",
  "101.02": "Harangozási díjak és az alkalmi szolgálatokért (házasságkötés, temetés, keresztelés) megállapított díjak.",
  "101.03": "Perselypénz: a persely felbontása után jegyzőkönyv készül, és a jegyzőkönyv alapján nyugtát írunk.",
  "101.04": "Magánszemélyektől és egyházi intézményektől kapott adomány; névre szóló nyugta kell, névtelen nem írható. Nem ide: úrasztali, missziós és diakóniai adomány, felsőbb egyházi támogatás, szponzor-támogatás és az adó 3,5%-a.",
  "101.05": "Az úrasztalára adott pénzadományok.",
  "101.06": "A temető-szabályzat szerinti minden díj: sírnyitás, sírmegváltás, sírgondozás, ravatalozó használata.",
  "102.04": "Diakóniai munkára kapott hozzájárulás, támogatás, adomány.",
  "102.05": "Missziós munkára kapott hozzájárulás, támogatás, adomány.",
  "103.01": "Csak olyan adomány, amelyre nem adtunk le pályázatot.",
  "103.02": "Minden olyan pályázat összege, amelyre pályázati kérést adtunk be és elszámolással tartozunk.",
  "103.03": "Csak akkor, ha a bevétel a többi bevételi tétel egyikébe sem sorolható.",
  "103.04": "Egyszerű banki kamat, árfolyamnyereség (valuta átváltásakor), kötvények és részvények jövedelme.",
  "103.08": "A kifizetett közköltségi vagy más számlák visszatérítése (a bérlők, szolgálati lakásban lakók visszatérítése is).",
  "103.09": "Szponzortámogatási szerződés alapján kapott összeg és az adó 3,5%-a.",
  "104.04": "Bérleti szerződéssel kiadott épület bérjövedelme; a bérjövedelem 10%-át az egyházmegyén át be kell fizetni (203.07).",
  "104.05": "Bérbe adott területek bérjövedelme; ennek 10%-át nem kell befizetni.",
  "106.01": "Átmeneti tétel: másnak bevételezett, rögtön továbbadott összeg. A bevételnek és a kiadásnak (206.01) azonosnak kell lennie.",
  "107.01": "Kapott hitel; 2023 novembere óta a hitelt csak banki utalással lehet be- és visszafizetni.",
  "107.02": "Visszakapott hitel vagy elszámolásra adott előleg visszavétele; elszámoláskor a kiadást a megfelelő tételre könyveljük.",
  "201.02": "Közköltségek: gáz, villany, tűzifa, víz, csatornázás, szemét.",
  "201.04": "Csak épületek és területek adója és biztosítása; a gépkocsi biztosítása és adója a 201.05 tételhez kerül.",
  "201.05": "Saját tulajdonú, vagy ingyenes használati (comodat) / bérleti szerződéssel használt jármű fenntartási költsége; szerződés nélkül nem fizethető.",
  "201.10": "Szolgáltatások (kéményseprés, tűzoltósági, munkaügyi kiadások, szerződéses takarítás). Nem ide: javítási és építkezési munkák, catering, erdészeti számla.",
  "201.11": "Egyházközségi protokoll (kávé, víz, virág, koszorú). Nem ide: szeretetvendégség, konferencia, szövetségi rendezvény.",
  "201.12": "Kis értékű leltári tárgy: 2500 lejnél olcsóbb. A drágább eszköz alapeszköz (205.01). Mentéskor magától bekerül a leltárba, és a száma rákerül a kísérőívre.",
  "201.13": "Karbantartás: minden nem engedélyköteles javítás. Az engedélyköteles javítás az „Általános javítások” (205.02).",
  "202.08": "Egyháztag segélyezéséhez kell: kérés, a kérést megindokló dokumentáció és presbiteri határozat.",
  "203.03": "Bankköltség, kezelési díj, árfolyamveszteség, kötvény- vagy részvényeladási veszteség.",
  "203.04": "Konferenciák és szeretetvendégségek költsége (nem a protokoll tételhez).",
  "203.07": "Az épületek bérjövedelme után befizetett 10%; a területek után nem kell.",
  "205.01": "Új beruházás: épület, terület, valamint minden 2500 lejnél drágább eszköz (alapeszköz).",
  "205.02": "Engedélyköteles felújítás; az épület értékét a javítás befejezése és átadása után meg kell növelni a leltárban.",
  "206.01": "Csak annyit fizethetünk ki, amennyi a 106.01 tételen bevétel volt; a ki nem fizetett összeget a tartozásoknál fel kell tüntetni.",
  "207.01": "Törlesztett hitel; csak banki utalással. Az év végéig vissza nem fizetett összeget a tartozásoknál fel kell tüntetni.",
  "207.02": "Kiadott hitel: magánszemélynek nem adható, más egyházközségnek csak presbiteri határozattal. Elszámolásra előleg: legfeljebb 5000 lej / személy / nap.",
};

/** A könyvelés általános szabályai (Súgó 8–10. oldal és az útmutató), a Könyv fül lenyíló súgójához. */
export const KONYVELESI_SZABALYOK: { cim: string; pontok: string[] }[] = [
  {
    cim: "Kassza és bank között, számlák között",
    pontok: [
      "A kassza és a bankszámlák, illetve két bankszámla közti mozgást kétszer kell felkönyvelni (az egyik oldalon kiadásként, a másikon bevételként); az Átvezetés gomb ezt egyszerre teszi meg, 30x.xx / 40x.xx tételszámmal.",
      "A banki számlát a kivonat alapján vezessük; a kivonatot nyugodtan megvárhatjuk, nem kell azonnal felkönyvelni.",
      "A készpénzegyenleg 50 000 lejnél többre nem nőhet: átlépésnél 2 munkanapon belül le kell tenni a bankba.",
    ],
  },
  {
    cim: "Szerződéssel lekötött összegek a bankszámlán",
    pontok: [
      "Ha a bank a kamatot visszautalja a folyószámlára: a lekötést átvezetésként kell kivezetni a folyószámláról egy külön „szerződések nyilvántartója” számlára, a feloldást ugyanígy vissza.",
      "Tőkésített kamatnál (a kamat a lekötött összeg mellé íródik) a szerződés úgy kezelendő, mintha folyószámla lenne: a kamatot havonta (vagy lejáratkor) bevételként kell könyvelni.",
      "Lekötött összeg készpénzként: 1. a lekötés felbontása, 2. visszautalás a folyószámlára, 3. készpénzfelvétel a kasszába.",
      "Az előző évi egyenleghez kerül az előző vagy korábbi években lekötött szerződések összege is.",
    ],
  },
  {
    cim: "Valuta könyvelése",
    pontok: [
      "A valutás összeget mindig a beérkezés napján, a napi (Nemzeti Banki) árfolyamon átszámolva, lejben kell könyvelni, akkor is, ha a számlán valutában marad.",
      "Az átváltáskor keletkező árfolyam-különbséget bevételként (103.04) vagy veszteségként (203.03) kell könyvelni; ha kiürül a valutás számla, vagy elenyésző összeg marad rajta, ugyanígy.",
      "Minden év végén a valutás számlákon az év végi árfolyammal újra kell számolni a valuta értékét, és a különbözetet bevételként vagy kiadásként fel kell könyvelni (a számla „Év végi átértékelés” segítője ezt számolja).",
    ],
  },
];
