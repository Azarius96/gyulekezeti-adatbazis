/**
 * IKTATÓ - tiszta (adatbázis nélküli) számítások és szabályok, az Iktato.xlsx "Iktato" lapjának képletei és ellenőrzései szerint.
 *
 * Az Excel szabályai:
 *  - Helyi iktatószám (D oszlop): az első sor 1; évváltáskor újra 1-ről indul; a "Válasz" megjegyzésű sor az ELŐZŐ sor
 *    iktatószámát kapja, minden más sor az előző + 1-et.
 *  - Dátum (F oszlop, adatellenőrzéssel): csak növekvő sorrendben vihető fel (nem lehet korábbi az eddigi legkésőbbi dátumnál;
 *    a válasz sem korábbi az előző sornál). Az Excel ezt kemény hibával tiltja ("Hiba! Ebbe az oszlopba csak dátumot lehet
 *    beírni, növekvő sorrendben"), ezért itt is elutasítjuk, nem csak figyelmeztetünk.
 *  - Lapok száma (L): egész szám, legalább 0 (üresen 1-nek számít).
 *  - Iratgyűjtői sorszám (Q): az évben, az adott iratgyűjtőben a sorok számlálója (COUNTIF) - a válasz sorok is számítanak.
 *
 * A mi kiegészítésünk: a sorok nem törölhetők, csak sztornózhatók (a sorszámozásban nem keletkezhet lyuk). A sztornó sor
 * megtartja az iktatószámát és az iratgyűjtői sorszámát, de a lapszámozásban 0 lapnak számít.
 */

export interface IktatoSor {
  id: string;
  sor: number;
  szam: number;
  datum: string; // YYYY-MM-DD
  valaszE: boolean;
  iratgyujto: string | null;
  gyujtoSorszam: number | null;
  lapok: number;
  sztorno: boolean;
}

const isoDay = /^\d{4}-\d{2}-\d{2}$/;

