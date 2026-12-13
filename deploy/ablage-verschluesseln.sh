#!/usr/bin/env bash
# Vorhandene Belege und Anhänge (daten/) verschlüsseln und verschlüsselte Datenbank-Felder ins neue
# Format mit Schlüsselkennung bringen. Neue Uploads werden seit dem Update ohnehin verschlüsselt.
# Auch für einen späteren Schlüsselwechsel (docs/sicherheit/BETRIEB.md, Abschnitt "Schlüsselwechsel").
#
#   cd /opt/oz-crm && bash deploy/ablage-verschluesseln.sh
#
# Vorher: Wiederherstellungspunkt (Datenbank-Dump + Kopie von daten/ unter /root, nur für root lesbar).
# Zurück (falls nötig): Ordner daten/ aus der Kopie zurückspielen, Datenbank aus dem Dump.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
STEMPEL="$(date +%Y%m%d-%H%M%S)"
LOG="/root/ablage-verschluesseln-${STEMPEL}.log"
exec > >(tee -a "$LOG") 2>&1
blau() { printf '\n\033[1;34m%s\033[0m\n' "$*"; }
SKRIPT="node node_modules/tsx/dist/cli.mjs scripts/schluessel-rotieren.ts"

blau "1/4 Wiederherstellungspunkt …"
docker compose exec -T db pg_dump -U ozcrm --format=custom ozcrm > "/root/oz-crm-db-vor-verschluesselung-${STEMPEL}.dump"
tar -C . -cf "/root/oz-crm-daten-vor-verschluesselung-${STEMPEL}.tar" daten
echo "✓ Datenbank und daten/ gesichert (unter /root, nur für root lesbar)"

blau "2/4 Probelauf (ändert nichts) …"
docker compose exec -T app $SKRIPT

blau "3/4 Verschlüsseln …"
docker compose exec -T app $SKRIPT --ausfuehren

blau "4/4 Kontrolle …"
if docker compose exec -T app $SKRIPT | tee /dev/stderr | grep -q "Alles mit dem aktuellen Schlüssel"; then
  echo; echo "== FERTIG. Protokoll: $LOG"
  echo "Die Kopie /root/oz-crm-daten-vor-verschluesselung-${STEMPEL}.tar enthält die Dateien noch unverschlüsselt:"
  echo "nach ein paar Tagen ohne Probleme löschen (rm /root/oz-crm-daten-vor-verschluesselung-*.tar)."
else
  echo; echo "== PROBLEM: bitte Screenshot an Claude. Protokoll: $LOG"; exit 1
fi
