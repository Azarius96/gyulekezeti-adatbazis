import { inflateSync } from "node:zlib";

/**
 * Célzott PDF szövegkinyerő a banki kivonatokhoz (külső csomag nélkül): beolvassa az objektumokat, kibontja a FlateDecode
 * adatfolyamokat, és a lapok tartalmából a szövegdarabokat a helyükkel (x, y) együtt adja vissza, hogy a táblázat oszlopai
 * (dátum, leírás, terhelés, jóváírás) visszaállíthatók legyenek. Nem általános PDF-olvasó: titkosított vagy beszkennelt
 * (képként tárolt) PDF-ből nem olvas.
 */

export class PdfHiba extends Error {}

export interface SzovegDarab {
  oldal: number;
  x: number;
  y: number;
  /** A darab jobb széle (a jobbra zárt összegek oszlopát ez alapján döntjük el). */
  jobb: number;
  meret: number;
  szoveg: string;
}

type Ertek = number | boolean | null | Nev | Szoveg | Hivatkozas | Ertek[] | Szotar | Kulcsszo;
interface Nev { t: "nev"; v: string }
interface Szoveg { t: "szoveg"; v: Buffer }
interface Hivatkozas { t: "ref"; n: number }
interface Szotar { t: "szotar"; v: Map<string, Ertek> }
interface Kulcsszo { t: "kulcsszo"; v: string }

const MAX_KIBONTOTT = 20 * 1024 * 1024;
const MAX_OSSZES_KIBONTOTT = 100 * 1024 * 1024;
const MAX_OBJEKTUM = 50_000;
const MAX_OLDAL = 300;
const MAX_DARAB = 300_000;
const MAX_MELYSEG = 60;

const FEHER = new Set([0, 9, 10, 12, 13, 32]);
const HATAR = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);

const nevE = (e: Ertek | undefined): string | null => (e && typeof e === "object" && !Array.isArray(e) && e.t === "nev" ? e.v : null);
const szotarE = (e: Ertek | undefined): Map<string, Ertek> | null => (e && typeof e === "object" && !Array.isArray(e) && e.t === "szotar" ? e.v : null);

/** PDF érték olvasó (objektumtörzsekhez és tartalomfolyamokhoz is). */
class Olvaso {
  i: number;
  constructor(readonly b: Buffer, kezdet = 0) {
    this.i = kezdet;
  }

  szunet(): void {
    const b = this.b;
    while (this.i < b.length) {
      const c = b[this.i];
      if (FEHER.has(c)) this.i++;
      else if (c === 37) while (this.i < b.length && b[this.i] !== 10 && b[this.i] !== 13) this.i++;
      else break;
    }
  }

  private szo(): string {
    const b = this.b;
    const k = this.i;
    while (this.i < b.length && !FEHER.has(b[this.i]) && !HATAR.has(b[this.i])) this.i++;
    return b.toString("latin1", k, this.i);
  }

