-- Kettős könyvelés elleni ellenőrzés: a nem (még egyszer) könyvelt befizetés állapota
ALTER TABLE "NyugtaTetel" ADD COLUMN "allapot" TEXT;
ALTER TABLE "NyugtaTetel" ADD COLUMN "fedezoId" TEXT;
ALTER TABLE "NyugtaTetel" ADD COLUMN "ok" TEXT;
