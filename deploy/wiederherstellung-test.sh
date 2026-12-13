#!/usr/bin/env bash
# Wiederherstellungstest: Lässt sich das letzte Backup wirklich zurückspielen, und ist es vollständig?
# (Die "0" in der 3-2-1-1-0-Regel: null Fehler beim regelmäßig GEPRÜFTEN Zurückspielen.)
#
#   bash /opt/oz-crm/deploy/wiederherstellung-test.sh [backup-datei.dump.gpg]
#
# Was passiert (die echte Datenbank und die echten Dateien werden NICHT verändert):
#  1. Prüfsumme des neuesten Datenbank-Backups gegen die beim Backup notierte Prüfsumme.
#  2. Entschlüsseln und Einspielen in eine WEGWERF-Datenbank (eigener Container ohne Netzwerk).
#  3. Vollständigkeit: alle Tabellen da, Schema-Stand (Migrationen) gleich wie live, mindestens ein Benutzer,
#     Anzahl der Einträge je Tabelle Backup gegen live (nur Zahlen, keine Inhalte).
#  4. Protokoll-Kette: Der beim Backup notierte Anker (Nummer + Hash) steht genauso im Backup und in der
#     Live-Datenbank. So fällt auf, wenn das Änderungsprotokoll nachträglich umgeschrieben wurde.
#  5. Datei-Archiv: Prüfsumme, entschlüsseln, Archiv lesbar, Anzahl der Dateien.
#  6. Gemessene Dauer und Ergebnis als Nachweis in backups/status/wiederherstellung.json
#     (die Sicherheitslage im CRM zeigt das an). Danach wird der Wegwerf-Container gelöscht.
#
# Entschlüsseln:
#  - mit BACKUP_PASSPHRASE aus der .env (Standard), oder
#  - bei BACKUP_GPG_EMPFAENGER: mit dem geheimen Backup-Schlüssel. Der liegt absichtlich NICHT auf
#    dem Server; den Test dann auf einem eigenen Rechner mit Docker oder kurzzeitig mit importiertem
#    Schlüssel durchführen (docs/sicherheit/BETRIEB.md).
#
# Für einen lokalen Probelauf ohne echte Live-Datenbank: LIVE_VERGLEICH=aus
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
source .env

START_SEK=$(date +%s)
SCHRITT="Start"
STATUS_DIR="./backups/status"
install -d -m 755 "$STATUS_DIR"
status_schreiben() {
  local ergebnis="$1"; shift
  local felder="" f
  for f in "$@"; do felder="${felder}, ${f}"; done
  printf '{"art": "wiederherstellung", "zeit": "%s", "ergebnis": "%s", "schritt": "%s", "dauerSekunden": %s%s}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$ergebnis" "$SCHRITT" "$(( $(date +%s) - START_SEK ))" "$felder" > "$STATUS_DIR/wiederherstellung.json.teil"
  chmod 644 "$STATUS_DIR/wiederherstellung.json.teil" && mv "$STATUS_DIR/wiederherstellung.json.teil" "$STATUS_DIR/wiederherstellung.json"
}
fehlschlag() { echo "✗ $1"; SCHRITT="$1"; trap - ERR; status_schreiben fehler; exit 1; }
trap 'status_schreiben fehler' ERR

DATEI="${1:-$(ls -1t backups/Datenbank/*.dump.gpg 2>/dev/null | head -1 || true)}"
[ -n "$DATEI" ] && [ -f "$DATEI" ] || fehlschlag "Kein Backup gefunden (backups/Datenbank/*.dump.gpg)"
TAG="$(basename "$DATEI" | sed -n 's/^ozcrm_\([0-9-]*\)\.dump\.gpg$/\1/p')"
echo "→ Prüfe Backup: $DATEI ($(du -h "$DATEI" | cut -f1), Stand $(date -r "$DATEI" '+%d.%m.%Y %H:%M'))"

NAME="oz-wiederherstellung-test-$$"
ARBEIT="$(mktemp -d)"
aufraeumen() { docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -rf "$ARBEIT"; }
trap aufraeumen EXIT

entschluesseln() { # $1 = Datei, Ausgabe auf stdout
  if [ -n "${BACKUP_GPG_EMPFAENGER:-}" ] && [ -z "${BACKUP_PASSPHRASE_TEST:-}" ]; then
    gpg --batch --yes --decrypt "$1"
  else
    local pass="${BACKUP_PASSPHRASE_TEST:-${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE fehlt}}"
    gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --decrypt "$1" 3<<<"$pass"
  fi
}