  ertek(melyseg = 0): Ertek | undefined {
    if (melyseg > MAX_MELYSEG) throw new PdfHiba("A PDF szerkezete hibás (túl mély)");
    this.szunet();
    const b = this.b;
    if (this.i >= b.length) return undefined;
    const c = b[this.i];
    if (c === 47) {
      this.i++;
      return { t: "nev", v: this.szo().replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) };
    }
    if (c === 40) return { t: "szoveg", v: this.zarojeles() };
    if (c === 60) {
      if (b[this.i + 1] === 60) {
        this.i += 2;
        const m = new Map<string, Ertek>();
        for (;;) {
          this.szunet();
          if (this.i >= b.length) break;
          if (b[this.i] === 62 && b[this.i + 1] === 62) {
            this.i += 2;
            break;
          }
          const kulcs = this.ertek(melyseg + 1);
          const k = nevE(kulcs);
          if (k === null) continue;
          const v = this.ertek(melyseg + 1);
          if (v !== undefined) m.set(k, v);
        }
        return { t: "szotar", v: m };
      }
      this.i++;
      const vege = b.indexOf(62, this.i);
      const hex = b.toString("latin1", this.i, vege < 0 ? b.length : vege).replace(/[^0-9a-fA-F]/g, "");
      this.i = vege < 0 ? b.length : vege + 1;
      return { t: "szoveg", v: Buffer.from(hex.length % 2 ? `${hex}0` : hex, "hex") };
    }
    if (c === 91) {
      this.i++;
      const t: Ertek[] = [];
      for (;;) {
        this.szunet();
        if (this.i >= b.length) break;
        if (b[this.i] === 93) {
          this.i++;
          break;
        }
        const v = this.ertek(melyseg + 1);
        if (v !== undefined) t.push(v);
      }
      return t;
    }
    if (HATAR.has(c)) {
      // magányos lezáró jel: átlépjük
      this.i++;
      return { t: "kulcsszo", v: String.fromCharCode(c) };
    }
    const s = this.szo();
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) {
      const szam = Number(s);
      // "12 0 R" hivatkozás
      if (Number.isInteger(szam) && szam >= 0) {
        const vissza = this.i;
        this.szunet();
        const gen = this.szo();
        if (/^\d+$/.test(gen)) {
          this.szunet();
          if (b[this.i] === 82 && (this.i + 1 >= b.length || FEHER.has(b[this.i + 1]) || HATAR.has(b[this.i + 1]))) {
            this.i++;
            return { t: "ref", n: szam };
          }
        }
        this.i = vissza;
      }
      return szam;
    }
    if (s === "true") return true;
    if (s === "false") return false;
    if (s === "null") return null;
    return { t: "kulcsszo", v: s };
  }

  private zarojeles(): Buffer {
    const b = this.b;
    const ki: number[] = [];
    let melyseg = 0;
    this.i++;
    while (this.i < b.length) {
      let c = b[this.i++];
      if (c === 92) {
        c = b[this.i++];
        if (c === 110) ki.push(10);
        else if (c === 114) ki.push(13);
        else if (c === 116) ki.push(9);
        else if (c === 98) ki.push(8);
        else if (c === 102) ki.push(12);
        else if (c === 13) {
          if (b[this.i] === 10) this.i++;
        } else if (c === 10) continue;
        else if (c >= 48 && c <= 55) {
          let v = c - 48;
          for (let k = 0; k < 2 && b[this.i] >= 48 && b[this.i] <= 55; k++) v = v * 8 + (b[this.i++] - 48);
          ki.push(v & 255);
        } else ki.push(c);
        continue;
      }
      if (c === 40) melyseg++;
      if (c === 41) {
        if (melyseg === 0) break;
        melyseg--;
      }
      ki.push(c);
    }
    return Buffer.from(ki);
  }
}

interface Objektum { ertek: Ertek; nyers: Buffer | null }

class Dokumentum {
  private objektumok = new Map<number, Objektum>();
  private kibontott = new Map<number, Buffer>();
  private osszes = 0;
  private gyoker: Ertek | undefined;

