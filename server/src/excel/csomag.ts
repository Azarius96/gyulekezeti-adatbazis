/** A letölthető Excel-csomag: a hivatalos munkafüzetek az eredeti nevükkel és mappaszerkezetükkel, ZIP-ben. */
import { JELENTES_MEZOK } from "../modules/jelentesMezok.js";
import { adatEvek, elszamolasAdat, gyulekezetAdat, iktatoAdat, konyvelesAdat, leltarAdat, raktarAdat, utalvanyAdat } from "./adatBetoltes.js";
import { ujJelentes, type GyulekezetAdat, type Jelentes } from "./adatTipusok.js";
import { leltarKitoltes } from "./leltarKitoltes.js";
import { naploAdat } from "./naploBetoltes.js";
import { naploKitoltes } from "./naploKitoltes.js";
import { adatokKitoltes, anyagraktarKitoltes, elszamolasKitoltes, iktatoKitoltes, kimutatasokKitoltes, utalvanyKitoltes } from "./penzugyiKitoltes.js";
import { zipIr, type ZipBejegyzes } from "./zip.js";

export const FAJL_KULCSOK = ["adatok", "kimutatasok", "iktato", "utalvany", "elszamolas", "anyagraktar", "leltar", "munkanaplo"] as const;
export type FajlKulcs = (typeof FAJL_KULCSOK)[number];

export const ascii = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function fajlLista(gy: GyulekezetAdat, ev: number): { kulcs: FajlKulcs; utvonal: string; leiras: string }[] {
  const hely = ascii(gy.rovid).toLowerCase().replace(/[^a-z0-9 -]/g, "").trim();
  return [
    { kulcs: "adatok", utvonal: `Adatok_${ev}.xlsx`, leiras: "Kassza, bankszámlák, költségvetés, számadás" },
    { kulcs: "kimutatasok", utvonal: `Kimutatasok_${ev}.xlsx`, leiras: "Főkönyv, naplók (az Adatok fájlból számol)" },
    { kulcs: "iktato", utvonal: "Nyomtatvanyok/Iktato.xlsx", leiras: "Iktatókönyv" },
    { kulcs: "utalvany", utvonal: `Nyomtatvanyok/Dispozitie de plata_${ev}.xlsx`, leiras: "Kifizetési utalványok, bevételi elismervények" },
    { kulcs: "elszamolas", utvonal: `Nyomtatvanyok/Elszamolas_${ev}.xlsx`, leiras: "Elszámolások" },
    { kulcs: "anyagraktar", utvonal: "Nyomtatvanyok/Anyagraktarkonyv.xlsx", leiras: "Anyagraktár" },
    { kulcs: "leltar", utvonal: `Leltarkonyv_${ev}.xlsx`, leiras: "Vagyonleltár (egyszerű táblázat)" },
    { kulcs: "munkanaplo", utvonal: `Munkanaplo_Lelkeszi jelentes ${ev}${hely ? ` ${hely}` : ""}.xlsx`, leiras: "Munkanapló és lelkészi jelentés" },
  ];
}

async function keszit(kulcs: FajlKulcs, gyulekezetId: string, gy: GyulekezetAdat, ev: number, utvonal: string, j: Jelentes): Promise<Buffer> {
  switch (kulcs) {
    case "adatok": return adatokKitoltes(gy, ev, await konyvelesAdat(gyulekezetId, ev), j);
    case "kimutatasok": return kimutatasokKitoltes(ev);
    case "iktato": return iktatoKitoltes(gy, ev, await iktatoAdat(gyulekezetId, ev), null, j);
    case "utalvany": return utalvanyKitoltes(gy, ev, await utalvanyAdat(gyulekezetId, ev), j);
    case "elszamolas": return elszamolasKitoltes(gy, ev, await elszamolasAdat(gyulekezetId, ev), j);
    case "anyagraktar": return anyagraktarKitoltes(gy, ev, await raktarAdat(gyulekezetId, ev), j);
    case "leltar": return leltarKitoltes(gy, ev, await leltarAdat(gyulekezetId));
    case "munkanaplo":
      return naploKitoltes(ev, await naploAdat(gyulekezetId, ev), JELENTES_MEZOK.map((m) => m.kulcs), new Set(JELENTES_MEZOK.filter((m) => m.tipus === "datum").map((m) => m.kulcs)), utvonal, j);
  }
}

