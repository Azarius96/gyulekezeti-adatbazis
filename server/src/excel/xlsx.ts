/**
 * Egy meglévő .xlsx sablon "sebészeti" kitöltése: csak a megadott cellák XML-je változik, a képletek, stílusok,
 * adatérvényesítések, lapvédelem, definiált nevek, megjegyzések és nyomtatási beállítások érintetlenek maradnak.
 * A képletek gyorsítótárazott eredményét eltávolítjuk, és a munkafüzet megnyitáskor mindent újraszámol.
 */
import { zipIr, zipOlvas, type ZipBejegyzes } from "./zip.js";

export function xmlEscape(s: string): string {
  return s
    // az XML-ben nem megengedett vezérlő karakterek (a sortörés és a tabulátor marad)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function xmlUnescape(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

export function oszlopSzam(betuk: string): number {
  let n = 0;
  for (const c of betuk) n = n * 26 + (c.charCodeAt(0) - 64);
  return n;
}

export function oszlopBetu(n: number): string {
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function hivatkozas(ref: string): { oszlop: number; sor: number } {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) throw new Error(`Hibás cellahivatkozás: ${ref}`);
  return { oszlop: oszlopSzam(m[1]), sor: Number(m[2]) };
}

/** Az Excel dátumértéke (1900-as rendszer) egy ÉÉÉÉ-HH-NN napból. */
export function excelNap(iso: string): number {
  const [e, h, n] = iso.slice(0, 10).split("-").map(Number);
  return Math.round((Date.UTC(e, h - 1, n) - Date.UTC(1899, 11, 30)) / 86400000);
}

/** Egy képlet relatív hivatkozásainak eltolása (megosztott képlet kibontásához és sorok folytatásához). */
export function kepletEltol(keplet: string, dSor: number, dOszlop: number): string {
  let ki = "";
  let i = 0;
  while (i < keplet.length) {
    const c = keplet[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < keplet.length) {
        if (keplet[j] === c) {
          if (keplet[j + 1] === c) j += 2;
          else break;
        } else j++;
      }
      ki += keplet.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    const elozo = i > 0 ? keplet[i - 1] : "";
    if ((c === "$" || /[A-Z]/.test(c)) && !/[A-Za-z0-9_.]/.test(elozo)) {
      const m = /^(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(!.])/.exec(keplet.slice(i));
      if (m) {
        const oszlop = m[1] ? m[2] : oszlopBetu(oszlopSzam(m[2]) + dOszlop);
        const sor = m[3] ? m[4] : String(Number(m[4]) + dSor);
        ki += `${m[1]}${oszlop}${m[3]}${sor}`;
        i += m[0].length;
        continue;
      }
      const szo = /^\$?[A-Za-z_][A-Za-z0-9_.]*/.exec(keplet.slice(i));
      if (szo) {
        ki += szo[0];
        i += szo[0].length;
        continue;
      }
    }
    ki += c;
    i++;
  }
  return ki;
}

export type CellaErtek = { tipus: "ures" } | { tipus: "szam"; ertek: number } | { tipus: "szoveg"; ertek: string } | { tipus: "keplet"; keplet: string };

interface Sor {
  attr: string;
  /** a sor belső XML-je, amíg nem nyúltunk a celláihoz */
  nyers: string;
  cellak: Map<number, string> | null;
}

const CELLA_RE = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

function attrib(tag: string, nev: string): string | null {
  const m = new RegExp(`(?:^|\\s)${nev}="([^"]*)"`).exec(tag);
  return m ? m[1] : null;
}

export class Lap {
  private elo = "";
  private uto = "";
  private sorok = new Map<number, Sor>();
  private modosult = false;

  constructor(
    private xml: string,
    private kozosSzovegek: () => string[],
  ) {
    const m = /<sheetData\s*\/>|<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/.exec(xml);
    if (!m) throw new Error("A munkalapon nincs sheetData");
    this.elo = xml.slice(0, m.index);
    this.uto = xml.slice(m.index + m[0].length);
    for (const s of (m[1] ?? "").matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const r = Number(attrib(s[1], "r"));
      this.sorok.set(r, { attr: s[1], nyers: s[2] ?? "", cellak: null });
    }
  }

  private sor(r: number): Sor {
    let s = this.sorok.get(r);
    if (!s) {
      s = { attr: ` r="${r}"`, nyers: "", cellak: new Map() };
      this.sorok.set(r, s);
    }
    if (!s.cellak) {
      s.cellak = new Map();
      for (const c of s.nyers.matchAll(CELLA_RE)) {
        const ref = attrib(c[1], "r")!;
        s.cellak.set(hivatkozas(ref).oszlop, c[0]);
      }
    }
    return s;
  }

  private nyersCella(ref: string): string | null {
    const { oszlop, sor } = hivatkozas(ref);
    if (!this.sorok.has(sor)) return null;
    return this.sor(sor).cellak!.get(oszlop) ?? null;
  }

  /** A cella tartalma (a sablon feliratainak, képleteinek kiolvasásához). */
  olvas(ref: string): CellaErtek {
    const c = this.nyersCella(ref);
    if (!c) return { tipus: "ures" };
    const nyito = /^<c\b([^>]*?)\/?>/.exec(c)![1];
    const f = /<f\b[^>]*?(?:\/>|>([\s\S]*?)<\/f>)/.exec(c);
    if (f) return { tipus: "keplet", keplet: xmlUnescape(f[1] ?? "") };
    const t = attrib(nyito, "t");
    if (t === "inlineStr") return { tipus: "szoveg", ertek: szovegReszek(c) };
    const v = /<v>([\s\S]*?)<\/v>/.exec(c)?.[1];
    if (v === undefined) return { tipus: "ures" };
    if (t === "s") return { tipus: "szoveg", ertek: this.kozosSzovegek()[Number(v)] ?? "" };
    if (t === "str") return { tipus: "szoveg", ertek: xmlUnescape(v) };
    return { tipus: "szam", ertek: Number(v) };
  }

  /** A lap összes cellája, amely kézzel beírt értéket (nem képletet) tartalmaz: hivatkozás és stílusindex. */
  allandok(): { ref: string; stilus: number }[] {
    const ki: { ref: string; stilus: number }[] = [];
    for (const r of this.sorok.keys()) {
      for (const c of this.sor(r).cellak!.values()) {
        const nyito = /^<c\b([^>]*?)\/?>/.exec(c)![1];
        if (/<f[\s>/]/.test(c) || !/<(v|is)\b/.test(c)) continue;
        ki.push({ ref: attrib(nyito, "r")!, stilus: Number(attrib(nyito, "s") ?? 0) });
      }
    }
    return ki;
  }

  szoveg(ref: string): string {
    const c = this.olvas(ref);
    return c.tipus === "szoveg" ? c.ertek : c.tipus === "szam" ? String(c.ertek) : "";
  }

  private beir(ref: string, tartalom: (stilus: string) => string) {
    const { oszlop, sor } = hivatkozas(ref);
    const s = this.sor(sor);
    const regi = s.cellak!.get(oszlop);
    let stilus = "";
    if (regi) {
      const nyito = /^<c\b([^>]*?)\/?>/.exec(regi)![1];
      const st = attrib(nyito, "s");
      if (st !== null) stilus = ` s="${st}"`;
      const mester = /<f\b[^>]*\bt="shared"[^>]*\bref="[^"]*"[^>]*?(?:\/>|>[\s\S]*?<\/f>)/.exec(regi);
      if (mester) this.megosztottKibont(attrib(mester[0].slice(2, mester[0].indexOf(">")), "si")!);
    } else {
      // új cellánál a sor alapértelmezett stílusa érvényes
      const st = attrib(s.attr, "s");
      if (st !== null && attrib(s.attr, "customFormat") === "1") stilus = ` s="${st}"`;
    }
    s.cellak!.set(oszlop, tartalom(stilus));
    s.attr = s.attr.replace(/\sspans="[^"]*"/, "");
    this.modosult = true;
  }

  /** Egy megosztott képlet minden cellájába a saját (eltolt) képletét írja, hogy a fő cella felülírható legyen. */
  private megosztottKibont(si: string) {
    const jel = `si="${si}"`;
    let mesterKeplet = "";
    let mesterRef = { oszlop: 0, sor: 0 };
    const erintett: { sor: number; oszlop: number }[] = [];
    for (const [r, s] of this.sorok) {
      const van = s.cellak ? [...s.cellak.values()].some((c) => c.includes(jel)) : s.nyers.includes(jel);
      if (!van) continue;
      for (const [o, c] of this.sor(r).cellak!) {
        const f = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(c);
        if (!f || attrib(f[1], "t") !== "shared" || attrib(f[1], "si") !== si) continue;
        if (attrib(f[1], "ref") !== null) {
          mesterKeplet = xmlUnescape(f[2] ?? "");
          mesterRef = { oszlop: o, sor: r };
        }
        erintett.push({ sor: r, oszlop: o });
      }
    }
    for (const e of erintett) {
      const s = this.sor(e.sor);
      const uj = xmlEscape(kepletEltol(mesterKeplet, e.sor - mesterRef.sor, e.oszlop - mesterRef.oszlop));
      s.cellak!.set(e.oszlop, s.cellak!.get(e.oszlop)!.replace(/<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/, () => `<f>${uj}</f>`));
    }
    this.modosult = true;
  }

  irSzam(ref: string, n: number) {
    if (!Number.isFinite(n)) throw new Error(`Nem véges szám: ${ref}`);
    this.beir(ref, (s) => `<c r="${ref}"${s}><v>${n}</v></c>`);
  }

  irSzoveg(ref: string, szoveg: string | null | undefined) {
    if (szoveg === null || szoveg === undefined || szoveg === "") return this.urit(ref);
    this.beir(ref, (s) => `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(szoveg.slice(0, 32000))}</t></is></c>`);
  }

  irDatum(ref: string, iso: string | null | undefined) {
    if (!iso) return this.urit(ref);
    this.irSzam(ref, excelNap(iso));
  }

  irKeplet(ref: string, keplet: string) {
    this.beir(ref, (s) => `<c r="${ref}"${s}><f>${xmlEscape(keplet)}</f></c>`);
  }

  /** A `minta` cella stílusát adja a `cel` cellának, ha annak még nincs sajátja (a sablon sorain túli folytatáshoz). */
  stilusMasol(minta: string, cel: string) {
    const stilus = (c: string | null) => (c ? attrib(/^<c\b([^>]*?)\/?>/.exec(c)![1], "s") : null);
    const uj = stilus(this.nyersCella(minta));
    const c = this.nyersCella(cel);
    if (uj === null || stilus(c) !== null) return;
    this.beir(cel, () => (c ? c.replace(/^<c\b/, `<c s="${uj}"`) : `<c r="${cel}" s="${uj}"/>`));
  }

  urit(ref: string) {
    if (!this.nyersCella(ref)) return;
    this.beir(ref, (s) => `<c r="${ref}"${s}/>`);
  }

  /** A `minta` cella képletét (a sorkülönbséggel eltolva) a `cel` cellába másolja. */
  kepletFolytat(minta: string, cel: string) {
    const c = this.nyersCella(minta);
    const f = c && /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(c);
    if (!f) throw new Error(`Nincs képlet: ${minta}`);
    let keplet = xmlUnescape(f[2] ?? "");
    let alap = hivatkozas(minta);
    if (attrib(f[1], "t") === "shared" && attrib(f[1], "ref") === null) {
      const si = attrib(f[1], "si")!;
      const mester = this.mesterKeresese(si);
      keplet = mester.keplet;
      alap = mester.hely;
    }
    const celHely = hivatkozas(cel);
    this.irKeplet(cel, kepletEltol(keplet, celHely.sor - alap.sor, celHely.oszlop - alap.oszlop));
    this.stilusMasol(minta, cel);
  }

  private mesterKeresese(si: string): { keplet: string; hely: { oszlop: number; sor: number } } {
    for (const [r, s] of this.sorok) {
      const szoveg = s.cellak ? [...s.cellak.values()].join("") : s.nyers;
      if (!szoveg.includes(`si="${si}"`)) continue;
      for (const [o, c] of this.sor(r).cellak!) {
        const f = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(c);
        if (f && attrib(f[1], "si") === si && attrib(f[1], "ref") !== null) return { keplet: xmlUnescape(f[2] ?? ""), hely: { oszlop: o, sor: r } };
      }
    }
    throw new Error("Hiányzó megosztott képlet");
  }

  kiir(): string {
    if (!this.modosult) return this.xml;
    const sorok = [...this.sorok.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, s]) => {
        const belso = s.cellak ? [...s.cellak.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c).join("") : s.nyers;
        return belso ? `<row${s.attr}>${belso}</row>` : `<row${s.attr}/>`;
      })
      .join("");
    this.xml = `${this.elo}<sheetData>${sorok}</sheetData>${this.uto}`;
    this.modosult = false;
    return this.xml;
  }
}

