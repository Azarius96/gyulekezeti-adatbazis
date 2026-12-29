-- Nyomtatási napló: mit nyomtattak már ki (csak új tábla, meglévő adatot nem érint)
CREATE TABLE "NyomtatasNaplo" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "fajta" TEXT NOT NULL,
    "kulcs" TEXT NOT NULL,
    "allapot" TEXT,
    "nyomtatva" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT,

    CONSTRAINT "NyomtatasNaplo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "NyomtatasNaplo_gyulekezetId_fajta_kulcs_key" ON "NyomtatasNaplo"("gyulekezetId", "fajta", "kulcs");
