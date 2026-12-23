/**
 * A napi Drive-mentés (ops/backup-drive.sh) segédprogramja, az alkalmazás konténerében fut:
 *   node dist/scripts/penzugyi-mentes.js lista                 -> soronként: azonosító <TAB> név <TAB> ujjlenyomat
 *   node dist/scripts/penzugyi-mentes.js zip <gyülekezetId>    -> a gyülekezet Excel-csomagja a szabványos kimeneten
 * Az ujjlenyomat a pénzügyi adatok tartalmából készül: bármilyen felvitel, módosítás vagy törlés megváltoztatja.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { ascii, mindenEvCsomag } from "../excel/csomag.js";
import { prismaIncludingDeleted as db } from "../lib/prisma.js";

async function ujjlenyomat(gyulekezetId: string): Promise<string | null> {
  const where = { gyulekezetId };
  const orderBy = { id: "asc" as const };
  const tablak = await Promise.all([
    db.penzSzamla.findMany({ where, orderBy }),
    db.penzSzamlaEv.findMany({ where: { szamla: where }, orderBy }),
    db.konyvelesiTetel.findMany({ where, orderBy }),
    db.koltsegvetesSor.findMany({ where, orderBy }),
    db.koltsegvetesJovahagyas.findMany({ where, orderBy }),
    db.szamadasKezi.findMany({ where, orderBy }),
    db.iktatoTetel.findMany({ where, orderBy }),
    db.utalvany.findMany({ where, orderBy }),
    db.elszamolas.findMany({ where, orderBy }),
    db.elszamolasTetel.findMany({ where, orderBy }),
    db.raktarCikk.findMany({ where, orderBy }),
    db.raktarBizonylat.findMany({ where, orderBy }),
    db.raktarSor.findMany({ where, orderBy }),
    db.leltarTargy.findMany({ where, orderBy }),
    db.leltarSelejtezes.findMany({ where, orderBy }),
    db.nyugta.findMany({ where, orderBy }),
    db.nyugtaTetel.findMany({ where, orderBy }),
  ]);
  // az automatikusan létrejövő üres kassza egymagában még nem adat
  if (tablak.every((t, i) => (i === 0 ? t.length <= 1 : t.length === 0))) return null;
  return createHash("sha256").update(JSON.stringify(tablak)).digest("hex");
}

async function fo() {
  const [parancs, id] = process.argv.slice(2);
  if (parancs === "lista") {
    for (const gy of await db.gyulekezet.findMany({ where: { deletedAt: null }, orderBy: { id: "asc" }, select: { id: true, nev: true } })) {
      const u = await ujjlenyomat(gy.id);
      const nev = ascii(gy.nev).replace(/\s*(Reformatus\s+)?Egyhazkozseg\s*$/i, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "gyulekezet";
      if (u) process.stdout.write(`${gy.id}\t${nev}\t${u}\n`);
    }
  } else if (parancs === "zip" && id) {
    const cs = await mindenEvCsomag(id);
    for (const f of cs.figyelmeztetesek) process.stderr.write(`figyelmeztetés: ${f}\n`);
    await new Promise<void>((kesz, hiba) => process.stdout.write(cs.adat, (e) => (e ? hiba(e) : kesz())));
  } else {
    process.stderr.write("Használat: penzugyi-mentes.js lista | zip <gyülekezetId>\n");
    process.exitCode = 2;
  }
}

fo()
  .catch((e) => {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
