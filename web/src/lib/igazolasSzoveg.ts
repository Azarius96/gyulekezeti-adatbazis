/**
 * A hivatalos igazolások szövege magyarul, románul és angolul.
 *
 * A magyar és a román szöveg a gyülekezet saját nyomtatványait követi (fajtánként azt a változatot, amelyik a
 * legtöbb adatot tartalmazza); az angol ezek fordítása. Felépítés: bevezető mondat, középen a név (és a
 * hozzátartozó sorok), a törzsszöveg, a nyilvántartott adatok táblázata, a vonatkozó egyházi jogszabályok,
 * a kiállítás célja és az áldás. Elvek: csak rögzített tényt állítunk (ami hiányzik, annak a helyén pontsor
 * marad), és minden adat egyszer szerepel (amit a szöveg kimond, az a táblázatból kimarad).
 *
 * Állami törvényre az iratok nem hivatkoznak (a lelkész kérése); a jogszabályi sorok az egyház törvénytárából
 * valók: Egyházalkotmány 3. §, és a 2006. évi 1. jogszabály 8-12., 18. és 56. §-a.
 */

export type Tipus =
  | "kereszteles"
  | "konfirmacio"
  | "hazassag"
  | "egyhaztagsag"
  | "temetes"
  | "atiratkozas"
  | "visszairatkozas"
  | "kiiratkozas"
  | "kiteres"
  | "megszunes"
  | "allampolgarsag"
  | "ajanlolevel";
export type Nyelv = "hu" | "ro" | "en";

/** A kérelmező saját nevében tett nyilatkozatok (nem a lelkész igazol bennük). */
export const NYILATKOZAT_TIPUSOK: Tipus[] = ["kiiratkozas", "kiteres", "visszairatkozas"];

/** Más felekezetre utaló megnevezés (ilyenkor nem átiratkozás, hanem kitérés történik). */
export const masFelekezet = (nev: string) => /ortodo|orthodo|katol|catolic|görög|greco|baptist|pünkösd|penticost|unit[áa]r|evang|luther|advent|jehov|iehov|nazar|muzulm|hit gyülekezet/i.test(nev);

export interface Szulo {
  nev: string;
  vallas: string;
  foglalkozas: string;
}

export interface Rokon {
  nev: string;
  kapcsolat: "hazastars" | "gyermek";
  no: boolean;
}

export interface IgazolasAdat {
  nev: string;
  no: boolean;
  szulHely: string;
  szulDatum: string;
  cim: string;
  /** A gyülekezet hivatalos neve az adott nyelven. */
  gyulekezet: string;
  apa: Szulo;
  anya: Szulo;
  hazastars: string;
  anyakonyviSzam: string;
  keresztDatum: string;
  keresztHely: string;
  keresztLelkesz: string;
  keresztszulok: string;
  konfDatum: string;
  konfHely: string;
  hazassagDatum: string;
  hazassagHely: string;
  halalDatum: string;
  temetesDatum: string;
  temeto: string;
  cel: string;
  indoklas: string;
  /** Meddig (melyik év december 31-ig) rendezte az egyházfenntartói járulékot; null = nem állítjuk. */
  rendezveEvig: number | null;
  /** Az átiratkozóval együtt átiratkozó családtagok. */
  egyutt: Rokon[];
  /** A fogadó gyülekezet, kitérésnél a másik egyház. */
  fogado: string;
  vallas: string;
  foglalkozas: string;
  /** Betöltött egyházi tisztségek kulcsai (PRESBITER, GONDNOK, ...). */
  tisztsegek: string[];
  gyermekek: { nev: string; szulEv: string }[];
  /** A legutóbbi év, amelyre befizetés van rögzítve. */
  /** A befizetés napja szándékosan nincs köztük: az importált tételeknél csak helykitöltő dátum van. */
  utolsoBefizetes: { ev: number; osszeg: number } | null;
  /** Egyházfenntartói tartozás; `nyito`: a nyilvántartás előtti rész. */
  tartozas: { osszeg: number; nyito: number; evek: { ev: number; hianyzo: number }[] } | null;
  /** Az aláíró lelkész neve. */
  lelkesz: string;
  keresztSzam: string;
  konfSzam: string;
  konfLelkesz: string;
  hazassagSzam: string;
  hazassagLelkesz: string;
  tanuk: string;
  /** A házasság megszűnésének napja (özvegység, válás). */
  hazassagVege: string;
  korabbiHazassagok: { nev: string; hely: string; datum: string; vege: string }[];
  telefon: string;
  /** NOTLEN_HAJADON | HAZAS | OZVEGY | ELVALT */
  csaladiAllapot: string;
  iskolaiVegzettseg: string;
  korabbiTisztsegek: string[];
  testverek: string[];
  koltozesek: { datum: string; regiCim: string; ujCim: string }[];
  adomanyok: { ev: number; osszeg: number; celja: string }[];
  halalOka: string;
  sirhely: string;
  /** A házastárs adatai a házasságkötési igazoláshoz. */
  hazastarsSzulDatum: string;
  hazastarsVallas: string;
  hazastarsSzulok: string;
}

const PONTOK = "……………";

const HONAPOK: Record<Nyelv, string[]> = {
  hu: ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"],
  ro: ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

export function fmtDatum(iso: string | null | undefined, nyelv: Nyelv): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const honap = HONAPOK[nyelv][m - 1];
  if (nyelv === "hu") return `${y}. ${honap} ${d}.`;
  if (nyelv === "ro") return `${d} ${honap} ${y}`;
  return `${d} ${honap} ${y}`;
}