# 1. Prüfsumme
SCHRITT="Prüfsumme Datenbank"
PRUEFSUMME="nicht notiert"
LISTE="backups/Pruefsummen/pruefsummen_${TAG}.txt"
if [ -n "$TAG" ] && [ -f "$LISTE" ]; then
  SOLL=$(awk -v d="Datenbank/ozcrm_${TAG}.dump.gpg" '$2==d{print $1}' "$LISTE")
  IST=$(sha256sum "$DATEI" | cut -d' ' -f1)
  [ -n "$SOLL" ] && [ "$SOLL" = "$IST" ] || fehlschlag "Prüfsumme der Datenbank-Sicherung stimmt nicht (Datei beschädigt oder ausgetauscht)"
  PRUEFSUMME="gleich"
  echo "✓ Prüfsumme stimmt mit der beim Backup notierten überein"
else
  echo "  Hinweis: keine Prüfsummen-Liste für dieses Backup (ältere Backups haben noch keine)."
fi

# 2. Entschlüsseln und einspielen
SCHRITT="Entschlüsseln"
echo "→ Entschlüsseln …"
T0=$(date +%s)
entschluesseln "$DATEI" > "$ARBEIT/db.dump"

SCHRITT="Wegwerf-Datenbank starten"
echo "→ Wegwerf-Datenbank starten (ohne Netzwerk) …"
docker run -d --name "$NAME" --network none --security-opt no-new-privileges:true \
  -e POSTGRES_PASSWORD=wegwerf -e POSTGRES_USER=ozcrm -e POSTGRES_DB=ozcrm \
  -v "$ARBEIT/db.dump:/tmp/db.dump:ro" postgres:16 >/dev/null
for _ in $(seq 1 60); do docker exec "$NAME" pg_isready -U ozcrm >/dev/null 2>&1 && break; sleep 1; done
sleep 2

SCHRITT="Einspielen"
echo "→ Backup einspielen …"
docker exec "$NAME" pg_restore -U ozcrm -d ozcrm --no-owner --exit-on-error /tmp/db.dump
WIEDERHERSTELLUNG_SEK=$(( $(date +%s) - T0 ))
echo "✓ Eingespielt in ${WIEDERHERSTELLUNG_SEK} Sekunden (Entschlüsseln + Einspielen)"

# 3. Vollständigkeit
SCHRITT="Vollständigkeit"
backup_sql() { docker exec "$NAME" psql -U ozcrm -d ozcrm -At -F ' ' -c "$1"; }
live_sql() { docker compose exec -T db psql -U ozcrm -d ozcrm -At -F ' ' -c "$1"; }
ZAEHLEN="select table_name, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', table_name), false, true, '')))[1]::text::int
         from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1"
backup_sql "$ZAEHLEN" > "$ARBEIT/backup.txt"
TABELLEN=$(wc -l < "$ARBEIT/backup.txt")
ZEILEN=$(awk '{s+=$2} END {print s+0}' "$ARBEIT/backup.txt")
[ "$TABELLEN" -ge 5 ] || fehlschlag "Backup enthält nur $TABELLEN Tabellen"
BENUTZER=$(backup_sql 'select count(*) from "Benutzer"')
[ "$BENUTZER" -ge 1 ] || fehlschlag "Backup enthält keinen Benutzer"
MIG_BACKUP=$(backup_sql 'select count(*) from "_prisma_migrations" where finished_at is not null')

if [ "${LIVE_VERGLEICH:-an}" != "aus" ]; then
  live_sql "$ZAEHLEN" > "$ARBEIT/live.txt"
  MIG_LIVE=$(live_sql 'select count(*) from "_prisma_migrations" where finished_at is not null')
  echo
  printf '%-34s %10s %10s\n' "Tabelle" "Backup" "Live jetzt"
  join -a1 -a2 -e "-" -o 0,1.2,2.2 "$ARBEIT/backup.txt" "$ARBEIT/live.txt" | while read -r t b l; do
    printf '%-34s %10s %10s\n' "$t" "$b" "$l"
  done
  echo
  FEHLT=$(join -v2 "$ARBEIT/backup.txt" "$ARBEIT/live.txt" | wc -l)
  [ "$FEHLT" -eq 0 ] || echo "  Hinweis: $FEHLT Tabelle(n) gibt es live, aber nicht im Backup (neue Migration seit dem Backup?)."
  SCHEMA=$([ "$MIG_BACKUP" = "$MIG_LIVE" ] && echo "gleich" || echo "abweichend ($MIG_BACKUP/$MIG_LIVE)")
else
  SCHEMA="nicht verglichen"