  constructor(buf: Buffer) {
    if (!buf.subarray(0, 1024).includes("%PDF-")) throw new PdfHiba("A fájl nem PDF");
    const s = buf.toString("latin1");
    const minta = /(\d{1,10})[\x00\t\n\f\r ]+\d{1,5}[\x00\t\n\f\r ]+obj(?![A-Za-z])/g;
    let m: RegExpExecArray | null;
    let titkos = false;
    while ((m = minta.exec(s))) {
      const o = new Olvaso(buf, m.index + m[0].length);
      const ertek = o.ertek();
      if (ertek === undefined) continue;
      // a beolvasott részt nem vizsgáljuk újra (hibás fájlnál se legyen négyzetes a futásidő)
      minta.lastIndex = Math.max(minta.lastIndex, o.i);
      let nyers: Buffer | null = null;
      const szotar = szotarE(ertek);
      o.szunet();
      if (szotar && s.startsWith("stream", o.i)) {
        let k = o.i + 6;
        if (buf[k] === 13) k++;
        if (buf[k] === 10) k++;
        const hossz = szotar.get("Length");
        let vege = -1;
        if (typeof hossz === "number" && hossz >= 0 && k + hossz <= buf.length && /^[\x00\t\n\f\r ]*endstream/.test(s.substr(k + hossz, 20))) vege = k + hossz;
        if (vege < 0) {
          vege = s.indexOf("endstream", k);
          if (vege < 0) vege = buf.length;
          if (buf[vege - 1] === 10) vege--;
          if (buf[vege - 1] === 13) vege--;
        }
        nyers = buf.subarray(k, Math.max(k, vege));
        // az adatfolyam bájtjai között nem keresünk objektumot
        minta.lastIndex = Math.max(k, vege);
        if (nevE(szotar.get("Type")) === "XRef") {
          if (szotar.has("Encrypt")) titkos = true;
          if (szotar.has("Root")) this.gyoker = szotar.get("Root");
        }
      }
      this.objektumok.set(Number(m[1]), { ertek, nyers });
      if (this.objektumok.size > MAX_OBJEKTUM) throw new PdfHiba("A PDF túl nagy");
    }
    // klasszikus "trailer" szótár(ak)
    for (let p = s.indexOf("trailer"); p >= 0; p = s.indexOf("trailer", p + 7)) {
      const t = szotarE(new Olvaso(buf, p + 7).ertek());
      if (t?.has("Encrypt")) titkos = true;
      if (t?.has("Root")) this.gyoker = t.get("Root");
    }
    if (titkos) throw new PdfHiba("Ez a PDF jelszóval védett. Nyisd meg a jelszóval, mentsd el jelszó nélkül (nyomtatás → mentés PDF-ként), és azt töltsd fel.");
    this.objektumFolyamok();
  }

  /** A tömörített objektumfolyamok (/ObjStm) objektumai. */
  private objektumFolyamok() {
    for (const [n, o] of [...this.objektumok]) {
      const sz = szotarE(o.ertek);
      if (!sz || nevE(sz.get("Type")) !== "ObjStm") continue;
      const adat = this.folyam(n);
      const db = this.fel(sz.get("N"));
      const elso = this.fel(sz.get("First"));
      if (!adat || typeof db !== "number" || typeof elso !== "number") continue;
      const fej = new Olvaso(adat);
      for (let i = 0; i < Math.min(db, MAX_OBJEKTUM); i++) {
        const szam = fej.ertek();
        const hely = fej.ertek();
        if (typeof szam !== "number" || typeof hely !== "number") break;
        if (this.objektumok.has(szam)) continue;
        const v = new Olvaso(adat, elso + hely).ertek();
        if (v !== undefined) this.objektumok.set(szam, { ertek: v, nyers: null });
      }
    }
  }

  fel(e: Ertek | undefined): Ertek | undefined {
    for (let i = 0; i < 20 && e && typeof e === "object" && !Array.isArray(e) && e.t === "ref"; i++) e = this.objektumok.get(e.n)?.ertek;
    return e;
  }

  szotar(e: Ertek | undefined): Map<string, Ertek> | null {
    return szotarE(this.fel(e));
  }

  tomb(e: Ertek | undefined): Ertek[] {
    const v = this.fel(e);
    return Array.isArray(v) ? v : v === undefined || v === null ? [] : [v];
  }