/** Kézzel beírt indoklás önálló mondatként: nagy kezdőbetű, pont a végén. */
const mondat = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1).replace(/\.$/, "")}.`;

/** "a" vagy "az" a következő szó elé. */
const az = (szo: string) => (/^[aáeéiíoóöőuúüű]/i.test(szo.trim()) ? "az" : "a");

/** A gyülekezet teljes magyar neve: ha csak a helységnév van megadva, "…i Református Egyházközség" lesz belőle. */
export function teljesGyulekezetNev(nev: string): string {
  const n = nev.trim();
  if (/egyházközség|gyülekezet/i.test(n)) return n;
  const melleknev = n.replace(/falva$/, "falvi").replace(/háza$/, "házi");
  return `${melleknev.endsWith("i") ? melleknev : `${melleknev}i`} Református Egyházközség`;
}

/** Elhalálozáskor betöltött életév. */
function eletkorHalalkor(szul: string, halal: string): number | null {
  if (!szul || !halal) return null;
  const [sy, sm, sd] = szul.slice(0, 10).split("-").map(Number);
  const [hy, hm, hd] = halal.slice(0, 10).split("-").map(Number);
  return hy - sy - (hm < sm || (hm === sm && hd < sd) ? 1 : 0);
}

/** "1993. május 10-én" / "10.05.1993" / "10 May 1993": dátum a mondatban, hiányzó esetén pontsor. */
function napon(iso: string, nyelv: Nyelv): string {
  if (!iso) return PONTOK;
  if (nyelv === "ro") return iso.slice(0, 10).split("-").reverse().join(".");
  if (nyelv === "en") return fmtDatum(iso, nyelv);
  const d = Number(iso.slice(8, 10));
  const rag = d === 1 ? "-jén" : [2, 3, 6, 8, 13, 16, 18, 20, 23, 26, 28, 30].includes(d) ? "-án" : "-én";
  return `${fmtDatum(iso, nyelv).replace(/\.$/, "")}${rag}`;
}

/** Zárójeles kiegészítés a megadott részekből; ha nincs mit írni, semmi. */
function zar(...reszek: (string | false | undefined)[]): string {
  const r = reszek.filter(Boolean);
  return r.length ? ` (${r.join("; ")})` : "";
}

/** Hely és idő zárójel nélkül; a hiányzó részt kihagyja. */
function felsorol(nyelv: Nyelv, hely: string, datum: string): string {
  return [hely, fmtDatum(datum, nyelv)].filter(Boolean).join(", ");
}

const lelkeszResz = (nyelv: Nyelv, nev: string) => !!nev && `${{ hu: "lelkipásztor", ro: "preot", en: "minister" }[nyelv]}: ${nev}`;

/** "Apa (vallása: …, foglalkozás) és Anya …"; közös református vallásnál egyszer mondjuk ki. */
function szulokSor(nyelv: Nyelv, a: IgazolasAdat): { nevek: string; reformatus: boolean } | null {
  if (!a.apa.nev && !a.anya.nev) return null;
  const reformatus = [a.apa, a.anya].every((s) => s.nev && /^reform/i.test(s.vallas));
  const egy = (s: Szulo) => {
    if (!s.nev) return "";
    const vallas = reformatus || !s.vallas ? "" : nyelv === "hu" ? s.vallas : vallasNev(s.vallas, nyelv);
    const r = [vallas, s.foglalkozas].filter(Boolean).join(", ");
    return r ? `${s.nev} (${r})` : s.nev;
  };
  return { nevek: [egy(a.apa), egy(a.anya)].filter(Boolean).join({ hu: " és ", ro: " și ", en: " and " }[nyelv]), reformatus };
}

/** A szülők sora az adott nyelven ("… református szülők gyermeke" / "fiul lui …"). */
function szarmazas(nyelv: Nyelv, a: IgazolasAdat): string {
  const sz = szulokSor(nyelv, a);
  if (!sz) return "";
  if (nyelv === "hu") return `${sz.nevek}${sz.reformatus ? " református szülők" : ""} gyermeke`;
  if (nyelv === "ro") return `${a.no ? "fiica" : "fiul"} ${sz.reformatus ? "familiei reformate" : "lui"} ${sz.nevek}`;
  return `${a.no ? "daughter" : "son"} of ${sz.nevek}${sz.reformatus ? " (both Reformed)" : ""}`;
}

/** A vele együtt szereplő családtagok: "és felesége: X, fia: Y". */
function egyuttSzoveg(nyelv: Nyelv, a: IgazolasAdat): string {
  const nev = {
    hu: { hazastars: ["férje", "felesége"], gyermek: ["fia", "leánya"] },
    ro: { hazastars: ["soțul", "soția"], gyermek: ["fiul", "fiica"] },
    en: { hazastars: ["husband", "wife"], gyermek: ["son", "daughter"] },
  }[nyelv];
  return a.egyutt.map((r) => `${nev[r.kapcsolat][r.no ? 1 : 0]}: ${r.nev}`).join(", ");
}

/** Egy középre igazított sor a név körül; a `nev` a kiemelt, nagybetűs személynév. */
export interface NevSor {
  szoveg: string;
  nev?: boolean;
}

/** A bevezető mondat. */
export function bevezeto(tipus: Tipus, nyelv: Nyelv, a: IgazolasAdat): string {
  if (tipus === "kiiratkozas" || tipus === "kiteres") return { hu: "Alulírott:", ro: "Subsemnatul(a):", en: "I, the undersigned:" }[nyelv];
  if (tipus === "visszairatkozas") return { hu: "Alulírott", ro: "Subsemnatul(a)", en: "I, the undersigned" }[nyelv];
  const szam = a.anyakonyviSzam || PONTOK;
  if (nyelv === "ro") {
    if (tipus === "ajanlolevel") return `Subsemnatul, ${a.lelkesz || PONTOK}, preot paroh în ${a.gyulekezet}, ținând cont de viața ${a.no ? "ei" : "lui"} de credință, recomand cu drag și cu respect pe`;
    if (tipus === "hazassag") return `Prin prezenta se adeverește că în Registrul de Căsătorie al ${a.gyulekezet.replace(/^Parohia/, "Parohiei").replace(/Reformată/, "Reformate")} sub numărul ${szam} s-a înregistrat actul de căsătorie al lui`;
    return "Prin prezenta se adeverește că";
  }
  if (nyelv === "en") {
    if (tipus === "ajanlolevel") return `I, ${a.lelkesz || PONTOK}, minister of the ${a.gyulekezet}, having regard to ${a.no ? "her" : "his"} life of faith, warmly and respectfully recommend`;
    if (tipus === "hazassag") return `This is to certify that, according to entry ${szam} of our Register of Marriages,`;
    return "This is to certify that";
  }
  switch (tipus) {
    case "ajanlolevel":
      return `Alulírott ${a.lelkesz || PONTOK}, ${az(a.gyulekezet)} ${a.gyulekezet} lelkipásztora, hitéletére való tekintettel, szeretettel és tisztelettel ajánlom`;
    case "kereszteles":
      return `Keresztelési anyakönyvünk ${szam} számú bejegyzése alapján igazolom, hogy`;
    case "konfirmacio":
      return `Konfirmáltak anyakönyvünk ${szam} számú bejegyzése alapján igazolom, hogy`;
    case "hazassag":
      return `Ezennel igazoljuk, hogy HÁZASSÁGKÖTÉSI ANYAKÖNYVÜNK ${szam} számú bejegyzése szerint`;
    case "temetes":
      return `Halotti anyakönyvünk ${szam} számú bejegyzése alapján igazolom, hogy`;
    case "allampolgarsag":
      return "Gyülekezetünk ANYAKÖNYVEI alapján igazolom, hogy";
    case "egyhaztagsag":
      return "Ezennel tisztelettel igazolom, hogy";
    default:
      return "Ezennel igazolom, hogy";
  }
}

/** A név körüli középre igazított sorok: `elotte` a név fölött, `utana` alatta. */
export function nevBlokk(tipus: Tipus, nyelv: Nyelv, a: IgazolasAdat): NevSor[] {
  const nevSor: NevSor = { szoveg: a.nev.toUpperCase(), nev: true };
  const cim = a.cim ? [{ szoveg: `(${a.cim})` }] : [];
  const sor = (szoveg: string) => (szoveg ? [{ szoveg }] : []);
  const szuletett = (d: string, hely: string) =>
    ({ hu: `aki született ${napon(d, "hu")}`, ro: `născut${a.no ? "ă" : ""} în data de ${napon(d, "ro")}`, en: `born on ${napon(d, "en")}` })[nyelv] + zar(hely);

  if (tipus === "kiiratkozas" || tipus === "kiteres" || tipus === "visszairatkozas") {
    const szul = `${{ hu: "szül", ro: "născut(ă)", en: "born" }[nyelv]}: ${[a.szulHely, fmtDatum(a.szulDatum, nyelv) || PONTOK].filter(Boolean).join(", ")}`;
    return [nevSor, { szoveg: szul }, { szoveg: `${{ hu: "lakcím", ro: "domiciliul", en: "address" }[nyelv]}: ${a.cim || PONTOK}` }];
  }

  if (tipus === "hazassag") {
    const sajat = { nev: a.nev, vallas: a.vallas, datum: a.szulDatum, szulok: szulokSor(nyelv, a)?.nevek ?? "" };
    const masik = { nev: a.hazastars || PONTOK, vallas: a.hazastarsVallas, datum: a.hazastarsSzulDatum, szulok: a.hazastarsSzulok };
    const [ferj, feleseg] = a.no ? [masik, sajat] : [sajat, masik];
    const szemely = (p: typeof sajat, no: boolean): NevSor[] => [
      { szoveg: p.nev.toUpperCase(), nev: true },
      ...sor(p.vallas ? (nyelv === "hu" ? `(${p.vallas})` : `${{ ro: "religia", en: "religion" }[nyelv]}: ${vallasNev(p.vallas, nyelv)}`) : ""),
      ...sor(p.szulok ? ({ hu: `szülei: ${p.szulok}`, ro: `${no ? "fiica" : "fiul"} lui ${p.szulok}`, en: `${no ? "daughter" : "son"} of ${p.szulok}` })[nyelv] : ""),
      { szoveg: { hu: `aki született ${napon(p.datum, "hu")}`, ro: `născut${no ? "ă" : ""} în data de ${napon(p.datum, "ro")}`, en: `born on ${napon(p.datum, "en")}` }[nyelv] },
    ];
    return [...szemely(ferj, false), { szoveg: { hu: "és", ro: "cu numita", en: "and" }[nyelv] }, ...szemely(feleseg, true), ...cim];
  }

  if (tipus === "ajanlolevel") {
    const sz = szulokSor(nyelv, a);
    const elotte =
      nyelv === "hu"
        ? sz
          ? `${sz.nevek}${sz.reformatus ? " református szülők" : ""} ${a.no ? "leányát" : "fiát"}, gyülekezetünk tagját:`
          : "gyülekezetünk tagját:"
        : sz
          ? `${szarmazas(nyelv, a)}, ${nyelv === "ro" ? `${a.no ? "membră" : "membru"} al parohiei noastre:` : "a member of our congregation:"}`
          : nyelv === "ro"
            ? `${a.no ? "membra" : "membrul"} parohiei noastre:`
            : "a member of our congregation:";
    return [{ szoveg: elotte }, nevSor, ...cim];
  }

  if (tipus === "kereszteles" || tipus === "konfirmacio" || tipus === "allampolgarsag") {
    // a román nyomtatvány: név, lakhely, születés, majd a szülők; a magyar: szülők, név, születés
    if (nyelv === "ro") return [nevSor, ...cim, { szoveg: szuletett(a.szulDatum, a.szulHely) }, ...sor(szarmazas(nyelv, a))];
    return [...sor(szarmazas(nyelv, a)), nevSor, ...cim, { szoveg: `${szuletett(a.szulDatum, a.szulHely)},` }];
  }

  if (tipus === "temetes") {
    const hazas = a.hazastars
      ? { hu: `– ${a.hazastars} házastársa –`, ro: `– ${a.no ? "soția lui" : "soțul lui"} ${a.hazastars} –`, en: `– ${a.no ? "wife" : "husband"} of ${a.hazastars} –` }[nyelv]
      : "";
    return [nevSor, ...sor(hazas), ...sor(szarmazas(nyelv, a)), { szoveg: szuletett(a.szulDatum, a.szulHely) }];
  }

  if (tipus === "megszunes") return [nevSor, ...cim, { szoveg: szuletett(a.szulDatum, a.szulHely) }, ...sor(szarmazas(nyelv, a))];

  // egyháztagság, átiratkozás: név, vele együtt a családtagok, lakcím, származás
  const egyutt = egyuttSzoveg(nyelv, a);
  return [
    nevSor,
    ...sor(egyutt ? `${{ hu: "és", ro: "și", en: "and" }[nyelv]} ${egyutt}` : ""),
    ...cim,
    ...(tipus === "atiratkozas" ? sor(szarmazas(nyelv, a)) : []),
  ];
}

/** A törzsszöveg és a záró rész bekezdései. */
interface Bekezdesek {
  torzs: string[];
  zaras?: string[];
}
type Keszito = (a: IgazolasAdat) => Bekezdesek;

const kiskoru = (a: IgazolasAdat) => {
  const kor = eletkorHalalkor(a.szulDatum, new Date().toISOString());
  return kor !== null && kor < 18;
};

/** "Jelen iratot … kérésére állítottuk ki …" */
function kiallitva(nyelv: Nyelv, a: IgazolasAdat, irat: string, cel = a.cel): string {
  if (nyelv === "hu") return `Jelen ${irat} fent említett ${kiskoru(a) ? "szülők" : ""} kérésére állítottuk ki${cel ? ` ${cel} céljából` : ""}.`.replace("  ", " ");
  if (nyelv === "ro") return `Prezenta s-a eliberat la cererea ${kiskoru(a) ? "părinților susnumiților" : a.no ? "susnumitei" : "susnumitului"}${cel ? ` pentru a servi la ${cel}` : ""}.`;
  return `This certificate is issued at the request of ${kiskoru(a) ? "the parents" : "the person named above"}${cel ? `, for the purpose of ${cel}` : ""}.`;
}

const keresztsegAdat = (nyelv: Nyelv, a: IgazolasAdat) => zar(a.keresztHely, lelkeszResz(nyelv, a.keresztLelkesz));
const konfAdat = (nyelv: Nyelv, a: IgazolasAdat) => zar(a.konfHely, lelkeszResz(nyelv, a.konfLelkesz));
const hazassagAdat = (nyelv: Nyelv, a: IgazolasAdat) =>
  zar(a.hazassagHely, lelkeszResz(nyelv, a.hazassagLelkesz), a.tanuk && `${{ hu: "tanúk", ro: "martori", en: "witnesses" }[nyelv]}: ${a.tanuk}`);

/** "Egyházközségből", "Egyházközségbe": a rag a teljes néven; más megnevezésnél körülírjuk. */
const ragos = (nev: string, rag: "ből" | "be") => (/egyházközség$/i.test(nev) ? `${nev}${rag}` : `${nev} ${rag === "be" ? "közösségébe" : "közösségéből"}`);

/** A vele együtt átiratkozó/tag családtagok miatt többes szám. */
const tobben = (a: IgazolasAdat) => a.egyutt.length > 0;

/** A visszavételhez: hol és mikor keresztelték és konfirmált. */
function multSzoveg(nyelv: Nyelv, a: IgazolasAdat): string {
  const k = a.keresztDatum ? felsorol(nyelv, a.keresztHely, a.keresztDatum) : PONTOK;
  const c = a.konfDatum ? felsorol(nyelv, a.konfHely, a.konfDatum) : PONTOK;
  if (nyelv === "hu") return `akit MEGKERESZTELTEK (${k}), és aki KONFIRMÁLTAM (${c}).`;
  if (nyelv === "ro") return `am fost BOTEZAT(Ă) (${k}) și am fost CONFIRMAT(Ă) (${c}).`;
  return `was BAPTISED (${k}) and CONFIRMED (${c}).`;
}

const HU: Record<Tipus, Keszito> = {
  kereszteles: (a) => ({
    torzs: [`keresztség sákramentumában részesült ${napon(a.keresztDatum, "hu")}${keresztsegAdat("hu", a)}.`],
    zaras: [kiallitva("hu", a, "iratot"), "Isten áldása kísérje életét!"],
  }),
  konfirmacio: (a) => ({
    torzs: [`Isten és a gyülekezet színe előtt hitéről vallást és fogadalmat tett (konfirmált) ${napon(a.konfDatum, "hu")}${konfAdat("hu", a)}.`],
    zaras: [kiallitva("hu", a, "iratot"), "Isten áldása kísérje életét!"],
  }),
  hazassag: (a) => ({
    torzs: [`gyülekezetünkben ${napon(a.hazassagDatum, "hu")} házassági esküt tett${hazassagAdat("hu", a)}.`],
    zaras: [`Jelen igazolást fent említettek kérésére házasságkötési eskütételük igazolására állítottuk ki${a.cel ? `, ${a.cel} céljából` : ""}.`],
  }),
  egyhaztagsag: (a) => ({
    torzs: [
      tobben(a)
        ? `gyülekezetünk tagjai${a.rendezveEvig ? `, akik egyháztagsági kötelezettségüknek eleget tettek ${a.rendezveEvig}. december 31-ig` : ""}.`
        : `gyülekezetünk tagja${a.rendezveEvig ? `, aki egyháztagsági kötelezettségének eleget tett ${a.rendezveEvig}. december 31-ig` : ""}.`,
    ],
    zaras: [kiallitva("hu", a, "iratot"), "Isten áldása kísérje életét!"],
  }),
  temetes: (a) => {
    const kor = eletkorHalalkor(a.szulDatum, a.halalDatum);
    return {
      torzs: [
        `elhunyt ${napon(a.halalDatum, "hu")}${kor !== null ? `, ${kor} éves korában` : ""}, és a református egyház szertartása szerint eltemettetett ${napon(a.temetesDatum, "hu")}${zar(a.temeto, a.sirhely && `sírhely: ${a.sirhely}`)}.`,
      ],
      zaras: [`Jelen igazolást a hozzátartozók kérésére állítottuk ki${a.cel ? `, ${a.cel} céljából` : ""}.`, "Emléke legyen áldott, nyugalma csendes!"],
    };
  },
  atiratkozas: (a) => ({
    torzs: [
      [
        `Született ${napon(a.szulDatum, "hu")}${zar(a.szulHely)}.`,
        a.keresztDatum && `Keresztség sákramentumában részesült ${napon(a.keresztDatum, "hu")}${zar(a.keresztHely, a.keresztSzam && `keresztelési anyakönyvi szám: ${a.keresztSzam}`)}.`,
        a.keresztszulok && `Keresztszülei: ${a.keresztszulok.replace(/\.$/, "")}.`,
        a.konfDatum && `Konfirmált ${napon(a.konfDatum, "hu")}${zar(a.konfHely, a.konfSzam && `konfirmációi anyakönyvi szám: ${a.konfSzam}`)}.`,
        a.hazastars && `Házasságot kötött: ${a.hazastars}${zar(felsorol("hu", a.hazassagHely, a.hazassagDatum))}.`,
      ]
        .filter(Boolean)
        .join(" "),
      ...(a.rendezveEvig ? [`Gyülekezetünkben egyháztagsági kötelezettség${tobben(a) ? "üknek" : "ének"} eleget tett${tobben(a) ? "ek" : ""} ${a.rendezveEvig}. december 31-ig.`] : []),
      `Tisztelettel kérem gyülekezeti közösségükbe befogadni és pásztorlásban részesíteni.`,
    ].filter(Boolean),
    zaras: [
      `Jelen irat ${a.fogado ? `${az(a.fogado)} ${ragos(a.fogado, "be")}` : "az új gyülekezetbe"} való átiratkozást szolgálja.`,
      tobben(a) ? "Isten áldása kísérje életüket, és legyen az őket befogadó gyülekezeten!" : "Isten áldása kísérje életét, és legyen az őt befogadó gyülekezeten!",
    ],
  }),
  megszunes: (a) => ({
    torzs: [
      `${a.keresztDatum ? `akit megkereszteltek ${napon(a.keresztDatum, "hu")}${zar(a.keresztHely, a.keresztSzam && `keresztelési anyakönyvi szám: ${a.keresztSzam}`)}, ` : ""}${az(a.gyulekezet)} ${a.gyulekezet} tagjaként ${a.rendezveEvig ? "egyházi kötelezettségeit teljes mértékben teljesítette, és a gyülekezettel szemben tartozása vagy hátraléka nincs" : "volt nyilvántartva"}.`,
      `Egyben megállapítható, hogy közösségünkben való tagságának megszűnésével lemond mindazokról a jogokról, amelyek a református egyház tagjaként megillették, és ezért ${az(a.gyulekezet)} ${a.gyulekezet} felé semmiféle követelést nem támaszthat.`,
      `Testvéri tisztelettel kérjük ${a.fogado ? `${az(a.fogado)} ${a.fogado}` : "a befogadó közösség"} lelkipásztorát, fogadja őt szeretettel közösségébe, és családjával együtt gondozza ugyanazzal a lelkipásztori gondossággal és lelkiismeretességgel.`,
    ],
    zaras: [kiallitva("hu", a, "iratot")],
  }),
  allampolgarsag: (a) => ({
    torzs: [`KERESZTSÉGBEN részesült ${napon(a.keresztDatum, "hu")}${zar(a.keresztHely, `KERESZTELÉSI ANYAKÖNYV: ${a.keresztSzam || a.anyakonyviSzam || PONTOK}`)}.`],
    zaras: [`Jelen iratot fent említett kérésére állítottuk ki, amely ${a.cel || "a magyar állampolgárság megszerzését"} szolgálja.`],
  }),
  ajanlolevel: (a) => ({
    torzs: [ajanloAdatok("hu", a), "Kérem, fogadják szeretettel és nyújtsanak számára segítséget."],
    zaras: ["Isten áldása legyen rajta és a vele együtt munkálkodók életén!"],
  }),
  visszairatkozas: (a) => ({
    torzs: [
      multSzoveg("hu", a),
      ...(a.indoklas ? [mondat(a.indoklas)] : []),
      "Fenti döntésemet átgondoltam és megbántam, ezért lelkem békességét keresve konfirmációi bizonyságtételemet és fogadalmamat újból megerősítve tisztelettel kérem gyülekezeti közösségükbe visszafogadni.",
    ],
  }),
  kiiratkozas: (a) => ({
    torzs: [
      `Tisztelettel kérem ${az(a.gyulekezet)} ${ragos(a.gyulekezet, "ből")} való kiírásomat.`,
      `Kiiratkozásom oka: ${a.indoklas ? mondat(a.indoklas) : PONTOK + PONTOK}`,
      `Tudatában vagyok annak, hogy ez által ${az(a.gyulekezet)} ${a.gyulekezet.replace(/Egyházközség$/, "Egyházban")} minden jogom érvényét veszítette.`,
    ],
  }),
  kiteres: (a) => ({
    torzs: [
      `Tisztelettel kérem ${az(a.gyulekezet)} ${ragos(a.gyulekezet, "ből")} való kiírásomat, mivel a következő egyház közösségéhez csatlakozom: ${a.fogado || PONTOK}.`,
      `Kiiratkozásom oka: ${a.indoklas ? mondat(a.indoklas) : PONTOK + PONTOK}`,
      `Tudatában vagyok annak, hogy ez által ${az(a.gyulekezet)} ${a.gyulekezet.replace(/Egyházközség$/, "Egyházban")} minden jogom érvényét veszítette.`,
    ],
  }),
};

const RO: Record<Tipus, Keszito> = {
  kereszteles: (a) => ({
    torzs: [
      `în data de ${napon(a.keresztDatum, "ro")} a fost botezat${a.no ? "ă" : ""} în numele Tatălui, al Fiului și al Sfântului Duh${keresztsegAdat("ro", a)} - botezul fiind înregistrat în Registrul Botezurilor sub numărul ${a.anyakonyviSzam || PONTOK}.`,
    ],
    zaras: [kiallitva("ro", a, "")],
  }),
  konfirmacio: (a) => ({
    torzs: [
      `în data de ${napon(a.konfDatum, "ro")} a depus mărturisirea de credință și a fost confirmat${a.no ? "ă" : ""}${konfAdat("ro", a)} - confirmarea fiind înregistrată în Registrul Confirmaților sub numărul ${a.anyakonyviSzam || PONTOK}.`,
    ],
    zaras: [kiallitva("ro", a, "")],
  }),
  hazassag: (a) => ({
    torzs: [`s-au CĂSĂTORIT în Biserica Reformată la data de ${napon(a.hazassagDatum, "ro")}${hazassagAdat("ro", a)}.`],
    zaras: [`Prezenta s-a eliberat la cererea susnumiților${a.cel ? ` pentru a servi la ${a.cel}` : ""}.`],
  }),
  egyhaztagsag: (a) => ({
    torzs: [
      tobben(a)
        ? `sunt membri ai parohiei noastre${a.rendezveEvig ? ` și și-au îndeplinit obligațiile față de parohie până la data de 31.12.${a.rendezveEvig}` : ""}.`
        : `este ${a.no ? "membră" : "membru"} al parohiei noastre${a.rendezveEvig ? ` și și-a îndeplinit obligațiile față de parohie până la data de 31.12.${a.rendezveEvig}` : ""}.`,
    ],
    zaras: [kiallitva("ro", a, "")],
  }),
  temetes: (a) => {
    const kor = eletkorHalalkor(a.szulDatum, a.halalDatum);
    return {
      torzs: [
        `decedat${a.no ? "ă" : ""} în data de ${napon(a.halalDatum, "ro")}${kor !== null ? `, la vârsta de ${kor}${kor % 100 >= 1 && kor % 100 <= 19 ? "" : " de"} ani` : ""}, a fost înmormântat${a.no ? "ă" : ""} în data de ${napon(a.temetesDatum, "ro")}${zar(a.temeto, a.sirhely && `mormânt: ${a.sirhely}`)} și s-a înregistrat sub numărul ${a.anyakonyviSzam || PONTOK}.`,
      ],
      zaras: [`Prezenta s-a eliberat la cererea familiei${a.cel ? ` pentru a servi la ${a.cel}` : ""}.`],
    };
  },
  atiratkozas: (a) => ({
    torzs: [
      [
        `S-a născut la data de ${napon(a.szulDatum, "ro")}${zar(a.szulHely)}.`,
        a.keresztDatum && `A fost botezat${a.no ? "ă" : ""} la data de ${napon(a.keresztDatum, "ro")}${zar(a.keresztHely, a.keresztSzam && `Registrul Botezurilor nr. ${a.keresztSzam}`)}.`,
        a.keresztszulok && `Nașii de botez: ${a.keresztszulok.replace(/\.$/, "")}.`,
        a.konfDatum && `A fost confirmat${a.no ? "ă" : ""} la data de ${napon(a.konfDatum, "ro")}${zar(a.konfHely, a.konfSzam && `nr. matricol: ${a.konfSzam}`)}.`,
        a.hazastars && `S-a căsătorit cu ${a.hazastars}${zar(felsorol("ro", a.hazassagHely, a.hazassagDatum))}.`,
      ]
        .filter(Boolean)
        .join(" "),
      ...(a.rendezveEvig ? [`${tobben(a) ? "Și-au" : "Și-a"} îndeplinit obligațiile față de parohia noastră până la data de 31.12.${a.rendezveEvig}.`] : []),
      `Vă rugăm cu respect să binevoiți ${tobben(a) ? "a-i" : a.no ? "a o" : "a-l"} primi în comunitatea parohiei dumneavoastră și ${tobben(a) ? "a-i" : a.no ? "a o" : "a-l"} păstori.`,
    ],
    zaras: [`Prezentul act servește la transferul în ${a.fogado || "noua parohie"}.`, `Binecuvântarea lui Dumnezeu să ${tobben(a) ? "îi" : a.no ? "o" : "îl"} însoțească și să fie peste parohia primitoare!`],
  }),
  megszunes: (a) => {
    const susnumit = a.no ? "susnumita" : "susnumitul";
    return {
      torzs: [
        `${a.keresztDatum ? `botezat${a.no ? "ă" : ""} în data de ${napon(a.keresztDatum, "ro")} în numele Tatălui, al Fiului și al Sfântului Duh, botez înregistrat în Registrul Botezurilor sub numărul ${a.keresztSzam || PONTOK}, ` : ""}în calitate de ${a.no ? "membră" : "membru"} al ${a.gyulekezet.replace(/^Parohia/, "Parohiei").replace(/Reformată/, "Reformate")} ${a.rendezveEvig ? "și-a îndeplinit în întregime obligațiile ce îi reveneau față de parohie și nu are datorii sau restanțe față de aceasta" : "a fost înregistrat" + (a.no ? "ă" : "") + " în evidențele noastre"}.`,
        `Totodată, se constată că, odată cu încetarea calității sale de membru al comunității noastre, ${susnumit} renunță la toate drepturile care îi reveneau în calitate de membru al bisericii reformate și, ca urmare, nu mai poate formula nicio pretenție față de ${a.gyulekezet}.`,
        `Ne adresăm cu frățească rugăminte Preacucernicului Părinte paroh al ${/ortodo/i.test(a.fogado) ? "parohiei ortodoxe" : "parohiei"} în care ${susnumit} se va integra, ${a.no ? "să o primească cu dragoste în comunitatea sa și să o păstorească" : "să-l primească cu dragoste în comunitatea sa și să-l păstorească"}, împreună cu familia sa, cu aceeași grijă și conștiinciozitate pastorală.`,
      ],
      zaras: [kiallitva("ro", a, "")],
    };
  },
  allampolgarsag: (a) => ({
    torzs: [
      `în data de ${napon(a.keresztDatum, "ro")} a fost botezat${a.no ? "ă" : ""}${zar(a.keresztHely)} - botezul fiind înregistrat în Registrul Botezurilor sub numărul ${a.keresztSzam || a.anyakonyviSzam || PONTOK}.`,
    ],
    zaras: [kiallitva("ro", a, "", a.cel || "dobândirea cetățeniei maghiare")],
  }),
  ajanlolevel: (a) => ({
    torzs: [ajanloAdatok("ro", a), `Vă rog să ${a.no ? "o" : "îl"} primiți cu dragoste și să ${a.no ? "o" : "îl"} sprijiniți.`],
    zaras: [`Binecuvântarea lui Dumnezeu să fie peste viața ${a.no ? "ei" : "lui"} și a celor care vor lucra împreună cu ${a.no ? "ea" : "el"}!`],
  }),
  visszairatkozas: (a) => ({
    torzs: [
      multSzoveg("ro", a),
      ...(a.indoklas ? [mondat(a.indoklas)] : []),
      "Am chibzuit asupra hotărârii mele și o regret; de aceea, căutând pacea sufletului și întărind din nou mărturisirea de credință și făgăduința de la confirmare, vă rog cu respect să mă reprimiți în comunitatea parohiei.",
    ],
  }),
  kiiratkozas: (a) => ({
    torzs: [
      `Vă rog cu respect să mă ștergeți din evidența ${a.gyulekezet.replace(/^Parohia/, "Parohiei").replace(/Reformată/, "Reformate")}.`,
      `Motivul retragerii: ${a.indoklas ? mondat(a.indoklas) : PONTOK + PONTOK}`,
      "Sunt conștient(ă) că prin aceasta îmi pierd toate drepturile în Biserica Reformată.",
    ],
  }),
  kiteres: (a) => ({
    torzs: [
      `Vă rog cu respect să mă ștergeți din evidența ${a.gyulekezet.replace(/^Parohia/, "Parohiei").replace(/Reformată/, "Reformate")}, deoarece trec în următoarea comunitate religioasă: ${a.fogado || PONTOK}.`,
      `Motivul retragerii: ${a.indoklas ? mondat(a.indoklas) : PONTOK + PONTOK}`,
      "Sunt conștient(ă) că prin aceasta îmi pierd toate drepturile în Biserica Reformată.",
    ],
  }),
};

const EN: Record<Tipus, Keszito> = {
  kereszteles: (a) => ({
    torzs: [
      `was baptised in the name of the Father, the Son and the Holy Spirit on ${napon(a.keresztDatum, "en")}${keresztsegAdat("en", a)}, as recorded in our Register of Baptisms under no. ${a.anyakonyviSzam || PONTOK}.`,
    ],
    zaras: [kiallitva("en", a, "")],
  }),
  konfirmacio: (a) => ({
    torzs: [
      `made a public profession of faith and was confirmed on ${napon(a.konfDatum, "en")}${konfAdat("en", a)}, as recorded in our Register of Confirmations under no. ${a.anyakonyviSzam || PONTOK}.`,
    ],
    zaras: [kiallitva("en", a, "")],
  }),
  hazassag: (a) => ({
    torzs: [`were MARRIED in the Reformed Church on ${napon(a.hazassagDatum, "en")}${hazassagAdat("en", a)}.`],
    zaras: [`This certificate is issued at the request of the persons named above${a.cel ? `, for the purpose of ${a.cel}` : ""}.`],
  }),
  egyhaztagsag: (a) => ({
    torzs: [
      `${tobben(a) ? "are members" : "is a member"} of our congregation${a.rendezveEvig ? ` and ${tobben(a) ? "have" : "has"} met all membership obligations up to 31 December ${a.rendezveEvig}` : ""}.`,
    ],
    zaras: [kiallitva("en", a, "")],
  }),
  temetes: (a) => {
    const kor = eletkorHalalkor(a.szulDatum, a.halalDatum);
    return {
      torzs: [
        `died on ${napon(a.halalDatum, "en")}${kor !== null ? ` at the age of ${kor}` : ""} and was buried on ${napon(a.temetesDatum, "en")}${zar(a.temeto, a.sirhely && `grave: ${a.sirhely}`)}, as recorded in our Register of Burials under no. ${a.anyakonyviSzam || PONTOK}.`,
      ],
      zaras: [`This certificate is issued at the request of the family${a.cel ? `, for the purpose of ${a.cel}` : ""}.`],
    };
  },
  atiratkozas: (a) => ({
    torzs: [
      [
        `Born on ${napon(a.szulDatum, "en")}${zar(a.szulHely)}.`,
        a.keresztDatum && `Baptised on ${napon(a.keresztDatum, "en")}${zar(a.keresztHely, a.keresztSzam && `register no. ${a.keresztSzam}`)}.`,
        a.keresztszulok && `Godparents: ${a.keresztszulok.replace(/\.$/, "")}.`,
        a.konfDatum && `Confirmed on ${napon(a.konfDatum, "en")}${zar(a.konfHely, a.konfSzam && `register no. ${a.konfSzam}`)}.`,
        a.hazastars && `Married ${a.hazastars}${zar(felsorol("en", a.hazassagHely, a.hazassagDatum))}.`,
      ]
        .filter(Boolean)
        .join(" "),
      ...(a.rendezveEvig ? [`All membership obligations towards our congregation were met up to 31 December ${a.rendezveEvig}.`] : []),
      `We kindly ask you to receive ${tobben(a) ? "them" : a.no ? "her" : "him"} into your congregation and to provide pastoral care.`,
    ],
    zaras: [`This letter serves for transfer to ${a.fogado || "the new congregation"}.`, `May God's blessing be with ${tobben(a) ? "them" : a.no ? "her" : "him"} and with the receiving congregation.`],
  }),
  megszunes: (a) => ({
    torzs: [
      `${a.keresztDatum ? `baptised on ${napon(a.keresztDatum, "en")}${zar(a.keresztSzam && `register no. ${a.keresztSzam}`)}, ` : ""}${a.rendezveEvig ? "as a member of our congregation has fully met all obligations towards it and has no debts or arrears" : "was registered as a member of our congregation"}.`,
      `With the end of this membership, ${a.no ? "she" : "he"} gives up all rights enjoyed as a member of the Reformed Church and may therefore make no claim against the ${a.gyulekezet}.`,
      `We fraternally ask the minister of ${a.fogado || "the receiving community"} to welcome ${a.no ? "her" : "him"} with love and to care for ${a.no ? "her" : "him"} and the family with the same pastoral attention.`,
    ],
    zaras: [kiallitva("en", a, "")],
  }),
  allampolgarsag: (a) => ({
    torzs: [`was BAPTISED on ${napon(a.keresztDatum, "en")}${zar(a.keresztHely, `REGISTER OF BAPTISMS: ${a.keresztSzam || a.anyakonyviSzam || PONTOK}`)}.`],
    zaras: [kiallitva("en", a, "", a.cel || "obtaining Hungarian citizenship")],
  }),
  ajanlolevel: (a) => ({
    torzs: [ajanloAdatok("en", a), `Please receive ${a.no ? "her" : "him"} kindly and offer your support.`],
    zaras: [`May God bless ${a.no ? "her" : "him"} and all who will work alongside ${a.no ? "her" : "him"}.`],
  }),
  visszairatkozas: (a) => ({
    torzs: [
      multSzoveg("en", a),
      ...(a.indoklas ? [mondat(a.indoklas)] : []),
      "I have reconsidered my decision and regret it; seeking peace of soul and reaffirming my profession of faith and confirmation vow, I respectfully ask to be readmitted to your congregation.",
    ],
  }),
  kiiratkozas: (a) => ({
    torzs: [
      `I respectfully ask to be removed from the register of the ${a.gyulekezet}.`,
      `Reason for withdrawal: ${a.indoklas ? mondat(a.indoklas) : PONTOK + PONTOK}`,
      "I am aware that I thereby lose all my rights in the Reformed Church.",
    ],
  }),
  kiteres: (a) => ({
    torzs: [
      `I respectfully ask to be removed from the register of the ${a.gyulekezet}, as I am joining the following religious community: ${a.fogado || PONTOK}.`,
      `Reason for withdrawal: ${a.indoklas ? mondat(a.indoklas) : PONTOK + PONTOK}`,
      "I am aware that I thereby lose all my rights in the Reformed Church.",
    ],
  }),
};

