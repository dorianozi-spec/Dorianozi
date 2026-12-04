#!/usr/bin/env bash
# Nächtliches Backup des OZ Kälte CRM
#  1. Vollständige Datenbank-Sicherung, mit GPG verschlüsselt
#  2. Übersichtliche Ordnerstruktur (Kunden/Standorte/Anlagen) mit lesbaren Stammdaten
#  3. Übertragung auf die Hetzner Storage Box (verschlüsselt über SSH)
#
# Einrichtung: siehe docs/HETZNER-EINRICHTUNG.md (Cronjob: jede Nacht 2:30 Uhr)
set -euo pipefail

cd "$(dirname "$0")/.."
source .env

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE fehlt in .env}"
: "${STORAGEBOX_USER:?STORAGEBOX_USER fehlt in .env (z. B. u123456)}"
AUFBEWAHRUNG_TAGE="${BACKUP_AUFBEWAHRUNG_TAGE:-30}"

HEUTE="$(date +%Y-%m-%d)"
LOKAL="./backups"
mkdir -p "$LOKAL/Datenbank" "$LOKAL/Ordner"

echo "→ Datenbank sichern …"
docker compose exec -T db pg_dump -U ozcrm --format=custom ozcrm \
  | gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase "$BACKUP_PASSPHRASE" \
  > "$LOKAL/Datenbank/ozcrm_${HEUTE}.dump.gpg"

echo "→ Ordnerstruktur erzeugen …"
docker compose exec -T app npx tsx scripts/export-ordner.ts /backups/Ordner

echo "→ Alte Datenbank-Sicherungen aufräumen (älter als ${AUFBEWAHRUNG_TAGE} Tage) …"
find "$LOKAL/Datenbank" -name '*.dump.gpg' -mtime +"$AUFBEWAHRUNG_TAGE" -delete

echo "→ Auf Hetzner Storage Box übertragen …"
ZIEL="${STORAGEBOX_USER}@${STORAGEBOX_USER}.your-storagebox.de"
rsync -az --delete -e "ssh -p 23 -i ${STORAGEBOX_SCHLUESSEL:-$HOME/.ssh/storagebox}" \
  --exclude 'Dateien/' "$LOKAL/" "${ZIEL}:OZ-CRM-Backup/"

echo "→ Hochgeladene Belege übertragen …"
if [ -d ./daten ]; then
  rsync -az -e "ssh -p 23 -i ${STORAGEBOX_SCHLUESSEL:-$HOME/.ssh/storagebox}" ./daten/ "${ZIEL}:OZ-CRM-Backup/Dateien/"
fi

echo "✓ Backup ${HEUTE} fertig."
