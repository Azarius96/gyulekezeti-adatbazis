#!/usr/bin/env bash
# Napi titkosított mentés a Google Drive-ra (cron, 03:15): adatbázis-mentés + a megváltozott gyülekezetek Excel-csomagja.
# Törölni csak akkor töröl, ha a Drive kezd betelni, és mindig a legrégebbi mentést. Részletek: ops/README.md.
#   DRY_RUN=1 ./backup-drive.sh   - semmit nem hoz létre, nem tölt fel és nem töröl, csak kiírja, mit tenne
set -uo pipefail
umask 077

PG_CONTAINER="${PG_CONTAINER:-8hxvgpn1lrmzkep8v3bhctzz}"
APP_FILTER="${APP_FILTER:-hltj}"
DB_NAME="${DB_NAME:-gyulekezet}"
RCLONE_REMOTE="${RCLONE_REMOTE:-gdrive}"
DRIVE_DIR="${DRIVE_DIR:-Gyülekezeti adatbázis mentések}"
FINANCE_DIR="${FINANCE_DIR:-Pénzügyi Excel}"
PASSFILE="${PASSFILE:-$HOME/.backup-passphrase}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
MIN_FREE_BYTES="${MIN_FREE_BYTES:-1073741824}"   # 1 GB alatt kezd törölni
KEEP_MIN="${KEEP_MIN:-14}"                       # ennyi legfrissebb mentés mindig megmarad (dump, ill. gyülekezetenként Excel)
DB_PATTERN="${DB_PATTERN:-\.dump\.gpg$}"         # ami a mappa gyökerében erre illik, adatbázis-mentés
LOCAL_DAYS="${LOCAL_DAYS:-7}"
DRY_RUN="${DRY_RUN:-0}"

DEST="$RCLONE_REMOTE:$DRIVE_DIR"
STATE="$BACKUP_DIR/finance-state"
LOG="$BACKUP_DIR/backup.log"
STAMP="$(date +%Y-%m-%d_%H%M)"
mkdir -p "$BACKUP_DIR" "$STATE"

log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" | tee -a "$LOG" >&2; }
encrypt() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PASSFILE" --symmetric --cipher-algo AES256 --output "$1"; }

# feltöltés és ellenőrzés: $1 = helyi fájl, $2 = cél mappa
upload() {
  rclone copy "$1" "$2" 2>>"$LOG" || return 1
  rclone check "$(dirname "$1")" "$2" --include "$(basename "$1")" --one-way >>"$LOG" 2>&1
}

backup_db() {
  local out="$BACKUP_DIR/gyulekezet-$STAMP.dump.gpg"
  if [ "$DRY_RUN" = 1 ]; then log "DRY_RUN: adatbázis-mentés készülne: $(basename "$out")"; return 0; fi
  if ! docker exec "$PG_CONTAINER" sh -c "pg_dump -U \"\${POSTGRES_USER:-postgres}\" -Fc $DB_NAME" 2>>"$LOG" | encrypt "$out.part"; then
    rm -f "$out.part"; log "HIBA: az adatbázis-mentés nem készült el"; return 1
  fi
  [ -s "$out.part" ] || { rm -f "$out.part"; log "HIBA: üres adatbázis-mentés"; return 1; }
  mv "$out.part" "$out"
  upload "$out" "$DEST" || { log "HIBA: az adatbázis-mentés feltöltése vagy ellenőrzése nem sikerült"; return 1; }
  date '+%Y-%m-%d %H:%M:%S' > "$BACKUP_DIR/.last-success"
  log "adatbázis-mentés feltöltve: $(basename "$out")"
}

backup_finance() {
  local app list id name mark out tmp rc=0
  app="$(docker ps --format '{{.Names}}' | grep -- "$APP_FILTER" | head -n 1)"
  [ -n "$app" ] || { log "HIBA: nem fut az alkalmazás konténere (szűrő: $APP_FILTER)"; return 1; }
  list="$(docker exec "$app" node dist/scripts/penzugyi-mentes.js lista 2>>"$LOG")" || { log "HIBA: a pénzügyi változások listája nem kérhető le"; return 1; }
  while IFS="$(printf '\t')" read -r id name mark; do
    [ -n "$id" ] && [ -n "$mark" ] || continue
    case "$id$name" in *[!A-Za-z0-9-]*) log "HIBA: szokatlan azonosító, kihagyva"; rc=1; continue ;; esac
    [ "$(cat "$STATE/$id" 2>/dev/null)" = "$mark" ] && continue
    out="$BACKUP_DIR/penzugy_${id}_${name}_${STAMP}.zip.gpg"
    if [ "$DRY_RUN" = 1 ]; then log "DRY_RUN: Excel-mentés készülne: $(basename "$out")"; continue; fi
    tmp="$(mktemp "$BACKUP_DIR/.excel.XXXXXX")"
    # </dev/null: a docker exec ne olvassa el a ciklus bemenetét
    if ! docker exec "$app" node dist/scripts/penzugyi-mentes.js zip "$id" </dev/null >"$tmp" 2>>"$LOG" \
      || [ "$(head -c 2 "$tmp")" != "PK" ] || ! encrypt "$out" <"$tmp"; then
      rm -f "$tmp" "$out"; log "HIBA: az Excel-mentés nem készült el ($name)"; rc=1; continue
    fi
    rm -f "$tmp"
    if upload "$out" "$DEST/$FINANCE_DIR"; then
      printf '%s\n' "$mark" > "$STATE/$id"; log "Excel-mentés feltöltve: $(basename "$out")"
    else
      log "HIBA: az Excel-mentés feltöltése nem sikerült ($name)"; rc=1
    fi
  done <<LIST
