-- A tisztség megbízatásának lejárata (ha üres, a törvényi időtartam számít a kezdettől: presbiter 6 év, a többi 3 év).
ALTER TABLE "Position" ADD COLUMN "mandatumVege" TIMESTAMP(3);
