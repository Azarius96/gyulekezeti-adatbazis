import { prisma } from "../lib/prisma.js";

export interface TeendoLepes {
  cim: string;
  honap: number;
  nap: number;
}

/**
 * TÖRVÉNYBEN ELŐÍRT ÉVES TEENDŐK
 * ================================
 * A Romániai Református Egyház törvénytára (37-39. §. és a presbitérium/lelkipásztor
 * hatásköréről szóló szakaszok) alapján - a katalógus maga kódban van (nem szerkeszthető a
 * felületen), mert ezek nem tetszőleges emlékeztetők, hanem konkrét Kánon-hivatkozású
 * kötelezettségek. Csak azt tároljuk adatbázisban (TeendoTeljesites), hogy egy adott
 * gyülekezet egy adott évben már teljesítette-e az adott teendőt.
 */

export interface TeendoDefinition {
  id: string;
  cim: string;
  rovidLeiras: string;
  kanonHivatkozas: string;
  reszletes: string;
  /** null = nincs a Kánonban rögzített, egységes naptári határidő (pl. mert az egyházmegye
   * szabja meg, vagy mert folyamatos/év végi kötelezettség) - ilyenkor nem sürgetjük dátum
   * szerint, csak folyamatosan látható emlékeztetőként szerepel. */
  hatarido: { honap: number; nap: number } | null;
  /** Ennyi nappal a határidő előtt kezdjük "hamarosan esedékes"-ként mutatni. */
  leadNapok: number;
  /** A teendő egymást követő lépései a határidejükkel (időrendben) - lejárat után ebből látszik, mi következik. */
  lepesek?: TeendoLepes[];
  link?: string;
}

