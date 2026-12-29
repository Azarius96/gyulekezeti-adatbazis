/**
 * A LELKÉSZI JELENTÉS nyomtatványa a hivatalos munkafüzet „Jelentés” lapja szerint: ugyanaz a szöveg, számozás, sorrend és
 * aláírások, A4 álló lapokon, a munkafüzet oldaltöréseivel (fedlap; I.; II.; III. + IV.1-2.; IV.3-6. + V.; VI-X.), Times New
 * Roman 12 pontos szöveggel, középre zárt 14 pontos fejezetcímekkel; oldalszám jobbra lent, a fedlapon nincs.
 * Ha egy rész nem fér el egy lapon (hosszú szöveges mezők), a mérés alapján folytatódik a következőn.
 */
import { nyomtatDokumentum } from "../../lib/nyomtatas";
import { LAPOZAS_CSS, lapozottOldalak } from "../../lib/nyomtatasLapozas";
import { esc, lej } from "../../lib/gyulEv";
import type { Ertekek, Szarmaztatott } from "./common";
import { szam } from "./common";

export const JELENTES_CSS = `
  .lap { font: 12pt/1.3 "Times New Roman", serif; }
  .oldal { page-break-after: always; }
  .oldal:last-child { page-break-after: auto; }
  ${LAPOZAS_CSS}
  .lapozott > table { border-collapse: collapse; }
  .lapozott > table > tbody > tr > td { padding: 0; }
  .b { padding: 0 0 .9mm; display: flow-root; }
  /* a VI-X. fejezet egy lapra fér, mint a munkafüzetben */
  .b.suru { padding-bottom: .5mm; font-size: 11pt; line-height: 1.22; }
  .fc { font-weight: bold; font-size: 14pt; text-align: center; margin: 2mm 0 2.5mm; white-space: pre-line; }
  .p { display: flex; gap: 1.5mm; }
  .p > .n { width: 7mm; flex: none; }
  .p > .t { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .al { padding-left: 8.5mm; overflow-wrap: anywhere; }
  .al2 { padding-left: 14mm; }
  .sz { white-space: pre-wrap; overflow-wrap: anywhere; min-height: 1.25em; font-style: italic; }
  .v { font-weight: bold; }
  .lapozott table.r { border-collapse: collapse; table-layout: auto; width: auto; margin-left: 8.5mm; }
  .lapozott table.r td { padding: 0 2.5mm .2mm 0; vertical-align: top; white-space: nowrap; overflow-wrap: normal; }
  .lapozott table.r td.j { text-align: right; min-width: 9mm; font-weight: bold; }
  .sorok { display: flex; flex-wrap: wrap; column-gap: 8mm; }
  /* fedlap: a „Jelentés” lap 1–18. sora */
  .fed { display: flex; flex-direction: column; height: 250mm; }
  .fed .fejlec { text-align: right; font-size: 14pt; font-weight: bold; line-height: 2; }
  .fed .iktato { margin-top: 5mm; line-height: 2.2; }
  .fed .cimek { margin-top: 36mm; text-align: center; font-size: 14pt; font-weight: bold; line-height: 2.3; overflow-wrap: anywhere; }
  .fed .targy { margin-top: 36mm; }
  .fed .alairok { display: flex; justify-content: space-between; margin-top: 40mm; padding: 0 10mm 0 12mm; }
  .fed .alairok > div { max-width: 45%; text-align: left; overflow-wrap: anywhere; }
  .fed .tisztseg { font-size: 10pt; }
  .fed .verzio { text-align: right; font-size: 8pt; margin-top: 10mm; }
  .esp { display: flex; justify-content: space-between; }
  .miss { text-align: right; margin-top: 8mm; }
  /* oldalszám jobbra lent, a fedlapon nincs */
  .lapozott .oldalszam { font-size: 8pt; margin-left: auto; }
`;

const HONAPOK = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];
const NAPOK = ["1-én", "2-án", "3-án", "4-én", "5-én", "6-án", "7-én", "8-án", "9-én", "10-én", "11-én", "12-én", "13-án", "14-én", "15-én", "16-án", "17-én", "18-án", "19-én", "20-án", "21-én", "22-én", "23-án", "24-én", "25-én", "26-án", "27-én", "28-án", "29-én", "30-án", "31-én"];

export interface JelentesBemenet {
  /** évszám, vagy „ÖSSZESÍTŐ” */
  evFelirat: string;
  ertekek: Ertekek;
  d: Szarmaztatott;
}

