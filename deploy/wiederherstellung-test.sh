#!/usr/bin/env bash
# Wiederherstellungstest: Lässt sich das letzte Datenbank-Backup wirklich zurückspielen?
# (Die "0" in der 3-2-1-1-0-Regel: null Fehler beim regelmäßig GEPRÜFTEN Zurückspielen.)
#
#   bash /opt/oz-crm/deploy/wiederherstellung-test.sh [backup-datei.dump.gpg]
#
# Was passiert:
#  1. Das neueste Backup aus backups/Datenbank wird entschlüsselt.
#  2. Es wird in eine WEGWERF-Datenbank eingespielt (eigener Container ohne Netzwerk).
#     Die echte Datenbank wird dabei nicht verändert, nur zum Vergleich gezählt.
#  3. Anzahl der Einträge je Tabelle: Backup gegen echte Datenbank. Es werden nur Zahlen
#     angezeigt, keine Inhalte (keine Kundendaten im Protokoll).
#  4. Der Wegwerf-Container wird gelöscht.
#
# Entschlüsseln:
#  - mit BACKUP_PASSPHRASE aus der .env (Standard), oder
#  - bei BACKUP_GPG_EMPFAENGER: mit dem geheimen Backup-Schlüssel. Der liegt absichtlich NICHT auf
#    dem Server; den Test dann auf einem eigenen Rechner mit Docker oder kurzzeitig mit importiertem
#    Schlüssel durchführen (docs/sicherheit/BETRIEB.md).
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
source .env

DATEI="${1:-$(ls -1t backups/Datenbank/*.dump.gpg 2>/dev/null | head -1 || true)}"
[ -n "$DATEI" ] && [ -f "$DATEI" ] || { echo "✗ Kein Backup gefunden (backups/Datenbank/*.dump.gpg)."; exit 1; }
echo "→ Prüfe Backup: $DATEI ($(du -h "$DATEI" | cut -f1), Stand $(date -r "$DATEI" '+%d.%m.%Y %H:%M'))"

NAME="oz-wiederherstellung-test-$$"
ARBEIT="$(mktemp -d)"
aufraeumen() { docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -rf "$ARBEIT"; }
trap aufraeumen EXIT

echo "→ Entschlüsseln …"
if [ -n "${BACKUP_GPG_EMPFAENGER:-}" ] && [ -z "${BACKUP_PASSPHRASE_TEST:-}" ]; then
  gpg --batch --yes --decrypt "$DATEI" > "$ARBEIT/db.dump"
else
  PASS="${BACKUP_PASSPHRASE_TEST:-${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE fehlt}}"
  gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --decrypt "$DATEI" 3<<<"$PASS" > "$ARBEIT/db.dump"
fi

echo "→ Wegwerf-Datenbank starten (ohne Netzwerk) …"
docker run -d --name "$NAME" --network none --security-opt no-new-privileges:true \
  -e POSTGRES_PASSWORD=wegwerf -e POSTGRES_USER=ozcrm -e POSTGRES_DB=ozcrm \
  -v "$ARBEIT/db.dump:/tmp/db.dump:ro" postgres:16 >/dev/null
for _ in $(seq 1 60); do docker exec "$NAME" pg_isready -U ozcrm >/dev/null 2>&1 && break; sleep 1; done
sleep 2

echo "→ Backup einspielen …"
docker exec "$NAME" pg_restore -U ozcrm -d ozcrm --no-owner --exit-on-error /tmp/db.dump

ZAEHLEN="select table_name, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', table_name), false, true, '')))[1]::text::int
         from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1"
docker exec "$NAME" psql -U ozcrm -d ozcrm -At -F ' ' -c "$ZAEHLEN" > "$ARBEIT/backup.txt"
docker compose exec -T db psql -U ozcrm -d ozcrm -At -F ' ' -c "$ZAEHLEN" > "$ARBEIT/live.txt"

echo
printf '%-34s %10s %10s\n' "Tabelle" "Backup" "Live jetzt"
join -a1 -a2 -e "-" -o 0,1.2,2.2 "$ARBEIT/backup.txt" "$ARBEIT/live.txt" | while read -r t b l; do
  printf '%-34s %10s %10s\n' "$t" "$b" "$l"
done
TABELLEN=$(wc -l < "$ARBEIT/backup.txt")
LEER=$(awk '$2==0' "$ARBEIT/backup.txt" | wc -l)
echo
if [ "$TABELLEN" -lt 5 ]; then
  echo "✗ Backup enthält nur $TABELLEN Tabellen: bitte prüfen!"; exit 1
fi
echo "✓ Wiederherstellung erfolgreich: $TABELLEN Tabellen eingespielt ($LEER davon leer)."
echo "  Kleine Unterschiede zur Live-Datenbank sind normal (Einträge seit dem Backup)."
