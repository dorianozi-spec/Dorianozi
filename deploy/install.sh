#!/usr/bin/env bash
# Installationsprogramm für das OZ Kälte CRM auf einem frischen Hetzner-Server (Ubuntu).
# Aufruf auf dem Server als root:
#   bash <(curl -fsSL https://raw.githubusercontent.com/dorianozi-spec/Dorianozi/main/deploy/install.sh)
set -euo pipefail

ZWEIG="${OZ_ZWEIG:-main}"
ZIEL="/opt/oz-crm"
REPO="https://github.com/dorianozi-spec/Dorianozi.git"

blau() { printf '\n\033[1;34m%s\033[0m\n' "$*"; }
frage() { local antwort; read -r -p "$1" antwort </dev/tty; echo "$antwort"; }

[ "$(id -u)" -eq 0 ] || { echo "Bitte als root ausführen."; exit 1; }

blau "OZ Kälte CRM – Installation"
echo "Ich stelle Ihnen ein paar Fragen, danach läuft alles automatisch (ca. 10 Minuten)."
echo

DOMAIN="$(frage 'Adresse des CRM (z. B. crm.oz-kaelte.de): ')"
STORAGEBOX_USER="$(frage 'Benutzername der Storage Box (z. B. u123456, leer lassen = später): ')"
ADMIN_NAME="$(frage 'Ihr Name: ')"
ADMIN_EMAIL="$(frage 'Ihre E-Mail (für den Login): ')"
while true; do
  read -r -s -p "Ihr Passwort für das CRM (mind. 12 Zeichen): " ADMIN_PW </dev/tty; echo
  read -r -s -p "Passwort wiederholen: " ADMIN_PW2 </dev/tty; echo
  if [ "${#ADMIN_PW}" -ge 12 ] && [ "$ADMIN_PW" = "$ADMIN_PW2" ]; then break; fi
  echo "Passwörter sind zu kurz oder nicht gleich – bitte noch einmal."
done

blau "1/6 System aktualisieren und Programme installieren …"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get upgrade -yq
apt-get install -yq git curl gnupg rsync openssl unattended-upgrades ca-certificates
if ! command -v docker >/dev/null; then
  apt-get install -yq docker.io docker-compose-v2 || curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null 2>&1 || apt-get install -yq docker-compose-plugin
systemctl enable --now docker
dpkg-reconfigure -f noninteractive unattended-upgrades || true

# Etwas Auslagerungsspeicher, damit das Bauen der App sicher klappt
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

blau "2/6 Programm herunterladen …"
if [ -d "$ZIEL/.git" ]; then
  git -C "$ZIEL" fetch -q origin "$ZWEIG" && git -C "$ZIEL" checkout -q "$ZWEIG" && git -C "$ZIEL" pull -q
else
  git clone -q -b "$ZWEIG" "$REPO" "$ZIEL"
fi
cd "$ZIEL"

blau "3/6 Geheime Schlüssel erzeugen …"
if [ -f .env ]; then
  echo ".env existiert schon – vorhandene Schlüssel werden behalten."
else
  PG_PW="$(openssl rand -hex 24)"
  cat > .env <<ENV
DATABASE_URL="postgresql://ozcrm:${PG_PW}@db:5432/ozcrm"
POSTGRES_PASSWORD="${PG_PW}"
DATA_ENCRYPTION_KEY="$(openssl rand -base64 32)"
DOMAIN="${DOMAIN}"
TOTP_ISSUER="OZ Kälte CRM"
BACKUP_PASSPHRASE="$(openssl rand -base64 30 | tr -d '/+=')"
STORAGEBOX_USER="${STORAGEBOX_USER}"
BACKUP_AUFBEWAHRUNG_TAGE=30
LEAD_DIENST_TOKEN="$(openssl rand -hex 32)"
ENV
  chmod 600 .env
fi
# Ältere Installationen: Dienst-Schlüssel Webseite → CRM nachtragen, falls er fehlt
grep -q '^LEAD_DIENST_TOKEN=' .env || echo "LEAD_DIENST_TOKEN=\"$(openssl rand -hex 32)\"" >> .env

blau "4/6 CRM bauen und starten (das dauert ein paar Minuten) …"
docker compose up -d --build
echo -n "Warte auf Start "
for i in $(seq 1 90); do
  if docker compose exec -T app node -e "fetch('http://localhost:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
    echo " ✓"; break
  fi
  echo -n "."; sleep 2
  [ "$i" -eq 90 ] && { echo; echo "Die App startet nicht. Details: docker compose logs app"; exit 1; }
done

blau "5/6 Ihren Chef-Zugang anlegen …"
printf '%s\n%s\n%s\n' "$ADMIN_NAME" "$ADMIN_EMAIL" "$ADMIN_PW" | docker compose exec -T app node node_modules/tsx/dist/cli.mjs scripts/admin-anlegen.ts

blau "6/6 Nächtliches Backup einrichten …"
bash deploy/backup-einrichten.sh || true

blau "✓ Fertig!"
echo "  Ihr CRM:  https://${DOMAIN}"
echo "  Beim ersten Login richten Sie den Zwei-Faktor-Schutz mit der Authenticator-App ein."
