-- CreateTable
CREATE TABLE "PresbiteriMeghivo" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "iktatoTetelId" TEXT NOT NULL,
    "gyulesNap" DATE NOT NULL,
    "ido" TEXT NOT NULL,
    "tartalom" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PresbiteriMeghivo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PresbiteriMeghivo_iktatoTetelId_key" ON "PresbiteriMeghivo"("iktatoTetelId");

-- CreateIndex
CREATE INDEX "PresbiteriMeghivo_gyulekezetId_gyulesNap_idx" ON "PresbiteriMeghivo"("gyulekezetId", "gyulesNap");

-- AddForeignKey
ALTER TABLE "PresbiteriMeghivo" ADD CONSTRAINT "PresbiteriMeghivo_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PresbiteriMeghivo" ADD CONSTRAINT "PresbiteriMeghivo_iktatoTetelId_fkey" FOREIGN KEY ("iktatoTetelId") REFERENCES "IktatoTetel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- a református vallás egyféle írásmóddal szerepeljen ("Ref", "Református" -> "református")
UPDATE "Person" SET "vallas" = 'református'
WHERE lower(rtrim(btrim("vallas"), '.')) IN ('ref', 'református', 'reformatus') AND "vallas" <> 'református';
