/**
 * A munkanapló szabad szöveges mezőinek értelmezése: igehelyek (Károli-rövidítések, fejezet, vers) és énekszámok
 * (az erdélyi református énekeskönyvben 1–150 a zsoltár, 151-től a dicséret). Tiszta függvények, adatbázis nélkül.
 *
 * Elv: amit nem értünk biztosan, azt nem találgatjuk, hanem visszaadjuk „nem értelmezhető”-ként, hogy a lelkész kijavíthassa.
 */

export interface Konyv {
  /** rövidítés (ez az azonosító is) */
  rov: string;
  nev: string;
  fejezetek: number;
  szovetseg: "O" | "U";
}

/** rövidítés | teljes név | fejezetszám | további írásmódok (ékezet és pont nélkül, kisbetűvel) */
const O_SZOVETSEG = `
1Móz|Mózes I. könyve|50|1moz 1mozes
2Móz|Mózes II. könyve|40|2moz 2mozes
3Móz|Mózes III. könyve|27|3moz 3mozes
4Móz|Mózes IV. könyve|36|4moz 4mozes
5Móz|Mózes V. könyve|34|5moz 5mozes
Józs|Józsué|24|jozs jozsue joz
Bír|Bírák|21|bir birak
Ruth|Ruth|4|ruth rut
1Sám|Sámuel I. könyve|31|1sam 1samuel
2Sám|Sámuel II. könyve|24|2sam 2samuel
1Kir|Királyok I. könyve|22|1kir 1kiraly 1kiralyok
2Kir|Királyok II. könyve|25|2kir 2kiraly 2kiralyok
1Krón|Krónika I. könyve|29|1kron 1kronika 1kronikak
2Krón|Krónika II. könyve|36|2kron 2kronika 2kronikak
Ezsd|Ezsdrás|10|ezsd ezsdr ezsdras
Neh|Nehémiás|13|neh nehemias
Eszt|Eszter|10|eszt eszter
Jób|Jób|42|job
Zsolt|Zsoltárok|150|zsolt zs zsoltar zsoltarok
Péld|Példabeszédek|31|peld pld peldabeszedek
Préd|Prédikátor|12|pred predikator
Énekek|Énekek éneke|8|enekek en enekekeneke
Ézs|Ézsaiás|66|ezs esa ezsa ezsaias esaias izaias
Jer|Jeremiás|52|jer jeremias
JSir|Jeremiás siralmai|5|jsir siral siralm siralmak jeremiassiralmai
Ez|Ezékiel|48|ez ezek ezekiel
Dán|Dániel|12|dan daniel
Hós|Hóseás|14|hos hoseas
Jóel|Jóel|3|joel
Ám|Ámós|9|am amos
Abd|Abdiás|1|abd abdias
Jón|Jónás|4|jon jonas
Mik|Mikeás|7|mik mikeas
Náh|Náhum|3|nah nahum
Hab|Habakuk|3|hab habakuk
Zof|Zofóniás|3|zof sof zofonias sofonias
Hag|Haggeus|2|hag agg haggeus aggeus
Zak|Zakariás|14|zak zakarias
Mal|Malakiás|4|mal malakias
`;
const U_SZOVETSEG = `
Mt|Máté evangéliuma|28|mt mat mate
Mk|Márk evangéliuma|16|mk mark
Lk|Lukács evangéliuma|24|lk luk lukacs
Jn|János evangéliuma|21|jn janos
ApCsel|Apostolok cselekedetei|28|apcsel apcs csel cselekedetek apostolokcselekedetei
Róm|Rómaiakhoz írt levél|16|rom rm roma romai romaiak romaiakhoz
1Kor|Korinthusiakhoz írt I. levél|16|1kor 1korinthus 1korintus 1korinthusiakhoz
2Kor|Korinthusiakhoz írt II. levél|13|2kor 2korinthus 2korintus 2korinthusiakhoz
Gal|Galatákhoz írt levél|6|gal galata galatak galatakhoz
Ef|Efézusiakhoz írt levél|6|ef efez efezus efezusiak efezusiakhoz
Fil|Filippiekhez írt levél|4|fil filip filippi filippiek filippiekhez
Kol|Kolosséiakhoz írt levél|4|kol kolosse kolosseiak kolosseiakhoz
1Thessz|Thesszalonikaiakhoz írt I. levél|5|1thessz 1thess 1tessz 1tesz 1thesz 1thesszalonika
2Thessz|Thesszalonikaiakhoz írt II. levél|3|2thessz 2thess 2tessz 2tesz 2thesz 2thesszalonika
1Tim|Timóteushoz írt I. levél|6|1tim 1timoteus
2Tim|Timóteushoz írt II. levél|4|2tim 2timoteus
Tit|Tituszhoz írt levél|3|tit titus titusz
Filem|Filemonhoz írt levél|1|filem flm filemon
Zsid|Zsidókhoz írt levél|13|zsid zsidok zsidokhoz
Jak|Jakab levele|5|jak jakab
1Pt|Péter I. levele|5|1pt 1pet 1peter
2Pt|Péter II. levele|3|2pt 2pet 2peter
1Jn|János I. levele|5|1jn 1janos
2Jn|János II. levele|1|2jn 2janos
3Jn|János III. levele|1|3jn 3janos
Júd|Júdás levele|1|jud judas
Jel|Jelenések könyve|22|jel jelenesek
`;