  /** Egy adatfolyam kibontva (csak szűrő nélküli vagy FlateDecode; a többi - pl. kép - nem érdekel). */
  folyam(n: number): Buffer | null {
    const kesz = this.kibontott.get(n);
    if (kesz) return kesz;
    const o = this.objektumok.get(n);
    const sz = o && szotarE(o.ertek);
    if (!o?.nyers || !sz) return null;
    const szurok = this.tomb(sz.get("Filter")).map((x) => nevE(this.fel(x)));
    let adat = o.nyers;
    for (const sz2 of szurok) {
      if (sz2 !== "FlateDecode" && sz2 !== "Fl") return null;
      try {
        adat = inflateSync(adat, { maxOutputLength: MAX_KIBONTOTT, finishFlush: 2 /* Z_SYNC_FLUSH: a csonka vég se hiba */ });
      } catch {
        return null;
      }
    }
    const parm = this.szotar(this.tomb(sz.get("DecodeParms"))[0]);
    const pred = parm ? this.fel(parm.get("Predictor")) : 1;
    if (typeof pred === "number" && pred > 1) return null; // tartalom- és szövegfolyamnál nem használatos
    this.osszes += adat.length;
    if (this.osszes > MAX_OSSZES_KIBONTOTT) throw new PdfHiba("A PDF túl nagy");
    this.kibontott.set(n, adat);
    return adat;
  }

  folyamErtek(e: Ertek | undefined): Buffer | null {
    return e && typeof e === "object" && !Array.isArray(e) && e.t === "ref" ? this.folyam(e.n) : null;
  }

  lapok(): Map<string, Ertek>[] {
    let gyoker = this.szotar(this.gyoker);
    if (!gyoker?.has("Pages")) {
      gyoker = null;
      for (const o of this.objektumok.values()) {
        const sz = szotarE(o.ertek);
        if (sz && nevE(sz.get("Type")) === "Catalog") gyoker = sz;
      }
    }
    const ki: Map<string, Ertek>[] = [];
    const latott = new Set<Map<string, Ertek>>();
    const jar = (e: Ertek | undefined, forrasok: Ertek | undefined, melyseg: number) => {
      const sz = this.szotar(e);
      if (!sz || latott.has(sz) || melyseg > MAX_MELYSEG || ki.length >= MAX_OLDAL) return;
      latott.add(sz);
      const res = sz.get("Resources") ?? forrasok;
      if (sz.has("Kids")) for (const k of this.tomb(sz.get("Kids"))) jar(k, res, melyseg + 1);
      else ki.push(new Map(sz).set("Resources", res ?? null));
    };
    jar(gyoker?.get("Pages"), undefined, 0);
    return ki;
  }
}

// ---------- betűk ----------

interface Betu {
  ketbajtos: boolean;
  unicode(kod: number): string;
  /** Szélesség ezred em-ben. */
  szelesseg(kod: number): number;
}

/** A Helvetica és a Helvetica-Bold karakterszélességei a 32-126 kódokra (a szabványos AFM adatok). */
const HELVETICA = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const HELVETICA_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

const WIN_ANSI = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ";
const winAnsi = (k: number) => (k >= 128 && k < 160 ? WIN_ANSI[k - 128] : String.fromCharCode(k));

/** A /Differences leggyakoribb jelnevei. */
const JELNEVEK: Record<string, string> = {
  space: " ", period: ".", comma: ",", hyphen: "-", zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  abreve: "ă", Abreve: "Ă", acircumflex: "â", Acircumflex: "Â", icircumflex: "î", Icircumflex: "Î", scommaaccent: "ș", Scommaaccent: "Ș", tcommaaccent: "ț", Tcommaaccent: "Ț", bullet: "•",
};

function utf16be(b: Buffer): string {
  let s = "";
  for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(b.readUInt16BE(i));
  return b.length === 1 ? String.fromCharCode(b[0]) : s;
}

