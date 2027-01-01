/** A presbiteri meghívó előtöltött szövegei (magyar névelők, a gyülekezet neve melléknévként, dátum toldalékkal). */

const HONAPOK = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];
const NAPOKON = ["vasárnap", "hétfőn", "kedden", "szerdán", "csütörtökön", "pénteken", "szombaton"];

/** "a" / "az" a következő szó kezdőhangja szerint */
const nevelo = (szo: string) => (/^[aáeéiíoóöőuúüű]/i.test(szo) ? "az" : "a");
const nagybetu = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const alapNev = (nev: string) => nev.replace(/\s*(református\s+)?egyházközség.*$/i, "").trim();

/** "Búzásbocsárdi Református Egyházközség" → "búzásbocsárdi"; "Alsókarácsonyfalva" → "alsókarácsonyfalvi" */
export function jelzo(nev: string): string {
  const a = alapNev(nev).toLowerCase();
  if (a.endsWith("i")) return a;
  return a.endsWith("falva") ? `${a.slice(0, -1)}i` : `${a}i`;
}

/** A falu neve az aláírólista csoportfejéhez. */
export function telepulesNev(nev: string): string {
  const a = alapNev(nev);
  if (/falvi$/i.test(a)) return `${a.slice(0, -1)}a`;
  return a !== nev.trim() ? a.replace(/i$/i, "") : a;
}

export function hivatalNev(nev: string): string {
  const j = nagybetu(jelzo(nev));
  return `${nagybetu(nevelo(j))} ${j} Református Egyházközség lelkipásztori hivatala`;
}

/** "3-án", "4-én", "1-jén" */
function napRag(nap: number): string {
  if (nap === 1) return "1-jén";
  return `${nap}-${[2, 3, 6, 8, 13, 16, 18, 20, 22, 23, 26, 28, 30].includes(nap) ? "án" : "én"}`;
}

export function gyulesIdopont(gyulesNap: string, ido: string): string {
  const [ev, ho, nap] = gyulesNap.split("-").map(Number);
  if (!ev || !ho || !nap) return "";
  const hetNapja = NAPOKON[new Date(Date.UTC(ev, ho - 1, nap)).getUTCDay()];
  const [ora, perc] = ido.split(":");
  const idoSzoveg = ora ? `${Number(ora)}${perc && perc !== "00" ? `.${perc}` : ""} órától` : "";
  return `${ev}. ${HONAPOK[ho - 1]} ${napRag(nap)}, ${hetNapja}, ${idoSzoveg}`;
}

export function bevezetoSzoveg(nevek: string[], gyulesNap: string, ido: string): string {
  if (!nevek.length) return "";
  const jelzok = nevek.map((n) => `${nevelo(jelzo(n))} ${jelzo(n)}`);
  const felsorolas = jelzok.length > 1 ? `${jelzok.slice(0, -1).join(", ")} és ${jelzok[jelzok.length - 1]}` : jelzok[0];
  const tobb = nevek.length > 1;
  return `${nagybetu(felsorolas)} református ${tobb ? "egyházközségek presbitériumainak" : "egyházközség presbitériumának"} ${gyulesIdopont(gyulesNap, ido)} tartandó gyűlésére.`;
}