function szovegReszek(xml: string): string {
  const fonetika = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  return xmlUnescape([...fonetika.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((m) => m[1] ?? "").join(""));
}

/** A képletes cellák gyorsítótárazott eredményeinek törlése (megnyitáskor újraszámolódnak). */
export function gyorsitotarTorles(lapXml: string): string {
  return lapXml.replace(CELLA_RE, (teljes, attr: string, belso: string | undefined) => {
    if (!belso || !/<f[\s>/]/.test(belso)) return teljes;
    const tisztaAttr = attr.replace(/\st="[^"]*"/, "");
    const tisztaBelso = belso.replace(/<v\b[^>]*?(?:\/>|>[\s\S]*?<\/v>)/g, "").replace(/<is>[\s\S]*?<\/is>/g, "");
    return `<c${tisztaAttr}>${tisztaBelso}</c>`;
  });
}

export class Munkafuzet {
  private lapok = new Map<string, Lap>();
  private utvonalak = new Map<string, string>();
  private szovegek: string[] | null = null;

  private constructor(private reszek: ZipBejegyzes[]) {
    const wb = this.resz("xl/workbook.xml")!;
    const rels = this.resz("xl/_rels/workbook.xml.rels")!;
    const celok = new Map<string, string>();
    for (const r of rels.matchAll(/<Relationship\b[^>]*?\/?>/g)) {
      const id = attrib(r[0].slice(13), "Id");
      const cel = attrib(r[0].slice(13), "Target");
      if (id && cel) celok.set(id, cel.startsWith("/") ? cel.slice(1) : `xl/${cel}`);
    }
    for (const s of wb.matchAll(/<sheet\b[^>]*?\/?>/g)) {
      const nev = attrib(s[0].slice(6), "name");
      const rid = attrib(s[0].slice(6), "r:id");
      if (nev && rid && celok.has(rid)) this.utvonalak.set(xmlUnescape(nev), celok.get(rid)!);
    }
  }

  static megnyit(buf: Buffer): Munkafuzet {
    return new Munkafuzet(zipOlvas(buf));
  }

  get lapNevek(): string[] {
    return [...this.utvonalak.keys()];
  }

  reszNevek(): string[] {
    return this.reszek.map((r) => r.nev);
  }

  resz(nev: string): string | null {
    return this.reszek.find((r) => r.nev === nev)?.adat.toString("utf8") ?? null;
  }

  reszIr(nev: string, tartalom: string) {
    const r = this.reszek.find((x) => x.nev === nev);
    if (r) r.adat = Buffer.from(tartalom, "utf8");
    else this.reszek.push({ nev, adat: Buffer.from(tartalom, "utf8") });
  }

  reszTorol(nev: string) {
    this.reszek = this.reszek.filter((r) => r.nev !== nev);
  }

  lapUtvonal(nev: string): string {
    const u = this.utvonalak.get(nev);
    if (!u) throw new Error(`Nincs ilyen munkalap a sablonban: ${nev}`);
    return u;
  }

  kozosSzovegek(): string[] {
    if (!this.szovegek) {
      const xml = this.resz("xl/sharedStrings.xml") ?? "";
      this.szovegek = [...xml.matchAll(/<si>([\s\S]*?)<\/si>|<si\s*\/>/g)].map((m) => szovegReszek(m[1] ?? ""));
    }
    return this.szovegek;
  }

  /** Azok a stílusindexek, amelyekkel a cella védett lapon is szerkeszthető (beviteli cella). */
  nyitottStilusok(): Set<number> {
    const xml = this.resz("xl/styles.xml") ?? "";
    const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? "";
    const ki = new Set<number>();
    [...xfs.matchAll(/<xf\b[^>]*?(?:\/>|>([\s\S]*?)<\/xf>)/g)].forEach((m, i) => {
      if (/<protection\b[^>]*\blocked="(0|false)"/.test(m[1] ?? "")) ki.add(i);
    });
    return ki;
  }

  /** A már semmire nem használt közös szövegek eltávolítása (a törölt cellák tartalma ne maradjon a fájlban). */
  kozosSzovegekRitkitasa() {
    for (const [nev, lap] of this.lapok) this.reszIr(this.lapUtvonal(nev), lap.kiir());
    this.lapok.clear();
    const xml = this.resz("xl/sharedStrings.xml");
    if (!xml) return;
    const elemek = [...xml.matchAll(/<si>[\s\S]*?<\/si>|<si\s*\/>/g)].map((m) => m[0]);
    const uj = new Map<number, number>();
    for (const u of this.utvonalak.values()) {
      this.reszIr(
        u,
        this.resz(u)!.replace(/(<c\b[^>]*\bt="s"[^>]*>(?:(?!<\/c>)[\s\S])*?<v>)(\d+)(<\/v>)/g, (_, eleje: string, i: string, vege: string) => {
          if (!uj.has(Number(i))) uj.set(Number(i), uj.size);
          return `${eleje}${uj.get(Number(i))}${vege}`;
        }),
      );
    }
    const megmarad = [...uj.keys()].map((i) => elemek[i]);
    const fej = xml.slice(0, xml.indexOf("<sst"));
    const sst = /<sst\b[^>]*>/.exec(xml)![0].replace(/\s(count|uniqueCount)="\d+"/g, "").replace(/>$/, ` count="${megmarad.length}" uniqueCount="${megmarad.length}">`);
    this.reszIr("xl/sharedStrings.xml", `${fej}${sst}${megmarad.join("")}</sst>`);
    this.szovegek = null;
  }

  lap(nev: string): Lap {
    let l = this.lapok.get(nev);
    if (!l) {
      l = new Lap(this.resz(this.lapUtvonal(nev))!, () => this.kozosSzovegek());
      this.lapok.set(nev, l);
    }
    return l;
  }

  /** A módosított lapok visszaírása, a számítási lánc törlése és a megnyitáskori teljes újraszámolás bekapcsolása. */
  ment(mikor?: Date): Buffer {
    for (const [nev, lap] of this.lapok) this.reszIr(this.lapUtvonal(nev), lap.kiir());
    this.lapok.clear();
    for (const u of this.utvonalak.values()) this.reszIr(u, gyorsitotarTorles(this.resz(u)!));

    this.reszTorol("xl/calcChain.xml");
    const tipusok = this.resz("[Content_Types].xml")!;
    this.reszIr("[Content_Types].xml", tipusok.replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/, ""));
    const rels = this.resz("xl/_rels/workbook.xml.rels")!;
    this.reszIr("xl/_rels/workbook.xml.rels", rels.replace(/<Relationship\b[^>]*Target="\/?(?:xl\/)?calcChain\.xml"[^>]*\/>/, ""));

    let wb = this.resz("xl/workbook.xml")!;
    if (/<calcPr\b/.test(wb)) {
      wb = wb.replace(/<calcPr\b([^>]*?)\/>/, (_, a: string) => `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"/>`);
    } else {
      wb = wb.replace("</definedNames>", '</definedNames><calcPr fullCalcOnLoad="1"/>');
    }
    this.reszIr("xl/workbook.xml", wb);
    return zipIr(this.reszek, mikor);
  }
}
