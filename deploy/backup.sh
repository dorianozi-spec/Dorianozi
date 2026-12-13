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
# Nachweis (Abschnitt 16/21 der Produktionsfreigabe): Am Ende steht in backups/status/backup.json, ob der Lauf
# geklappt hat, wann, wie lange er dauerte, die Prüfsumme der Datenbank-Sicherung und ob die Kopie auf der
# Storage Box dieselbe Prüfsumme hat. Die Sicherheitslage im CRM zeigt das an. Schlägt ein Schritt fehl,
# steht dort "fehler" mit dem Namen des Schritts (keine Inhalte, keine Geheimnisse).
#
# Einrichtung: siehe docs/HETZNER-EINRICHTUNG.md (Cronjob: jede Nacht 2:30 Uhr)
set -euo pipefail
umask 077

cd "$(dirname "$0")/.."
source .env

START_SEK=$(date +%s)
SCHRITT="Start"
STATUS_DIR="./backups/status"
install -d -m 755 "$STATUS_DIR"
status_schreiben() { # $1 = ok|fehler, danach weitere JSON-Felder (nur Zahlen, Prüfsummen, feste Texte)
  local ergebnis="$1"; shift
  local felder="" f
  for f in "$@"; do felder="${felder}, ${f}"; done
  printf '{"art": "backup", "zeit": "%s", "ergebnis": "%s", "schritt": "%s", "dauerSekunden": %s%s}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$ergebnis" "$SCHRITT" "$(( $(date +%s) - START_SEK ))" "$felder" > "$STATUS_DIR/backup.json.teil"
  chmod 644 "$STATUS_DIR/backup.json.teil" && mv "$STATUS_DIR/backup.json.teil" "$STATUS_DIR/backup.json"
}
trap 'status_schreiben fehler' ERR

: "${STORAGEBOX_USER:?STORAGEBOX_USER fehlt in .env (z. B. u123456)}"
AUFBEWAHRUNG_TAGE="${BACKUP_AUFBEWAHRUNG_TAGE:-30}"
DATEIEN_AUFBEWAHRUNG_TAGE="${BACKUP_DATEIEN_AUFBEWAHRUNG_TAGE:-14}"

if [ -n "${BACKUP_GPG_EMPFAENGER:-}" ]; then
  verschluesseln() { gpg --batch --yes --trust-model always --encrypt --recipient "$BACKUP_GPG_EMPFAENGER" --cipher-algo AES256; }
  ART="öffentlicher Schlüssel ${BACKUP_GPG_EMPFAENGER: -8}"
  MODUS="oeffentlicher-schluessel"
else
  : "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE fehlt in .env}"
  # Passwort über einen eigenen Datenkanal statt als Programm-Argument (sonst in der Prozessliste sichtbar)
  verschluesseln() { gpg --batch --yes --symmetric --cipher-algo AES256 --pinentry-mode loopback --passphrase-fd 3 3<<<"$BACKUP_PASSPHRASE"; }
  ART="Backup-Passwort"
  MODUS="passwort"
fi

HEUTE="$(date +%Y-%m-%d)"
LOKAL="./backups"
mkdir -p "$LOKAL/Datenbank" "$LOKAL/Dateien-verschluesselt" "$LOKAL/Pruefsummen"
# Die Ordnerstruktur schreibt die App (Benutzer 1000 im Container), deshalb muss der Ordner ihr gehören
[ -d "$LOKAL/Ordner" ] || install -d -o 1000 -g 1000 -m 750 "$LOKAL/Ordner"

# Lösch-Automatik (Datenschutz-Modul) vor dem Sichern, damit Fälliges gar nicht erst ins Backup kommt.
# Tut nur etwas, wenn sie im CRM auf "automatisch" steht; sonst schreibt sie nur eine Vorschau.
SCHRITT="Lösch-Automatik"
if [ -f scripts/aufbewahrung.ts ]; then
  echo "→ Lösch-Automatik …"
  docker compose exec -T app node node_modules/tsx/dist/cli.mjs scripts/aufbewahrung.ts || echo "Lösch-Automatik: Fehler (Backup läuft trotzdem weiter)"
fi

SCHRITT="Datenbank sichern"
echo "→ Datenbank sichern (verschlüsselt mit ${ART}) …"
docker compose exec -T db pg_dump -U ozcrm --format=custom ozcrm | verschluesseln \
  > "$LOKAL/Datenbank/ozcrm_${HEUTE}.dump.gpg.teil"
mv "$LOKAL/Datenbank/ozcrm_${HEUTE}.dump.gpg.teil" "$LOKAL/Datenbank/ozcrm_${HEUTE}.dump.gpg"