$list
LIST
  return $rc
}

free_bytes() {
  local json
  json="$(rclone about "$RCLONE_REMOTE:" --json 2>>"$LOG")" || return 1
  printf '%s' "$json" | tr -d '\n' | grep -o '"free"[[:space:]]*:[[:space:]]*[0-9][0-9]*' | grep -o '[0-9]*$'
}

# Törölhető jelöltek "idő|méret|útvonal" sorokban, a legrégebbi elöl; csoportonként a KEEP_MIN legfrissebb kimarad.
candidates() {
  rclone lsf "$DEST" -R --files-only --format tsp --separator '|' 2>>"$LOG" \
    | DB_PATTERN="$DB_PATTERN" FINANCE_DIR="$FINANCE_DIR" awk -F'|' '
        BEGIN { db = ENVIRON["DB_PATTERN"]; dir = ENVIRON["FINANCE_DIR"] "/" }
        {
          path = $3
          if (index(path, "/") == 0 && path ~ db) group = "db"
          else if (index(path, dir) == 1) {
            f = substr(path, length(dir) + 1)
            if (index(f, "/") || f !~ /^penzugy_[A-Za-z0-9]+_.*\.zip\.gpg$/) next
            split(f, a, "_"); group = "x" a[2]
          } else next
          print group "|" $0
        }' \
    | sort -t'|' -k1,1 -k2,2r -k4,4r \
    | awk -F'|' -v keep="$KEEP_MIN" '++n[$1] > keep { print $2 "|" $3 "|" $4 }' \
    | sort -t'|' -k1,1 -k3,3
}

rotate() {
  local free list modified size path count=0
  free="$(free_bytes)" && [ -n "$free" ] || { log "a szabad hely nem kérdezhető le (rclone about): nem törlök semmit"; return 0; }
  [ "$free" -lt "$MIN_FREE_BYTES" ] || return 0
  log "kevés a hely a Drive-on ($free bájt < $MIN_FREE_BYTES): a legrégebbi mentések törlése"
  list="$(candidates)" || { log "HIBA: a Drive listázása nem sikerült, nem törlök"; return 1; }
  while IFS='|' read -r modified size path; do
    [ "$free" -lt "$MIN_FREE_BYTES" ] || break
    [ -n "$path" ] || continue
    if [ "$DRY_RUN" = 1 ]; then
      log "DRY_RUN: törölném: $path ($size bájt, $modified)"
    else
      rclone deletefile "$DEST/$path" --drive-use-trash=false </dev/null 2>>"$LOG" || { log "HIBA: nem törölhető: $path"; continue; }
      log "törölve: $path ($size bájt, $modified)"
    fi
    free=$((free + size)); count=$((count + 1))
  done <<LIST
$list
LIST
  if [ "$free" -lt "$MIN_FREE_BYTES" ]; then
    log "FIGYELEM: a Drive továbbra is majdnem tele van ($count törlés után); a legfrissebb $KEEP_MIN mentés megmarad - szabadíts fel helyet"
    return 1
  fi
}

prune_local() {
  [ "$DRY_RUN" = 1 ] && return 0
  find "$BACKUP_DIR" -maxdepth 1 -type f \( -name '*.dump.gpg' -o -name 'penzugy_*.zip.gpg' \) -mtime +"$LOCAL_DAYS" -delete
}

main() {
  local status=0
  [ -r "$PASSFILE" ] || { log "HIBA: hiányzik a jelszófájl"; exit 1; }
  # ha a feltöltés a betelt tárhely miatt bukna el, előbb helyet csinálunk
  rotate || status=1
  backup_db || status=1
  backup_finance || status=1
  rotate || status=1
  prune_local
  [ "$status" = 0 ] && log "kész" || log "kész, HIBÁKKAL"
  exit "$status"
}

main "$@"
