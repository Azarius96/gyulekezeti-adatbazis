/** Az Excel-kitöltés bemenete: az adatbázisból betöltött, az Excelhez szükséges adatok (a kitöltők adatbázist nem látnak). */

export interface GyulekezetAdat {
  /** teljes magyar név */
  nev: string;
  /** "Református Egyházközség" nélkül */
  rovid: string;
  /** román név "Parohia Reformată" nélkül */
  roRovid: string;
  egyhazmegyeRovid: string;
  lelkeszNev: string;
  gondnokNev: string;
  fogondnok: boolean;
}

export interface SzamlaAdat {
  id: string;
  /** "K" (kassza) vagy a bankszámla betűjele */
  kod: string;
  nev: string;
  bankNev: string | null;
  iban: string | null;
  valuta: string;
  /** az év eleji egyenleg lejben */
  kezdo: number;
}

export interface TetelAdat {
  szamlaId: string;
  datum: string;
  irany: "BEVETEL" | "KIADAS";
  osszeg: number;
  tetelKod: string | null;
  partnerSzamlaId: string | null;
  iratszam: string | null;
  iratTipus: string | null;
  nev: string | null;
  megjegyzes: string | null;
  magyarazat: string | null;
}

export interface JovahagyasAdat {
  /** KV0..KV3 vagy SZAMADAS */
  tipus: string;
  gyulesDatuma: string | null;
  hatarozatSzam: string | null;
  iktatoszam: string | null;
}

export interface KonyvelesAdat {
  szamlak: SzamlaAdat[];
  /** időrendben (dátum, sorrend) */
  tetelek: TetelAdat[];
  koltsegvetes: { verzio: number; tetelKod: string; osszeg: number }[];
  jovahagyasok: JovahagyasAdat[];
  kezi: { sor: number; osszeg: number }[];
}

export interface IktatoAdat {
  ev: number;
  sor: number;
  szam: number;
  datum: string;
  kuldoIktatoszam: string | null;
  kuldoKelte: string | null;
  cim: string;
  targy: string;
  iratgyujto: string | null;
  lapok: number;
  mellekletekSzama: number | null;
  elintezesDatuma: string | null;
  valaszE: boolean;
  megjegyzes: string | null;
  hivatkozas: string | null;
  sztorno: boolean;
  sztornoOk: string | null;
}

export interface UtalvanyAdat {
  tipus: "KIFIZETES" | "BEVETELEZES";
  sorszam: number;
  datum: string;
  nev: string | null;
  tisztseg: string | null;
  osszeg: number;
  cel: string | null;
  okmanyTipus: string | null;
  okmanySzeria: string | null;
  okmanySzam: string | null;
  sztorno: boolean;
}

export interface ElszamolasAdat {
  sorszam: number;
  datum: string;
  nev: string;
  jelleg: string | null;
  elolegOsszeg: number;
  sztorno: boolean;
  tetelek: { iratSzam: string | null; irat: string | null; iratDatum: string | null; kiallito: string | null; magyarazat: string | null; osszeg: number }[];
}

export interface RaktarCikkAdat {
  id: string;
  nev: string;
  megjegyzes: string | null;
  mertekEgyseg: string;
  egysegar: number;
}

export interface RaktarBizonylatAdat {
  ev: number;
  irany: "BEVETEL" | "KIADAS";
  sorszam: number;
  datum: string;
  partner: string | null;
  megjegyzes: string | null;
  sztorno: boolean;
  sorok: { cikkId: string; mennyiseg: number; megjegyzes: string | null }[];
}

export interface RaktarAdat {
  cikkek: RaktarCikkAdat[];
  /** minden év (a készletkönyv folyamatos), a kiválasztott év végéig */
  bizonylatok: RaktarBizonylatAdat[];
}

export interface LeltarTargyAdat {
  leltariSzam: number;
  csoport: "INGATLAN" | "INGOSAG" | "KIS_ERTEKU";
  megnevezes: string;
  leiras: string | null;
  mertekEgyseg: string;
  mennyiseg: number;
  egysegErtek: number;
  beszerzesDatuma: string | null;
  beszerzesModja: string | null;
  hely: string | null;
  megjegyzes: string | null;
  vedett: boolean;
  selejtezesek: { mennyiseg: number; hatarozatSzam: string; hatarozatDatuma: string; ok: string | null; sztorno: boolean }[];
}

/** A figyelmeztetések gyűjtője: ami az Excel korlátai miatt nem (vagy nem pontosan) vihető át, itt mindig látszik. */
export interface Jelentes {
  figyelmeztetesek: string[];
  /** a sablon kapacitásán túli sorok (külön CSV fájlba kerülnek, semmi nem vész el csendben) */
  kimaradt: { fajl: string; sorok: Record<string, unknown>[] }[];
}

export const ujJelentes = (): Jelentes => ({ figyelmeztetesek: [], kimaradt: [] });