SCHRITT="Dateien sichern"
DATEIEN_ANZAHL=0
if [ -d ./daten ]; then
  DATEIEN_ANZAHL=$(find ./daten -type f ! -name '*.teil' | wc -l)
  echo "→ Hochgeladene Dateien verschlüsselt sichern ($DATEIEN_ANZAHL Dateien) …"
  tar -C . -cf - daten | verschluesseln > "$LOKAL/Dateien-verschluesselt/daten_${HEUTE}.tar.gpg.teil"
  mv "$LOKAL/Dateien-verschluesselt/daten_${HEUTE}.tar.gpg.teil" "$LOKAL/Dateien-verschluesselt/daten_${HEUTE}.tar.gpg"
fi

SCHRITT="Prüfsummen"
# Prüfsummen der verschlüsselten Sicherungen: der Wiederherstellungstest erkennt damit beschädigte oder
# ausgetauschte Dateien, und nach der Übertragung wird die Kopie auf der Storage Box damit verglichen.
DB_DATEI="Datenbank/ozcrm_${HEUTE}.dump.gpg"
DB_SHA=$(sha256sum "$LOKAL/$DB_DATEI" | cut -d' ' -f1)
DB_GROESSE=$(stat -c %s "$LOKAL/$DB_DATEI")
( cd "$LOKAL" && sha256sum "$DB_DATEI" $( [ -f "Dateien-verschluesselt/daten_${HEUTE}.tar.gpg" ] && echo "Dateien-verschluesselt/daten_${HEUTE}.tar.gpg" ) ) \
  > "$LOKAL/Pruefsummen/pruefsummen_${HEUTE}.txt"

SCHRITT="Ordnerstruktur"
echo "→ Ordnerstruktur erzeugen …"
docker compose exec -T app sh -c 'umask 027 && node node_modules/tsx/dist/cli.mjs scripts/export-ordner.ts /backups/Ordner'

# Lösch-Journal (Datenschutz-Modul): nur Tabelle, Datensatz-ID, Datum und Grund-Kategorie, keine Namen oder Inhalte.
# Wird nach dem Einspielen eines alten Backups angewendet, damit Gelöschtes gelöscht bleibt (docs/sicherheit/BETRIEB.md).
SCHRITT="Lösch-Journal"
if [ -f scripts/loeschjournal-export.ts ]; then
  echo "→ Lösch-Journal exportieren …"
  docker compose exec -T app sh -c 'umask 027 && node node_modules/tsx/dist/cli.mjs scripts/loeschjournal-export.ts /backups/Loeschjournal'
fi

# Kopf der Protokoll-Hash-Kette als datierte Datei (externer Anker gegen nachträgliches Umschreiben)
SCHRITT="Ketten-Anker"
if [ -f scripts/ketten-anker.ts ]; then
  echo "→ Anker der Protokoll-Kette sichern …"
  # Ein Fehler hier (z. B. beschädigte Kette) darf das Backup nicht verhindern: er steht in der Sicherheitslage.
  docker compose exec -T app sh -c 'umask 027 && node node_modules/tsx/dist/cli.mjs scripts/ketten-anker.ts /backups/Kettenanker' \
    || echo "Ketten-Anker/Prüfung meldet einen Fehler (siehe CRM › Sicherheit › Sicherheitslage). Backup läuft weiter."
fi

SCHRITT="Aufräumen"
echo "→ Alte Sicherungen aufräumen (Datenbank älter als ${AUFBEWAHRUNG_TAGE}, Dateien älter als ${DATEIEN_AUFBEWAHRUNG_TAGE} Tage) …"
find "$LOKAL/Datenbank" -name '*.dump.gpg' -mtime +"$AUFBEWAHRUNG_TAGE" -delete
find "$LOKAL/Dateien-verschluesselt" -name '*.tar.gpg' -mtime +"$DATEIEN_AUFBEWAHRUNG_TAGE" -delete
find "$LOKAL/Pruefsummen" -name '*.txt' -mtime +"$AUFBEWAHRUNG_TAGE" -delete
find "$LOKAL" -name '*.teil' -mtime +1 -delete

SCHRITT="Übertragung Storage Box"
echo "→ Auf Hetzner Storage Box übertragen …"
# Der alte Ordner "Dateien/" (frühere unverschlüsselte Kopie) wird hier bewusst nicht angefasst.
# Er wird erst nach ausdrücklicher Freigabe gelöscht (docs/sicherheit/BETRIEB.md).
ZIEL="${STORAGEBOX_USER}@${STORAGEBOX_USER}.your-storagebox.de"
SSH_BEFEHL="ssh -p 23 -i ${STORAGEBOX_SCHLUESSEL:-$HOME/.ssh/storagebox}"
PAPIERKORB_TAGE=30

