import { Prisma } from "@prisma/client";

/**
 * MIT MUTAT A VÁLTOZÁS-TÖRTÉNET
 * A napló minden írást megőriz; itt csak az marad ki a listából, amit a rendszer magától csinál a háttérben: a nyugta és a
 * számozás nyilvántartása, a befizetésből keletkező könyvelési sor, a tényleges változás nélküli mentés, és a bejelentkezett
 * felhasználó nélkül (gépi betöltéssel) keletkezett bejegyzés.
 */

// a JSON `null` is "nincs pillanatkép"
const elotte = Prisma.sql`NULLIF(a."before", 'null'::jsonb)`;
const utana = Prisma.sql`NULLIF(a."after", 'null'::jsonb)`;
const mezo = (nev: string) => Prisma.sql`COALESCE(${utana} ->> ${nev}::text, ${elotte} ->> ${nev}::text)`;

export const HATTER_NELKUL = Prisma.sql`
  NOT (a."userId" IS NULL AND a."userNev" IS NULL)
  AND a."entity" NOT IN ('Nyugta', 'NyugtaSzamozas')
  -- a nyugta tételei közül csak a korábbi tartozás törlesztése saját esemény (annak nincs más bejegyzése)
  AND NOT (a."entity" = 'NyugtaTetel' AND (${mezo("tipus")} IS DISTINCT FROM 'NYITO' OR a."action" = 'UPDATE'))
  -- a törlesztéssel együtt csökkenő nyitó tartozás nem külön esemény
  AND NOT (a."entity" = 'Person' AND a."action" = 'UPDATE' AND EXISTS (
    SELECT 1 FROM "AuditLog" n
    WHERE n."entity" = 'NyugtaTetel' AND n."after" ->> 'tipus' = 'NYITO' AND n."after" ->> 'hivatkozasId' = a."entityId"
      AND n."createdAt" BETWEEN a."createdAt" - INTERVAL '10 seconds' AND a."createdAt" + INTERVAL '10 seconds'
  ))
  AND NOT (a."entity" = 'KonyvelesiTetel' AND ${mezo("nyugtaId")} IS NOT NULL)
  AND NOT (a."action" = 'UPDATE' AND ${elotte} IS NOT NULL AND ${utana} IS NOT NULL AND (${elotte} - 'updatedAt') = (${utana} - 'updatedAt'))
`;

/** Amit befolyt: ki, mennyit, mikor (a rögzítés, és annak módosítása / törlése). */
export const CSAK_BEVETEL = Prisma.sql`(
  a."entity" IN ('DuesPayment', 'Donation', 'NyugtaTetel')
  OR (a."entity" = 'GravePurchase' AND ${mezo("osszeg")} IS NOT NULL)
  OR (a."entity" = 'GiftRecipient' AND a."action" = 'UPDATE'
      AND ((${elotte} ->> 'fizetett') IS DISTINCT FROM (${utana} ->> 'fizetett') OR (${elotte} ->> 'fizetettOsszeg') IS DISTINCT FROM (${utana} ->> 'fizetettOsszeg'))
      AND ((${elotte} ->> 'fizetett') = 'true' OR (${utana} ->> 'fizetett') = 'true'))
  OR (a."entity" = 'GiftRecipient' AND a."action" = 'DELETE' AND ${elotte} ->> 'fizetett' = 'true')
  OR (a."entity" = 'KonyvelesiTetel' AND ${mezo("irany")} = 'BEVETEL' AND ${mezo("partnerSzamlaId")} IS NULL)
)`;
