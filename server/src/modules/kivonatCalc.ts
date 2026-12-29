import { createHash } from "node:crypto";
import { PdfHiba, pdfSzovegek, sorokba, type PdfSor } from "./kivonatPdf.js";

/**
 * A Banca Transilvania számlakivonatának értelmezése (tiszta függvények, adatbázis nélkül). Az összegek a kivonat pénznemének
 * századában (bani), egész számként. A kivonat önellenőrző: nyitó + jóváírás - terhelés = záró, a bank napi és összesített
 * forgalmával is egyeznie kell; eltérésnél nem könyvelhető.
 */

export type KivonatFajta = "DIJ" | "KAMAT" | "KESZPENZ_BE" | "KESZPENZ_KI" | "KARTYA" | "VISSZATERITES" | "VALTAS" | "ATUTALAS" | "EGYEB";

export interface KivonatTetel {
  /** A sor egyedi azonosítója (számla, nap, irány, összeg, banki hivatkozás, sorszám): a kétszeri könyvelés ellen. */
  kulcs: string;
  datum: string;
  irany: "BEVETEL" | "KIADAS";
  bani: number;
  cim: string;
  leiras: string;
  ref: string;
  fajta: KivonatFajta;
  /** A partner (kereskedő / átutaló / kedvezményezett) neve; a díjaknál üres. */
  partner: string;
  partnerIban: string | null;
  /** A partner felismerésére szolgáló kulcs (a korábbi könyvelésekből ebből tanulunk). */
  partnerKulcs: string;
  /** Az átutalás közleménye. */
  kozlemeny: string;
  /** A leírásban szereplő román számlaszámok (a saját számlák közti átvezetés felismeréséhez). */
  ibanok: string[];
  /** Devizatételnél a bank által kiírt lej-ellenérték („ECHIVALENT LEI”) és árfolyam („CURS”). */
  lejBani: number | null;
  arfolyam: number | null;
}

export interface Ellenorzes {
  nev: string;
  ok: boolean;
  reszlet?: string;
}

export interface Kivonat {
  szam: string | null;
  tol: string;
  ig: string;
  iban: string;
  valuta: string;
  nyito: number | null;
  zaro: number | null;
  jovairas: number;
  terheles: number;
  tetelek: KivonatTetel[];
  ellenorzesek: Ellenorzes[];
  rendben: boolean;
  /** A kivonat végén feltüntetett, még el nem számolt tételek (nem könyvelhetők; a következő kivonaton jönnek). */
  fuggoben: string | null;
}

export const ibanTisztit = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, "").toUpperCase();

const OSSZEG = /^-?\d{1,3}(?:,\d{3})*\.\d{2}$|^-?\d+\.\d{2}$/;
/** "-25,505.00" -> -2550500 */
export function kivonatBani(s: string): number {
  const t = s.replace(/,/g, "");
  const elojel = t.startsWith("-") ? -1 : 1;
  const [egesz, tized = "0"] = t.replace("-", "").split(".");
  return elojel * (Number(egesz) * 100 + Number(tized.padEnd(2, "0").slice(0, 2)));
}

const isoDatum = (s: string) => `${s.slice(6, 10)}-${s.slice(3, 5)}-${s.slice(0, 2)}`;
export const penzSzoveg = (bani: number) => (bani / 100).toLocaleString("hu-HU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Nyers {
  datum: string;
  cim: string;
  sorok: string[];
  irany: "BEVETEL" | "KIADAS";
  bani: number;
}

interface Gyujto {
  kivonat: Kivonat;
  nyersek: Nyers[];
  napiJovairas: number;
  napiTerheles: number;
  futo: number | null;
  ismeretlen: string[];
  napiHiba: string[];
  bankOsszes: { terheles: number; jovairas: number } | null;
  /** A „SOLD FINAL CONT” után a kivonat lezárult: ami utána jön (függő tételek, zárolt összegek), nem könyvelendő. */
  lezarva: boolean;
}