/** A fajtára jellemző törzsszöveg és a záró rész (mindkettő szabadon szerkeszthető a felületen). */
export function igazolasSzoveg(tipus: Tipus, nyelv: Nyelv, adat: IgazolasAdat): { torzs: string; zaras: string } {
  const b = { hu: HU, ro: RO, en: EN }[nyelv][tipus](adat);
  return { torzs: b.torzs.filter(Boolean).join("\n\n"), zaras: (b.zaras ?? []).join("\n\n") };
}

// ---- Vonatkozó egyházi jogszabályok (az egyház törvénytárából; állami törvényt szándékosan nem idézünk) ----

type Jog = "s3" | "j8tag" | "j8irat" | "j9" | "j10" | "j11" | "j12jog" | "j12kot" | "j18" | "j56";

const JOG: Record<Nyelv, Record<Jog, string>> = {
  hu: {
    s3: "Egyházalkotmány 3. §: az egyház tagja, aki részesült a keresztségben, reformátusnak vallja magát, valamelyik református egyházközség nyilvántartott tagja, és elfogadja az egyház hitvallásait és törvényeit.",
    j8tag: "2006. évi 1. jogszabály 8. §: az egyháztag a lakóhelye szerinti egyházközséghez tartozik; a tagság szabályszerű kitéréssel, lemondással vagy fegyelmi kizárással szűnik meg.",
    j8irat: "2006. évi 1. jogszabály 8. §: a kitérés és az egyházba való áttérés írásos nyilatkozat alapján, vagy a presbitériumi vizsgálatot követő határozat szerint történik.",
    j9: "2006. évi 1. jogszabály 9. §: a véglegesen más egyházközség területére költöző egyháztag köteles kijelentkezni, majd az új egyházközségbe bejelentkezni; hathetes helybenlakás után annak tagja.",
    j10: "2006. évi 1. jogszabály 10. §: aki más református egyházközségben is viseli az egyházi terheket, mindegyikben gyakorolhatja a tagsági jogokat, de választhatósági joga csak egyben van.",
    j11: "2006. évi 1. jogszabály 11. §: a megkeresztelt tagok kétéves előkészítés után, legkorábban 14 évesen konfirmálnak; a konfirmáltak úrvacsoravételre jogosultak.",
    j12jog: "2006. évi 1. jogszabály 12. § a)–c): az egyháztag joga a választói és választhatósági jog (konfirmált, 18 éves, a közteherviselésben részt vevő tagnak), bármely egyházi szolgálat igénybevétele és az egyházi hatóságok védelme.",
    j12kot: "2006. évi 1. jogszabály 12. § d)–i): az egyháztag kötelessége többek között a keresztelési, konfirmálási, esketési és temetési szolgálatok igénybevétele, gyermekei vallásos neveléséről való gondoskodás és a közterhek viselése.",
    j18: "2006. évi 1. jogszabály 18. § d): a lelkipásztor vezeti az egyházi anyakönyveket és nyilvántartásokat, és azokból kérésre egyházi ügyben vagy magánhasználatra kivonatot készít.",
    j56: "2006. évi 1. jogszabály 56. § n): a presbitérium gondoskodik a hívek eltemetésére alkalmas temetőhelyről, és a saját temető használatáról szabályrendeletet alkot.",
  },
  ro: {
    s3: "Statutul Bisericii Reformate, art. 3: membru este cel botezat, care se declară reformat, este înregistrat într-o parohie reformată și acceptă mărturisirile de credință și legile Bisericii.",
    j8tag: "Legea bisericească nr. 1/2006, art. 8: credinciosul aparține parohiei de la domiciliu; calitatea de membru încetează prin trecere la alt cult, renunțare sau excludere disciplinară.",
    j8irat: "Legea bisericească nr. 1/2006, art. 8: părăsirea Bisericii și trecerea în Biserică se fac pe baza unei declarații scrise sau prin hotărârea prezbiteriului în urma cercetării.",
    j9: "Legea bisericească nr. 1/2006, art. 9: cel care se mută definitiv în altă parohie are obligația de a se retrage din parohia anterioară și de a se înscrie în cea nouă; devine membru după șase săptămâni.",
    j10: "Legea bisericească nr. 1/2006, art. 10: cel care contribuie și în altă parohie reformată își poate exercita drepturile în fiecare, dar este eligibil numai într-una.",
    j11: "Legea bisericească nr. 1/2006, art. 11: membrii botezați sunt confirmați după doi ani de pregătire, cel mai devreme la 14 ani; cei confirmați pot lua Cina Domnului.",
    j12jog: "Legea bisericească nr. 1/2006, art. 12 lit. a)–c): membrul are drept de a alege și de a fi ales (confirmat, major, contribuabil), de a solicita orice slujbă și de a fi ocrotit de autoritățile bisericești.",
    j12kot: "Legea bisericească nr. 1/2006, art. 12 lit. d)–i): membrul are, între altele, datoria de a solicita slujbele de botez, confirmare, cununie și înmormântare, de a-și educa religios copiii și de a contribui.",
    j18: "Legea bisericească nr. 1/2006, art. 18 lit. d): preotul ține registrele matricole și evidențele parohiei și eliberează la cerere extrase din acestea.",
    j56: "Legea bisericească nr. 1/2006, art. 56 lit. n): prezbiteriul asigură loc de înmormântare credincioșilor și reglementează folosirea cimitirului propriu.",
  },
  en: {
    s3: "Church Constitution, art. 3: a member is a baptised person who professes the Reformed faith, is registered with a Reformed congregation and accepts the confessions and laws of the Church.",
    j8tag: "Church Law 1/2006, §8: a member belongs to the congregation of the place of residence; membership ends by leaving for another denomination, by resignation or by disciplinary exclusion.",
    j8irat: "Church Law 1/2006, §8: leaving the Church and joining it take place by written declaration, or by decision of the presbytery after examination.",
    j9: "Church Law 1/2006, §9: a member moving permanently elsewhere must deregister and register with the new congregation, becoming its member after six weeks of residence.",
    j10: "Church Law 1/2006, §10: a member who also contributes to another Reformed congregation may exercise rights in each, but may be elected in only one.",
    j11: "Church Law 1/2006, §11: baptised members are confirmed after two years of preparation, at the earliest at 14; confirmed members may take Holy Communion.",
    j12jog: "Church Law 1/2006, §12 a)–c): a member may vote and stand for office (if confirmed, adult and contributing), request any church service and seek the protection of church authorities.",
    j12kot: "Church Law 1/2006, §12 d)–i): a member's duties include seeking baptism, confirmation, marriage and burial services, the religious upbringing of children and contributing to the church.",
    j18: "Church Law 1/2006, §18 d): the minister keeps the church registers and issues extracts from them on request.",
    j56: "Church Law 1/2006, §56 n): the presbytery provides burial places for members and regulates the use of its own cemetery.",
  },
};

