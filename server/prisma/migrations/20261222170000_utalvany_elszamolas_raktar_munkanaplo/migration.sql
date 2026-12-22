-- CreateEnum
CREATE TYPE "UtalvanyTipus" AS ENUM ('KIFIZETES', 'BEVETELEZES');

-- CreateEnum
CREATE TYPE "RaktarIrany" AS ENUM ('BEVETEL', 'KIADAS');

-- CreateTable
CREATE TABLE "Utalvany" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "tipus" "UtalvanyTipus" NOT NULL,
    "sorszam" INTEGER NOT NULL,
    "datum" DATE NOT NULL,
    "nev" TEXT,
    "tisztseg" TEXT,
    "osszeg" DECIMAL(14,2) NOT NULL,
    "cel" TEXT,
    "okmanyTipus" TEXT,
    "okmanySzeria" TEXT,
    "okmanySzam" TEXT,
    "megjegyzes" TEXT,
    "sztorno" BOOLEAN NOT NULL DEFAULT false,
    "sztornoOk" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Utalvany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Elszamolas" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "sorszam" INTEGER NOT NULL,
    "datum" DATE NOT NULL,
    "nev" TEXT NOT NULL,
    "jelleg" TEXT,
    "elolegOsszeg" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "megjegyzes" TEXT,
    "sztorno" BOOLEAN NOT NULL DEFAULT false,
    "sztornoOk" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Elszamolas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElszamolasTetel" (
    "id" TEXT NOT NULL,
    "elszamolasId" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "sor" INTEGER NOT NULL,
    "iratSzam" TEXT,
    "irat" TEXT,
    "iratDatum" DATE,
    "kiallito" TEXT,
    "magyarazat" TEXT,
    "osszeg" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ElszamolasTetel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RaktarCikk" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "nev" TEXT NOT NULL,
    "megjegyzes" TEXT,
    "mertekEgyseg" TEXT NOT NULL,
    "egysegar" DECIMAL(14,2) NOT NULL,
    "targycsoport" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "RaktarCikk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RaktarBizonylat" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "irany" "RaktarIrany" NOT NULL,
    "sorszam" INTEGER NOT NULL,
    "datum" DATE NOT NULL,
    "partner" TEXT,
    "megjegyzes" TEXT,
    "sztorno" BOOLEAN NOT NULL DEFAULT false,
    "sztornoOk" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RaktarBizonylat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RaktarSor" (
    "id" TEXT NOT NULL,
    "bizonylatId" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "sor" INTEGER NOT NULL,
    "cikkId" TEXT NOT NULL,
    "mennyiseg" DECIMAL(14,3) NOT NULL,
    "egysegar" DECIMAL(14,2) NOT NULL,
    "megjegyzes" TEXT,

    CONSTRAINT "RaktarSor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MunkanaploIstentisztelet" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "datum" DATE NOT NULL,
    "ido" TEXT,
    "alkalom" TEXT NOT NULL,
    "szolgalo" TEXT,
    "hely" TEXT,
    "igehely" TEXT,
    "tema" TEXT,
    "resztvevok" INTEGER,
    "urvacsorazok" INTEGER,
    "adomany" DECIMAL(14,2),
    "megjegyzes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MunkanaploIstentisztelet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MunkanaploKatekezis" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "datum" DATE NOT NULL,
    "csoport" TEXT NOT NULL,
    "szolgalo" TEXT,
    "tema" TEXT,
    "jelenlevok" INTEGER,
    "megjegyzes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MunkanaploKatekezis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MunkanaploCsaladlatogatas" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "datum" DATE NOT NULL,
    "csalad" TEXT NOT NULL,
    "szemelyId" TEXT,
    "cim" TEXT,
    "szolgalo" TEXT,
    "cel" TEXT,
    "megjegyzes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MunkanaploCsaladlatogatas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Utalvany_gyulekezetId_ev_datum_idx" ON "Utalvany"("gyulekezetId", "ev", "datum");

-- CreateIndex
CREATE UNIQUE INDEX "Utalvany_gyulekezetId_ev_tipus_sorszam_key" ON "Utalvany"("gyulekezetId", "ev", "tipus", "sorszam");

-- CreateIndex
CREATE INDEX "Elszamolas_gyulekezetId_ev_datum_idx" ON "Elszamolas"("gyulekezetId", "ev", "datum");

-- CreateIndex
CREATE UNIQUE INDEX "Elszamolas_gyulekezetId_ev_sorszam_key" ON "Elszamolas"("gyulekezetId", "ev", "sorszam");

-- CreateIndex
CREATE INDEX "ElszamolasTetel_elszamolasId_sor_idx" ON "ElszamolasTetel"("elszamolasId", "sor");

-- CreateIndex
CREATE INDEX "RaktarCikk_gyulekezetId_nev_idx" ON "RaktarCikk"("gyulekezetId", "nev");

-- CreateIndex
CREATE INDEX "RaktarBizonylat_gyulekezetId_datum_idx" ON "RaktarBizonylat"("gyulekezetId", "datum");

-- CreateIndex
CREATE UNIQUE INDEX "RaktarBizonylat_gyulekezetId_ev_irany_sorszam_key" ON "RaktarBizonylat"("gyulekezetId", "ev", "irany", "sorszam");

-- CreateIndex
CREATE INDEX "RaktarSor_bizonylatId_sor_idx" ON "RaktarSor"("bizonylatId", "sor");

-- CreateIndex
CREATE INDEX "RaktarSor_cikkId_idx" ON "RaktarSor"("cikkId");

-- CreateIndex
CREATE INDEX "MunkanaploIstentisztelet_gyulekezetId_datum_idx" ON "MunkanaploIstentisztelet"("gyulekezetId", "datum");

-- CreateIndex
CREATE INDEX "MunkanaploKatekezis_gyulekezetId_datum_idx" ON "MunkanaploKatekezis"("gyulekezetId", "datum");

-- CreateIndex
CREATE INDEX "MunkanaploCsaladlatogatas_gyulekezetId_datum_idx" ON "MunkanaploCsaladlatogatas"("gyulekezetId", "datum");

-- AddForeignKey
ALTER TABLE "Utalvany" ADD CONSTRAINT "Utalvany_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Elszamolas" ADD CONSTRAINT "Elszamolas_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElszamolasTetel" ADD CONSTRAINT "ElszamolasTetel_elszamolasId_fkey" FOREIGN KEY ("elszamolasId") REFERENCES "Elszamolas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaktarCikk" ADD CONSTRAINT "RaktarCikk_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaktarBizonylat" ADD CONSTRAINT "RaktarBizonylat_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaktarSor" ADD CONSTRAINT "RaktarSor_bizonylatId_fkey" FOREIGN KEY ("bizonylatId") REFERENCES "RaktarBizonylat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaktarSor" ADD CONSTRAINT "RaktarSor_cikkId_fkey" FOREIGN KEY ("cikkId") REFERENCES "RaktarCikk"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MunkanaploIstentisztelet" ADD CONSTRAINT "MunkanaploIstentisztelet_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MunkanaploKatekezis" ADD CONSTRAINT "MunkanaploKatekezis_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MunkanaploCsaladlatogatas" ADD CONSTRAINT "MunkanaploCsaladlatogatas_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

