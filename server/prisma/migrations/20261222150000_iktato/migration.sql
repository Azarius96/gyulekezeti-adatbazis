-- CreateEnum
CREATE TYPE "IktatoIrany" AS ENUM ('ERKEZETT', 'KULDOTT');

-- CreateTable
CREATE TABLE "IktatoTetel" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "sor" INTEGER NOT NULL,
    "szam" INTEGER NOT NULL,
    "datum" DATE NOT NULL,
    "irany" "IktatoIrany" NOT NULL DEFAULT 'ERKEZETT',
    "kuldoIktatoszam" TEXT,
    "kuldoKelte" DATE,
    "cim" TEXT NOT NULL,
    "targy" TEXT NOT NULL,
    "iratgyujto" TEXT,
    "gyujtoSorszam" INTEGER,
    "lapok" INTEGER NOT NULL DEFAULT 1,
    "valaszE" BOOLEAN NOT NULL DEFAULT false,
    "megjegyzes" TEXT,
    "hivatkozas" TEXT,
    "sztorno" BOOLEAN NOT NULL DEFAULT false,
    "sztornoOk" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IktatoTetel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IktatoTetel_gyulekezetId_ev_szam_idx" ON "IktatoTetel"("gyulekezetId", "ev", "szam");

-- CreateIndex
CREATE UNIQUE INDEX "IktatoTetel_gyulekezetId_ev_sor_key" ON "IktatoTetel"("gyulekezetId", "ev", "sor");

-- AddForeignKey
ALTER TABLE "IktatoTetel" ADD CONSTRAINT "IktatoTetel_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
