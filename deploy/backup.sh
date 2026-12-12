#!/usr/bin/env bash
# Nächtliches Backup des OZ Kälte CRM
#  1. Vollständige Datenbank-Sicherung, verschlüsselt
#  2. Hochgeladene Dateien (Belege, Anhänge) als verschlüsseltes Archiv
#  3. Übersichtliche Ordnerstruktur (Kunden/Standorte/Anlagen) mit lesbaren Stammdaten
#  4. Übertragung auf die Hetzner Storage Box (verschlüsselt über SSH)
#
# Verschlüsselung:
#  - Standard: mit dem Backup-Passwort aus der .env (BACKUP_PASSPHRASE).
#  - Besser (empfohlen): BACKUP_GPG_EMPFAENGER="<Fingerabdruck>" in der .env setzen und vorher den
#    ÖFFENTLICHEN Backup-Schlüssel auf dem Server importieren (gpg --import backup-oeffentlich.asc).
#    Dann kann der Server Backups nur noch verschlüsseln, aber nicht mehr lesen: Wer den Server
#    übernimmt, kommt nicht an alte Backups. Der geheime Schlüssel liegt nur offline bei Dorian.
#    Anleitung: docs/sicherheit/BETRIEB.md
#
# Einrichtung: siehe docs/HETZNER-EINRICHTUNG.md (Cronjob: jede Nacht 2:30 Uhr)
set -euo pipefail
umask 077

cd "$(dirname "$0")/.."
source .env

: "${STORAGEBOX_USER:?STORAGEBOX_USER fehlt in .env (z. B. u123456)}"
AUFBEWAHRUNG_TAGE="${BACKUP_AUFBEWAHRUNG_TAGE:-30}"
DATEIEN_AUFBEWAHRUNG_TAGE="${BACKUP_DATEIEN_AUFBEWAHRUNG_TAGE:-14}"

if [ -n "${BACKUP_GPG_EMPFAENGER:-}" ]; then
  verschluesseln() { gpg --batch --yes --trust-model always --encrypt --recipient "$BACKUP_GPG_EMPFAENGER" --cipher-algo AES256; }
  ART="öffentlicher Schlüssel ${BACKUP_GPG_EMPFAENGER: -8}"
else
  : "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE fehlt in .env}"
  # Passwort über einen eigenen Datenkanal statt als Programm-Argument (sonst in der Prozessliste sichtbar)
  verschluesseln() { gpg --batch --yes --symmetric --cipher-algo AES256 --pinentry-mode loopback --passphrase-fd 3 3<<<"$BACKUP_PASSPHRASE"; }
  ART="Backup-Passwort"
fi

HEUTE="$(date +%Y-%m-%d)"
LOKAL="./backups"
mkdir -p "$LOKAL/Datenbank" "$LOKAL/Ordner" "$LOKAL/Dateien-verschluesselt"

echo "→ Datenbank sichern (verschlüsselt mit ${ART}) …"
docker compose exec -T db pg_dump -U ozcrm --format=custom ozcrm | verschluesseln \
  > "$LOKAL/Datenbank/ozcrm_${HEUTE}.dump.gpg.teil"
mv "$LOKAL/Datenbank/ozcrm_${HEUTE}.dump.gpg.teil" "$LOKAL/Datenbank/ozcrm_${HEUTE}.dump.gpg"

if [ -d ./daten ]; then
  echo "→ Hochgeladene Dateien verschlüsselt sichern …"
  tar -C . -cf - daten | verschluesseln > "$LOKAL/Dateien-verschluesselt/daten_${HEUTE}.tar.gpg.teil"
  mv "$LOKAL/Dateien-verschluesselt/daten_${HEUTE}.tar.gpg.teil" "$LOKAL/Dateien-verschluesselt/daten_${HEUTE}.tar.gpg"
fi

echo "→ Ordnerstruktur erzeugen …"
docker compose exec -T app sh -c 'umask 027 && node node_modules/tsx/dist/cli.mjs scripts/export-ordner.ts /backups/Ordner'

echo "→ Alte Sicherungen aufräumen (Datenbank älter als ${AUFBEWAHRUNG_TAGE}, Dateien älter als ${DATEIEN_AUFBEWAHRUNG_TAGE} Tage) …"
find "$LOKAL/Datenbank" -name '*.dump.gpg' -mtime +"$AUFBEWAHRUNG_TAGE" -delete
find "$LOKAL/Dateien-verschluesselt" -name '*.tar.gpg' -mtime +"$DATEIEN_AUFBEWAHRUNG_TAGE" -delete
find "$LOKAL" -name '*.teil' -mtime +1 -delete

echo "→ Auf Hetzner Storage Box übertragen …"
# Der alte Ordner "Dateien/" (frühere unverschlüsselte Kopie) wird hier bewusst nicht angefasst.
# Er wird erst nach ausdrücklicher Freigabe gelöscht (docs/sicherheit/BETRIEB.md).
ZIEL="${STORAGEBOX_USER}@${STORAGEBOX_USER}.your-storagebox.de"
rsync -az --delete -e "ssh -p 23 -i ${STORAGEBOX_SCHLUESSEL:-$HOME/.ssh/storagebox}" \
  --exclude 'Dateien/' --exclude '*.teil' "$LOKAL/" "${ZIEL}:OZ-CRM-Backup/"

echo "✓ Backup ${HEUTE} fertig."
