-- A szülők vallása külön az apára és az anyára, a keresztelésnél a foglalkozásuk is; a halotti anyakönyvben a szülők és a házastárs külön.
-- A korábbi, összevont oszlopok (szulokVallasa, szulokFoglalkozasa, szuloHazastarsNeve) változatlanul megmaradnak.
ALTER TABLE "Baptism"
  ADD COLUMN "szuloApaVallasa" TEXT,
  ADD COLUMN "szuloApaFoglalkozasa" TEXT,
  ADD COLUMN "szuloAnyaVallasa" TEXT,
  ADD COLUMN "szuloAnyaFoglalkozasa" TEXT;

ALTER TABLE "Confirmation"
  ADD COLUMN "szuloApaVallasa" TEXT,
  ADD COLUMN "szuloAnyaVallasa" TEXT;

ALTER TABLE "Burial"
  ADD COLUMN "szuloApaNev" TEXT,
  ADD COLUMN "szuloAnyaNev" TEXT,
  ADD COLUMN "hazastarsNeve" TEXT,
  ADD COLUMN "hazastarsFoglalkozasa" TEXT;

-- A "szülők vallása" mindkét szülőre vonatkozott.
UPDATE "Baptism" SET "szuloApaVallasa" = "szulokVallasa", "szuloAnyaVallasa" = "szulokVallasa" WHERE "szulokVallasa" IS NOT NULL;
UPDATE "Confirmation" SET "szuloApaVallasa" = "szulokVallasa", "szuloAnyaVallasa" = "szulokVallasa" WHERE "szulokVallasa" IS NOT NULL;