const JOG_TIPUS: Record<Tipus, Jog[]> = {
  kereszteles: ["s3", "j12kot", "j18"],
  konfirmacio: ["j11", "j12jog", "j18"],
  hazassag: ["j12jog", "j12kot", "j18"],
  egyhaztagsag: ["s3", "j8tag", "j10", "j12jog", "j12kot"],
  temetes: ["j12jog", "j56", "j18"],
  atiratkozas: ["j8tag", "j9", "j12jog", "j18"],
  visszairatkozas: ["s3", "j8irat", "j12jog", "j12kot"],
  kiiratkozas: ["j8tag", "j8irat", "j12jog"],
  kiteres: ["j8tag", "j8irat", "j12jog"],
  megszunes: ["j8tag", "j8irat", "j12jog", "j18"],
  allampolgarsag: ["s3", "j18"],
  ajanlolevel: ["s3", "j12jog"],
};

export const jogszabalyok = (tipus: Tipus, nyelv: Nyelv): string[] => JOG_TIPUS[tipus].map((k) => JOG[nyelv][k]);

/** Az ajánlólevél folytatása a név után: születés, keresztelés, konfirmáció egy mondatban ("aki … született, …"). */
function ajanloAdatok(nyelv: Nyelv, a: IgazolasAdat): string {
  const reszlet = (hely: string, szam: string, lelkesz: string) => {
    const r = [
      hely,
      szam && `${{ hu: "anyakönyvi szám", ro: "nr. matricol", en: "register no." }[nyelv]}: ${szam}`,
      lelkesz && `${{ hu: "lelkipásztor", ro: "preot", en: "minister" }[nyelv]}: ${lelkesz}`,
    ].filter(Boolean);
    return r.length ? ` (${r.join("; ")})` : "";
  };
  const d = (iso: string) => fmtDatum(iso, nyelv) || PONTOK;
  const vegzodes = a.no ? "ă" : "";
  const esemenyek = {
    hu: [
      `${d(a.szulDatum)} napján született${reszlet(a.szulHely, "", "")}`,
      a.keresztDatum && `${d(a.keresztDatum)} napján keresztségben részesült${reszlet(a.keresztHely, a.keresztSzam, a.keresztLelkesz)}`,
      a.konfDatum && `${d(a.konfDatum)} napján Isten és a gyülekezet színe előtt hitéről fogadalmat tett (konfirmált)${reszlet(a.konfHely, a.konfSzam, a.konfLelkesz)}`,
    ],
    ro: [
      `s-a născut la data de ${d(a.szulDatum)}${reszlet(a.szulHely, "", "")}`,
      a.keresztDatum && `a fost botezat${vegzodes} la data de ${d(a.keresztDatum)}${reszlet(a.keresztHely, a.keresztSzam, a.keresztLelkesz)}`,
      a.konfDatum && `a depus mărturisirea de credință (confirmare) la data de ${d(a.konfDatum)}${reszlet(a.konfHely, a.konfSzam, a.konfLelkesz)}`,
    ],
    en: [
      `was born on ${d(a.szulDatum)}${reszlet(a.szulHely, "", "")}`,
      a.keresztDatum && `was baptised on ${d(a.keresztDatum)}${reszlet(a.keresztHely, a.keresztSzam, a.keresztLelkesz)}`,
      a.konfDatum && `made a public profession of faith (confirmation) on ${d(a.konfDatum)}${reszlet(a.konfHely, a.konfSzam, a.konfLelkesz)}`,
    ],
  }[nyelv].filter((x): x is string => !!x);
  const es = { hu: " és ", ro: " și ", en: " and " }[nyelv];
  const lista = esemenyek.length > 1 ? `${esemenyek.slice(0, -1).join(", ")}${es}${esemenyek[esemenyek.length - 1]}` : esemenyek[0];
  return `${{ hu: "aki", ro: "care", en: "who" }[nyelv]} ${lista}.`;
}