/** Valódi naptári nap-e (2027-02-30 nem az). */
export function ervenyesNap(s: string): boolean {
  if (!isoDay.test(s)) return false;
  const d = new Date(`${s}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const rendez = <T extends { sor: number }>(sorok: T[]): T[] => [...sorok].sort((a, b) => a.sor - b.sor);

export type Eredmeny<T> = ({ ok: true } & T) | { ok: false; hiba: string };

/**
 * A következő felvitel sorszáma és iktatószáma. Az első tétel iktatószáma 1; a válasz az előző sor számát kapja
 * (sztornózott sorra nem lehet válaszolni); egyébként az előző szám + 1.
 */
export function kovetkezoSzam(sorok: IktatoSor[], valaszE: boolean): Eredmeny<{ sor: number; szam: number }> {
  const r = rendez(sorok);
  const utolso = r[r.length - 1];
  if (!utolso) {
    if (valaszE) return { ok: false, hiba: "Válasz nem lehet az év első tétele: nincs előző irat, amelynek a számát megkapná" };
    return { ok: true, sor: 1, szam: 1 };
  }
  if (valaszE) {
    if (utolso.sztorno) return { ok: false, hiba: `A(z) ${utolso.szam}. iktatószámú utolsó tétel sztornózott, arra nem lehet válaszolni` };
    return { ok: true, sor: utolso.sor + 1, szam: utolso.szam };
  }
  return { ok: true, sor: utolso.sor + 1, szam: utolso.szam + 1 };
}

/**
 * Új tétel dátumának ellenőrzése: az évbe essen, és ne legyen korábbi az év eddigi legkésőbbi dátumánál (növekvő sorrend).
 * Hibaüzenetet ad, vagy null-t.
 */
export function ujDatumHiba(sorok: IktatoSor[], datum: string, ev: number): string | null {
  if (!ervenyesNap(datum)) return "Érvénytelen dátum";
  if (Number(datum.slice(0, 4)) !== ev) return `A dátum a(z) ${ev}. évre essen`;
  const legkesobbi = sorok.reduce<string | null>((m, s) => (m === null || s.datum > m ? s.datum : m), null);
  if (legkesobbi && datum < legkesobbi) {
    return `A dátum nem lehet korábbi az eddigi legkésőbbi dátumnál (${legkesobbi}): az iktatókönyvbe csak növekvő dátumsorrendben lehet felvinni. Az „Érkezés/küldés dátuma” az iktatás napja.`;
  }
  return null;
}

/** Meglévő tétel dátumának módosítása: maradjon az évben és a szomszédos sorok dátuma közé essen (a növekvő sorrend megmarad). */
export function datumModositasHiba(sorok: IktatoSor[], id: string, datum: string, ev: number): string | null {
  if (!ervenyesNap(datum)) return "Érvénytelen dátum";
  if (Number(datum.slice(0, 4)) !== ev) return `A dátum a(z) ${ev}. évre essen`;
  const r = rendez(sorok);
  const i = r.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const elozo = r[i - 1];
  const kovetkezo = r[i + 1];
  if (elozo && datum < elozo.datum) return `A dátum nem lehet korábbi az előző tétel dátumánál (${elozo.datum}): a dátumoknak növekvő sorrendben kell lenniük`;
  if (kovetkezo && datum > kovetkezo.datum) return `A dátum nem lehet későbbi a következő tétel dátumánál (${kovetkezo.datum}): a dátumoknak növekvő sorrendben kell lenniük`;
  return null;
}

/** A következő iratgyűjtői sorszám az évben az adott iratgyűjtőben (a sztornózott és a válasz sorok is számítanak, mint az Excel COUNTIF-je). */
export function kovetkezoGyujtoSorszam(sorok: IktatoSor[], kulcs: string): number {
  let max = 0;
  for (const s of sorok) if (s.iratgyujto === kulcs && s.gyujtoSorszam !== null && s.gyujtoSorszam > max) max = s.gyujtoSorszam;
  return max + 1;
}

/**
 * Az iratgyűjtő utólagos módosítása csak akkor engedett, ha ezzel nem keletkezik lyuk az iratgyűjtői sorszámozásban:
 * vagy még nem volt iratgyűjtője, vagy a régi iratgyűjtőben ő a legutolsó sorszámú. (Egyébként sztornózni és újra
 * felvinni kell, mert a már a papírra írt sorszámok nem változhatnak.)
 */
export function gyujtoValtasHiba(sorok: IktatoSor[], id: string, ujKulcs: string | null): string | null {
  const s = sorok.find((x) => x.id === id);
  if (!s || s.iratgyujto === ujKulcs) return null;
  if (s.iratgyujto === null || s.gyujtoSorszam === null) return null;
  const utolso = kovetkezoGyujtoSorszam(sorok, s.iratgyujto) - 1;
  if (s.gyujtoSorszam !== utolso) {
    return `Az iratgyűjtő utólag nem módosítható: az iratgyűjtői sorszám (${s.gyujtoSorszam}) nem a legutolsó, a módosítás lyukat hagyna a számozásban. Sztornózd a tételt, és vidd fel újra.`;
  }
  return null;
}

/** Az iratgyűjtőbe fűzött lapok folyamatos lapszámozása: soronként a "4" vagy "5-7" tartomány (az Excel "Lap szám" oszlopa). */
export function lapTartomanyok(sorok: IktatoSor[]): Map<string, string> {
  const ki = new Map<string, string>();
  const szamlalo = new Map<string, number>();
  const elozoSzoveg = new Map<string, string>();
  for (const s of rendez(sorok)) {
    if (s.iratgyujto === null) continue;
    const lapok = s.sztorno ? 0 : s.lapok;
    const tol = (szamlalo.get(s.iratgyujto) ?? 0) + 1;
    const ig = tol - 1 + lapok;
    szamlalo.set(s.iratgyujto, ig);
    // 0 lap: nem fogy lapszám, az előző tartomány ismétlődik (mint az Excelben)
    const szoveg = lapok === 0 ? (elozoSzoveg.get(s.iratgyujto) ?? "") : tol === ig ? String(ig) : `${tol}-${ig}`;
    elozoSzoveg.set(s.iratgyujto, szoveg);
    ki.set(s.id, szoveg);
  }
  return ki;
}

/** A számozás épségének ellenőrzése (tesztekhez és a "Ellenőrzés" jelzéshez): lyuk, ugrás, rossz válasz-szám. */
export function szamozasHibak(sorok: IktatoSor[]): string[] {
  const hibak: string[] = [];
  const r = rendez(sorok);
  r.forEach((s, i) => {
    if (s.sor !== i + 1) hibak.push(`A(z) ${i + 1}. sor sorszáma ${s.sor} (lyuk a sorokban)`);
    const elozo = r[i - 1];
    const vart = !elozo ? 1 : s.valaszE ? elozo.szam : elozo.szam + 1;
    if (s.szam !== vart) hibak.push(`A(z) ${s.sor}. sor iktatószáma ${s.szam}, a várt szám ${vart}`);
    if (elozo && s.datum < elozo.datum) hibak.push(`A(z) ${s.sor}. sor dátuma (${s.datum}) korábbi az előzőnél (${elozo.datum})`);
  });
  const gyujtok = new Map<string, number[]>();
  for (const s of r) {
    if (s.iratgyujto && s.gyujtoSorszam !== null) gyujtok.set(s.iratgyujto, [...(gyujtok.get(s.iratgyujto) ?? []), s.gyujtoSorszam]);
  }
  for (const [k, lista] of gyujtok) {
    const rendezett = [...lista].sort((a, b) => a - b);
    rendezett.forEach((n, i) => {
      if (n !== i + 1) hibak.push(`A(z) "${k}" iratgyűjtőben hiányzik vagy ismétlődik az iratgyűjtői sorszám (${i + 1}. helyen ${n} áll)`);
    });
  }
  return hibak;
}

/** Puha figyelmeztetések (nem tiltják a mentést). */
export function figyelmeztetesek(o: { datum: string; kuldoKelte: string | null; irany: "ERKEZETT" | "KULDOTT"; ma: string }): string[] {
  const f: string[] = [];
  if (o.datum > o.ma) f.push("Az érkezés/küldés dátuma a jövőben van.");
  if (o.kuldoKelte && o.irany === "ERKEZETT" && o.kuldoKelte > o.datum) f.push("A küldő keltezése későbbi, mint az érkezés dátuma.");
  return f;
}

/** "12 - 2027" (az Excel E oszlopa). */
export const iktatoszamSzoveg = (szam: number, ev: number) => `${szam} - ${ev}`;

/** Irattári jel: "iratgyűjtő száma / iratgyűjtői sorszám" (az Excel F oszlopa a nyomtatható iktatón), pl. "6/1 / 3". */
export function irattariJel(gyujtoSzam: string | null, gyujtoSorszam: number | null): string {
  if (!gyujtoSzam || gyujtoSorszam === null) return "";
  return `${gyujtoSzam} / ${gyujtoSorszam}`;
}
