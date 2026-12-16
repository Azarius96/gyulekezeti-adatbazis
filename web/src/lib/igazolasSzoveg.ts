/**
 * A hivatalos igazolások szövege magyarul, románul és angolul.
 *
 * A magyar és a román szöveg a gyülekezet saját nyomtatványait követi (fajtánként azt a változatot, amelyik a
 * legtöbb adatot tartalmazza); az angol ezek fordítása. Felépítés: bevezető mondat, középen a név (és a
 * hozzátartozó sorok), a törzsszöveg, a nyilvántartott adatok táblázata, a kilépéssel járó iratokon a vonatkozó
 * egyházi jogszabályok, a kiállítás célja és az áldás. Vallás, foglalkozás és iskolai végzettség nem kerül az iratokra. Elvek: csak rögzített tényt állítunk (ami hiányzik, annak a helyén pontsor
 * marad), és minden adat egyszer szerepel (amit a szöveg kimond, az a táblázatból kimarad).
 *
 * Állami törvényre az iratok nem hivatkoznak (a lelkész kérése); a jogszabályi sorok az egyház törvénytárából
 * valók: a 2006. évi 1. jogszabály 8., 9., 12. és 18. §-a.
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
  korabbiTisztsegek: string[];
  testverek: string[];
  koltozesek: { datum: string; regiCim: string; ujCim: string }[];
  adomanyok: { ev: number; osszeg: number; celja: string }[];
  halalOka: string;
  sirhely: string;
  /** A házastárs adatai a házasságkötési igazoláshoz. */
  hazastarsSzulDatum: string;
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

/** "Apa és Anya"; üres, ha egyik sincs rögzítve. */
const szulokSor = (nyelv: Nyelv, a: IgazolasAdat) => [a.apa.nev, a.anya.nev].filter(Boolean).join({ hu: " és ", ro: " și ", en: " and " }[nyelv]);

/** A szülők sora az adott nyelven ("… gyermeke" / "fiul lui …"). */
function szarmazas(nyelv: Nyelv, a: IgazolasAdat): string {
  const nevek = szulokSor(nyelv, a);
  if (!nevek) return "";
  if (nyelv === "hu") return `${nevek} gyermeke`;
  if (nyelv === "ro") return `${a.no ? "fiica" : "fiul"} lui ${nevek}`;
  return `${a.no ? "daughter" : "son"} of ${nevek}`;
}