const TISZTSEG_NEV: Record<string, Record<Nyelv, string>> = {
  PRESBITER: { hu: "presbiter", ro: "presbiter", en: "presbyter" },
  POTPRESBITER: { hu: "pótpresbiter", ro: "presbiter supleant", en: "substitute presbyter" },
  GONDNOK: { hu: "gondnok", ro: "curator", en: "churchwarden" },
  FOGONDNOK: { hu: "főgondnok", ro: "prim-curator", en: "chief churchwarden" },
  NOSZOVETSEGI_TAG: { hu: "nőszövetségi tag", ro: "membră a Uniunii Femeilor", en: "member of the Women's Association" },
  NOSZOVETSEGI_ELNOK: { hu: "a nőszövetség elnöke", ro: "președinta Uniunii Femeilor", en: "president of the Women's Association" },
};

/** A leggyakoribb felekezetnevek fordítása; ami nincs a listában, úgy marad, ahogy rögzítették. */
function vallasNev(vallas: string, nyelv: Nyelv): string {
  if (nyelv === "hu") return vallas;
  const k = vallas.trim().toLowerCase();
  const talalat = [
    [/^reform/, "reformată", "Reformed"],
    [/ortodo/, "ortodoxă", "Orthodox"],
    [/görög.?katol/, "greco-catolică", "Greek Catholic"],
    [/katol/, "romano-catolică", "Roman Catholic"],
    [/baptist/, "baptistă", "Baptist"],
    [/pünkösd/, "penticostală", "Pentecostal"],
    [/unit[áa]r/, "unitariană", "Unitarian"],
    [/evang/, "evanghelică", "Lutheran"],
  ].find(([r]) => (r as RegExp).test(k));
  return talalat ? String(talalat[nyelv === "ro" ? 1 : 2]) : vallas;
}

