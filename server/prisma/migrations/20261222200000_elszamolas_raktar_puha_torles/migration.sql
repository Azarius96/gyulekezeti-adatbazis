-- Puha törlés (papírkosár): az elszámolás tételsorai és a raktári bizonylat sorai többé nem törlődnek véglegesen
ALTER TABLE "ElszamolasTetel" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "RaktarSor" ADD COLUMN "deletedAt" TIMESTAMP(3);