export const TEENDO_KATALOGUS: TeendoDefinition[] = [
  {
    id: "valasztoi-nevjegyzek",
    cim: "Választói névjegyzék elkészítése",
    rovidLeiras:
      "A presbitériumnak minden évben választói névjegyzéket kell összeállítania, közszemlére tennie, majd az esperesi hivatalhoz felterjesztenie.",
    kanonHivatkozas: "A Romániai Református Egyház törvénytára, 37-39. §.",
    reszletes: [
      "Jogosultak köre (12. §. a) pont): választói jog illeti meg minden konfirmált és 18. életévét betöltött egyháztagot, aki részt vesz az egyházi köztehervi­selésben - azaz az előző évi december 31-ig esedékes egyházfenntartói járulékát a névjegyzék összeállításáig befizette.",
      "1. Összeállítás: a presbitérium állítja össze, a lelkészi hivatal két egyező példányban készíti el, legkésőbb május 15-ig. Mindkét példányt a lelkész és a gondnok (vagy főgondnok) írja alá.",
      "2. Közszemle: május 15-23. között a lelkészi/egyházi hivatalban közszemlére kell tenni. Eddig az időpontig lehet ellene fellebbezést (felszólamlást) benyújtani.",
      "3. Fellebbezés elbírálása: a presbitérium (vagy az erre kiküldött 5 tagú bizottsága) legkésőbb június 3-ig határoz a beérkezett fellebbezésekről.",
      "4. Felterjesztés: mindkét eredeti példányt legkésőbb június 5-ig fel kell terjeszteni az esperesi hivatalhoz.",
      "5. Esperesi fellebbezés: az espereshez legkésőbb június 20-ig lehet fellebbezést benyújtani.",
      "6. Esperesi jóváhagyás: az esperes legkésőbb június 30-ig végérvényesen határoz, és ezzel a dátummal hitelesíti mindkét példányt. Az egyiket az esperesi hivatal irattárában őrzi, a másikat visszaküldi a gyülekezetnek.",
      "Érvényesség: a hitelesített névjegyzék a hitelesítést követő július 1-től a következő év június 30-ig érvényes és jogerős.",
      "A rendszer a Háztartások/Személyek adatai alapján automatikusan összeállítja a jogosultak listáját - ezt a Választók névjegyzéke oldalon lehet ellenőrizni, szükség esetén kiegészíteni, és nyomtatható formában (aláírási sorokkal, esperesi záradékkal) letölteni.",
    ].join("\n\n"),
    hatarido: { honap: 5, nap: 15 },
    leadNapok: 45,
    lepesek: [
      { cim: "Választói névjegyzék összeállítása", honap: 5, nap: 15 },
      { cim: "A névjegyzék közszemléjének vége (fellebbezési határidő)", honap: 5, nap: 23 },
      { cim: "A fellebbezések elbírálása a presbitériumban", honap: 6, nap: 3 },
      { cim: "A névjegyzék felterjesztése az esperesi hivatalhoz", honap: 6, nap: 5 },
      { cim: "Fellebbezési határidő az espereshez", honap: 6, nap: 20 },
      { cim: "Esperesi jóváhagyás és hitelesítés", honap: 6, nap: 30 },
    ],
    link: "/valasztoi-nevjegyzek",
  },
  {
    id: "koltsegvetes-vagyonleltar",
    cim: "Éves költségvetés, számadás és vagyonleltári jelentés",
    rovidLeiras:
      "A presbitérium évente elkészíti a költségvetést és a számadást, és az egyházmegye által megszabott időpontban felterjeszti egyházmegyei felülvizsgálatra, a vagyonleltári jelentéssel együtt.",
    kanonHivatkozas: "A Romániai Református Egyház törvénytára, a presbitérium hatásköréről szóló szakasz, m) pont.",
    reszletes: [
      "A presbitérium az egyházközség költségvetését évenként elkészíti, és jóváhagyás után végrehajtja.",
      "Pénzügyi bizottságot szervez, amely az egyházközség pénzforgalmát legalább félévenként számba veszi, jegyzőkönyvezi, és az eredményről a presbitériumnak beszámol.",
      "Az egyházmegye rendelkezései szerint kitűzött időben fel kell terjeszteni egyházmegyei felülvizsgálatra a költségvetést, a számadást, valamint az évenkénti vagyonleltári jelentést.",
      "Mivel a pontos határidőt az egyházmegye szabja meg (nem egységes a Kánonban), ezt a helyi egyházmegyei gyakorlat szerint kell tisztázni - ez a teendő ezért folyamatos emlékeztetőként jelenik meg, nincs beépített naptári határidő.",
    ].join("\n\n"),
    hatarido: null,
    leadNapok: 0,
  },
  {
    id: "lelkeszi-evi-jelentes",
    cim: "Lelkészi évi jelentés",
    rovidLeiras:
      "A lelkipásztor évente jelentést készít a gyülekezet életéről és állapotáról, amelyet a presbitériummal és a közgyűléssel megtárgyal.",
    kanonHivatkozas: "A Romániai Református Egyház törvénytára, a lelkipásztor kötelességeiről szóló szakasz.",
    reszletes: [
      "A lelkipásztor a gyülekezet életéről és állapotáról rendszeresen beszámol a presbitériumnak, és évi jelentést készít.",
      "Az évi jelentést a presbitériummal és a közgyűléssel is meg kell tárgyalni - ez jellemzően az év végi/év eleji közgyűlésen történik.",
      "A Kánon nem rögzít egységes naptári határidőt erre, ezért ez a teendő folyamatos emlékeztetőként jelenik meg.",
    ].join("\n\n"),
    hatarido: null,
    leadNapok: 0,
  },
];

export interface TeendoStatus extends TeendoDefinition {
  ev: number;
  hataridoDatum: string | null;
  allapot: "lejart" | "hamarosan" | "folyamatos" | "tavoli" | "teljesitve";
  teljesitveDatuma: string | null;
  /** Lejárt teendőnél a soron következő lépés (ha az idei sor véget ért, a jövő évi első). */
  kovetkezo: { cim: string; datum: string } | null;
  /** Az az előző év, amelynek a határidős teendője nem lett teljesítve (egyébként null). */
  elozoNincsTeljesitve: number | null;
}

