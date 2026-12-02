-- CreateTable
CREATE TABLE "GyulekezetLogo" (
    "gyulekezetId" TEXT NOT NULL,
    "adat" TEXT NOT NULL,
    "frissitve" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GyulekezetLogo_pkey" PRIMARY KEY ("gyulekezetId")
);

-- AddForeignKey
ALTER TABLE "GyulekezetLogo" ADD CONSTRAINT "GyulekezetLogo_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
