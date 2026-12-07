-- Nem a gyülekezet temetője (máshol, illetve ismeretlen helyen nyugvók)
ALTER TABLE "Cemetery" ADD COLUMN "kulso" BOOLEAN NOT NULL DEFAULT false;
