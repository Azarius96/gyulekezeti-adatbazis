-- AlterTable
ALTER TABLE "GiftOccasion" ADD COLUMN "onresz" DECIMAL(65,30) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "GiftRecipient" ADD COLUMN "igenyelt" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "fizetett" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "fizetettOsszeg" DECIMAL(65,30);