export interface AdatSor {
  kulcs: string;
  felirat: string;
  ertek: string;
}

const FELIRAT: Record<Nyelv, Record<string, string>> = {
  hu: { telefon: "Telefonszáma", vallas: "Vallása", csaladiAllapot: "Családi állapota", foglalkozas: "Foglalkozása", vegzettseg: "Iskolai végzettsége", tisztseg: "Egyházi tisztsége", kereszteles: "Keresztelése", keresztszulok: "Keresztszülei", konfirmacio: "Konfirmációja", hazassag: "Házasságkötése", gyermekek: "Gyermekei", testverek: "Testvérei", halal: "Elhalálozása", halalOka: "Halál oka", temetes: "Temetése", koltozes: "Költözései", befizetes: "Utolsó befizetése", tartozas: "Tartozása", adomany: "Adományai" },
  ro: { telefon: "Telefon", vallas: "Religia", csaladiAllapot: "Starea civilă", foglalkozas: "Ocupația", vegzettseg: "Studii", tisztseg: "Funcția bisericească", kereszteles: "Botezul", keresztszulok: "Nașii de botez", konfirmacio: "Confirmarea", hazassag: "Cununia", gyermekek: "Copiii", testverek: "Frați și surori", halal: "Data decesului", halalOka: "Cauza decesului", temetes: "Înmormântarea", koltozes: "Mutări", befizetes: "Ultima contribuție achitată", tartozas: "Restanțe", adomany: "Donații" },
  en: { telefon: "Telephone", vallas: "Religion", csaladiAllapot: "Marital status", foglalkozas: "Occupation", vegzettseg: "Education", tisztseg: "Church office", kereszteles: "Baptism", keresztszulok: "Godparents", konfirmacio: "Confirmation", hazassag: "Marriage", gyermekek: "Children", testverek: "Siblings", halal: "Date of death", halalOka: "Cause of death", temetes: "Burial", koltozes: "Moves", befizetes: "Last contribution paid", tartozas: "Arrears", adomany: "Donations" },
};