/** ToUnicode CMap: bfchar és bfrange. */
function cmapOlvas(adat: Buffer): Map<number, string> {
  const ki = new Map<number, string>();
  const o = new Olvaso(adat);
  let verem: Ertek[] = [];
  const szam = (e: Ertek | undefined) => (e && typeof e === "object" && !Array.isArray(e) && e.t === "szoveg" ? e.v.reduce((a, c) => a * 256 + c, 0) : null);
  const szov = (e: Ertek | undefined) => (e && typeof e === "object" && !Array.isArray(e) && e.t === "szoveg" ? utf16be(e.v) : null);
  for (let v = o.ertek(); v !== undefined && ki.size < 100_000; v = o.ertek()) {
    if (!(v && typeof v === "object" && !Array.isArray(v) && v.t === "kulcsszo")) {
      verem.push(v);
      continue;
    }
    if (v.v === "endbfchar") {
      for (let i = 0; i + 1 < verem.length; i += 2) {
        const k = szam(verem[i]);
        const s = szov(verem[i + 1]);
        if (k !== null && s !== null) ki.set(k, s);
      }
    } else if (v.v === "endbfrange") {
      for (let i = 0; i + 2 < verem.length; i += 3) {
        const a = szam(verem[i]);
        const b = szam(verem[i + 1]);
        const cel = verem[i + 2];
        if (a === null || b === null || b < a || b - a > 65535) continue;
        if (Array.isArray(cel)) cel.forEach((e, j) => ki.set(a + j, szov(e) ?? ""));
        else {
          const s = szov(cel);
          if (s) for (let k = a; k <= b; k++) ki.set(k, s.slice(0, -1) + String.fromCharCode(s.charCodeAt(s.length - 1) + (k - a)));
        }
      }
    }
    verem = [];
  }
  return ki;
}

function betuOlvas(d: Dokumentum, f: Map<string, Ertek>): Betu {
  const tuAdat = d.folyamErtek(f.get("ToUnicode"));
  const cmap = tuAdat ? cmapOlvas(tuAdat) : null;
  if (nevE(f.get("Subtype")) === "Type0") {
    const leszarm = d.szotar(d.tomb(f.get("DescendantFonts"))[0]);
    const alap = leszarm ? d.fel(leszarm.get("DW")) : undefined;
    const w = new Map<number, number>();
    const t = leszarm ? d.tomb(leszarm.get("W")) : [];
    for (let i = 0; i < t.length; ) {
      const a = d.fel(t[i]);
      const b = d.fel(t[i + 1]);
      if (typeof a !== "number") break;
      if (Array.isArray(b)) {
        b.forEach((x, j) => w.set(a + j, Number(d.fel(x))));
        i += 2;
      } else {
        const sz = Number(d.fel(t[i + 2]));
        for (let k = a; k <= Math.min(Number(b), a + 65535); k++) w.set(k, sz);
        i += 3;
      }
    }
    return { ketbajtos: true, unicode: (k) => cmap?.get(k) ?? "", szelesseg: (k) => w.get(k) ?? (typeof alap === "number" ? alap : 1000) };
  }
  const bazis = nevE(f.get("BaseFont")) ?? "";
  const elso = Number(d.fel(f.get("FirstChar")) ?? 0);
  const szelek = d.tomb(f.get("Widths")).map((x) => Number(d.fel(x)));
  const kulonbsegek = new Map<number, string>();
  const kodolas = d.szotar(f.get("Encoding"));
  let kod = 0;
  for (const x of d.tomb(kodolas?.get("Differences"))) {
    if (typeof x === "number") kod = x;
    else {
      const n = nevE(x);
      if (n !== null) kulonbsegek.set(kod++, JELNEVEK[n] ?? (n.length === 1 ? n : /^uni[0-9A-F]{4}$/.test(n) ? String.fromCharCode(parseInt(n.slice(3), 16)) : " "));
    }
  }
  const std = /bold/i.test(bazis) ? HELVETICA_BOLD : HELVETICA;
  return {
    ketbajtos: false,
    unicode: (k) => cmap?.get(k) ?? kulonbsegek.get(k) ?? winAnsi(k),
    szelesseg: (k) => (szelek.length ? (szelek[k - elso] ?? 500) : (std[k - 32] ?? 556)),
  };
}

// ---------- tartalomfolyam ----------

type Matrix = [number, number, number, number, number, number];
const EGYSEG: Matrix = [1, 0, 0, 1, 0, 0];
const szoroz = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];

