-- AlterTable
ALTER TABLE "Egyhazmegye" ADD COLUMN "nevRo" TEXT;

-- AlterTable
ALTER TABLE "Gyulekezet" ADD COLUMN "nevRo" TEXT,
ADD COLUMN "telepulesHu" TEXT,
ADD COLUMN "telepulesRo" TEXT,
ADD COLUMN "cimRo" TEXT;