const CSALADI_ALLAPOT: Record<string, Record<Nyelv, [string, string]>> = {
  // [férfi, nő]
  NOTLEN_HAJADON: { hu: ["nőtlen", "hajadon"], ro: ["necăsătorit", "necăsătorită"], en: ["single", "single"] },
  HAZAS: { hu: ["házas", "házas"], ro: ["căsătorit", "căsătorită"], en: ["married", "married"] },
  OZVEGY: { hu: ["özvegy", "özvegy"], ro: ["văduv", "văduvă"], en: ["widowed", "widowed"] },
  ELVALT: { hu: ["elvált", "elvált"], ro: ["divorțat", "divorțată"], en: ["divorced", "divorced"] },
};

/** A nyilvántartásban elérhető többi adat; amit a törzsszöveg már kimond, az kimarad. */
export function adatSorok(tipus: Tipus, nyelv: Nyelv, a: IgazolasAdat): AdatSor[] {
  const penz = (n: number) => `${n} ${{ hu: "lej", ro: "lei", en: "RON" }[nyelv]}`;
  const cimke = (k: "szam" | "lelkesz" | "tanuk" | "vege" | "korabbi") =>
    ({
      szam: { hu: "anyakönyvi szám", ro: "nr. matricol", en: "register no." },
      lelkesz: { hu: "lelkipásztor", ro: "preot", en: "minister" },
      tanuk: { hu: "tanúk", ro: "martori", en: "witnesses" },
      vege: { hu: "megszűnt", ro: "încetată", en: "ended" },
      korabbi: { hu: "korábban", ro: "anterior", en: "formerly" },
    })[k][nyelv];
  const reszletes = (hely: string, datum: string, szam: string, lelkesz: string) =>
    [felsorol(nyelv, hely, datum), szam && `${cimke("szam")}: ${szam}`, lelkesz && `${cimke("lelkesz")}: ${lelkesz}`].filter(Boolean).join("; ");
  const hazassag = (nev: string, hely: string, datum: string, vege: string) =>
    [[nev, felsorol(nyelv, hely, datum)].filter(Boolean).join(" – "), vege && `${cimke("vege")}: ${fmtDatum(vege, nyelv)}`].filter(Boolean).join("; ");

  // a szövegben már kimondott adatok
  const benne = (...t: Tipus[]) => t.includes(tipus);
  const kimondva = {
    kereszteles: benne("kereszteles", "allampolgarsag", "ajanlolevel", "atiratkozas", "megszunes", "visszairatkozas"),
    keresztszulok: benne("atiratkozas"),
    konfirmacio: benne("konfirmacio", "ajanlolevel", "atiratkozas", "visszairatkozas"),
    hazassag: benne("hazassag", "atiratkozas"),
    halal: benne("temetes"),
  };
  const jelenlegi = kimondva.hazassag
    ? ""
    : a.hazastars
      ? [
          hazassag(a.hazastars, a.hazassagHely, a.hazassagDatum, a.hazassagVege),
          a.hazassagSzam && `${cimke("szam")}: ${a.hazassagSzam}`,
          a.hazassagLelkesz && `${cimke("lelkesz")}: ${a.hazassagLelkesz}`,
          a.tanuk && `${cimke("tanuk")}: ${a.tanuk}`,
        ].filter(Boolean).join("; ")
      : "";
  const tisztsegNevek = (kulcsok: string[]) => kulcsok.map((t) => TISZTSEG_NEV[t]?.[nyelv] ?? "").filter(Boolean).join(", ");
  const korabbiTisztseg = tisztsegNevek(a.korabbiTisztsegek);

  const ertekek: Record<string, string> = {
    telefon: a.telefon,
    vallas: tipus === "hazassag" || !a.vallas ? "" : vallasNev(a.vallas, nyelv),
    csaladiAllapot: CSALADI_ALLAPOT[a.csaladiAllapot]?.[nyelv][a.no ? 1 : 0] ?? "",
    foglalkozas: a.foglalkozas,
    // az elemi osztályok számát lefordítjuk, a többi szabad szöveg marad
    vegzettseg: nyelv === "hu" ? a.iskolaiVegzettseg : a.iskolaiVegzettseg.replace(/^(\d+)\s*(osztály)?$/, `$1 ${nyelv === "ro" ? "clase" : "grades"}`),
    tisztseg: [tisztsegNevek(a.tisztsegek), korabbiTisztseg && `${cimke("korabbi")}: ${korabbiTisztseg}`].filter(Boolean).join("; "),
    kereszteles: kimondva.kereszteles || !a.keresztDatum ? "" : reszletes(a.keresztHely, a.keresztDatum, a.keresztSzam, a.keresztLelkesz),
    keresztszulok: kimondva.keresztszulok ? "" : a.keresztszulok.replace(/\.$/, ""),
    konfirmacio: kimondva.konfirmacio || !a.konfDatum ? "" : reszletes(a.konfHely, a.konfDatum, a.konfSzam, a.konfLelkesz),
    hazassag: [jelenlegi, ...a.korabbiHazassagok.map((h) => hazassag(h.nev, h.hely, h.datum, h.vege))].filter(Boolean).join(" | "),
    gyermekek: a.gyermekek.filter((g) => !a.egyutt.some((r) => r.nev === g.nev)).map((g) => (g.szulEv ? `${g.nev} (${g.szulEv})` : g.nev)).join(", "),
    testverek: a.testverek.join(", "),
    halal: kimondva.halal ? "" : fmtDatum(a.halalDatum, nyelv),
    halalOka: a.halalOka,
    temetes: kimondva.halal || !a.halalDatum ? "" : felsorol(nyelv, [a.temeto, a.sirhely].filter(Boolean).join(", "), a.temetesDatum),
    koltozes: a.koltozesek
      .map((k) => [fmtDatum(k.datum, nyelv), [k.regiCim, k.ujCim].filter(Boolean).join(" → ")].filter(Boolean).join(": "))
      .join(" | "),
    befizetes: a.utolsoBefizetes
      ? `${{ hu: `${a.utolsoBefizetes.ev}. évre`, ro: `pentru anul ${a.utolsoBefizetes.ev}`, en: `for ${a.utolsoBefizetes.ev}` }[nyelv]}: ${penz(a.utolsoBefizetes.osszeg)}`
      : "",
    tartozas: a.tartozas
      ? `${penz(a.tartozas.osszeg)} (${[
          ...(a.tartozas.nyito > 0 ? [`${{ hu: "korábbi", ro: "anterioare", en: "earlier" }[nyelv]}: ${a.tartozas.nyito}`] : []),
          ...a.tartozas.evek.map((e) => `${e.ev}: ${e.hianyzo}`),
        ].join(", ")})`
      : "",
    adomany: a.adomanyok.map((d) => `${d.ev}: ${penz(d.osszeg)}${d.celja ? ` (${d.celja})` : ""}`).join(", "),
  };
  return Object.entries(ertekek)
    .filter(([, ertek]) => ertek)
    .map(([kulcs, ertek]) => ({ kulcs, felirat: FELIRAT[nyelv][kulcs], ertek }));
}
