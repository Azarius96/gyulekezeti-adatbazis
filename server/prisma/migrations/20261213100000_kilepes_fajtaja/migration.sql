-- A gyülekezetből való kilépés fajtája: elköltözés (a cím változik), átiratkozás (másik egyház/gyülekezet, a cím maradhat), kiiratkozás.
CREATE TYPE "KilepesFajta" AS ENUM ('ELKOLTOZES', 'ATIRATKOZAS', 'KIIRATKOZAS');

ALTER TABLE "MovingRequest"
  ADD COLUMN "fajta" "KilepesFajta" NOT NULL DEFAULT 'ELKOLTOZES',
  ADD COLUMN "celEgyhaz" TEXT;