function ujGyujto(szam: string | null, tol: string, ig: string): Gyujto {
  return {
    kivonat: { szam, tol, ig, iban: "", valuta: "", nyito: null, zaro: null, jovairas: 0, terheles: 0, tetelek: [], ellenorzesek: [], rendben: false, fuggoben: null },
    nyersek: [],
    napiJovairas: 0,
    napiTerheles: 0,
    futo: null,
    ismeretlen: [],
    napiHiba: [],
    bankOsszes: null,
    lezarva: false,
  };
}

// ---------- a leírás értelmezése ----------

const ROMAN_IBAN = /\bRO\d{2}[A-Z]{4}[A-Z0-9]{16}\b/g;
const IDEGEN_IBAN = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;
const altalanos = new Set(["SC", "SRL", "SA", "PFA", "WWW", "MPY", "RO", "ROM", "THE", "COM", "STR"]);

/** A sortöréseknél kettévágott leírás összefűzése (a számlaszám / hivatkozás közepén ne maradjon szóköz). */
const osszefuz = (sorok: string[]) => sorok.join(" ").replace(/\s+/g, " ").trim();

function partnerKulcsSzo(nev: string): string {
  const szavak = nev
    .toUpperCase()
    .replace(/^.*?\*/, "")
    .replace(/\bWWW\./g, "")
    .replace(/\bE[ .\-]ON\b/g, "EON")
    .replace(/[^A-ZÁÉÍÓÖŐÚÜŰĂÂÎȘȚ]+/g, " ")
    .split(" ")
    .filter((s) => s.length >= 2 && !altalanos.has(s));
  return (szavak[0] ?? "").toLowerCase();
}

/** A kártyás fizetés kereskedője: a terminál azonosítója utáni rész az országjelig / az összeg megjelöléséig. */
function kereskedo(leiras: string): string {
  const m = /\b(?:TID:\s*\S+|TID\s+\S+|MID\s+\S+)\s+(.*)$/.exec(leiras);
  if (!m) return "";
  return m[1]
    .split(/\s+(?:RO\s+\d{6,}|ROM\s+valoare|ROM\s+\d{6,}|RO\s+valoare|valoare\s+(?:tranzactie|trz)|RRN:|RO\s+-\s+\d)|\s+ROM?\s*;/)[0]
    .replace(/\s+(ROM?|SK|HU|HUN|AT|DE|GB|IE|LU|NL|US)$/, "")
    .replace(/\s+\d{6,}.*$/, "")
    .trim()
    .slice(0, 60);
}

