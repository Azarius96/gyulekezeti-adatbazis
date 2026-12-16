-- CreateTable
CREATE TABLE "GyulekezetPecset" (
    "gyulekezetId" TEXT NOT NULL,
    "adat" TEXT NOT NULL,
    "frissitve" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GyulekezetPecset_pkey" PRIMARY KEY ("gyulekezetId")
);

-- CreateTable
CREATE TABLE "FelhasznaloAlairas" (
    "userId" TEXT NOT NULL,
    "adat" TEXT NOT NULL,
    "frissitve" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FelhasznaloAlairas_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "GyulekezetPecset" ADD CONSTRAINT "GyulekezetPecset_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FelhasznaloAlairas" ADD CONSTRAINT "FelhasznaloAlairas_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
