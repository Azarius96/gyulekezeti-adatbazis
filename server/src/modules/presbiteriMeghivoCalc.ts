import { torvenyesLejarat } from "./tisztseg.js";

const HONAPOK = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];

/** Az iktatókönyv tárgykivonata: "Meghívó presbiteri gyűlésre – 2027. január 3." */
export function meghivoTargy(gyulesNap: string): string {
  const [ev, ho, nap] = gyulesNap.split("-").map(Number);
  return `Meghívó presbiteri gyűlésre – ${ev}. ${HONAPOK[ho - 1]} ${nap}.`;
}

interface Tisztseg {
  personId: string;
  tisztseg: string;
  kezdete: Date;
  mandatumVege: Date | null;
  person: { vezeteknev: string; keresztnev: string };
}

export interface MeghivoTag {
  nev: string;
  mandatum: string;
  uj: boolean;
}

const UJ_NAPOK = 90;

/**
 * Az aláírólista sorai: személyenként egy (a presbiteri tisztség előbbre való a pótpresbiterinél), a mandátum évei
 * (a megadott vagy a törvény szerinti lejárattal). Csillagot (még nem tett esküt) alapból a gyűlés előtt 90 napon belül
 * kezdődött pótpresbiteri megbízatás kap - a felületen bárkinél átállítható. A csillagosak a lista végére kerülnek.
 */
export function presbiterLista(tisztsegek: Tisztseg[], gyulesNap: Date): MeghivoTag[] {
  const szemelyenkent = new Map<string, Tisztseg>();
  for (const t of tisztsegek) {
    const eddigi = szemelyenkent.get(t.personId);
    if (!eddigi || (eddigi.tisztseg !== "PRESBITER" && t.tisztseg === "PRESBITER")) szemelyenkent.set(t.personId, t);
  }
  return [...szemelyenkent.values()]
    .map((t) => {
      const vege = t.mandatumVege ?? torvenyesLejarat(t.tisztseg, t.kezdete);
      const napok = (gyulesNap.getTime() - t.kezdete.getTime()) / 86_400_000;
      return {
        nev: `${t.person.vezeteknev} ${t.person.keresztnev}`,
        mandatum: vege ? `${t.kezdete.getUTCFullYear()}–${vege.getUTCFullYear()}` : `${t.kezdete.getUTCFullYear()}–`,
        uj: t.tisztseg === "POTPRESBITER" && napok <= UJ_NAPOK,
      };
    })
    .sort((a, b) => Number(a.uj) - Number(b.uj) || a.nev.localeCompare(b.nev, "hu"));
}
