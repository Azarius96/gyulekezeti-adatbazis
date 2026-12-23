# Napi mentés a Google Drive-ra (`backup-drive.sh`)

A szerveren `~/bin/backup-drive.sh`, cron: `15 3 * * *`.

1. **Adatbázis**: `pg_dump -Fc`, gpg (AES256, jelszó: `~/.backup-passphrase`), feltöltés, ellenőrzés, `~/backups/.last-success`.
2. **Excel-csomag**: ha egy gyülekezet pénzügyi adata változott (könyvelés, befizetés-könyvelés, utalvány, elszámolás, raktár,
   költségvetés, leltár, iktató) az utolsó sikeres feltöltés óta, a `Pénzügyi Excel` almappába kerül
   `penzugy_<azonosító>_<név>_<dátum>.zip.gpg` (évenként külön mappa, a hivatalos munkafüzetekkel). Az utolsó feltöltés
   ujjlenyomata: `~/backups/finance-state/<azonosító>` (törlése új mentést kényszerít ki).
3. **Megőrzés**: nincs lejárat. Ha a Drive szabad helye `MIN_FREE_BYTES` (1 GB) alá esik, a legrégebbi mentéseket törli
   véglegesen (nem a kukába), amíg a küszöb fölé nem ér; a legfrissebb `KEEP_MIN` (14) adatbázis-mentés és gyülekezetenként
   14 Excel-csomag mindig megmarad. Ha az `rclone about` nem működik, semmit nem töröl.

Próba: `DRY_RUN=1 ~/bin/backup-drive.sh`. Teszt hamis `rclone`/`docker` segéddel: `bash ops/backup-drive.test.sh`.

## Visszaállítás Excelhez

`gpg -d -o mentes.zip penzugy_….zip.gpg`, kicsomagolás, majd az évmappában lévő `OLVASSEL.txt` szerint.

## Telepítés előtt ellenőrizni

- A korábbi szkript fájlnevei illeszkednek-e a `DB_PATTERN`-re (alapértelmezés: a mappa gyökerében `*.dump.gpg`); ami nem
  illik rá, azt a szkript sosem törli.
- `rclone about gdrive: --json` ad-e `free` értéket a `drive.file` jogosultsággal (enélkül nincs törlés).
- Az alkalmazás konténerében megvan a `dist/scripts/penzugyi-mentes.js` (előbb deploy).
- A pg_dump a konténer `POSTGRES_USER` felhasználójával fut.
