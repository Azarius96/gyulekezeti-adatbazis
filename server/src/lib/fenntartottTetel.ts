/**
 * Az egyházmegye számára fenntartott költségvetési tételek (Adatok_2027.xlsx, "Szamadas" munkalap, Q97:Q101 és a Q105:Q211
 * feltételei) és az egyházmegye -> típus megfeleltetés (Koltsegvetes X1:Z25).
 *
 * Típusok: 1 = Erdélyi egyházkerület egyházmegyéi, 2 = Kolozsvári egyházmegye (kongrua és nettó fizetések elérhetők),
 * 3 = helyben számolt fizetések (egyik egyházmegyéhez sincs rendelve, kézzel választható), 4 = Királyhágómelléki egyházkerület
 * (minden tétel elérhető). Egy tétel akkor könyvelhető/tervezhető az egyházközségnél, ha az egyházmegye típusa NAGYOBB a
 * tételhez tartozó küszöbnél; különben a hivatalos üzenet: "Egyházmegye részére fenntartott tétel, egyházközség ide nem
 * tervezhet."
 *
 * NYITOTT KÉRDÉS, EXPLICIT SZABÁLY (3. típus): a 105.03 és a 201.15-201.19 tételek az Excelben a "3 = helyben számolt fizetések"
 * típushoz kötöttek: ilyen egyházközség a fizetéseket maga számolja, ezért ide tervezhet/könyvelhet, függetlenül attól, melyik
 * egyházmegyéhez tartozik. Ez a besorolás az adatbázisban NEM létezik (az egyházmegyéből nem következik, és a gyülekezet adatlapján
 * nincs ilyen mező), ezért az EGYHAZMEGYE_TIPUS tábla a 3-as típust sosem adja vissza. Következmények:
 *  - ISMERT egyházmegyénél a tiltás a táblázat szerint érvényesül (Erdélyi egyházmegyék: 1, Kolozsvári: 2, Királyhágómelléki: 4); egy
 *    "helyben számolt" egyházközség a saját egyházmegyéje típusa szerint kaphatja a tiltást, amíg nincs külön jelölőmező;
 *  - ISMERETLEN egyházmegyénél (hiányzó név, nem felismert név, nincs kerület) SEMMI sem tiltható: az `ismert` hamis, a hívók
 *    (konyveles.routes.ts: tétel felvitele, költségvetés mentése, fejléc) ilyenkor nem kényszerítik ki a tiltást, a felületen csak a
 *    "*" jelzés marad. A típus ilyenkor az alapértelmezett 1, amely kizárólag a jelzéshez használatos, tiltáshoz soha.
 * Ha a 3-as típus bevezetésre kerül (pl. gyülekezeti jelölő), csak az `egyhazmegyeTipus` kimenetét kell kiegészíteni.
 */

export const FENNTARTOTT_UZENET = "Egyházmegye részére fenntartott tétel, egyházközség ide nem tervezhet.";

/** tételkód -> küszöb (a típusnak ennél nagyobbnak kell lennie). */
export const FENNTARTOTT_KUSZOB: Record<string, number> = {
  "101.07": 3,
  "101.08": 3,
  "105.03": 1,
  "106.02": 3,
  "106.03": 3,
  "106.04": 3,
  "106.05": 3,
  "106.06": 3,
  "201.15": 1,
  "201.16": 2,
  "201.17": 2,
  "201.18": 2,
  "201.19": 2,
  "206.02": 3,
  "206.03": 3,
  "206.04": 3,
  "206.05": 3,
  "206.06": 3,
};

/** Az egyházmegye neve (ékezetek és kisbetű-nagybetű nélkül, az első szó) -> típus. */
const EGYHAZMEGYE_TIPUS: Record<string, number> = {
  brassoi: 1, desi: 1, erdovideki: 1, gorgenyi: 1, hunyadi: 1, kalotaszegi: 1, "kezdi-orbai": 1, kolozsvari: 2,
  kukulloi: 1, enyedi: 1, kezdi: 1, orbai: 1, udvarhelyi: 1, mezosegi: 1, erdovidek: 1, marosi: 1, "maros-mezosegi": 1, nagyenyedi: 1, sepsi: 1, szekelyudvarhelyi: 1, tordai: 1,
  aradi: 4, bihari: 4, ermelleki: 4, nagybanyai: 4, nagykarolyi: 4, szatmari: 4, szilagysomlyoi: 4, temesvari: 4, zilahi: 4,
};

const egyszerusit = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/**
 * Az egyházmegye (és a kerület) nevéből a típus. `ismert`: hamis, ha az egyházmegyét nem ismerjük fel - ilyenkor az Erdélyi
 * kerület alapértelmezése (1) érvényes, de a tiltás nem kényszeríthető ki (csak a "*" jelzés marad).
 */
export function egyhazmegyeTipus(egyhazmegyeNev: string | null | undefined, keruletNev?: string | null): { tipus: number; ismert: boolean } {
  const kerulet = egyszerusit(keruletNev ?? "");
  const nev = egyszerusit(egyhazmegyeNev ?? "");
  const elsoSzo = nev.split(/\s+/)[0] ?? "";
  if (elsoSzo && EGYHAZMEGYE_TIPUS[elsoSzo] !== undefined) return { tipus: EGYHAZMEGYE_TIPUS[elsoSzo], ismert: true };
  // az egyházmegye neve nem ismert, de a kerület igen: a Királyhágómelléki kerületben minden tétel elérhető (4)
  if (kerulet.includes("kiralyhago")) return { tipus: 4, ismert: true };
  return { tipus: 1, ismert: false };
}

/** A hivatalos fejléc kerület-neve: a gyülekezet egyházmegyéjének kerülete (adatbázis), ennek hiányában az egyházmegye neve szerint. */
export function keruletFejlec(keruletNev: string | null | undefined, egyhazmegyeNev: string | null | undefined): string {
  const k = egyszerusit(keruletNev ?? "");
  if (k.includes("kiralyhago")) return "KIRÁLYHÁGÓMELLÉKI REFORMÁTUS EGYHÁZKERÜLET";
  if (k.includes("erdelyi")) return "ERDÉLYI REFORMÁTUS EGYHÁZKERÜLET";
  const { tipus, ismert } = egyhazmegyeTipus(egyhazmegyeNev);
  return ismert && tipus === 4 ? "KIRÁLYHÁGÓMELLÉKI REFORMÁTUS EGYHÁZKERÜLET" : "ERDÉLYI REFORMÁTUS EGYHÁZKERÜLET";
}

/** Az adott típusnál tiltott-e a tétel (az egyházmegye részére fenntartott). */
export function tetelTiltott(kod: string, tipus: number): boolean {
  const kuszob = FENNTARTOTT_KUSZOB[kod];
  return kuszob !== undefined && !(tipus > kuszob);
}

/** A tiltott tételkódok az adott típusnál. */
export function tiltottTetelek(tipus: number): string[] {
  return Object.keys(FENNTARTOTT_KUSZOB).filter((k) => tetelTiltott(k, tipus));
}
