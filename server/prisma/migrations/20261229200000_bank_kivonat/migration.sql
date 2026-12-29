-- CreateTable
CREATE TABLE "BankKivonatSor" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "kulcs" TEXT NOT NULL,
    "iban" TEXT NOT NULL,
    "datum" DATE NOT NULL,
    "irany" TEXT NOT NULL,
    "osszeg" DECIMAL(16,2) NOT NULL,
    "ref" TEXT NOT NULL,
    "partnerKulcs" TEXT,
    "tetelId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankKivonatSor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BankKivonatSor_gyulekezetId_kulcs_key" ON "BankKivonatSor"("gyulekezetId", "kulcs");

-- CreateIndex
CREATE INDEX "BankKivonatSor_gyulekezetId_partnerKulcs_idx" ON "BankKivonatSor"("gyulekezetId", "partnerKulcs");

-- CreateIndex
CREATE INDEX "BankKivonatSor_tetelId_idx" ON "BankKivonatSor"("tetelId");
