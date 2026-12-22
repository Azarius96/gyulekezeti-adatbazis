-- CreateEnum
CREATE TYPE "PenzSzamlaTipus" AS ENUM ('KASSZA', 'BANK');

-- CreateEnum
CREATE TYPE "KonyvelesIrany" AS ENUM ('BEVETEL', 'KIADAS');

-- CreateTable
CREATE TABLE "PenzSzamla" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "tipus" "PenzSzamlaTipus" NOT NULL,
    "kod" TEXT NOT NULL,
    "nev" TEXT NOT NULL,
    "bankNev" TEXT,
    "iban" TEXT,
    "valuta" TEXT NOT NULL DEFAULT 'RON',
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PenzSzamla_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PenzSzamlaEv" (
    "id" TEXT NOT NULL,
    "szamlaId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "kezdoEgyenleg" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "PenzSzamlaEv_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KonyvelesiTetel" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "szamlaId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "datum" DATE NOT NULL,
    "sor" INTEGER NOT NULL DEFAULT 0,
    "irany" "KonyvelesIrany" NOT NULL,
    "osszeg" DECIMAL(14,2) NOT NULL,
    "tetelKod" TEXT,
    "partnerSzamlaId" TEXT,
    "parosId" TEXT,
    "iratszam" TEXT,
    "iratTipus" TEXT,
    "nev" TEXT,
    "megjegyzes" TEXT,
    "magyarazat" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "KonyvelesiTetel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KoltsegvetesSor" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "verzio" INTEGER NOT NULL,
    "tetelKod" TEXT NOT NULL,
    "osszeg" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "KoltsegvetesSor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KoltsegvetesJovahagyas" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "tipus" TEXT NOT NULL,
    "gyulesDatuma" DATE,
    "hatarozatSzam" TEXT,
    "iktatoszam" TEXT,
    "emeiIktatoszam" TEXT,

    CONSTRAINT "KoltsegvetesJovahagyas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SzamadasKezi" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "sor" INTEGER NOT NULL,
    "osszeg" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "megjegyzes" TEXT,

    CONSTRAINT "SzamadasKezi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PenzSzamla_gyulekezetId_kod_key" ON "PenzSzamla"("gyulekezetId", "kod");

-- CreateIndex
CREATE UNIQUE INDEX "PenzSzamlaEv_szamlaId_ev_key" ON "PenzSzamlaEv"("szamlaId", "ev");

-- CreateIndex
CREATE INDEX "KonyvelesiTetel_gyulekezetId_ev_szamlaId_datum_idx" ON "KonyvelesiTetel"("gyulekezetId", "ev", "szamlaId", "datum");

-- CreateIndex
CREATE INDEX "KonyvelesiTetel_parosId_idx" ON "KonyvelesiTetel"("parosId");

-- CreateIndex
CREATE UNIQUE INDEX "KoltsegvetesSor_gyulekezetId_ev_verzio_tetelKod_key" ON "KoltsegvetesSor"("gyulekezetId", "ev", "verzio", "tetelKod");

-- CreateIndex
CREATE UNIQUE INDEX "KoltsegvetesJovahagyas_gyulekezetId_ev_tipus_key" ON "KoltsegvetesJovahagyas"("gyulekezetId", "ev", "tipus");

-- CreateIndex
CREATE UNIQUE INDEX "SzamadasKezi_gyulekezetId_ev_sor_key" ON "SzamadasKezi"("gyulekezetId", "ev", "sor");

-- AddForeignKey
ALTER TABLE "PenzSzamla" ADD CONSTRAINT "PenzSzamla_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PenzSzamlaEv" ADD CONSTRAINT "PenzSzamlaEv_szamlaId_fkey" FOREIGN KEY ("szamlaId") REFERENCES "PenzSzamla"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KonyvelesiTetel" ADD CONSTRAINT "KonyvelesiTetel_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KonyvelesiTetel" ADD CONSTRAINT "KonyvelesiTetel_szamlaId_fkey" FOREIGN KEY ("szamlaId") REFERENCES "PenzSzamla"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KonyvelesiTetel" ADD CONSTRAINT "KonyvelesiTetel_partnerSzamlaId_fkey" FOREIGN KEY ("partnerSzamlaId") REFERENCES "PenzSzamla"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KoltsegvetesSor" ADD CONSTRAINT "KoltsegvetesSor_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KoltsegvetesJovahagyas" ADD CONSTRAINT "KoltsegvetesJovahagyas_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SzamadasKezi" ADD CONSTRAINT "SzamadasKezi_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
