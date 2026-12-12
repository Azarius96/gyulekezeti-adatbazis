-- A szülők neve (ha nincs az adatbázisban) a személyen tárolódik, nem a keresztelési/konfirmációs/halotti bejegyzésekben.
ALTER TABLE "Person" ADD COLUMN "szuloApaNeve" TEXT, ADD COLUMN "szuloAnyaNeve" TEXT;