function lapSzovege(d: Dokumentum, adat: Buffer, forrasok: Map<string, Ertek> | null, kezdoCtm: Matrix, oldal: number, ki: SzovegDarab[], melyseg: number) {
  const betuk = d.szotar(forrasok?.get("Font"));
  const xobjektumok = d.szotar(forrasok?.get("XObject"));
  const gyorstar = new Map<string, Betu | null>();
  const betuKeres = (nev: string): Betu | null => {
    let b = gyorstar.get(nev);
    if (b === undefined) {
      const sz = d.szotar(betuk?.get(nev));
      gyorstar.set(nev, (b = sz ? betuOlvas(d, sz) : null));
    }
    return b;
  };

  let ctm = kezdoCtm;
  let betu: Betu | null = null;
  let meret = 1;
  let tc = 0;
  let tw = 0;
  let th = 1;
  let tl = 0;
  const veremG: { ctm: Matrix; betu: Betu | null; meret: number; tc: number; tw: number; th: number; tl: number }[] = [];
  let tm: Matrix = EGYSEG;
  let sorM: Matrix = EGYSEG;

  const ujSor = (x: number, y: number) => {
    sorM = szoroz([1, 0, 0, 1, x, y], sorM);
    tm = sorM;
  };

  const ir = (b: Buffer) => {
    if (!betu) return;
    const elott = szoroz(tm, ctm);
    let szoveg = "";
    let hossz = 0;
    const lepes = betu.ketbajtos ? 2 : 1;
    for (let i = 0; i + lepes <= b.length; i += lepes) {
      const k = lepes === 2 ? b.readUInt16BE(i) : b[i];
      szoveg += betu.unicode(k);
      hossz += ((betu.szelesseg(k) / 1000) * meret + tc + (lepes === 1 && k === 32 ? tw : 0)) * th;
    }
    tm = szoroz([1, 0, 0, 1, hossz, 0], tm);
    if (!szoveg.trim()) return;
    if (ki.length >= MAX_DARAB) throw new PdfHiba("A PDF túl nagy");
    ki.push({ oldal, x: elott[4], y: elott[5], jobb: elott[4] + hossz * elott[0], meret: meret * Math.abs(elott[3] || elott[1] || 1), szoveg });
  };

  const o = new Olvaso(adat);
  let verem: Ertek[] = [];
  const sz = (i: number) => {
    const v = verem[verem.length - i];
    return typeof v === "number" ? v : 0;
  };
  for (let v = o.ertek(); v !== undefined; v = o.ertek()) {
    if (!(v && typeof v === "object" && !Array.isArray(v) && v.t === "kulcsszo")) {
      verem.push(v);
      if (verem.length > 1000) verem = verem.slice(-20);
      continue;
    }
    const utolso = verem[verem.length - 1];
    const utolsoSzoveg = utolso && typeof utolso === "object" && !Array.isArray(utolso) && utolso.t === "szoveg" ? utolso.v : null;
    switch (v.v) {
      case "q": veremG.push({ ctm, betu, meret, tc, tw, th, tl }); break;
      case "Q": {
        const g = veremG.pop();
        if (g) ({ ctm, betu, meret, tc, tw, th, tl } = g);
        break;
      }
      case "cm": ctm = szoroz([sz(6), sz(5), sz(4), sz(3), sz(2), sz(1)], ctm); break;
      case "BT": tm = sorM = EGYSEG; break;
      case "Tf": betu = betuKeres(nevE(verem[verem.length - 2]) ?? ""); meret = sz(1); break;
      case "Tm": tm = sorM = [sz(6), sz(5), sz(4), sz(3), sz(2), sz(1)]; break;
      case "Td": ujSor(sz(2), sz(1)); break;
      case "TD": tl = -sz(1); ujSor(sz(2), sz(1)); break;
      case "T*": ujSor(0, -tl); break;
      case "TL": tl = sz(1); break;
      case "Tc": tc = sz(1); break;
      case "Tw": tw = sz(1); break;
      case "Tz": th = sz(1) / 100; break;
      case "Tj": if (utolsoSzoveg) ir(utolsoSzoveg); break;
      case "'": ujSor(0, -tl); if (utolsoSzoveg) ir(utolsoSzoveg); break;
      case '"': tw = sz(3); tc = sz(2); ujSor(0, -tl); if (utolsoSzoveg) ir(utolsoSzoveg); break;
      case "TJ":
        if (Array.isArray(utolso)) {
          for (const e of utolso) {
            if (typeof e === "number") tm = szoroz([1, 0, 0, 1, (-e / 1000) * meret * th, 0], tm);
            else if (e && typeof e === "object" && !Array.isArray(e) && e.t === "szoveg") ir(e.v);
          }
        }
        break;
      case "Do": {
        const ref = xobjektumok?.get(nevE(utolso) ?? "");
        const x = d.szotar(ref);
        if (x && nevE(x.get("Subtype")) === "Form" && melyseg < 5) {
          const tartalom = d.folyamErtek(ref);
          const m = d.tomb(x.get("Matrix")).map(Number);
          if (tartalom) lapSzovege(d, tartalom, d.szotar(x.get("Resources")) ?? forrasok, m.length === 6 ? szoroz(m as Matrix, ctm) : ctm, oldal, ki, melyseg + 1);
        }
        break;
      }
      case "ID": {
        // beágyazott kép: az "EI"-ig átlépjük
        const vege = adat.indexOf("EI", o.i);
        o.i = vege < 0 ? adat.length : vege + 2;
        break;
      }
    }
    verem = [];
  }
}

