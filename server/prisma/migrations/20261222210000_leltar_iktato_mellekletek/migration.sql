-- CreateEnum
CREATE TYPE "LeltarCsoport" AS ENUM ('INGATLAN', 'INGOSAG', 'KIS_ERTEKU');

-- AlterTable
ALTER TABLE "IktatoTetel" ADD COLUMN     "elintezesDatuma" DATE,
ADD COLUMN     "mellekletekSzama" INTEGER;

-- CreateTable
CREATE TABLE "LeltarTargy" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "leltariSzam" INTEGER NOT NULL,
    "csoport" "LeltarCsoport" NOT NULL,
    "megnevezes" TEXT NOT NULL,
    "leiras" TEXT,
    "mertekEgyseg" TEXT NOT NULL DEFAULT 'db',
    "mennyiseg" DECIMAL(14,3) NOT NULL,
    "egysegErtek" DECIMAL(14,2) NOT NULL,
    "beszerzesDatuma" DATE,
    "beszerzesModja" TEXT,
    "hely" TEXT,
    "megjegyzes" TEXT,
    "vedett" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "LeltarTargy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeltarSelejtezes" (
    "id" TEXT NOT NULL,
    "targyId" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "mennyiseg" DECIMAL(14,3) NOT NULL,
    "hatarozatSzam" TEXT NOT NULL,
    "hatarozatDatuma" DATE NOT NULL,
    "ok" TEXT,
    "sztorno" BOOLEAN NOT NULL DEFAULT false,
    "sztornoOk" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeltarSelejtezes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LeltarTargy_gyulekezetId_csoport_idx" ON "LeltarTargy"("gyulekezetId", "csoport");

-- CreateIndex
CREATE UNIQUE INDEX "LeltarTargy_gyulekezetId_leltariSzam_key" ON "LeltarTargy"("gyulekezetId", "leltariSzam");

-- CreateIndex
CREATE INDEX "LeltarSelejtezes_targyId_idx" ON "LeltarSelejtezes"("targyId");

-- CreateIndex
CREATE INDEX "LeltarSelejtezes_gyulekezetId_hatarozatDatuma_idx" ON "LeltarSelejtezes"("gyulekezetId", "hatarozatDatuma");

-- AddForeignKey
ALTER TABLE "LeltarTargy" ADD CONSTRAINT "LeltarTargy_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeltarSelejtezes" ADD CONSTRAINT "LeltarSelejtezes_targyId_fkey" FOREIGN KEY ("targyId") REFERENCES "LeltarTargy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