/** "ÉÉÉÉ-HH-NN" formátumú dátum a naptári év/hónap/nap alapján - szándékosan nem
 * `Date.toISOString()`-tal, mert az UTC-re konvertálna, és UTC-nél keletebbi időzónában
 * (pl. Románia) egy nappal korábbi dátumot adna vissza. */
function ymd(year: number, month1based: number, day: number): string {
  return `${year}-${String(month1based).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** A határidő napja még időben van: csak a következő naptól számít lejártnak. */
const hataridoVege = (ev: number, honap: number, nap: number) => new Date(ev, honap - 1, nap, 23, 59, 59);

export function kovetkezoLepes(t: TeendoDefinition, most: Date): { cim: string; datum: string } | null {
  if (!t.hatarido) return null;
  const lepesek = t.lepesek ?? [{ cim: t.cim, ...t.hatarido }];
  const ev = most.getFullYear();
  const idei = lepesek.find((l) => hataridoVege(ev, l.honap, l.nap) >= most);
  const lepes = idei ?? lepesek[0];
  return { cim: lepes.cim, datum: ymd(idei ? ev : ev + 1, lepes.honap, lepes.nap) };
}

export function teendoStatusz(
  t: TeendoDefinition,
  completions: { teendoId: string; ev: number; teljesitve: Date }[],
  now: Date
): TeendoStatus {
    const year = now.getFullYear();
    const completion = completions.find((c) => c.teendoId === t.id && c.ev === year);
    let allapot: TeendoStatus["allapot"];
    let hataridoDatum: string | null = null;

    if (completion) {
      allapot = "teljesitve";
      if (t.hatarido) {
        hataridoDatum = ymd(year, t.hatarido.honap, t.hatarido.nap);
      }
    } else if (t.hatarido) {
      const deadline = hataridoVege(year, t.hatarido.honap, t.hatarido.nap);
      hataridoDatum = ymd(year, t.hatarido.honap, t.hatarido.nap);
      const daysLeft = (deadline.getTime() - now.getTime()) / (24 * 60 * 60 * 1000);
      if (daysLeft < 0) allapot = "lejart";
      else if (daysLeft <= t.leadNapok) allapot = "hamarosan";
      else allapot = "tavoli";
    } else {
      allapot = "folyamatos";
    }

    // Az előző évi elmulasztott határidős teendőt az új évben is jelezzük, amíg az idei határidő le nem jár
    const elozoElmaradt =
      !!t.hatarido && allapot !== "lejart" && allapot !== "teljesitve" && !completions.some((c) => c.teendoId === t.id && c.ev === year - 1);

    return {
      ...t,
      ev: year,
      hataridoDatum,
      allapot,
      teljesitveDatuma: completion ? completion.teljesitve.toISOString() : null,
      kovetkezo: allapot === "lejart" ? kovetkezoLepes(t, now) : null,
      elozoNincsTeljesitve: elozoElmaradt ? year - 1 : null,
    };
}

/** A nyilvántartás 2026-ban indult: korábbi évet nem kérünk számon. */
const ELSO_EV = 2026;

export async function getTeendoStatusok(gyulekezetId: string): Promise<TeendoStatus[]> {
  const now = new Date();
  const year = now.getFullYear();
  const completions = await prisma.teendoTeljesites.findMany({ where: { gyulekezetId, ev: { in: [year - 1, year] } } });
  return TEENDO_KATALOGUS.map((t) => {
    const statusz = teendoStatusz(t, completions, now);
    return year - 1 < ELSO_EV ? { ...statusz, elozoNincsTeljesitve: null } : statusz;
  });
}

/** A harang alatt megjelenő, ténylegesen sürgető teendők - lejárt vagy hamarosan esedékes,
 * és még nincs teljesítve. A folyamatos/távoli teendők csak a teljes listán jelennek meg. */
export function filterUrgent(statusok: TeendoStatus[]): TeendoStatus[] {
  return statusok.filter((s) => s.allapot === "lejart" || s.allapot === "hamarosan" || s.elozoNincsTeljesitve !== null);
}
