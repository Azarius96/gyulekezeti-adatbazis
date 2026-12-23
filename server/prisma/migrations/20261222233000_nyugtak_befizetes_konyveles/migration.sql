-- Nyugtaszámozás és a befizetések könyvelése.
-- Csak bővít: új táblák és új oszlopok; a meglévő befizetések és könyvelési tételek változatlanok.

ALTER TABLE "KonyvelesiTetel"
  ADD COLUMN "nyugtaId" TEXT,
  ADD COLUMN "nevKezi" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "megjegyzesKezi" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "autoTorolve" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "NyugtaSzamozas" (
  "id" TEXT NOT NULL,
  "gyulekezetId" TEXT NOT NULL,
  "kovetkezo" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NyugtaSzamozas_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Nyugta" (
  "id" TEXT NOT NULL,
  "gyulekezetId" TEXT NOT NULL,
  "szam" TEXT,
  "szamlaId" TEXT NOT NULL,
  "konyvelendo" BOOLEAN NOT NULL DEFAULT true,
  "munkamenet" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Nyugta_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NyugtaTetel" (
  "id" TEXT NOT NULL,
  "gyulekezetId" TEXT NOT NULL,
  "nyugtaId" TEXT,
  "tipus" TEXT NOT NULL,
  "hivatkozasId" TEXT NOT NULL,
  "osszeg" DECIMAL(14,2) NOT NULL,
  "datum" DATE NOT NULL,
  "ev" INTEGER,
  "nev" TEXT NOT NULL,
  "leiras" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "NyugtaTetel_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "NyugtaSzamozas_gyulekezetId_key" ON "NyugtaSzamozas"("gyulekezetId");
CREATE INDEX "Nyugta_gyulekezetId_munkamenet_idx" ON "Nyugta"("gyulekezetId", "munkamenet");
CREATE INDEX "Nyugta_gyulekezetId_szam_idx" ON "Nyugta"("gyulekezetId", "szam");
CREATE INDEX "NyugtaTetel_nyugtaId_idx" ON "NyugtaTetel"("nyugtaId");
CREATE INDEX "NyugtaTetel_tipus_hivatkozasId_idx" ON "NyugtaTetel"("tipus", "hivatkozasId");
CREATE INDEX "NyugtaTetel_gyulekezetId_idx" ON "NyugtaTetel"("gyulekezetId");
CREATE INDEX "KonyvelesiTetel_nyugtaId_idx" ON "KonyvelesiTetel"("nyugtaId");

ALTER TABLE "NyugtaSzamozas" ADD CONSTRAINT "NyugtaSzamozas_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Nyugta" ADD CONSTRAINT "Nyugta_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Nyugta" ADD CONSTRAINT "Nyugta_szamlaId_fkey" FOREIGN KEY ("szamlaId") REFERENCES "PenzSzamla"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NyugtaTetel" ADD CONSTRAINT "NyugtaTetel_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NyugtaTetel" ADD CONSTRAINT "NyugtaTetel_nyugtaId_fkey" FOREIGN KEY ("nyugtaId") REFERENCES "Nyugta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "KonyvelesiTetel" ADD CONSTRAINT "KonyvelesiTetel_nyugtaId_fkey" FOREIGN KEY ("nyugtaId") REFERENCES "Nyugta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