fi
echo "✓ $TABELLEN Tabellen, $ZEILEN Einträge, $BENUTZER Benutzer, Schema-Stand: $SCHEMA"

# 4. Protokoll-Kette gegen den Anker vom Backup-Tag
SCHRITT="Protokoll-Kette"
KETTE="kein Anker"
ANKER="backups/Kettenanker/anker_${TAG}.json"
if [ -n "$TAG" ] && [ -f "$ANKER" ]; then
  SEQ=$(sed -n 's/.*"seq":\([0-9]*\).*/\1/p' "$ANKER")
  HASH=$(sed -n 's/.*"hash":"\([0-9a-f]*\)".*/\1/p' "$ANKER")
  if [ -z "$SEQ" ] || [ "$SEQ" = "0" ] || [ -z "$HASH" ]; then
    KETTE="leer"
  else
    IM_BACKUP=$(backup_sql "select hash from \"Protokoll\" where seq = $SEQ")
    # Der Anker wird kurz NACH dem Datenbank-Dump geschrieben: im Backup kann der Eintrag also noch fehlen
    if [ -n "$IM_BACKUP" ] && [ "$IM_BACKUP" != "$HASH" ]; then fehlschlag "Protokoll-Kette im Backup passt nicht zum Anker (Nr. $SEQ)"; fi
    if [ "${LIVE_VERGLEICH:-an}" != "aus" ]; then
      LIVE=$(live_sql "select hash from \"Protokoll\" where seq = $SEQ")
      if [ -n "$LIVE" ] && [ "$LIVE" != "$HASH" ]; then fehlschlag "Protokoll-Kette LIVE passt nicht zum Anker vom ${TAG} (Nr. $SEQ): mögliches Umschreiben, bitte melden"; fi
    fi
    KETTE="passt"
    echo "✓ Protokoll-Kette passt zum Anker vom ${TAG} (bis Nr. $SEQ)"
  fi
else
  echo "  Hinweis: kein Ketten-Anker für dieses Backup (ältere Backups haben noch keinen)."
fi

# 5. Datei-Archiv
SCHRITT="Datei-Archiv"
ARCHIV="backups/Dateien-verschluesselt/daten_${TAG}.tar.gpg"
[ -f "$ARCHIV" ] || ARCHIV="$(ls -1t backups/Dateien-verschluesselt/*.tar.gpg 2>/dev/null | head -1 || true)"
DATEIEN="-1"
ARCHIV_PRUEFSUMME="nicht notiert"
if [ -n "$ARCHIV" ] && [ -f "$ARCHIV" ]; then
  if [ -f "$LISTE" ]; then
    SOLL=$(awk -v d="${ARCHIV#backups/}" '$2==d{print $1}' "$LISTE")
    if [ -n "$SOLL" ]; then
      [ "$SOLL" = "$(sha256sum "$ARCHIV" | cut -d' ' -f1)" ] || fehlschlag "Prüfsumme des Datei-Archivs stimmt nicht"
      ARCHIV_PRUEFSUMME="gleich"
    fi
  fi
  entschluesseln "$ARCHIV" > "$ARBEIT/daten.tar"
  DATEIEN=$(tar -tf "$ARBEIT/daten.tar" | grep -vc '/$' || true)
  rm -f "$ARBEIT/daten.tar"
  echo "✓ Datei-Archiv lesbar: $DATEIEN Dateien ($(basename "$ARCHIV"))"
else
  echo "  Hinweis: kein Datei-Archiv vorhanden (noch keine hochgeladenen Dateien?)."
fi

SCHRITT="Fertig"
trap - ERR
status_schreiben ok "\"backupDatei\": \"$(basename "$DATEI")\"" "\"wiederherstellungSekunden\": $WIEDERHERSTELLUNG_SEK" \
  "\"tabellen\": $TABELLEN" "\"zeilen\": $ZEILEN" "\"benutzer\": $BENUTZER" "\"schema\": \"$SCHEMA\"" \
  "\"pruefsumme\": \"$PRUEFSUMME\"" "\"kette\": \"$KETTE\"" "\"dateien\": $DATEIEN" "\"archivPruefsumme\": \"$ARCHIV_PRUEFSUMME\""
echo
echo "✓ Wiederherstellung erfolgreich: Datenbank in ${WIEDERHERSTELLUNG_SEK} s, insgesamt $(( $(date +%s) - START_SEK )) s."
echo "  Kleine Unterschiede zur Live-Datenbank sind normal (Einträge seit dem Backup)."
echo "  Nachweis gespeichert: backups/status/wiederherstellung.json"