/** A PDF összes szövegdarabja, lapszámmal és hellyel. */
export function pdfSzovegek(buf: Buffer): SzovegDarab[] {
  try {
    const d = new Dokumentum(buf);
    const ki: SzovegDarab[] = [];
    d.lapok().forEach((lap, i) => {
      const forrasok = d.szotar(lap.get("Resources"));
      // a lap több tartalomfolyama egyetlen folyamnak számít
      const reszek = (Array.isArray(lap.get("Contents")) ? (lap.get("Contents") as Ertek[]) : [lap.get("Contents")]).flatMap((c) => {
        const v = d.fel(c);
        if (Array.isArray(v)) return v.map((x) => d.folyamErtek(x));
        return [d.folyamErtek(c)];
      });
      const tartalom = Buffer.concat(reszek.filter((r): r is Buffer => !!r).flatMap((r) => [r, Buffer.from("\n")]));
      lapSzovege(d, tartalom, forrasok, EGYSEG, i + 1, ki, 0);
    });
    return ki;
  } catch (e) {
    if (e instanceof PdfHiba) throw e;
    throw new PdfHiba("A PDF nem olvasható (sérült vagy nem támogatott fájl)");
  }
}

export interface PdfSor {
  oldal: number;
  y: number;
  darabok: SzovegDarab[];
  szoveg: string;
}

/** Az azonos magasságban lévő darabok egy sorrá fűzve, lapon belül fentről lefelé, soron belül balról jobbra. */
export function sorokba(darabok: SzovegDarab[]): PdfSor[] {
  const rendezett = [...darabok].sort((a, b) => a.oldal - b.oldal || b.y - a.y || a.x - b.x);
  const sorok: PdfSor[] = [];
  for (const d of rendezett) {
    const s = sorok[sorok.length - 1];
    if (s && s.oldal === d.oldal && Math.abs(s.y - d.y) <= 2.5) s.darabok.push(d);
    else sorok.push({ oldal: d.oldal, y: d.y, darabok: [d], szoveg: "" });
  }
  for (const s of sorok) {
    s.darabok.sort((a, b) => a.x - b.x);
    let ki = "";
    let jobb = 0;
    for (const d of s.darabok) {
      if (ki && d.x - jobb > d.meret * 0.15 && !ki.endsWith(" ") && !d.szoveg.startsWith(" ")) ki += " ";
      ki += d.szoveg;
      jobb = d.jobb;
    }
    s.szoveg = ki.replace(/\s+/g, " ").trim();
  }
  return sorok;
}
