#!/usr/bin/env bash
# Eigener Datenbank-Zugang für die App (geringste Rechte). Nur nach ausdrücklicher Freigabe ausführen.
#
#   bash deploy/db-rollen.sh pruefen      # zeigt nur an, ändert nichts
#   bash deploy/db-rollen.sh einrichten   # Rolle oz_app anlegen, App umstellen, bei Problemen automatisch zurück
#   bash deploy/db-rollen.sh migrieren    # Schemaänderungen nach einem Update (mit dem Besitzer-Zugang)
#   bash deploy/db-rollen.sh zurueck      # App wieder mit dem Hauptbenutzer verbinden
#
# Warum: Heute meldet sich die App als Datenbank-Superuser "ozcrm" an. Wer die App übernimmt, könnte damit
# die Schutz-Trigger des Änderungsprotokolls abschalten, Tabellen löschen oder Serverbefehle ausführen.
# Die Rolle oz_app darf nur Daten lesen und schreiben: keine Tabellen anlegen/ändern/löschen, keine Trigger
# abschalten, kein TRUNCATE, kein Superuser. Migrationen laufen mit dem Besitzer-Zugang
# (MIGRATIONS_DATABASE_URL in der .env), den die App selbst nicht sieht (docker-compose.yml leert ihn).
#
# Ablauf nach einem Update, sobald die Rolle eingerichtet ist:
#   git pull && docker compose build app && bash deploy/db-rollen.sh migrieren && docker compose up -d app
set -euo pipefail
umask 077

cd "$(dirname "$0")/.."
source .env
ROLLE=oz_app
STEMPEL=$(date +%Y%m%d-%H%M%S)
psql_db() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -U ozcrm -d ozcrm "$@"; }
fehler() { echo "✗ $*" >&2; exit 1; }

env_setzen() { # $1 Name, $2 Wert
  if grep -q "^$1=" .env; then
    local tmp; tmp=$(mktemp)
    awk -v n="$1" -v w="$2" 'BEGIN{FS=OFS="="} $1==n{print n "=\"" w "\""; next} {print}' .env > "$tmp"
    cat "$tmp" > .env && rm -f "$tmp"
  else
    printf '%s="%s"\n' "$1" "$2" >> .env
  fi
}

warte_gesund() {
  local i
  for i in $(seq 1 40); do
    if [ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q app)" 2>/dev/null)" = "healthy" ]; then return 0; fi
    sleep 5
  done
  return 1
}

case "${1:-}" in
  pruefen)
    psql_db -At -c "SELECT 'Rolle ${ROLLE} vorhanden: ' || CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${ROLLE}') THEN 'ja' ELSE 'nein' END"
    case "$DATABASE_URL" in *"//${ROLLE}:"*) echo "DATABASE_URL der App: Rolle ${ROLLE} (eingerichtet)";; *) echo "DATABASE_URL der App: Hauptbenutzer (noch nicht umgestellt)";; esac
    ;;

  einrichten)
    case "$DATABASE_URL" in *"//${ROLLE}:"*) echo "Schon eingerichtet."; exit 0;; esac
    echo "→ Sicherung von Datenbank und .env …"
    docker compose exec -T db pg_dump -U ozcrm --format=custom ozcrm > "/root/oz-crm-db-vor-dbrolle-${STEMPEL}.dump"
    [ -s "/root/oz-crm-db-vor-dbrolle-${STEMPEL}.dump" ] || fehler "Sicherung leer, abgebrochen."
    cp -p .env "/root/oz-crm-env-vor-dbrolle-${STEMPEL}"
    PW=$(openssl rand -hex 32)
    echo "→ Rolle ${ROLLE} anlegen und Rechte setzen …"
    if [ "$(psql_db -At -c "SELECT 1 FROM pg_roles WHERE rolname = '${ROLLE}'")" != "1" ]; then
      psql_db -q -c "CREATE ROLE ${ROLLE} LOGIN"
    fi
    psql_db -q -v pw="$PW" <<SQL
ALTER ROLE ${ROLLE} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 60 PASSWORD :'pw';
GRANT CONNECT ON DATABASE ozcrm TO ${ROLLE};
GRANT USAGE ON SCHEMA public TO ${ROLLE};
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${ROLLE};
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${ROLLE};
REVOKE INSERT, UPDATE, DELETE ON "_prisma_migrations" FROM ${ROLLE};
ALTER DEFAULT PRIVILEGES FOR ROLE ozcrm IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${ROLLE};
ALTER DEFAULT PRIVILEGES FOR ROLE ozcrm IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ${ROLLE};
SQL
    BESITZER_URL="$DATABASE_URL"
    env_setzen MIGRATIONS_DATABASE_URL "$BESITZER_URL"
    env_setzen DATABASE_URL "postgresql://${ROLLE}:${PW}@db:5432/ozcrm"
    echo "→ App mit eigener Rolle starten …"
    docker compose up -d app
    if warte_gesund; then
      echo "✓ App läuft mit Rolle ${ROLLE}. Bitte im CRM anmelden und unter Sicherheit › Sicherheitslage prüfen."
      echo "  Sicherungen: /root/oz-crm-db-vor-dbrolle-${STEMPEL}.dump und /root/oz-crm-env-vor-dbrolle-${STEMPEL}"
    else
      echo "✗ App wird nicht gesund. Automatisch zurück zum vorherigen Zugang …"
      cp -p "/root/oz-crm-env-vor-dbrolle-${STEMPEL}" .env
      docker compose up -d app
      docker compose logs --tail 30 app || true
      fehler "Zurückgestellt. Bitte Ausgabe oben schicken."
    fi
    ;;

  migrieren)
    URL="${MIGRATIONS_DATABASE_URL:-$DATABASE_URL}"
    echo "→ Schemaänderungen einspielen …"
    docker compose run --rm --no-deps -e DATABASE_URL="$URL" app node node_modules/prisma/build/index.js migrate deploy
    # Neue Tabellen bekommt oz_app über die Standardrechte; zur Sicherheit noch einmal für alle setzen
    if [ "$(psql_db -At -c "SELECT 1 FROM pg_roles WHERE rolname = '${ROLLE}'")" = "1" ]; then
      psql_db -q -c "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${ROLLE}; GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${ROLLE}; REVOKE INSERT, UPDATE, DELETE ON \"_prisma_migrations\" FROM ${ROLLE};"
    fi
    echo "✓ Migrationen eingespielt."
    ;;

  zurueck)
    [ -n "${MIGRATIONS_DATABASE_URL:-}" ] || fehler "MIGRATIONS_DATABASE_URL fehlt in .env, nichts zum Zurückstellen."
    cp -p .env "/root/oz-crm-env-vor-zurueck-${STEMPEL}"
    env_setzen DATABASE_URL "$MIGRATIONS_DATABASE_URL"
    docker compose up -d app
    warte_gesund && echo "✓ App wieder mit dem Hauptbenutzer verbunden." || fehler "App wird nicht gesund: docker compose logs --tail 50 app"
    ;;

  *)
    sed -n '2,8p' "$0"; exit 1 ;;
esac