const tabla = (szoveg: string, szovetseg: "O" | "U") =>
  szoveg.trim().split("\n").map((sor) => {
    const [rov, nev, fejezetek, alias] = sor.split("|");
    return { konyv: { rov, nev, fejezetek: Number(fejezetek), szovetseg } as Konyv, alias: alias.split(" ") };
  });
const TABLA = [...tabla(O_SZOVETSEG, "O"), ...tabla(U_SZOVETSEG, "U")];
/** a 66 könyv a Biblia sorrendjében */
export const KONYVEK: Konyv[] = TABLA.map((t) => t.konyv);
const ALIAS = new Map(TABLA.flatMap((t) => t.alias.map((a) => [a, t.konyv] as const)));

/** kisbetűs, ékezet nélküli alak (a hossz nem változik a magyar betűknél) */
export const egyszerusit = (s: string) => s.toLocaleLowerCase("hu").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();

/** Összefüggő versszakasz egy fejezeten belül; `tol = 1, ig = EGESZ` = a teljes fejezet. */
export interface Szakasz { fejezet: number; tol: number; ig: number }
export const EGESZ = 999;

export interface Igehely {
  konyv: Konyv;
  /** egységes alak, pl. „Mt 22,8–10”; csak könyvnév, ha a fejezet nem értelmezhető */
  cim: string;
  szakaszok: Szakasz[];
}
export interface IgeEredmeny {
  helyek: Igehely[];
  /** a mező (vagy egy része) nem volt teljesen érthető; a felismert könyv ettől még szerepelhet a `helyek` között */
  hiba: string | null;
}

const ROMAI: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 };

/** A könyvnév leválasztása a szöveg elejéről: „1Kor”, „I. Móz”, „2 Sám”, „Ap. Csel.”, „Jel,”. */
function konyvLevalaszt(s: string): { konyv: Konyv; maradek: string } | null {
  const szam = /^(?:([1-5])\s*\.?\s*|(iii|ii|iv|i|v)(?:\s*\.\s*|\s+))/.exec(s);
  const sorszam = szam ? Number(szam[1] ?? ROMAI[szam[2]]) : null;
  let t = szam ? s.slice(szam[0].length) : s;
  const szavak: { szo: string; utana: string }[] = [];
  for (let m = /^([a-z]+)[\s.,:]*/.exec(t); m; m = /^([a-z]+)[\s.,:]*/.exec(t)) {
    t = t.slice(m[0].length);
    szavak.push({ szo: m[1], utana: t });
  }
  // a leghosszabb felismerhető névkezdet; a maradék szó (pl. „könyve”) megengedett
  for (let n = szavak.length; n > 0; n--) {
    const nev = szavak.slice(0, n).map((x) => x.szo).join("");
    const konyv = ALIAS.get(`${sorszam ?? ""}${nev}`);
    if (konyv) return { konyv, maradek: szavak[n - 1].utana.replace(/^(konyve|levele)\b[\s.,:]*/, "") };
  }
  return null;
}