function elemez(n: Nyers): Omit<KivonatTetel, "kulcs" | "datum" | "irany" | "bani"> {
  const cim = n.cim.trim();
  const refSor = n.sorok.findIndex((s) => /^REF:/.test(s));
  const ref = refSor >= 0 ? n.sorok[refSor].replace(/^REF:\s*/, "").trim() : "";
  const torzs = n.sorok.filter((_, i) => i !== refSor);
  const leiras = osszefuz(torzs);
  // a megszakadt számlaszám miatt szóközök nélkül is keresünk a ";" közti részekben
  const reszek = leiras.split(";").map((r) => r.trim()).filter(Boolean);
  const ibanok = [
    ...new Set([
      ...(leiras.match(ROMAN_IBAN) ?? []),
      ...reszek.map((r) => r.replace(/\s+/g, "")).filter((r) => /^RO\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(r)),
      // a devizaváltásnál a másik számla néha csak a belső számlaszámával szerepel
      ...(leiras.match(/\b\d{3}(?:RON|HUF|EUR|USD)[A-Z0-9]{8,}\b/g) ?? []),
    ]),
  ];
  const ech = /ECHIVALENT\s+LEI\s+(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})/i.exec(leiras);
  const curs = /\bCURS\s+(\d+\.\d+)\s+RON\b/i.exec(leiras);

  let fajta: KivonatFajta = "EGYEB";
  let partner = "";
  let partnerIban: string | null = null;
  let kozlemeny = "";
  let kulcs = "";
  if (/^(comision|pachet|abonament|taxa|cost)/i.test(cim)) {
    fajta = "DIJ";
    kulcs = `dij:${cim.split(/\s+/)[0].toLowerCase()}`;
  } else if (/dob[aâ]nd/i.test(cim)) {
    fajta = "KAMAT";
    kulcs = "kamat";
  } else if (/^depunere (de )?numerar/i.test(cim)) {
    fajta = "KESZPENZ_BE";
    kulcs = "keszpenz-be";
  } else if (/^(retragere|ridicare)\b.*numerar|^retragere (de la )?(atm|bancomat)/i.test(cim)) {
    fajta = "KESZPENZ_KI";
    kulcs = "keszpenz-ki";
  } else if (/^schimb valutar/i.test(cim)) {
    fajta = "VALTAS";
    kulcs = "valtas";
  } else if (/^data entry carduri/i.test(cim)) {
    // a kártyás fizetés visszatérítése: a kereskedő a "\\NÉV [..." részben áll
    fajta = "VISSZATERITES";
    partner = (/\\\s*([^\\[\]]+?)\s*\[/.exec(leiras)?.[1] ?? "").slice(0, 60);
    kulcs = partner ? `kartya:${partnerKulcsSzo(partner)}` : "";
  } else if (/\bPOS\b/i.test(cim)) {
    fajta = "KARTYA";
    partner = kereskedo(leiras);
    kulcs = partner ? `kartya:${partnerKulcsSzo(partner)}` : "";
  } else {
    if (/\b(OP|transfer|incasare|plata)\b/i.test(cim)) fajta = "ATUTALAS";
    let i = reszek.findIndex((r) => IDEGEN_IBAN.test(r.replace(/\s+/g, "")));
    if (i >= 0) partnerIban = reszek[i].replace(/\s+/g, "");
    // külföldi átutalásnál nincs IBAN: a küldő a bank SWIFT-kódja előtt áll
    else i = reszek.findIndex((r) => /^[A-Z]{4}(HU|RO|DE|AT|GB|NL|SK)[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(r));
    if (i > 0) partner = reszek[i - 1].replace(/^\/ROC\/\s*/, "");
    const roc = reszek.find((r) => r.includes("/ROC/"));
    kozlemeny = roc
      ? roc.slice(roc.indexOf("/ROC/") + 5).trim()
      : i > 1 && /[A-Za-z]{3}/.test(reszek[0]) && !/^C\.?I\.?F|^Inv\.?No/i.test(reszek[0])
        ? reszek[0]
        : "";
    kulcs = partnerIban ? `utalas:${partnerIban}` : partner ? `utalas:${partnerKulcsSzo(partner)}` : `egyeb:${cim.toLowerCase().slice(0, 40)}`;
  }
  return {
    cim, leiras, ref, fajta, partner: partner.slice(0, 80), partnerIban, partnerKulcs: kulcs, kozlemeny: kozlemeny.slice(0, 200), ibanok,
    lejBani: ech ? kivonatBani(ech[1]) : null,
    arfolyam: curs ? Number(curs[1]) : null,
  };
}

// ---------- a lapok sorai -> kivonatok ----------

const FEJ = /^EXTRAS CONT\b.*?(?:Numarul:\s*(\S+)\s+)?din\s+(\d{2}\/\d{2}\/\d{4})(?:\s*-\s*(\d{2}\/\d{2}\/\d{4}))?/i;
/** A lapalji rész kezdete (hely szerint is, hogy egy „BANCA TRANSILVANIA” szövegű leírássor ne számítson annak). */
const lapalj = (sor: PdfSor) => {
  const x = sor.darabok[0].x;
  return (x < 60 && /^BANCA TRANSILVANIA S\.A/.test(sor.szoveg)) || (x > 500 && /^\d+ \/ \d+$/.test(sor.szoveg)) || /^Clasificare BT/.test(sor.szoveg);
};

function lezar(g: Gyujto): Kivonat {
  const k = g.kivonat;
  const e: Ellenorzes[] = [];
  const vart = (nev: string, ok: boolean, reszlet: string) => e.push(ok ? { nev, ok } : { nev, ok, reszlet });

  k.tetelek = g.nyersek.map((n) => ({ kulcs: "", datum: n.datum, irany: n.irany, bani: n.bani, ...elemez(n) }));
  k.jovairas = k.tetelek.filter((t) => t.irany === "BEVETEL").reduce((a, t) => a + t.bani, 0);
  k.terheles = k.tetelek.filter((t) => t.irany === "KIADAS").reduce((a, t) => a + t.bani, 0);

  vart("Számlaszám és pénznem", !!k.iban && !!k.valuta, "a kivonaton nem található az IBAN vagy a pénznem");
  vart("Nyitó egyenleg", k.nyito !== null, "nem található a „SOLD ANTERIOR” sor");
  vart("Záró egyenleg", k.zaro !== null, "nem található a „SOLD FINAL CONT” sor (csonka kivonat?)");
  if (k.nyito !== null && k.zaro !== null) {
    const szamolt = k.nyito + k.jovairas - k.terheles;
    vart("Nyitó + jóváírás − terhelés = záró", szamolt === k.zaro, `számolt ${penzSzoveg(szamolt)}, a kivonaton ${penzSzoveg(k.zaro)}`);
  }
  if (g.bankOsszes) {
    vart("A terhelések összege egyezik a bankéval", g.bankOsszes.terheles === k.terheles, `számolt ${penzSzoveg(k.terheles)}, a bank szerint ${penzSzoveg(g.bankOsszes.terheles)}`);
    vart("A jóváírások összege egyezik a bankéval", g.bankOsszes.jovairas === k.jovairas, `számolt ${penzSzoveg(k.jovairas)}, a bank szerint ${penzSzoveg(g.bankOsszes.jovairas)}`);
  } else {
    vart("A bank összesített forgalma", false, "nem található a „RULAJ TOTAL CONT” sor");
  }
  vart("Napi forgalmak és egyenlegek", g.napiHiba.length === 0, g.napiHiba.slice(0, 3).join("; "));
  vart("Minden sor értelmezhető", g.ismeretlen.length === 0, `${g.ismeretlen.length} nem értelmezett sor`);
  vart("Banki hivatkozás minden tételen", k.tetelek.every((t) => t.ref), `${k.tetelek.filter((t) => !t.ref).length} tételnél hiányzik a „REF:”`);
  k.ellenorzesek = e;
  k.rendben = e.every((x) => x.ok);
  return k;
}

/** A PDF sorai kivonatokra bontva (egy fájlban több is lehet, pl. napi kivonatok egymás után). */
export function kivonatokSorokbol(sorok: PdfSor[]): Kivonat[] {
  const gyujtok: Gyujto[] = [];
  let g: Gyujto | null = null;
  let oldal = 0;
  let tablaban = false;
  let hatar = 0;
  let leirasX = 80;
  let datum = "";
  let tetel: Nyers | null = null;

  for (const sor of sorok) {
    if (sor.oldal !== oldal) {
      oldal = sor.oldal;
      tablaban = false;
    }
    const fej = FEJ.exec(sor.szoveg);
    if (fej) {
      g = ujGyujto(fej[1] ?? null, isoDatum(fej[2]), isoDatum(fej[3] ?? fej[2]));
      gyujtok.push(g);
      tablaban = false;
      datum = "";
      tetel = null;
      continue;
    }
    if (!g) continue;
    if (g.lezarva) {
      const fugg = /^TRANZACTII IN CURS DE DECONTARE\s*:\s*(.+)$/i.exec(sor.szoveg);
      if (fugg) g.kivonat.fuggoben = fugg[1];
      continue;
    }
    const iban = /\b([A-Z]{3}) Cod IBAN:\s*([A-Z]{2}\d{2}[A-Z0-9]{10,30})/.exec(sor.szoveg);
    if (iban) {
      g.kivonat.valuta = iban[1];
      g.kivonat.iban = iban[2];
      continue;
    }
    if (/^Data Descriere Debit Credit$/i.test(sor.szoveg)) {
      const t = sor.darabok.find((d) => /Debit/i.test(d.szoveg));
      const j = sor.darabok.find((d) => /Credit/i.test(d.szoveg));
      const l = sor.darabok.find((d) => /Descriere/i.test(d.szoveg));
      if (t && j) {
        hatar = (t.jobb + j.jobb) / 2;
        leirasX = l ? l.x - 1 : 80;
        tablaban = true;
      }
      continue;
    }
    // az összesítő sorok olyan lapra is átcsúszhatnak, amelyen nincs táblázatfejléc
    if (!tablaban && !(hatar && /\b(RULAJ (ZI|TOTAL CONT)|SOLD FINAL (ZI|CONT))\b/.test(sor.szoveg))) continue;

    // csak az összegoszlopokban (jobbra zárva) álló szám összeg; a leírás szövegében lévő nem
    const osszegek = sor.darabok.filter((d) => d.jobb > hatar - 70 && OSSZEG.test(d.szoveg.trim()));
    const datumDarab = sor.darabok.find((d) => d.x < leirasX - 20 && /^\s*\d{2}\/\d{2}\/\d{4}/.test(d.szoveg));
    // a leírás: ami nem dátum és nem összeg az összegoszlopban
    const szoveg = sor.darabok
      .filter((d) => d !== datumDarab && !osszegek.includes(d))
      .map((d) => d.szoveg)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const terheles = osszegek.find((d) => d.jobb <= hatar);
    const jovairas = osszegek.find((d) => d.jobb > hatar);
    const t = terheles ? kivonatBani(terheles.szoveg.trim()) : 0;
    const j = jovairas ? kivonatBani(jovairas.szoveg.trim()) : 0;

    if (lapalj(sor)) {
      tablaban = false;
      continue;
    }
    if (/^SOLD ANTERIOR\b/.test(szoveg)) {
      const x = jovairas ?? terheles;
      if (x) g.kivonat.nyito = g.futo = kivonatBani(x.szoveg.trim());
      tetel = null;
      continue;
    }
    if (/^SOLD FINAL CONT\b/.test(szoveg)) {
      const x = jovairas ?? terheles;
      if (x) g.kivonat.zaro = kivonatBani(x.szoveg.trim());
      tablaban = false;
      g.lezarva = true;
      tetel = null;
      continue;
    }
    if (/^SOLD FINAL ZI\b/.test(szoveg)) {
      const x = jovairas ?? terheles;
      if (x && g.futo !== null && g.futo !== kivonatBani(x.szoveg.trim())) g.napiHiba.push(`${datum}: a napvégi egyenleg eltér (${penzSzoveg(g.futo)} / ${x.szoveg})`);
      if (x) g.futo = kivonatBani(x.szoveg.trim());
      tetel = null;
      continue;
    }
    if (/^RULAJ ZI\b/.test(szoveg)) {
      if (t !== g.napiTerheles || j !== g.napiJovairas) g.napiHiba.push(`${datum}: a napi forgalom eltér`);
      g.napiTerheles = 0;
      g.napiJovairas = 0;
      tetel = null;
      continue;
    }
    if (/^RULAJ TOTAL CONT\b/.test(szoveg)) {
      g.bankOsszes = { terheles: t, jovairas: j };
      tetel = null;
      continue;
    }
    if (datumDarab) {
      datum = isoDatum(datumDarab.szoveg.trim());
      tetel = null;
    }
    if (terheles || jovairas) {
      if ((terheles && jovairas) || osszegek.length > 1 || !datum || !szoveg) {
        g.ismeretlen.push(sor.szoveg);
        continue;
      }
      tetel = { datum, cim: szoveg, sorok: [], irany: terheles ? "KIADAS" : "BEVETEL", bani: terheles ? t : j };
      g.nyersek.push(tetel);
      g.napiTerheles += t;
      g.napiJovairas += j;
      if (g.futo !== null) g.futo += j - t;
      continue;
    }
    if (!szoveg) continue;
    if (tetel) tetel.sorok.push(szoveg);
    else g.ismeretlen.push(sor.szoveg);
  }

  const ki = gyujtok.map(lezar);
  kulcsok(ki);
  return ki;
}

/**
 * Az azonos (nap, irány, összeg, hivatkozás) sorokat sorszám különbözteti meg a kivonaton belül, így ugyanaz a tétel a havi és a
 * napi kivonaton is ugyanazt az azonosítót kapja.
 */
function kulcsok(kivonatok: Kivonat[]) {
  for (const k of kivonatok) {
    const latott = new Map<string, number>();
    for (const t of k.tetelek) {
      const alap = `${k.iban}|${t.datum}|${t.irany}|${t.bani}|${t.ref}`;
      const n = (latott.get(alap) ?? 0) + 1;
      latott.set(alap, n);
      t.kulcs = createHash("sha256").update(`${alap}|${n}`).digest("hex").slice(0, 32);
    }
  }
}

export function kivonatOlvas(pdf: Buffer): Kivonat[] {
  const sorok = sorokba(pdfSzovegek(pdf));
  if (!sorok.length) throw new PdfHiba("A PDF-ben nincs olvasható szöveg (beszkennelt kép?). A bankból letöltött eredeti kivonatot töltsd fel.");
  const ki = kivonatokSorokbol(sorok);
  if (!ki.length) throw new PdfHiba("Ez nem Banca Transilvania számlakivonat (nem található az „EXTRAS CONT” fejléc).");
  return ki;
}

// ---------- mi van már benne a könyvben ----------

export interface KonyvSorJelolt {
  id: string;
  datum: string;
  irany: "BEVETEL" | "KIADAS";
  /** lej bani */
  bani: number;
  iratszam: string | null;
  atvezetes: boolean;
  megjegyzes: string | null;
}

export interface EgyezesKereses {
  kulcs: string;
  datum: string;
  irany: "BEVETEL" | "KIADAS";
  ref: string;
  /** a tétel összege lejben (bani); devizaszámlán árfolyam nélkül null */
  lejBani: number | null;
  /** devizaszámlán a megjegyzésben keresett devizaösszeg ("123,00 HUF") */
  devizaJel: string | null;
}

export interface Egyezes {
  id: string;
  /** "hivatkozas": ugyanaz a banki hivatkozás; "datum": ugyanaznap ugyanaz az összeg; "gyanu": devizaszámlán hasonló átvezetés */
  mod: "hivatkozas" | "datum" | "gyanu";
}

const szokozNelkul = (s: string) => s.replace(/[\s\u00a0\u202f]/g, "");

/**
 * A kivonat sorainak párosítása a könyv meglévő soraival (egy könyvsor csak egy kivonatsort fedezhet). Előbb a banki
 * hivatkozás + összeg egyezések, utána az azonos napú, azonos összegű (kézzel beírt) sorok.
 */
export function egyezesek(sorok: EgyezesKereses[], konyv: KonyvSorJelolt[]): Map<string, Egyezes> {
  const ki = new Map<string, Egyezes>();
  const foglalt = new Set<string>();
  const kor = (mod: Egyezes["mod"], illik: (s: EgyezesKereses, k: KonyvSorJelolt) => boolean) => {
    for (const s of sorok) {
      if (ki.has(s.kulcs)) continue;
      const talalat = konyv.find((k) => !foglalt.has(k.id) && illik(s, k));
      if (talalat) {
        foglalt.add(talalat.id);
        ki.set(s.kulcs, { id: talalat.id, mod });
      }
    }
  };
  // előjeles összeggel hasonlítunk: a bevételként jött visszatérítés a könyvben negatív kiadás is lehet
  const elojel = (x: { irany: "BEVETEL" | "KIADAS" }) => (x.irany === "BEVETEL" ? 1 : -1);
  const ugyanannyi = (s: EgyezesKereses, k: KonyvSorJelolt) => s.lejBani !== null && elojel(k) * k.bani === elojel(s) * s.lejBani;
  const deviza = (s: EgyezesKereses, k: KonyvSorJelolt) => !!s.devizaJel && k.irany === s.irany && szokozNelkul(k.megjegyzes ?? "").includes(szokozNelkul(s.devizaJel));
  kor("hivatkozas", (s, k) => !!s.ref && (k.iratszam ?? "").trim().toUpperCase() === s.ref.toUpperCase() && (ugyanannyi(s, k) || deviza(s, k) || (!!s.devizaJel && k.irany === s.irany && s.lejBani === null)));
  kor("datum", (s, k) => k.datum === s.datum && (ugyanannyi(s, k) || deviza(s, k)));
  kor("gyanu", (s, k) => !!s.devizaJel && k.atvezetes && k.irany === s.irany && k.datum === s.datum);
  return ki;
}