const csvMezo = (v: unknown) => `"${String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;

function csv(j: Jelentes): Buffer {
  const reszek = j.kimaradt.map((k) => {
    const kulcsok = Object.keys(k.sorok[0] ?? {});
    return [csvMezo(k.fajl), kulcsok.map(csvMezo).join(";"), ...k.sorok.map((s) => kulcsok.map((x) => csvMezo(s[x])).join(";"))].join("\r\n");
  });
  return Buffer.from("\uFEFF" + reszek.join("\r\n\r\n") + "\r\n", "utf8");
}

export function olvassel(gy: GyulekezetAdat, ev: number, j: Jelentes): string {
  return [
    `${gy.nev} – Excel-mentés, ${ev}`,
    "",
    "Hogyan kell megnyitni:",
    "1. Csomagold ki a teljes ZIP-et egy mappába (a fájlneveken és a Nyomtatvanyok almappán ne változtass).",
    `2. Először az Adatok_${ev}.xlsx fájlt nyisd meg, és nyitva hagyva utána a Kimutatasok_${ev}.xlsx fájlt.`,
    "3. Ha az Excel rákérdez a hivatkozások frissítésére, engedélyezd. Az Excel megnyitáskor mindent újraszámol;",
    "   bezáráskor mentsd el a fájlokat (a Kimutatásokkal együtt).",
    "",
    j.figyelmeztetesek.length ? "FIGYELMEZTETÉSEK:" : "Nincs figyelmeztetés: minden adat bekerült a munkafüzetekbe.",
    ...j.figyelmeztetesek.map((f) => `- ${f}`),
    "",
  ].join("\r\n");
}

export async function egyFajl(gyulekezetId: string, ev: number, kulcs: FajlKulcs) {
  const gy = await gyulekezetAdat(gyulekezetId);
  const f = fajlLista(gy, ev).find((x) => x.kulcs === kulcs)!;
  const j = ujJelentes();
  const adat = await keszit(kulcs, gyulekezetId, gy, ev, f.utvonal, j);
  return { nev: f.utvonal.split("/").pop()!, adat, figyelmeztetesek: j.figyelmeztetesek };
}

async function evCsomag(gyulekezetId: string, gy: GyulekezetAdat, ev: number, elotag: string): Promise<{ bejegyzesek: ZipBejegyzes[]; figyelmeztetesek: string[] }> {
  const j = ujJelentes();
  const bejegyzesek: ZipBejegyzes[] = [];
  for (const f of fajlLista(gy, ev)) bejegyzesek.push({ nev: elotag + f.utvonal, adat: await keszit(f.kulcs, gyulekezetId, gy, ev, f.utvonal, j) });
  if (j.kimaradt.length) bejegyzesek.push({ nev: `${elotag}Kimaradt_sorok.csv`, adat: csv(j) });
  bejegyzesek.push({ nev: `${elotag}OLVASSEL.txt`, adat: Buffer.from("\uFEFF" + olvassel(gy, ev, j), "utf8") });
  return { bejegyzesek, figyelmeztetesek: j.figyelmeztetesek };
}

export async function zipCsomag(gyulekezetId: string, ev: number) {
  const gy = await gyulekezetAdat(gyulekezetId);
  const { bejegyzesek, figyelmeztetesek } = await evCsomag(gyulekezetId, gy, ev, "");
  return { nev: `Excel-mentes_${ascii(gy.rovid).replace(/[^A-Za-z0-9]+/g, "-")}_${ev}.zip`, adat: zipIr(bejegyzesek), figyelmeztetesek };
}

/** A napi biztonsági mentéshez: minden olyan év, amelyhez adat tartozik (évenként külön mappában). */
export async function mindenEvCsomag(gyulekezetId: string) {
  const gy = await gyulekezetAdat(gyulekezetId);
  let evek = await adatEvek(gyulekezetId);
  if (!evek.length) evek = [new Date().getFullYear()];
  const bejegyzesek: ZipBejegyzes[] = [];
  const figyelmeztetesek: string[] = [];
  for (const ev of evek) {
    const cs = await evCsomag(gyulekezetId, gy, ev, `${ev}/`);
    bejegyzesek.push(...cs.bejegyzesek);
    figyelmeztetesek.push(...cs.figyelmeztetesek);
  }
  return { adat: zipIr(bejegyzesek), evek, figyelmeztetesek };
}