/** A jelentés blokkjai lapcsoportonként (egy csoport új lapon kezdődik). */
export function jelentesCsoportok({ evFelirat, ertekek: v, d }: JelentesBemenet): { fedlap: string; csoportok: string[][] } {
  // a munkafüzet a nullát és az üreset egyaránt üresen hagyja
  const t = (k: string): string => {
    const x = v[k];
    if (x === undefined || x === "" || x === 0) return "";
    return typeof x === "number" ? szam(x) : esc(x);
  };
  const vagy = (k: string, ures: string) => t(k) || ures;
  const n = (x: number | null | undefined, ures = "") => (x === null || x === undefined || x === 0 ? ures : szam(x));
  const penz = (k: string) => (typeof v[k] === "number" && v[k] !== 0 ? lej(v[k] as number) : "");
  const lejben = (k: string) => (penz(k) ? `${penz(k)} lej.` : "");
  const V = (s: string) => `<span class="v">${s}</span>`;
  // vizitációk: „2025. május 3” (a munkafüzet ÉV & „. hónap ” & NAP alakja)
  const datum = (k: string, ures: string) => {
    if (!v[k]) return ures;
    const [ev, ho, nap] = String(v[k]).split("-").map(Number);
    return `${ev}. ${HONAPOK[ho - 1]} ${nap}`;
  };

  const b = (html: string) => `<div class="b">${html}</div>`;
  const fejezet = (cim: string) => b(`<div class="fc">${cim}</div>`);
  const pont = (szam_: string, html: string) => b(`<div class="p"><span class="n">${szam_}</span><span class="t">${html}</span></div>`);
  const al = (html: string, melyebb = false) => b(`<div class="al${melyebb ? " al2" : ""}">${html}</div>`);
  const szoveg = (k: string) => al(`<div class="sz">${v[k] ? esc(String(v[k])) : "&nbsp;"}</div>`);
  const lelekSor = (szam_: string, cim: string, f: string, no: string, egyutt: number) =>
    b(`<div class="p"><span class="n">${szam_}</span><span class="t" style="display:flex;gap:3mm"><span style="flex:1">${cim}</span><span style="width:24mm">férfi: ${V(f)}</span><span style="width:22mm">nő: ${V(no)}</span><span style="width:27mm">együtt: ${V(egyutt ? szam(egyutt) : "0")}</span></span></div>`);
  const egyuttSor = (szam_: string, cim: string, egyutt: number | null) =>
    b(`<div class="p"><span class="n">${szam_}</span><span class="t" style="display:flex;gap:3mm"><span style="flex:1">${cim}</span><span style="width:49mm"></span><span style="width:27mm">együtt: ${V(n(egyutt))}</span></span></div>`);

  // ---------- fedlap ----------
  const nev = String(v.egyhazkozseg ?? "") || "_________________________";
  const nevelo = "bcdfghjklmnpqrstvz_".includes(nev.slice(0, 1).toLowerCase()) ? "A" : "AZ";
  const targyalta = (ki: string, datumK: string, szamK: string) => {
    const x = v[datumK] ? String(v[datumK]).split("-").map(Number) : null;
    const mikor = x ? `${x[0]}. ${HONAPOK[x[1] - 1]} ${NAPOK[x[2] - 1]}` : "_____________";
    return `<p>Tárgyalta ${ki} a ${mikor} tartott gyűlésén ${vagy(szamK, "_____")}. szám alatt.</p>`;
  };
  const fedlap = `<div class="fed">
    <div class="fejlec">Erdélyi Református Egyházkerület<br>${t("egyhazmegye")} Református Egyházmegye</div>
    <div class="iktato">Egyházközségi iktatószám: ${vagy("iktatoszam", "___________")}<div class="esp"><span>Egyházmegyei iktatószám: _________</span><span>Esperes</span></div></div>
    <div class="cimek">LELKÉSZI JELENTÉS<br>${esc(`${nevelo} ${nev} REFORMÁTUS EGYHÁZKÖZSÉG`.toLocaleUpperCase("hu-HU"))}<br>${esc(evFelirat)}. ÉVI ÉLETÉRŐL</div>
    <div class="targy">${targyalta("a presbitérium", "presbiteriDatum", "presbiteriHatarozat")}${targyalta("az egyházközségi közgyűlés", "kozgyulesDatum", "kozgyulesHatarozat")}</div>
    <div class="alairok"><div data-alair="lelkesz" data-pecset data-nev="${t("lelkipasztor").replace(/"/g, "&quot;")}">${t("lelkipasztor")}<br><span class="tisztseg">Lelkipásztor</span></div><div>${t("gondnokNev")}<br><span class="tisztseg">${vagy("gondnokCim", "Gondnok")}</span></div></div>
    <div class="verzio">v 1.0b</div>
  </div>`;

  // ---------- I. ----------
  const I = [
    fejezet("I. Adatok a lélekszámról"),
    lelekSor("1.", "Az előző évi lélekszám:", t("elozoF"), t("elozoN"), d.elozoEgyutt),
    lelekSor("2.", "Keresztelésben részesült:", t("kerF"), t("kerN"), d.kerEgyutt),
    lelekSor("3.", "Eltemettetett:", t("eltF"), t("eltN"), d.eltEgyutt),
    egyuttSor("4.", "Természetes szaporulat:", d.termSzaporulat),
    egyuttSor("5.", "Természetes apadás:", d.termApadas),
    lelekSor("6.", "Egyházunkba tért:", t("tertF"), t("tertN"), d.tertEgyutt),
    al(`Milyen felekezetből: ${V(t("tertFelekezet"))}`),
    lelekSor("7.", "Egyházunkból kitért:", t("kitF"), t("kitN"), d.kitEgyutt),
    al(`Milyen felekezetbe: ${V(t("kitFelekezet"))}`),
    lelekSor("8.", "Beköltözött az egyházközségbe:", t("beF"), t("beN"), d.beEgyutt),
    lelekSor("9.", "Kiköltözött más egyházközségbe:", t("kiF"), t("kiN"), d.kiEgyutt),
    lelekSor("10.", "Kiköltözött külföldre:", t("kulF"), t("kulN"), d.kulEgyutt),
    egyuttSor("11.", "Általános szaporulat:", d.altSzaporulat),
    egyuttSor("12.", "Általános apadás:", d.altApadas),
    lelekSor("13.", "A gyülekezet lélekszáma dec. 31-én:", n(d.lelekF), n(d.lelekN), d.lelek),
    pont("14.", `A gyülekezet választói névjegyzékében szereplő tagjainak száma: ${V(t("valasztok"))}`),
    pont("15.", `Az egyházfenntartás személyenkénti éves meghatározott összege: ${V(lejben("fenntartasOsszeg"))}`),
    pont("16.", `Azon felnőtt egyháztagok száma, akik 5 vagy annál több éve nem fizetik az egyházfenntartói járulékot: ${V(t("nemFizetok"))}`),
    pont("17.", `Gyülekezet lélekszámában jelentős (10 személynél több), más nemzetiségű egyháztagok száma: (román, német, roma stb.): ${V(n(d.nemzetisegOsszes))}`),
    al(`<span class="sorok"><span>Román: ${V(t("roman"))}</span><span>Német: ${V(t("nemet"))}</span><span>Roma: ${V(t("roma"))}</span><span>${t("masNemzet") ? `${t("masNemzet")}:` : ""} ${V(t("masNemzetDb"))}</span></span>`),
    pont("18.", `Külföldön élő egyháztagok száma, akik életvitelszerűen külföldön élnek, vagy évi több mint 6 hónapot külföldön tartózkodnak: ${V(t("kulfoldon"))}`),
    pont("19.", `Más településen élő egyháztagok száma: ${V(t("masTelepulesen"))}`),
    pont("20.", `Más gyülekezetben is tagságot vállaló egyháztagok száma: ${V(t("masGyulekezetben"))}`),
    pont("21.", `Családok száma az előző évben ${V(t("elozoCsalad"))}`),
    pont("22.", `Családok száma dec. 31-én &nbsp; ${V(n(d.csaladOsszes, "0"))} &nbsp; melyből:`),
    b(`<table class="r"><tr><td>Egyező vallású</td><td class="j">${t("csaladEgyezo")}</td></tr><tr><td>Vegyes vallású</td><td class="j">${t("csaladVegyes")}</td></tr><tr><td>Özvegy</td><td class="j">${t("csaladOzvegy")}</td></tr><tr><td>Egyedülálló, (30 évet betöltött és nőtlen)</td><td class="j">${t("csaladEgyedulallo")}</td></tr></table>`),
    pont("23.", "Házassági esküt tett:"),
    al(`<span class="sorok"><span>Egyező vallású: ${V(t("hazasEgyezo"))}</span><span>Nem egyező vallású: ${V(t("hazasVegyes"))}</span><span>együtt: ${V(n(d.hazasOsszes))}</span></span>`),
    al(`<span class="sorok"><span>Azonos nemzetiségű: ${V(t("hazasAzonosNemz"))}</span><span>Nem azonos nemzetiségű: ${V(t("hazasNemAzonosNemz"))}</span></span>`),
  ];

  // ---------- II. ----------
  const napszakTabla = (sorok: [string, string, string, number][]) =>
    b(`<table class="r">${sorok.map(([cim, de, du, egy]) => `<tr><td>${cim}</td><td>de.:</td><td class="j">${t(de)}</td><td>du.:</td><td class="j">${t(du)}</td><td>együtt:</td><td class="j">${szam(egy)}</td><td>istentisztelet</td></tr>`).join("")}</table>`);
  const alkalomTabla = (sorok: [string, string][]) =>
    b(`<table class="r">${sorok.map(([cim, k]) => `<tr><td style="min-width:62mm">${cim}</td><td class="j">${t(k)}</td><td>alkalom</td></tr>`).join("")}</table>`);
  const atlagSor = (de: string, du: string, p: Szarmaztatott["atlVas"]) =>
    al(`<span class="sorok"><span>de.: ${V(t(de))} lélek = ${szam(p.deSzazalek)}%</span><span>du.: ${V(t(du))} lélek = ${szam(p.duSzazalek)}%</span><span>együtt: ${V(szam(p.egyutt))} lélek = ${szam(p.egyuttSzazalek)}%</span></span>`);
  const egyTizedes = (x: number) => x.toLocaleString("hu-HU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const unnepek: [string, string, string][] = [
    ["Karácsony", "I.", "karI"], ["Karácsony", "II.", "karII"], ["Karácsony", "III.", "karIII"],
    ["Húsvét", "I.", "husI"], ["Húsvét", "II.", "husII"], ["Húsvét", "III.", "husIII"],
    ["Pünkösd", "I.", "punI"], ["Pünkösd", "II.", "punII"], ["Pünkösd", "III.", "punIII"],
  ];
  const II = [
    fejezet("II. Istentisztelet"),
    pont("1.", `Az év folyamán tartott szolgálatok száma összesen: ${V(n(d.szolgalatOsszes))}, melyből:`),
    napszakTabla([
      ["a. közönséges vasárnapon", "szVasDe", "szVasDu", d.vasEgyutt],
      ["b. ünnepnapokon", "szUnnDe", "szUnnDu", d.unnEgyutt],
      ["c. rendszeres hétköznapi", "szHetDe", "szHetDu", d.hetEgyutt],
      ["d. bűnbánati héten", "szBunDe", "szBunDu", d.bunEgyutt],
    ]),
    alkalomTabla([["e. bibliaórák", "szBibliaora"], ["f. kazuáliák és felkészítők", "szKazualia"], ["g. más alkalmak", "szMas"], ["h. digitális alkalmak", "szDigitalis"]]),
    pont("2.", "A vasárnapi istentiszteleteken részt vett átlag egy alkalommal:"),
    atlagSor("atlVasDe", "atlVasDu", d.atlVas),
    pont("3.", "Az ünnepi istentiszteleteken (Újév, Böjtfő, Virágvasárnap, Nagypéntek, Mennybemenetel, Újkenyér, Reformáció, Advent, Óév) részt vett átlag egy alkalommal:"),
    atlagSor("atlUnnDe", "atlUnnDu", d.atlUnn),
    pont("4.", "Külön a sátoros ünnepeken:"),
    b(`<table class="r">${unnepek.map(([u, sorsz, k]) => {
      const p = d.satoros[k];
      return `<tr><td>${u}</td><td>${sorsz} de.:</td><td class="j">${t(`${k}De`)}</td><td>= ${egyTizedes(p.deSzazalek)}%</td><td>du.:</td><td class="j">${t(`${k}Du`)}</td><td>= ${egyTizedes(p.duSzazalek)}%</td><td>együtt:</td><td class="j">${szam(p.egyutt)}</td><td>= ${egyTizedes(p.egyuttSzazalek)}%</td></tr>`;
    }).join("")}</table>`),
    pont("5.", "A rendszeresen tartott hétköznapi istentiszteleteken részt vett átlag egy alkalommal:"),
    atlagSor("atlHetDe", "atlHetDu", d.atlHet),
    pont("6.", "A bűnbánati istentiszteleteken részt vett átlag egy alkalommal:"),
    atlagSor("atlBunDe", "atlBunDu", d.atlBun),
    pont("7.", `Hány alkalommal volt úrvacsoraosztás az év folyamán? ${V(t("urvAlkalom"))}`),
    pont("8.", `Úrvacsorával élt átlag egy alkalommal: &nbsp; férfi: ${V(t("urvF"))} &nbsp; nő: ${V(t("urvN"))} &nbsp; együtt: ${V(szam(d.urvEgyutt))} = ${szam(d.urvSzazalek)}%`),
  ];

  // ---------- III. + IV.1-2. ----------
  const mas = (k: 1 | 2) => (v[`bibMas${k}`] ? `<span>más bibliaórák -${t(`bibMas${k}Nev`)}: ${V(t(`bibMas${k}`))}</span>` : "");
  const III = [
    fejezet("III. Gyülekezetgondozás"),
    pont("1.", `Az év folyamán tartott bibliaórák száma összesen: ${V(szam(d.bibliaoraOsszes))}, melyből`),
    al(`<span class="sorok"><span>felnőtt bibliaóra: ${V(t("bibFelnott"))}</span><span>ifjúsági bibliaóra: ${V(t("bibIfj"))}</span><span>presbiteri bibliaóra: ${V(t("bibPresb"))}</span><span>nőszövetségi bibliaóra: ${V(t("bibNoszov"))}</span><span>házasok bibliaórája: ${V(t("bibHazas"))}</span>${mas(1)}${mas(2)}</span>`),
    pont("2.", `Vallásos ünnepélyek száma az év folyamán: ${V(t("unnepelyek"))}`),
    pont("3.", `Szeretetvendégségek száma az év folyamán: ${V(t("szeretetvendegsegek"))}`),
    pont("4.", `Az egyetemes imahetet megtartották: ${V(t("imahet"))}`),
    ...(v.imahet === "vendégszolgálatok nélkül" ? [al(`Ha vendégszolgálatok nélkül tartották, mi az oka? ${V(t("imahetOk"))}`)] : []),
    al(`Ezen részt vett átlag egy alkalommal összesen: ${V(t("imahetAtlag"))} lélek = ${v.imahetAtlag ? szam(d.imahetSzazalek) : ""}%`),
    pont("5.", `A lelkipásztor az év folyamán meglátogatott ${V(t("latogatasCsalad"))} családot és ${V(t("latogatasBeteg"))} beteget.`),
    pont("6.", `A presbiterek végeztek-e családlátogatást? ${V(t("presbLatogat"))}`),
    pont("7.", `<span class="sorok"><span>Választott presbiterek száma: ${V(t("presbiterek"))}</span><span>Pótpresbiterek száma: ${V(t("potpresbiterek"))}</span></span>`),
    pont("8.", `Az év folyamán tartottak ${V(vagy("presbFelkeszito", "--"))} presbiteri felkészítőt.`),
    pont("9.", `Fegyelmi esetek száma: ${V(t("fegyelmiDb"))}${v.fegyelmiOk ? ` &nbsp; Oka: ${t("fegyelmiOk")}` : ""}`),
    pont("10.", `Hány körzetre van osztva a gyülekezet? ${V(t("korzetek"))}`),
    pont("11.", `Hány közgyűlést tartottak az év folyamán? ${V(t("kozgyulesek"))}`),
    pont("12.", `Az utolsó vizitációk dátuma: esperesi - ${V(datum("vizitEsperesi", "--------"))}; generális - ${V(datum("vizitGeneralis", "--------"))}.`),
    pont("13.", `Van-e testvérgyülekezete az egyházközségnek, és ha igen, hol: ${V(t("testver"))}`),
    ...(v.testverNevek ? [al(t("testverNevek"))] : []),
    fejezet("IV. Belmissziós tevékenységek"),
    pont("1.", "Gyerek tevékenységek:"),
    al("a. A gyülekezet (gyülekezeti vallásórákon kívüli) rendszeres gyerekfoglalkozásai:"),
    szoveg("gyerekFoglalkozas"),
    al(`b. Vakációs bibliahetet megtartották: ${V(t("vbh"))}`),
    al(`Ha más, milyen program alapján tartották: ${V(t("vbhMas"))}`, true),
    al(`c. A gyülekezet szervezett gyerektábort: ${V(t("gyerekTabor"))}`),
    al(`d. A gyerekek részt vettek más gyülekezeti vagy egyházmegyei táborban: ${V(t("gyerekMasTabor"))}`),
    al(`e. Más belmissziós gyerektevékenység, rendezvény: ${V(t("gyerekMas"))}`),
    pont("2.", "Ifjúsági tevékenység"),
    al("a. A gyülekezet ifjúsági bibliaórákon kívüli rendszeres foglalkozásai:"),
    szoveg("ifjFoglalkozas"),
    al(`b. Az ifjúsági tevékenység programja: ${V(t("ifjProgram"))}`),
    al(`Ha más, milyen programokat használnak: ${V(t("ifjProgramMas"))}`, true),
    al(`c. A gyülekezet szervezett regionális vagy egyházmegyei ifjúsági találkozót: ${V(t("ifjTalalkozo"))}`),
    al(`d. A gyülekezet szervezett ifitábort: ${V(t("ifjTabor"))}`),
    al(`e. Az ifjak részt vettek más gyülekezeti vagy egyházmegyei táborban: ${V(t("ifjMasTabor"))}`),
    al(`f. Az ifjak részt vettek munkatársképzőn: ${V(t("ifjKepzo"))}`),
    al(`g. Más belmissziós ifjúsági tevékenység, rendezvény: ${V(t("ifjMas"))}`),
  ];

  // ---------- IV.3-6. + V. ----------
  const IVb = [
    pont("3.", "Nőszövetségi tevékenység"),
    al("a. A gyülekezet nőszövetségi bibliaórákon kívüli rendszeres foglalkozásai:"),
    szoveg("noszovFoglalkozas"),
    al(`b. Nőszövetségi diakóniai munka: ${V(t("noszovDiakonia"))}`),
    al(`c. A gyülekezet szervezett regionális vagy egyházmegyei nőszövetségi találkozót: ${V(t("noszovTalalkozo"))}`),
    al(`Ha igen, kérjük felsorolni. ${V(t("noszovTalalkozoLista"))}`, true),
    al(`d. A gyülekezetben megszervezték az Ökumenikus Világimanapot: ${V(t("vilagimanap"))}`),
    al(`vagy részt vettek más gyülekezet által szervezett Ökumenikus Világimanapon: ${V(t("vilagimanapReszt"))}`, true),
    al(`e. A gyülekezetben megszervezték a Kárpát-medencei imanapot ${V(t("karpatImanap"))}`),
    al(`vagy részt vettek más gyülekezet által szervezett Kárpát-medencei imanapon ${V(t("karpatImanapReszt"))}`, true),
    al(`f. Más nőszövetségi tevékenység, rendezvény: ${V(t("noszovMas"))}`),
    pont("4.", "Presbiterszövetségi tevékenység"),
    al("a. A gyülekezet presbiterszövetségi tevékenységei, eseményei"),
    szoveg("presbszov"),
    al(`b. A gyülekezet szervezett presbiterképző alkalmakat: ${V(t("presbKepzes"))}`),
    al(`vagy részt vettek más gyülekezet vagy egyházmegyei képzéseken: ${V(t("presbKepzesReszt"))}`, true),
    al(`c. A gyülekezet szervezett regionális vagy egyházmegyei presbiterszövetségi találkozót: ${V(t("presbTalalkozo"))}`),
    al(`Kérjük felsorolni: ${V(t("presbTalalkozoLista"))}`, true),
    al(`d. Más presbiterszövetségi tevékenység, rendezvény: ${V(t("presbMas"))}`),
    pont("5.", "Egyházközségi kórus vagy énekkar tevékenysége"),
    al("Ha az egyházközségben van énekkar vagy kórus, tevékenységét kérjük tömören összefoglalni."),
    szoveg("korus"),
    pont("6.", "Más belmissziós tevékenységek - kérjük tömören megfogalmazni."),
    szoveg("belmisszioMas"),
    fejezet("V. Vallásos oktatás (csak gyülekezeti)"),
    pont("1.", `A gyülekezeti vallásórás korú gyermekek összlétszáma (óvodás kortól; az I. és II. éves konfirmandusok nélkül): ${V(vagy("vallasorasKoruak", "0"))} gyermek.`),
    pont("2.", `Ebből vallásórára járt egy alkalommal ${V(vagy("vallasoraAtlag", "--"))} gyermek.`),
    pont("3.", `A gyülekezetben ${V(t("csoportok"))} csoportban folyt a vallásóra.`),
    pont("4.", `Az év folyamán volt ${V(vagy("vallasorak", "--"))} vallásóra.`),
    pont("5.", `Az év folyamán volt ${V(vagy("gyermekIt", "--"))} gyermekistentisztelet (liturgikus szolgálattal) és ${V(vagy("vasarnapiIskola", "--"))} vasárnapi iskola.`),
    pont("6.", `A konfirmációi felkészítés I. évén résztvevők száma: ${V(t("konfI"))} gyermek.`),
    al(`A gyülekezetben ${V(vagy("kiskonf", "nincs"))} kiskonfirmáció.`),
    al(`A kiskonfirmáción, kikérdezésen részt vett: ${V(vagy("kiskonfReszt", "--"))} gyermek.`),
    pont("7.", `A konfirmációi felkészítés II. évén résztvevők száma: ${V(t("konfII"))}`),
    al(`Ebből konfirmált az év folyamán: ${V(t("konfFiu"))} fiú, ${V(t("konfLany"))} lány, együtt: ${V(n(d.konfEgyutt, "--"))}`),
    pont("8.", `Áttérő, illetve felnőtt konfirmáltak száma: ${V(t("atteroKonf"))}.`),
  ];

  // ---------- VI-X. ----------
  const lelekre = (x: number) => (x ? lej(x) : "--");
  const tetel = (betu: string, cim: string, ertek: string) => `<tr><td>${betu}</td><td style="min-width:45mm">${cim}</td><td class="j">${ertek}</td></tr>`;
  const osszeg = (x: number) => (x ? lej(x) : "");
  const VI = [
    fejezet("VI. Szeretetszolgálat"),
    pont("1.", `Az egyházközség keretén belül működik-e állandó diakóniai intézmény? (pl. gyerekotthon, idősotthon, beteggondozás stb.) ${V(t("diakIntezmeny"))}`),
    al(`Ha igen, kérjük megnevezni, felsorolni: ${V(t("diakIntezmenyNev"))}`),
    al(`Az állandó diakóniai szolgálatra költött összeg: ${V(penz("diakIntezmenyOsszeg"))} lej.`),
    pont("2.", `Az egyházközségben van-e rendszeres diakóniai szolgálat? (pl. beteglátogatás, betegek, idősek rendszeres segélyezése) ${V(t("diakRendszeres"))}`),
    al(`Ha van, kérjük megnevezni, felsorolni: ${V(t("diakRendszeresNev"))}`),
    al(`A rendszeres diakóniai szolgálatra költött összeg: ${V(penz("diakRendszeresOsszeg"))} lej.`),
    pont("3.", `Az egyházközségben van-e alkalmi diakóniai szolgálat? ${V(t("diakAlkalmi"))}`),
    al(`Ha van, kérjük megnevezni, felsorolni: ${V(t("diakAlkalmiNev"))}`),
    al(`Az alkalmi diakóniai szolgálatra költött összeg: ${V(penz("diakAlkalmiOsszeg"))} lej.`),
    pont("4.", `Más diakóniai szolgálat: ${V(t("diakMas"))}`),
    pont("5.", `Működik-e a gyülekezet területén nem egyházközségi, szeretetszolgálatot végző intézmény? ${V(t("nemEgyhaziIntezmeny"))}`),
    al(`Ha igen, kérjük megnevezni, felsorolni: ${V(t("nemEgyhaziIntezmenyNev"))}`),
    fejezet("VII. Anyagi helyzet\n(az összegek lejben értendőek)"),
    pont("1.", `<span class="sorok"><span>Egyházfenntartói járulék éves összege: ${V(penz("fenntartasEves"))}</span><span>Egy lélekre esik: ${V(lelekre(d.fenntartasLelkenkent))} lej.</span></span>`),
    pont("2.", `<span class="sorok"><span>A perselypénz éves összege: ${V(penz("perselyEves"))}</span><span>Egy lélekre esik: ${V(lelekre(d.perselyLelkenkent))} lej.</span></span>`),
    pont("3.", "A zárszámadás tételei:"),
    b(`<table class="r">${tetel("a.", "Előző évi egyenleg:", penz("elozoEgyenleg"))}${tetel("b.", "Összbevétel:", penz("osszbevetel"))}${tetel("c.", "Összkiadás:", penz("osszkiadas"))}${tetel("d.", "Egyenleg (a+b-c):", osszeg(d.egyenleg))}${tetel("e.", "Kintlévőségek:", penz("kintlevosegek"))}${tetel("f.", "Tartozások:", penz("tartozasok"))}${tetel("g.", "Zárás (d+e-f):", osszeg(d.zaras))}</table>`),
    pont("4.", `Az egyházközség eleget tudott-e tenni időben a kifizetési kötelességeinek? (pl. alkalmazottak fizetése, közüzemi és más számlák stb.) ${V(t("idobenFizetett"))}`),
    pont("5.", `Ha az egyházközségnek tartozása van, kérjük részletezni: ${V(t("tartozasReszletek"))}`),
    fejezet("VIII. Ingatlanok"),
    pont("1.", `Milyen épületei vannak az egyházközségnek? ${V(t("epuletek"))}`),
    pont("2.", "Milyen új építkezés és épületjavítás történt az év folyamán?"),
    al(`A. Új ingatlanberuházás (új építkezés, ingatlanvásárlás) értéke: ${V(lejben("ujBeruhazas"))}`),
    al(`Milyen új ingatlanberuházás történt? ${V(t("ujBeruhazasLeiras"))}`),
    al(`B. Épületek általános javítására költött összeg: ${V(lejben("altalanosJavitas"))}`),
    al(`Milyen általános javítás történt? ${V(t("altalanosJavitasLeiras"))}`),
    al(`C. Épületek karbantartására fordított összeg: ${V(lejben("karbantartas"))}`),
    al(`Jelentősebb munkálatok: ${V(t("karbantartasLeiras"))}`),
    al(`Az év folyamán ingatlanokra fordított összeg összesen A+B+C: ${V(osszeg(d.ingatlanOsszes))} lej.`),
    pont("3.", `Az év folyamán új beruházásként alapeszközök beszerzésére (nem ingatlan jellegű beruházás: pl. kegyszerek, műtárgyak, harangok, járművek, számítástechnikai eszközök stb.) fordított összeg: ${V(lejben("alapeszkoz"))} Kérjük felsorolni.`),
    szoveg("alapeszkozLista"),
    pont("4.", `Az év folyamán adományba kapott ingatlanok, alapeszközök értéke: ${V(lejben("adomanyErtek"))}`),
    al(`Kérjük felsorolni: ${V(t("adomanyLista"))}`),
    pont("5.", `Történt-e az év folyamán ingatlanok, jelentős tárgyak (pl. kegyszerek, műtárgyak, harangok) elidegenítése, épületek lebontása? ${V(t("elidegenites"))}`),
    al(`Ha igen, kérjük felsorolni: ${V(t("elidegenitesLista"))}`),
    fejezet("IX. Az elmúlt év legjelentősebb gyülekezeti eseményei\n(amelyek nincsenek belefoglalva az előző fejezetek valamelyikébe, az előző év missziói tervének megvalósulásai)"),
    szoveg("esemenyek1"),
    szoveg("esemenyek2"),
    fejezet("X. Missziói terv\n(Lelkipásztor, presbitérium elgondolásai, javaslatai a gyülekezet lelki, erkölcsi, szellemi, anyagi életének jobbítására)"),
    szoveg("terv1"),
    szoveg("terv2"),
    b(`<div class="miss">Missziói előadó</div>`),
  ];

  // a fejezetcím ne maradjon a lap alján
  return { fedlap, csoportok: [I, II, III, IVb, VI.map((h) => h.replace('<div class="b">', '<div class="b suru">'))] };
}

