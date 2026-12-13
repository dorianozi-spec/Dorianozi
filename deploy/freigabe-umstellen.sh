#!/usr/bin/env bash
# Aufspielen der Produktionsfreigabe-Härtung: erneute Bestätigung, Notfall-Codes, Einkaufspreis-Recht,
# Sicherheitslage, prüfbare Backups.
#
#   cd /opt/oz-crm && git pull && bash deploy/freigabe-umstellen.sh
#
# Ändert KEINE Zugangsdaten, keine Firewall, kein DNS und keine SSH-Einstellungen:
#  - CRM_ERLAUBTE_NETZE bleibt ungesetzt → das CRM ist erreichbar wie bisher (VPN-Sperre aus).
#  - Die App nutzt weiter denselben Datenbank-Zugang (eigene Rolle erst mit deploy/db-rollen.sh, nach Freigabe).
# Die neue Migration fügt nur eine Tabelle und zwei Spalten hinzu (nichts wird gelöscht oder umgeschrieben).
#
# Zurück (falls nötig): git checkout <Commit aus /root/oz-crm-commit-vor-freigabe-*> && docker compose up -d --build app caddy
# (Die alte Version stört die zusätzliche Tabelle/Spalten nicht.)
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
STEMPEL="$(date +%Y%m%d-%H%M%S)"
LOG="/root/freigabe-umstellen-${STEMPEL}.log"
exec > >(tee -a "$LOG") 2>&1
blau() { printf '\n\033[1;34m%s\033[0m\n' "$*"; }
DOMAIN_CRM="$(grep -E '^DOMAIN=' .env | head -1 | cut -d= -f2- | tr -d '"'"'" || true)"
DOMAIN_CRM="${DOMAIN_CRM:-crm.oz-kaelte.de}"

blau "1/6 Wiederherstellungspunkt …"
VORHER="$(git rev-parse ORIG_HEAD 2>/dev/null || git rev-parse HEAD)"
echo "$VORHER" > "/root/oz-crm-commit-vor-freigabe-${STEMPEL}"
cp .env "/root/oz-crm-env-vor-freigabe-${STEMPEL}"
DUMP="/root/oz-crm-db-vor-freigabe-${STEMPEL}.dump"
docker compose exec -T db pg_dump -U ozcrm --format=custom ozcrm > "$DUMP"
[ "$(stat -c %s "$DUMP")" -gt 10000 ] || { echo "✗ Datenbank-Sicherung ist zu klein – Abbruch, nichts geändert."; exit 1; }
echo "✓ Datenbank $(du -h "$DUMP" | cut -f1), .env und Commit gesichert (vorher ${VORHER:0:7}, jetzt $(git rev-parse --short HEAD))"

blau "2/6 Ordner für Nachweise …"
install -d -m 755 backups/status
echo "✓ backups/status vorhanden (App liest nur)"

blau "3/6 Neue Container bauen (App und Caddy) …"
docker compose build app caddy

blau "4/6 Caddy-Einstellungen prüfen …"
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile

blau "5/6 Starten …"
docker compose up -d app caddy
echo "Warte, bis die App bereit ist (höchstens 4 Minuten) …"
ZUSTAND=""
for _ in $(seq 1 48); do
  ZUSTAND="$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q app)" 2>/dev/null || true)"
  [ "$ZUSTAND" = "healthy" ] && break
  sleep 5
done
docker compose ps

blau "6/6 Prüfen …"
FEHLER=0
[ "$ZUSTAND" = "healthy" ] && echo "✓ App bereit (healthy)" || { echo "✗ App nicht bereit (Zustand: ${ZUSTAND:-unbekannt})"; FEHLER=1; }
for s in app caddy webseite db; do
  [ "$(docker compose ps -q "$s" | xargs -r docker inspect -f '{{.State.Running}}' 2>/dev/null)" = "true" ] || { echo "✗ $s läuft nicht"; FEHLER=1; }
done
# Von außen über Caddy, wie ein Browser (über die eigene Adresse des Servers):
for pfad in /login /api/gesund; do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 --resolve "${DOMAIN_CRM}:443:127.0.0.1" "https://${DOMAIN_CRM}${pfad}" || echo 000)"
  if [ "$CODE" = "200" ]; then echo "✓ https://${DOMAIN_CRM}${pfad} antwortet (200)"; else echo "✗ https://${DOMAIN_CRM}${pfad} antwortet mit ${CODE}"; FEHLER=1; fi
done
docker compose exec -T app node -e "fetch('http://127.0.0.1:3000/api/gesund').then(r=>r.json()).then(j=>console.log('Gesundheit:',JSON.stringify(j)))" || true

if [ "$FEHLER" != 0 ]; then
  echo; echo "== PROBLEM beim Aufspielen: bitte Screenshot an Claude. Protokoll: $LOG"
  echo "   Zurück: git checkout $VORHER && docker compose up -d --build app caddy"
  exit 1
fi

blau "Zusatz: Backup mit den neuen Prüfungen einmal laufen lassen (wie jede Nacht um 2:30) …"
if bash deploy/backup.sh; then echo "✓ Backup gelaufen"; else echo "✗ Backup meldet einen Fehler (das CRM läuft trotzdem normal)"; fi
echo "--- Nachweis Backup:"; cat backups/status/backup.json 2>/dev/null || echo "(keiner)"
echo "--- Server-Prüfung (nur lesen; was hier nicht ok ist, sind die nächsten Schritte):"
bash deploy/server-pruefen.sh || echo "Hinweis: Server-Prüfung konnte nicht vollständig laufen."

echo; echo "== FERTIG: Produktionsfreigabe-Härtung läuft. Protokoll: $LOG"
