#!/usr/bin/env bash
# Richtet das nächtliche Backup zur Hetzner Storage Box ein und zeigt die
# wichtigen Schlüssel an. Kann gefahrlos mehrfach ausgeführt werden.
#   bash /opt/oz-crm/deploy/backup-einrichten.sh
set -uo pipefail

ZIEL="/opt/oz-crm"
cd "$ZIEL" || { echo "Ordner $ZIEL fehlt – wurde das CRM installiert?"; exit 1; }
blau() { printf '\n\033[1;34m%s\033[0m\n' "$*"; }

# shellcheck disable=SC1091
source .env

if [ -z "${STORAGEBOX_USER:-}" ]; then
  read -r -p "Benutzername der Storage Box (z. B. u123456): " STORAGEBOX_USER </dev/tty
  if grep -q '^STORAGEBOX_USER=' .env; then
    sed -i "s/^STORAGEBOX_USER=.*/STORAGEBOX_USER=\"${STORAGEBOX_USER}\"/" .env
  else
    echo "STORAGEBOX_USER=\"${STORAGEBOX_USER}\"" >> .env
  fi
fi

blau "1/3 Zeitplan: Backup jede Nacht um 2:30 Uhr …"
chmod +x deploy/backup.sh
{ crontab -l 2>/dev/null || true; } | { grep -v 'oz-crm/deploy/backup.sh' || true; } > /tmp/oz-cron
echo "30 2 * * * $ZIEL/deploy/backup.sh >> /var/log/oz-backup.log 2>&1" >> /tmp/oz-cron
crontab /tmp/oz-cron && rm -f /tmp/oz-cron && echo "✓ eingerichtet"

blau "2/3 Verbindung zur Storage Box ${STORAGEBOX_USER} …"
mkdir -p ~/.ssh && chmod 700 ~/.ssh
[ -f ~/.ssh/storagebox ] || ssh-keygen -q -t ed25519 -f ~/.ssh/storagebox -N ""
HOST="${STORAGEBOX_USER}@${STORAGEBOX_USER}.your-storagebox.de"
VERBUNDEN="nein"
if ssh -p 23 -i ~/.ssh/storagebox -o BatchMode=yes -o StrictHostKeyChecking=accept-new "$HOST" ls >/dev/null 2>&1; then
  VERBUNDEN="ja"
else
  echo ">>> Bitte jetzt das PASSWORT DER STORAGE BOX eingeben (nicht das CRM-Passwort)."
  echo ">>> Beim Tippen sieht man nichts – das ist normal. Danach Enter."
  if ssh -p 23 -o StrictHostKeyChecking=accept-new "$HOST" install-ssh-key < ~/.ssh/storagebox.pub; then
    VERBUNDEN="ja"
  fi
fi

BACKUP="nicht getestet"
if [ "$VERBUNDEN" = "ja" ]; then
  echo "✓ Verbindung klappt"
  blau "3/3 Erstes Backup machen (Test) …"
  if deploy/backup.sh; then BACKUP="✓ erfolgreich"; else BACKUP="✗ fehlgeschlagen (Screenshot an Claude schicken)"; fi
else
  echo "✗ Keine Verbindung. Bitte in der Hetzner-Konsole bei der Storage Box prüfen:"
  echo "  „SSH-Support“ und „Externe Erreichbarkeit“ müssen eingeschaltet sein. Dann dieses Programm erneut starten."
fi

source .env
cat <<TXT

  Backup-Test: ${BACKUP}

  ┌──────────────────────────────────────────────────────────────────────┐
  │  BITTE JETZT AUFSCHREIBEN / IM PASSWORT-MANAGER SPEICHERN:           │
  │  Ohne diese beiden Schlüssel sind Backups NICHT wiederherstellbar.   │
  └──────────────────────────────────────────────────────────────────────┘
  Datenschlüssel (DATA_ENCRYPTION_KEY):  ${DATA_ENCRYPTION_KEY}
  Backup-Passwort (BACKUP_PASSPHRASE):   ${BACKUP_PASSPHRASE}

TXT
