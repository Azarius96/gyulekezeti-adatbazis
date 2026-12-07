-- Hátralék a folyó évi díjjal (gyülekezetenként), évenkénti mentesség / rendezettség, sírhely-megjegyzés.
ALTER TABLE "Gyulekezet" ADD COLUMN "hatralekAktualisDijon" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Gyulekezet" ADD COLUMN "hatralekMaxEv" INTEGER NOT NULL DEFAULT 10;
ALTER TABLE "Person" ADD COLUMN "hatralekKezdete" INTEGER;

CREATE TYPE "DuesStatuszTipus" AS ENUM ('MENTES', 'RENDEZVE');
CREATE TABLE "DuesEvStatusz" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "tipus" "DuesStatuszTipus" NOT NULL,
    "megjegyzes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DuesEvStatusz_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DuesEvStatusz_personId_ev_key" ON "DuesEvStatusz"("personId", "ev");
ALTER TABLE "DuesEvStatusz" ADD CONSTRAINT "DuesEvStatusz_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Sirhely" ADD COLUMN "megjegyzes" TEXT;
ALTER TABLE "GravePurchase" ALTER COLUMN "datuma" DROP NOT NULL;
ALTER TABLE "GravePurchase" ALTER COLUMN "osszeg" DROP NOT NULL;