/** Az életkor zárójelbe való szövege; elhunytnál az, hogy hány évet élt. */
function korSzoveg(nyelv: Nyelv, szul: string, halal = ""): string {
  const kor = eletkorHalalkor(szul, halal || new Date().toISOString());
  if (kor === null) return "";
  const roAni = `${kor}${kor % 100 >= 1 && kor % 100 <= 19 ? "" : " de"} ani`;
  if (halal) return { hu: `${kor} évet élt`, ro: `a trăit ${roAni}`, en: `lived ${kor} years` }[nyelv];
  return { hu: `${kor} éves`, ro: roAni, en: `aged ${kor}` }[nyelv];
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
  // a jelenlegi lakcím mindig közvetlenül a születés alatt áll
  const lakcim = a.cim ? `(${{ hu: "jelenlegi lakcíme", ro: "domiciliul actual", en: "current address" }[nyelv]}: ${a.cim})` : "";
  const sor = (szoveg: string) => (szoveg ? [{ szoveg }] : []);
  const szuletett = (d: string, hely: string, halal = a.halalDatum) =>
    ({ hu: `aki született ${napon(d, "hu")}`, ro: `născut${a.no ? "ă" : ""} în data de ${napon(d, "ro")}`, en: `born on ${napon(d, "en")}` })[nyelv] +
    zar(hely, korSzoveg(nyelv, d, halal));
  // magyarul a mondat a törzsszövegben folytatódik, ezért vesszővel tagoljuk
  const vesszo = nyelv === "hu" ? "," : "";
  const szuletesEsSzulok = (vege = vesszo): NevSor[] => {
    const sz = szarmazas(nyelv, a);
    const sorok = [szuletett(a.szulDatum, a.szulHely), lakcim].filter(Boolean);
    // írásjel csak a születés-lakcím pár után és a mondatrész végén
    return [...sorok.map((szoveg, i) => ({ szoveg: i === sorok.length - 1 ? `${szoveg}${sz ? vesszo : vege}` : szoveg })), ...sor(sz ? `${sz}${vege}` : "")];
  };

  if (tipus === "kiiratkozas" || tipus === "kiteres" || tipus === "visszairatkozas") {
    const szul = `${{ hu: "szül", ro: "născut(ă)", en: "born" }[nyelv]}: ${[a.szulHely, fmtDatum(a.szulDatum, nyelv) || PONTOK].filter(Boolean).join(", ")}${zar(korSzoveg(nyelv, a.szulDatum))}`;
    return [nevSor, { szoveg: szul }, { szoveg: `${{ hu: "lakcím", ro: "domiciliul", en: "address" }[nyelv]}: ${a.cim || PONTOK}` }];
  }

  if (tipus === "hazassag") {
    const sajat = { nev: a.nev, datum: a.szulDatum, szulok: szulokSor(nyelv, a) };
    const masik = { nev: a.hazastars || PONTOK, datum: a.hazastarsSzulDatum, szulok: a.hazastarsSzulok };
    const [ferj, feleseg] = a.no ? [masik, sajat] : [sajat, masik];
    const szemely = (p: typeof sajat, no: boolean): NevSor[] => [
      { szoveg: p.nev.toUpperCase(), nev: true },
      { szoveg: { hu: `aki született ${napon(p.datum, "hu")}`, ro: `născut${no ? "ă" : ""} în data de ${napon(p.datum, "ro")}`, en: `born on ${napon(p.datum, "en")}` }[nyelv] + zar(korSzoveg(nyelv, p.datum)) },
      ...sor(p === sajat ? lakcim : ""),
      ...sor(p.szulok ? ({ hu: `szülei: ${p.szulok}`, ro: `${no ? "fiica" : "fiul"} lui ${p.szulok}`, en: `${no ? "daughter" : "son"} of ${p.szulok}` })[nyelv] : ""),
    ];
    return [...szemely(ferj, false), { szoveg: { hu: "és", ro: "cu numita", en: "and" }[nyelv] }, ...szemely(feleseg, true)];
  }

  if (tipus === "ajanlolevel") {
    const nevek = szulokSor(nyelv, a);
    const elotte =
      nyelv === "hu"
        ? nevek
          ? `${nevek} ${a.no ? "leányát" : "fiát"}, gyülekezetünk tagját:`
          : "gyülekezetünk tagját:"
        : nevek
          ? `${szarmazas(nyelv, a)}, ${nyelv === "ro" ? `${a.no ? "membră" : "membru"} al parohiei noastre:` : "a member of our congregation:"}`
          : nyelv === "ro"
            ? `${a.no ? "membra" : "membrul"} parohiei noastre:`
            : "a member of our congregation:";
    return [{ szoveg: elotte }, nevSor, ...sor(a.cim ? `(${a.cim})` : "")];
  }

  if (tipus === "kereszteles" || tipus === "konfirmacio" || tipus === "allampolgarsag") return [nevSor, ...szuletesEsSzulok()];

  if (tipus === "temetes") {
    const hazas = a.hazastars
      ? { hu: `– ${a.hazastars} házastársa –`, ro: `– ${a.no ? "soția lui" : "soțul lui"} ${a.hazastars} –`, en: `– ${a.no ? "wife" : "husband"} of ${a.hazastars} –` }[nyelv]
      : "";
    // az életkort a törzsszöveg mondja ki ("… éves korában")
    return [nevSor, ...sor(hazas), { szoveg: `${{ hu: "aki született", ro: `născut${a.no ? "ă" : ""} în data de`, en: "born on" }[nyelv]} ${napon(a.szulDatum, nyelv)}${zar(a.szulHely)}` }, ...sor(szarmazas(nyelv, a))];
  }

  if (tipus === "megszunes") return [nevSor, ...szuletesEsSzulok()];

  // egyháztagság, átiratkozás: név, vele együtt a családtagok (egyháztagságnál a születés és a lakcím a táblázatban van)
  const egyutt = egyuttSzoveg(nyelv, a);
  return [
    nevSor,
    ...sor(egyutt ? `${{ hu: "és", ro: "și", en: "and" }[nyelv]} ${egyutt}` : ""),
    ...(tipus === "atiratkozas" ? szuletesEsSzulok(nyelv === "hu" ? "." : "") : []),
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

type Jog = "j8tag" | "j8irat" | "j9" | "j12jog" | "j18";

const JOG: Record<Nyelv, Record<Jog, string>> = {
  hu: {
    j8tag: "2006. évi 1. jogszabály 8. §: az egyháztag a lakóhelye szerinti egyházközséghez tartozik; a tagság szabályszerű kitéréssel, lemondással vagy fegyelmi kizárással szűnik meg.",
    j8irat: "2006. évi 1. jogszabály 8. §: a kitérés és az egyházba való áttérés írásos nyilatkozat alapján, vagy a presbitériumi vizsgálatot követő határozat szerint történik.",
    j9: "2006. évi 1. jogszabály 9. §: a véglegesen más egyházközség területére költöző egyháztag köteles kijelentkezni, majd az új egyházközségbe bejelentkezni; hathetes helybenlakás után annak tagja.",
    j12jog: "2006. évi 1. jogszabály 12. § a)–c): az egyháztag joga a választói és választhatósági jog (konfirmált, 18 éves, a közteherviselésben részt vevő tagnak), bármely egyházi szolgálat igénybevétele és az egyházi hatóságok védelme.",
    j18: "2006. évi 1. jogszabály 18. § d): a lelkipásztor vezeti az egyházi anyakönyveket és nyilvántartásokat, és azokból kérésre egyházi ügyben vagy magánhasználatra kivonatot készít.",
  },
  ro: {
    j8tag: "Legea bisericească nr. 1/2006, art. 8: credinciosul aparține parohiei de la domiciliu; calitatea de membru încetează prin trecere la alt cult, renunțare sau excludere disciplinară.",
    j8irat: "Legea bisericească nr. 1/2006, art. 8: părăsirea Bisericii și trecerea în Biserică se fac pe baza unei declarații scrise sau prin hotărârea prezbiteriului în urma cercetării.",
    j9: "Legea bisericească nr. 1/2006, art. 9: cel care se mută definitiv în altă parohie are obligația de a se retrage din parohia anterioară și de a se înscrie în cea nouă; devine membru după șase săptămâni.",
    j12jog: "Legea bisericească nr. 1/2006, art. 12 lit. a)–c): membrul are drept de a alege și de a fi ales (confirmat, major, contribuabil), de a solicita orice slujbă și de a fi ocrotit de autoritățile bisericești.",
    j18: "Legea bisericească nr. 1/2006, art. 18 lit. d): preotul ține registrele matricole și evidențele parohiei și eliberează la cerere extrase din acestea.",
  },
  en: {
    j8tag: "Church Law 1/2006, §8: a member belongs to the congregation of the place of residence; membership ends by leaving for another denomination, by resignation or by disciplinary exclusion.",
    j8irat: "Church Law 1/2006, §8: leaving the Church and joining it take place by written declaration, or by decision of the presbytery after examination.",
    j9: "Church Law 1/2006, §9: a member moving permanently elsewhere must deregister and register with the new congregation, becoming its member after six weeks of residence.",
    j12jog: "Church Law 1/2006, §12 a)–c): a member may vote and stand for office (if confirmed, adult and contributing), request any church service and seek the protection of church authorities.",
    j18: "Church Law 1/2006, §18 d): the minister keeps the church registers and issues extracts from them on request.",
  },
};

/** Jogszabály csak az elköltözés, átiratkozás és kiiratkozás iratain szerepel. */
const JOG_TIPUS: Partial<Record<Tipus, Jog[]>> = {
  atiratkozas: ["j8tag", "j9", "j12jog", "j18"],
  kiiratkozas: ["j8tag", "j8irat", "j12jog"],
  kiteres: ["j8tag", "j8irat", "j12jog"],
  megszunes: ["j8tag", "j8irat", "j12jog", "j18"],
};

export const jogszabalyok = (tipus: Tipus, nyelv: Nyelv): string[] => (JOG_TIPUS[tipus] ?? []).map((k) => JOG[nyelv][k]);

/** Az ajánlólevél folytatása a név után: születés, keresztelés, konfirmáció egy mondatban ("aki … született, …"). */
function ajanloAdatok(nyelv: Nyelv, a: IgazolasAdat): string {
  const reszlet = (hely: string, szam: string, lelkesz: string, kor = "") => {
    const r = [
      hely,
      kor,
      szam && `${{ hu: "anyakönyvi szám", ro: "nr. matricol", en: "register no." }[nyelv]}: ${szam}`,
      lelkesz && `${{ hu: "lelkipásztor", ro: "preot", en: "minister" }[nyelv]}: ${lelkesz}`,
    ].filter(Boolean);
    return r.length ? ` (${r.join("; ")})` : "";
  };
  const d = (iso: string) => fmtDatum(iso, nyelv) || PONTOK;
  const vegzodes = a.no ? "ă" : "";
  const esemenyek = {
    hu: [
      `${d(a.szulDatum)} napján született${reszlet(a.szulHely, "", "", korSzoveg(nyelv, a.szulDatum))}`,
      a.keresztDatum && `${d(a.keresztDatum)} napján keresztségben részesült${reszlet(a.keresztHely, a.keresztSzam, a.keresztLelkesz)}`,
      a.konfDatum && `${d(a.konfDatum)} napján Isten és a gyülekezet színe előtt hitéről fogadalmat tett (konfirmált)${reszlet(a.konfHely, a.konfSzam, a.konfLelkesz)}`,
    ],
    ro: [
      `s-a născut la data de ${d(a.szulDatum)}${reszlet(a.szulHely, "", "", korSzoveg(nyelv, a.szulDatum))}`,
      a.keresztDatum && `a fost botezat${vegzodes} la data de ${d(a.keresztDatum)}${reszlet(a.keresztHely, a.keresztSzam, a.keresztLelkesz)}`,
      a.konfDatum && `a depus mărturisirea de credință (confirmare) la data de ${d(a.konfDatum)}${reszlet(a.konfHely, a.konfSzam, a.konfLelkesz)}`,
    ],
    en: [
      `was born on ${d(a.szulDatum)}${reszlet(a.szulHely, "", "", korSzoveg(nyelv, a.szulDatum))}`,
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

export interface AdatSor {
  kulcs: string;
  felirat: string;
  ertek: string;
}

const FELIRAT: Record<Nyelv, Record<string, string>> = {
  hu: { szuletes: "Született", lakcim: "Jelenlegi lakcíme", szulok: "Szülei", telefon: "Telefonszáma", csaladiAllapot: "Családi állapota", tisztseg: "Egyházi tisztsége", kereszteles: "Keresztelése", keresztszulok: "Keresztszülei", konfirmacio: "Konfirmációja", gyermekek: "Gyermekei", testverek: "Testvérei", halal: "Elhalálozása", halalOka: "Halál oka", temetes: "Temetése", koltozes: "Költözései", befizetes: "Utolsó befizetése", tartozas: "Tartozása", adomany: "Adományai" },
  ro: { szuletes: "Data nașterii", lakcim: "Domiciliul actual", szulok: "Părinții", telefon: "Telefon", csaladiAllapot: "Starea civilă", tisztseg: "Funcția bisericească", kereszteles: "Botezul", keresztszulok: "Nașii de botez", konfirmacio: "Confirmarea", gyermekek: "Copiii", testverek: "Frați și surori", halal: "Data decesului", halalOka: "Cauza decesului", temetes: "Înmormântarea", koltozes: "Mutări", befizetes: "Ultima contribuție achitată", tartozas: "Restanțe", adomany: "Donații" },
  en: { szuletes: "Born", lakcim: "Current address", szulok: "Parents", telefon: "Telephone", csaladiAllapot: "Marital status", tisztseg: "Church office", kereszteles: "Baptism", keresztszulok: "Godparents", konfirmacio: "Confirmation", gyermekek: "Children", testverek: "Siblings", halal: "Date of death", halalOka: "Cause of death", temetes: "Burial", koltozes: "Moves", befizetes: "Last contribution paid", tartozas: "Arrears", adomany: "Donations" },
};

const CSALADI_ALLAPOT: Record<string, Record<Nyelv, [string, string]>> = {
  // [férfi, nő]
  NOTLEN_HAJADON: { hu: ["nőtlen", "hajadon"], ro: ["necăsătorit", "necăsătorită"], en: ["single", "single"] },
  HAZAS: { hu: ["házas", "házas"], ro: ["căsătorit", "căsătorită"], en: ["married", "married"] },
  OZVEGY: { hu: ["özvegy", "özvegy"], ro: ["văduv", "văduvă"], en: ["widowed", "widowed"] },
  ELVALT: { hu: ["elvált", "elvált"], ro: ["divorțat", "divorțată"], en: ["divorced", "divorced"] },
};

/**
 * A nyilvántartott adatok a lelkész által kért sorrendben: születés (életkorral), szülők, keresztelés, konfirmáció,
 * családi állapot, házastárs, gyermekek, utolsó befizetés, utánuk a többi. Amit a szöveg már kimond, az kimarad.
 */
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
    // a születést csak az egyháztagsági igazolás szövege nem mondja ki
    szuletes: tipus !== "egyhaztagsag",
    szulok: benne("kereszteles", "konfirmacio", "allampolgarsag", "hazassag", "temetes", "megszunes", "atiratkozas", "ajanlolevel"),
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

  // a házastárs sora: a felirat a házasság állapotához igazodik
  const megszunt = !!a.hazassagVege || a.csaladiAllapot === "OZVEGY" || a.csaladiAllapot === "ELVALT";
  const hazastarsFelirat = !jelenlegi
    ? { hu: "Korábbi házassága", ro: "Căsătorie anterioară", en: "Earlier marriage" }[nyelv]
    : megszunt
      ? { hu: "Házastársa", ro: a.no ? "Soțul" : "Soția", en: "Spouse" }[nyelv]
      : { hu: a.no ? "Férje" : "Felesége", ro: a.no ? "Soțul" : "Soția", en: a.no ? "Husband" : "Wife" }[nyelv];
  const hazastarsSor = [jelenlegi, ...a.korabbiHazassagok.map((h) => hazassag(h.nev, h.hely, h.datum, h.vege))].filter(Boolean).join(" | ");
  const ismeretlen = { hu: "ismeretlen", ro: "necunoscut", en: "unknown" }[nyelv];

  const ertekek: Record<string, string> = {
    szuletes: kimondva.szuletes || !a.szulDatum ? "" : `${felsorol(nyelv, a.szulHely, a.szulDatum)}${zar(korSzoveg(nyelv, a.szulDatum, a.halalDatum))}`,
    // a többi iraton a lakcím a név alatti részben áll
    lakcim: tipus === "egyhaztagsag" && !a.halalDatum ? a.cim : "",
    szulok: kimondva.szulok ? "" : szulokSor(nyelv, a),
    kereszteles: kimondva.kereszteles || !a.keresztDatum ? "" : reszletes(a.keresztHely, a.keresztDatum, a.keresztSzam, a.keresztLelkesz),
    keresztszulok: kimondva.keresztszulok ? "" : a.keresztszulok.replace(/\.$/, ""),
    konfirmacio: kimondva.konfirmacio || !a.konfDatum ? "" : reszletes(a.konfHely, a.konfDatum, a.konfSzam, a.konfLelkesz),
    csaladiAllapot: CSALADI_ALLAPOT[a.csaladiAllapot]?.[nyelv][a.no ? 1 : 0] ?? "",
    hazastars: hazastarsSor,
    gyermekek: a.gyermekek.filter((g) => !a.egyutt.some((r) => r.nev === g.nev)).map((g) => (g.szulEv ? `${g.nev} (${g.szulEv})` : g.nev)).join(", "),
    befizetes: a.utolsoBefizetes
      ? `${{ hu: `${a.utolsoBefizetes.ev}. évre`, ro: `pentru anul ${a.utolsoBefizetes.ev}`, en: `for ${a.utolsoBefizetes.ev}` }[nyelv]}: ${penz(a.utolsoBefizetes.osszeg)}`
      : "",
    tartozas: a.tartozas
      ? `${penz(a.tartozas.osszeg)} (${[
          ...(a.tartozas.nyito > 0 ? [`${{ hu: "korábbi", ro: "anterioare", en: "earlier" }[nyelv]}: ${a.tartozas.nyito}`] : []),
          ...a.tartozas.evek.map((e) => `${e.ev}: ${e.hianyzo}`),
        ].join(", ")})`
      : "",
    tisztseg: [tisztsegNevek(a.tisztsegek), korabbiTisztseg && `${cimke("korabbi")}: ${korabbiTisztseg}`].filter(Boolean).join("; "),
    testverek: a.testverek.join(", "),
    halal: kimondva.halal ? "" : fmtDatum(a.halalDatum, nyelv),
    halalOka: a.halalOka,
    temetes: kimondva.halal || !a.halalDatum ? "" : felsorol(nyelv, [a.temeto, a.sirhely].filter(Boolean).join(", "), a.temetesDatum),
    // csak akkor van sora, ha volt költözés
    koltozes: a.koltozesek
      .map((k) =>
        [fmtDatum(k.datum, nyelv), [k.regiCim, k.ujCim].filter(Boolean).map((c) => (c === "ismeretlen" ? ismeretlen : c)).join(" → ")].filter(Boolean).join(": "),
      )
      .join(" | "),
    adomany: a.adomanyok.map((d) => `${d.ev}: ${penz(d.osszeg)}${d.celja ? ` (${d.celja})` : ""}`).join(", "),
    telefon: a.telefon,
  };
  return Object.entries(ertekek)
    .filter(([, ertek]) => ertek)
    .map(([kulcs, ertek]) => ({ kulcs, felirat: kulcs === "hazastars" ? hazastarsFelirat : FELIRAT[nyelv][kulcs], ertek }));
}
