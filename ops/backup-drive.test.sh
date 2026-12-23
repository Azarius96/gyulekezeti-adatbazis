#!/usr/bin/env bash
# A mentő szkript próbája hamis rclone / docker / gpg segéddel (a "Drive" egy helyi mappa). Semmi valóshoz nem nyúl.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/drive/M/Pénzügyi Excel" "$T/home"
echo jelszo > "$T/home/.backup-passphrase"

cat > "$T/bin/rclone" <<'STUB'
#!/usr/bin/env bash
p() { printf '%s' "$FAKE_DRIVE/${1#gdrive:}"; }
case "$1" in
  about) [ "${FAKE_ABOUT_FAIL:-0}" = 1 ] && exit 1; printf '{"total": 1000, "free": %s}\n' "${FAKE_FREE:-999999999999}" ;;
  copy) mkdir -p "$(p "$3")"; cp -p "$2" "$(p "$3")/" ;;
  check) f="$5"; cmp -s "$2/$f" "$(p "$3")/$f" ;;
  lsf) cd "$(p "$2")" && find . -type f | sed 's#^\./##' | while read -r f; do printf '%s|100|%s\n' "${f#"${f%%20[0-9][0-9]-*}"}" "$f"; done ;;
  deletefile) case "$*" in *--drive-use-trash=false*) rm "$(p "$2")" ;; *) exit 9 ;; esac ;;
esac
STUB
cat > "$T/bin/docker" <<'STUB'
#!/usr/bin/env bash
case "$*" in
  ps*) echo "app-hltj-1" ;;
  *pg_dump*) echo dump ;;
  *lista*) printf 'abc123\tProba\t%s\n' "${FAKE_MARK:-m1}" ;;
  *zip*) printf 'PKzip' ;;
esac
STUB
printf '#!/usr/bin/env bash\nwhile [ $# -gt 0 ]; do [ "$1" = --output ] && out="$2"; shift; done\ncat > "$out"\n' > "$T/bin/gpg"
chmod +x "$T/bin/"*

export PATH="$T/bin:$PATH" HOME="$T/home" FAKE_DRIVE="$T/drive" DRIVE_DIR=M
M="$T/drive/M"; F="$M/Pénzügyi Excel"
for i in 01 02 03 04 05; do
  echo x > "$M/gyulekezet-2026-01-${i}_0315.dump.gpg"
  echo x > "$F/penzugy_abc123_Proba_2026-01-${i}_0315.zip.gpg"
  echo x > "$F/penzugy_def456_Masik_2025-01-${i}_0315.zip.gpg"
done
echo x > "$M/fontos.txt"
fail=0
check() { if eval "$2"; then echo "ok   $1"; else echo "HIBA $1"; fail=1; fi; }
count() { find "$T/drive" -type f | wc -l | tr -d ' '; }
run() { bash "$here/backup-drive.sh" >/dev/null 2>&1; }

before=$(count)
FAKE_FREE=0 MIN_FREE_BYTES=250 KEEP_MIN=2 DRY_RUN=1 run
check "DRY_RUN nem változtat" '[ "$(count)" = "$before" ]'
FAKE_ABOUT_FAIL=1 run
check "about-hiba: nincs törlés, de van mentés" '[ "$(count)" = "$((before + 2))" ]'
check "sikerjelző" '[ -s "$HOME/backups/.last-success" ]'
run
check "változatlan pénzügy: nincs új Excel" '[ "$(ls "$F" | grep -c abc123)" = 6 ]'
# 250 bájtnyi hely kell: törlésenként 100 szabadul fel -> pontosan a 3 legrégebbi (a 2025-ös másik gyülekezeté)
rm "$HOME/backups/"*.dump.gpg 2>/dev/null
sed '$d' "$here/backup-drive.sh" > "$T/lib.sh"   # a szkript az utolsó "main" sor nélkül: csak a törlést futtatjuk
FAKE_FREE=0 MIN_FREE_BYTES=250 KEEP_MIN=2 bash -c '. "$0"; rotate' "$T/lib.sh" >/dev/null 2>&1
check "a legrégebbiek törlődnek először" '[ "$(ls "$F" | grep -c def456)" = 2 ] && [ "$(ls "$F" | grep -c abc123)" = 6 ]'
FAKE_FREE=0 MIN_FREE_BYTES=999999 KEEP_MIN=2 FAKE_MARK=m2 run
check "csoportonként a 2 legfrissebb marad" '[ "$(ls "$F" | grep -c abc123)" = 2 ] && [ "$(ls "$F" | grep -c def456)" = 2 ] && [ "$(ls "$M" | grep -c dump)" = 2 ]'
check "idegen fájl marad" '[ -f "$M/fontos.txt" ]'
exit $fail
