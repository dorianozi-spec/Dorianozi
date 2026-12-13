#!/usr/bin/env bash
# Einmalige Umstellung auf die gehärteten Container (PR "DevSecOps + Container-Härtung"):
# App, Caddy und Webseite laufen danach ohne root, mit schreibgeschütztem Dateisystem und ohne
# Linux-Sonderrechte. Dafür müssen einige Ordner dem Benutzer 1000 gehören.
#
#   cd /opt/oz-crm && git pull && bash deploy/haertung-umstellen.sh
#
# Vorher wird ein Wiederherstellungspunkt angelegt (Datenbank, .env, Commit).
# Zurück (falls nötig), in dieser Reihenfolge:
#   1. docker compose exec -T app node node_modules/tsx/dist/cli.mjs scripts/schluessel-rotieren.ts --zurueck-v1 --ausfuehren
#      (die alte Version kennt das neue Verschlüsselungsformat und verschlüsselte Dateien nicht)
#   2. git checkout <alter Commit aus dem Protokoll> && docker compose up -d --build
# (Die geänderten Besitzer stören die alte Version nicht: root darf weiterhin alles lesen.)
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
STEMPEL="$(date +%Y%m%d-%H%M%S)"
LOG="/root/haertung-umstellen-${STEMPEL}.log"
exec > >(tee -a "$LOG") 2>&1
blau() { printf '\n\033[1;34m%s\033[0m\n' "$*"; }

blau "1/6 Wiederherstellungspunkt …"
git rev-parse HEAD > "/root/oz-crm-commit-vor-haertung-${STEMPEL}"
cp .env "/root/oz-crm-env-sicherung-${STEMPEL}"
docker compose exec -T db pg_dump -U ozcrm --format=custom ozcrm > "/root/oz-crm-db-vor-haertung-${STEMPEL}.dump"
echo "✓ Datenbank $(du -h "/root/oz-crm-db-vor-haertung-${STEMPEL}.dump" | cut -f1), .env und Commit gesichert"

blau "2/6 Ordner für den App-Benutzer (1000) freigeben …"
mkdir -p daten backups
chown -R 1000:1000 daten backups
echo "✓ daten/ und backups/ gehören jetzt Benutzer 1000"

blau "3/6 Neue Container bauen …"
docker compose build caddy app webseite

blau "4/6 Zertifikats-Volume für Caddy ohne root freigeben …"
VOL="$(docker volume ls -q | grep -E '(^|_)caddydaten$' | head -1 || true)"
if [ -n "$VOL" ]; then
  docker run --rm -v "${VOL}:/data" --entrypoint chown caddy:2 -R 1000:1000 /data
  echo "✓ Volume ${VOL} gehört jetzt Benutzer 1000 (Zertifikate bleiben erhalten)"
else
  echo "Hinweis: kein Volume caddydaten gefunden (wird beim Start neu angelegt)"
fi

blau "5/6 Caddy-Einstellungen prüfen …"
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile

blau "6/6 Starten …"
docker compose up -d
sleep 20
docker compose ps
FEHLER=0
for s in app caddy webseite db; do
  [ "$(docker compose ps -q "$s" | xargs -r docker inspect -f '{{.State.Running}}' 2>/dev/null)" = "true" ] || { echo "✗ $s läuft nicht"; FEHLER=1; }
done
docker compose exec -T app node -e "fetch('http://localhost:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" \
  && echo "✓ CRM antwortet" || { echo "✗ CRM antwortet nicht"; FEHLER=1; }
echo "Benutzer: app=$(docker compose exec -T app id -u) caddy=$(docker compose exec -T caddy id -u) webseite=$(docker compose exec -T webseite id -u)"
# Nur lesen: wie viele Werte/Dateien noch im alten Format liegen (verschlüsselt wird erst mit
# deploy/ablage-verschluesseln.sh, nach eigener Freigabe).
docker compose exec -T app node node_modules/tsx/dist/cli.mjs scripts/schluessel-rotieren.ts || true
if [ "$FEHLER" = 0 ]; then echo; echo "== FERTIG: alle Dienste laufen gehärtet. Protokoll: $LOG"; else echo; echo "== PROBLEM: bitte Screenshot an Claude. Protokoll: $LOG"; exit 1; fi