/** A jelentés lapjai (`.oldal` elemek), folyamatos oldalszámozással. */
export function jelentesOldalak(b: JelentesBemenet): string {
  const { fedlap, csoportok } = jelentesCsoportok(b);
  const szelessegMm = 180;
  const magassagMm = 276;
  const lab = `<div class="laplab-sor"><span></span><span class="oldalszam">§OLDAL§</span></div>`;
  const lapok = [
    `<div class="oldal lapozott" style="min-height:${magassagMm - 2}mm"><div class="lapresz">${fedlap}</div></div>`,
    ...csoportok.map((blokkok) =>
      lapozottOldalak({
        css: JELENTES_CSS,
        szelessegMm,
        magassagMm,
        fej: "",
        thead: "",
        sorok: blokkok.map((h) => `<tr${h.includes('class="fc"') ? " data-egyutt" : ""}><td>${h}</td></tr>`),
        lablec: () => lab,
      }),
    ),
  ].join("");
  // a fedlap az 1. oldal (szám nélkül)
  let n = 1;
  return lapok.replace(/§OLDAL§/g, () => String(++n));
}

export const JELENTES_OLDAL = "size: A4 portrait; margin: 9mm 13mm 10mm 17mm;";

export function jelentesNyomtat(b: JelentesBemenet, fajlNev: string) {
  nyomtatDokumentum({ cim: fajlNev, css: JELENTES_CSS, torzs: jelentesOldalak(b), oldal: JELENTES_OLDAL });
}
