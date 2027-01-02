-- Leltári tárgy és könyvelési kiadás összekapcsolása
ALTER TABLE "LeltarTargy" ADD COLUMN "konyvelesiTetelId" TEXT;
ALTER TABLE "LeltarTargy" ADD COLUMN "konyvelesAuto" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "LeltarTargy_konyvelesiTetelId_idx" ON "LeltarTargy"("konyvelesiTetelId");

-- A már felvett tárgyak a saját kiadásukhoz kapcsolódnak, ahol ez egyértelmű (31 napon belül, 1 lejnél kisebb eltérés,
-- és mindkét oldalon egyetlen jelölt). Új tárgy nem jön létre.
WITH jelolt AS (
  SELECT t."id" AS targy, k."id" AS tetel,
         count(*) OVER (PARTITION BY t."id") AS targy_db,
         count(*) OVER (PARTITION BY k."id") AS tetel_db
  FROM "LeltarTargy" t
  JOIN "KonyvelesiTetel" k ON k."gyulekezetId" = t."gyulekezetId"
  WHERE t."deletedAt" IS NULL AND k."deletedAt" IS NULL AND k."irany" = 'KIADAS' AND k."tetelKod" = '201.12'
    AND t."beszerzesDatuma" IS NOT NULL AND abs(t."beszerzesDatuma" - k."datum") <= 31
    AND abs(round(t."mennyiseg" * t."egysegErtek", 2) - k."osszeg") < 1
)
UPDATE "LeltarTargy" t SET "konyvelesiTetelId" = j.tetel FROM jelolt j WHERE t."id" = j.targy AND j.targy_db = 1 AND j.tetel_db = 1;
