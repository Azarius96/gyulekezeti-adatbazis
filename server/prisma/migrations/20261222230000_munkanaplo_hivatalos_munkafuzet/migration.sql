-- A munkanapló a hivatalos munkafüzet oszlopaival és listáival; a lelkészi jelentés évi adatlapja.
-- Csak bővít: a meglévő sorok és mezők tartalma megmarad.

ALTER TABLE "MunkanaploIstentisztelet"
  ADD COLUMN "napszak" TEXT,
  ADD COLUMN "ferfi" INTEGER,
  ADD COLUMN "no" INTEGER,
  ADD COLUMN "bibliaolvasas" TEXT,
  ADD COLUMN "enek1" TEXT,
  ADD COLUMN "enek2" TEXT,
  ADD COLUMN "enek3" TEXT,
  ADD COLUMN "enek4" TEXT,
  ADD COLUMN "enek5" TEXT,
  ADD COLUMN "enek6" TEXT;

ALTER TABLE "MunkanaploKatekezis" ADD COLUMN "adomany" DECIMAL(14,2);

ALTER TABLE "MunkanaploCsaladlatogatas"
  ADD COLUMN "jelleg" TEXT NOT NULL DEFAULT 'CsL',
  ADD COLUMN "jelenVolt" TEXT;

-- Régi alkalomtípusok -> a hivatalos lista. Ahol a megfeleltetés nem pontos, a régi megnevezés a megjegyzésbe is bekerül.
-- A temetés, esküvő és keresztelő nem sorolható be (nem tudni, férfi vagy nő, egyező vagy vegyes): a régi kulcs megmarad,
-- a felület átsorolandónak jelzi.
UPDATE "MunkanaploIstentisztelet"
SET "megjegyzes" = concat_ws(' · ', NULLIF("megjegyzes", ''), 'Régi típus: ' || CASE "alkalom"
  WHEN 'BIBLIAORA' THEN 'Bibliaóra / hétközi alkalom'
  WHEN 'KONFIRMACIO' THEN 'Konfirmáció'
  WHEN 'GYERMEK_IFJUSAGI' THEN 'Gyermek- / ifjúsági alkalom'
END)
WHERE "alkalom" IN ('BIBLIAORA', 'KONFIRMACIO', 'GYERMEK_IFJUSAGI');

UPDATE "MunkanaploIstentisztelet"
SET "alkalom" = CASE "alkalom"
  WHEN 'VASARNAPI' THEN 'Vasárnapi i.t.'
  WHEN 'UNNEPI' THEN 'Ünnepi i.t.'
  WHEN 'URVACSORA' THEN 'Úrvacsora templomban'
  WHEN 'BIBLIAORA' THEN 'Felnőtt bibliaóra'
  ELSE 'Egyéb szolgálat'
END
WHERE "alkalom" IN ('VASARNAPI', 'UNNEPI', 'URVACSORA', 'BIBLIAORA', 'KONFIRMACIO', 'GYERMEK_IFJUSAGI', 'EGYEB');

-- A katekézis szabad szövegű csoportjai: csak az egyértelmű (kis-nagybetűtől eltekintve azonos) elnevezéseket egységesítjük.
UPDATE "MunkanaploKatekezis" k
SET "csoport" = l.nev
FROM (VALUES
  ('Vallásóra 1. csoport'), ('Elsőéves konf. felkészítő'), ('Másodéves konf. felkészítő'), ('Gyermekistentisztelet'), ('Vasárnapi iskola'),
  ('Vallásóra 2. csoport'), ('Vallásóra 3. csoport'), ('Vallásóra 4. csoport'), ('Vallásóra 5. csoport'), ('VBH - Vakációs Bibliahét'), ('Egyéb foglalkozás')
) AS l(nev)
WHERE lower(trim(k."csoport")) = lower(l.nev);

UPDATE "MunkanaploCsaladlatogatas" SET "jelleg" = 'BL' WHERE "cel" ILIKE '%beteg%';

CREATE TABLE "LelkesziAdatlap" (
    "id" TEXT NOT NULL,
    "gyulekezetId" TEXT NOT NULL,
    "ev" INTEGER NOT NULL,
    "adatok" TEXT NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LelkesziAdatlap_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LelkesziAdatlap_gyulekezetId_ev_key" ON "LelkesziAdatlap"("gyulekezetId", "ev");

ALTER TABLE "LelkesziAdatlap" ADD CONSTRAINT "LelkesziAdatlap_gyulekezetId_fkey" FOREIGN KEY ("gyulekezetId") REFERENCES "Gyulekezet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