const versSzoveg = (tol: number, ig: number) => (tol === ig ? `${tol}` : `${tol}–${ig}`);

/** A könyvnév utáni rész: „22,8-10”, „6,1-8,14-21”, „4.1-2”, „1-2” (fejezetek), „5,48-6,4”. */
function fejezetVers(konyv: Konyv, maradek: string): { cimVeg: string; szakaszok: Szakasz[] } | string {
  let r = maradek.replace(/\s+/g, " ").replace(/\s*-\s*/g, "-").replace(/(\d)\s*kk\.?$/, "$1").replace(/[\s.,:;-]+$/, "");
  if (!r) return "hiányzik a fejezet";
  const fejJo = (f: number) => f >= 1 && f <= konyv.fejezetek;
  const versJo = (tol: number, ig: number) => tol >= 1 && ig >= tol && ig <= 176;

  // egyfejezetes könyvnél a magában álló szám vers („Júd 24”)
  if (konyv.fejezetek === 1 && /^\d+(-\d+)?$/.test(r)) r = `1,${r}`;

  // csak fejezet(ek): „90”, „1-2”
  const csakFej = /^(\d+)(?:-(\d+))?$/.exec(r);
  if (csakFej) {
    const a = Number(csakFej[1]);
    const b = csakFej[2] ? Number(csakFej[2]) : a;
    if (!fejJo(a) || !fejJo(b) || b < a) return `a(z) ${konyv.rov} könyvnek ${konyv.fejezetek} fejezete van`;
    return { cimVeg: versSzoveg(a, b), szakaszok: Array.from({ length: b - a + 1 }, (_, i) => ({ fejezet: a + i, tol: 1, ig: EGESZ })) };
  }

  // fejezeteken átnyúló szakasz: „5,48-6,4”
  const atnyulo = /^(\d+) ?[,:.] ?(\d+)-(\d+) ?[,:] ?(\d+)$/.exec(r);
  if (atnyulo && Number(atnyulo[3]) === Number(atnyulo[1]) + 1) {
    const [f1, v1, f2, v2] = atnyulo.slice(1).map(Number);
    if (!fejJo(f1) || !fejJo(f2) || !versJo(v1, v1) || !versJo(v2, v2)) return "nem létező fejezet vagy vers";
    return { cimVeg: `${f1},${v1}–${f2},${v2}`, szakaszok: [{ fejezet: f1, tol: v1, ig: EGESZ }, { fejezet: f2, tol: 1, ig: v2 }] };
  }

  const m = /^(\d+) ?[,:. ] ?(\d+(?:-\d+)?(?: ?[.,] ?\d+(?:-\d+)?)*)$/.exec(r);
  if (!m) return "a fejezet és vers nem érthető";
  const fejezet = Number(m[1]);
  if (!fejJo(fejezet)) return `a(z) ${konyv.rov} könyvnek ${konyv.fejezetek} fejezete van`;
  const szakaszok: Szakasz[] = [];
  for (const resz of m[2].split(/[.,]/)) {
    const [tol, ig = tol] = resz.trim().split("-").map(Number);
    if (!versJo(tol, ig)) return "a versszámok nem érthetők";
    szakaszok.push({ fejezet, tol, ig });
  }
  return { cimVeg: `${fejezet},${szakaszok.map((s) => versSzoveg(s.tol, s.ig)).join(".")}`, szakaszok };
}