# 1) Verschlüsselte Sicherungen, Prüfsummen, Anker und Lösch-Journal: genau wie lokal (Aufbewahrung regelt das
#    Aufräumen oben). Der Status-Ordner bleibt lokal (er wird erst am Ende geschrieben).
rsync -az --delete -e "$SSH_BEFEHL" \
  --exclude '/Dateien/' --exclude '/Ordner/' --exclude '/Papierkorb/' --exclude '/status/' --exclude '*.teil' \
  "$LOKAL/" "${ZIEL}:OZ-CRM-Backup/"

# Kopie auf der Storage Box prüfen: gleiche Prüfsumme wie lokal? (Die Storage Box kennt sha256sum.)
SCHRITT="Prüfung Storage Box"
FERN_SHA=$($SSH_BEFEHL "$ZIEL" sha256sum "OZ-CRM-Backup/$DB_DATEI" 2>/dev/null | cut -d' ' -f1 || true)
if [ "$FERN_SHA" = "$DB_SHA" ]; then
  FERN="gleich"
  echo "✓ Kopie auf der Storage Box geprüft (gleiche Prüfsumme)"
else
  FERN="abweichend"
  echo "✗ Kopie auf der Storage Box hat eine andere Prüfsumme oder fehlt"
  false
fi

# 2) Lesbare Ordnerstruktur: was im CRM gelöscht oder geändert wurde, kommt erst in den Papierkorb
#    (Papierkorb/<Datum>/Ordner/…) und wird dort nach höchstens ${PAPIERKORB_TAGE} Tagen endgültig gelöscht.
SCHRITT="Ordnerstruktur übertragen"
rsync -az --delete --backup --backup-dir="Papierkorb/${HEUTE}" -e "$SSH_BEFEHL" \
  --include '/Ordner/***' --exclude '*' \
  "$LOKAL/" "${ZIEL}:OZ-CRM-Backup/"

SCHRITT="Papierkorb aufräumen"
echo "→ Papierkorb auf der Storage Box aufräumen (älter als ${PAPIERKORB_TAGE} Tage) …"
# Die Storage Box kennt kein "find"; deshalb mit rsync: ein leerer Ordner wird mit --delete auf den Papierkorb
# übertragen, geschützt (P) sind nur die Tagesordner der letzten ${PAPIERKORB_TAGE} Tage.
LEER="$(mktemp -d)"
SCHUTZ=()
for i in $(seq 0 "$PAPIERKORB_TAGE"); do SCHUTZ+=(--filter "P /$(date -d "-${i} day" +%Y-%m-%d)/"); done
rsync -r --delete "${SCHUTZ[@]}" -e "$SSH_BEFEHL" "$LEER/" "${ZIEL}:OZ-CRM-Backup/Papierkorb/" || \
  echo "Hinweis: Papierkorb noch nicht vorhanden oder nicht erreichbar – wird beim nächsten Lauf aufgeräumt."
rmdir "$LEER"

# Unveränderliche Kopien: Sind auf der Storage Box Snapshots sichtbar? (Nur Anzahl; Einschalten in der Hetzner Console,
# dort auch "Snapshot-Verzeichnis anzeigen". Der Server kann Snapshots nicht löschen.)
# Über SSH (Port 23) liegt das Verzeichnis laut Hetzner unter /home/.zfs/snapshot.
SNAPSHOTS=$($SSH_BEFEHL "$ZIEL" ls /home/.zfs/snapshot 2>/dev/null | grep -c . || true)
[ "${SNAPSHOTS:-0}" -gt 0 ] || SNAPSHOTS=$($SSH_BEFEHL "$ZIEL" ls .zfs/snapshot 2>/dev/null | grep -c . || true)

SCHRITT="Fertig"
trap - ERR
status_schreiben ok "\"verschluesselung\": \"$MODUS\"" "\"datenbankDatei\": \"$DB_DATEI\"" "\"datenbankBytes\": $DB_GROESSE" \
  "\"datenbankSha256\": \"$DB_SHA\"" "\"dateienAnzahl\": $DATEIEN_ANZAHL" "\"storageBox\": \"$FERN\"" "\"snapshots\": ${SNAPSHOTS:-0}"
echo "✓ Backup ${HEUTE} fertig."

# Server-Prüfung (nur lesen): SSH, Ports, Updates, Rechte, VPN, Container, Speicher → backups/status/server.json
if [ -f deploy/server-pruefen.sh ]; then
  bash deploy/server-pruefen.sh > /dev/null 2>&1 || echo "Hinweis: Server-Prüfung konnte nicht vollständig laufen."
fi
