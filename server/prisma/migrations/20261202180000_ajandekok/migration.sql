-- CreateTable
CREATE TABLE "GiftOccasion" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "nev" TEXT NOT NULL,
    "datum" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GiftOccasion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GiftRecipient" (
    "id" TEXT NOT NULL,
    "occasionId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GiftRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GiftRecipient_occasionId_personId_key" ON "GiftRecipient"("occasionId", "personId");

-- AddForeignKey
ALTER TABLE "GiftOccasion" ADD CONSTRAINT "GiftOccasion_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GiftRecipient" ADD CONSTRAINT "GiftRecipient_occasionId_fkey" FOREIGN KEY ("occasionId") REFERENCES "GiftOccasion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GiftRecipient" ADD CONSTRAINT "GiftRecipient_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