/** Egy igehely-mező értelmezése; több hely „;”, „és”, „+” vagy „/” jellel elválasztva is lehet. */
export function igehelyek(szoveg: string | null | undefined): IgeEredmeny {
  const eredmeny: IgeEredmeny = { helyek: [], hiba: null };
  let s = egyszerusit(szoveg ?? "");
  if (!s || /^[-.?]+$/.test(s)) return eredmeny;
  s = s.replace(/^(\d+)\s*\.\s*(zsoltar|zsolt|zs)\b\.?/, "zsolt $1"); // „90. zsoltár”
  let elozo: Konyv | null = null;
  for (const resz of s.split(/\s*(?:;|\+|\/|\bes\b)\s*/).filter(Boolean)) {
    const talalt = konyvLevalaszt(resz);
    const konyv: Konyv | null = talalt?.konyv ?? (/^\d+\s*[,:]/.test(resz) ? elozo : null); // „Mt 5,1-12; 6,9”
    if (!konyv) {
      eredmeny.hiba ??= "ismeretlen könyvnév";
      continue;
    }
    elozo = konyv;
    const f = fejezetVers(konyv, talalt ? talalt.maradek : resz);
    if (typeof f === "string") {
      eredmeny.hiba ??= f;
      eredmeny.helyek.push({ konyv, cim: konyv.rov, szakaszok: [] });
    } else eredmeny.helyek.push({ konyv, cim: `${konyv.rov} ${f.cimVeg}`, szakaszok: f.szakaszok });
  }
  return eredmeny;
}

export interface EnekEredmeny {
  szamok: number[];
  hiba: string | null;
}

/** az énekszám utáni versmegjelölés: „,1-3”, „ 1.4”, „/2”, „1-3. v.” */
const VERSEK = /^\s*[,:/.]?\s*(?:\d{1,2}(?:\s*-\s*\d{1,2})?(?:\s*[.,]\s*\d{1,2}(?:\s*-\s*\d{1,2})?)*)?\s*\.?\s*(?:v\.?|vers(?:ek|szak|szakok)?\.?)?\s*$/;

/** Egy ének-mező: „151”, „90. zsoltár”, „Zs 90,1-3”, „254, 262”. */
export function enekSzamok(szoveg: string | null | undefined): EnekEredmeny {
  const eredmeny: EnekEredmeny = { szamok: [], hiba: null };
  const s = egyszerusit(szoveg ?? "");
  if (!s || /^[-.?]+$/.test(s)) return eredmeny;
  const reszek = s.split(/\s*(?:;|\+|\bes\b)\s*/).filter(Boolean);
  while (reszek.length) {
    let resz = reszek.shift()!;
    const zsoltar = /\b(?:zsoltar|zsolt|zs)\b|\d(?:\s*\.)?\s*(?:zsoltar|zsolt|zs)\b/.test(resz);
    resz = resz.replace(/(?:zsoltar|zsolt|zs|dicseret|dics|enek)(?![a-z])\.?/g, " ").replace(/^[\s.]+/, "").trim();
    const m = /^(\d{1,3})(?!\d)\.?/.exec(resz);
    const szam = m ? Number(m[1]) : 0;
    if (!m || szam < 1 || (zsoltar && szam > 150)) {
      eredmeny.hiba ??= zsoltar && szam > 150 ? "zsoltár csak 1–150 lehet" : "nem énekszám";
      continue;
    }
    eredmeny.szamok.push(szam);
    let maradek = resz.slice(m[0].length);
    // „254, 262”: a 20-nál nagyobb szám már nem versszak, hanem a következő ének
    const kovetkezo = /[,/]\s*(\d{2,3})(?!\d)(?!\s*-)/g;
    for (let k = kovetkezo.exec(maradek); k; k = kovetkezo.exec(maradek)) {
      if (Number(k[1]) > 20) {
        reszek.unshift(maradek.slice(k.index + 1));
        maradek = maradek.slice(0, k.index);
        break;
      }
    }
    if (!VERSEK.test(maradek)) eredmeny.hiba ??= "a szám utáni rész nem érthető";
  }
  return eredmeny;
}

export const enekNev = (szam: number) => (szam <= 150 ? `${szam}. zsoltár` : `${szam}. dicséret`);
