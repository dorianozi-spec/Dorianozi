# Einrichtung auf Hetzner – Schritt für Schritt

Dauer: ca. 1–2 Stunden. Wer sich unsicher ist, kann diese Anleitung auch an einen IT-Dienstleister geben.

## 1. Was Sie anlegen müssen

| Was | Wo | ca. Kosten |
|---|---|---|
| Hetzner-Konto | hetzner.com → „Registrieren“ | – |
| Cloud-Server, Standort **Nürnberg oder Falkenstein**, Ubuntu 24.04, mind. 2 vCPU / 4 GB RAM | Hetzner Cloud Console → „Server hinzufügen“ | ca. 5–15 € / Monat |
| **Storage Box** (Backup-Speicher, getrennt vom Server) | Hetzner Robot → „Storage Box“ (kleinste Größe reicht) | ca. 4–5 € / Monat |
| Domain bzw. Subdomain, z. B. `crm.oz-kaelte.de` | beim Domain-Anbieter einen **A-Eintrag** auf die IP des Servers setzen | ca. 1 € / Monat |
| Auftragsverarbeitungsvertrag (AVV) mit Hetzner | Hetzner Konsole → „Auftragsverarbeitung“ abschließen | – |

Bei der Server-Bestellung zusätzlich: **Backups** (Hetzner-eigene Server-Snapshots, +20 %) und eine **Firewall** (nur Ports 22, 80, 443 offen) aktivieren.

## 2. Server vorbereiten

Per SSH auf den Server einloggen und ausführen:

```bash
apt update && apt upgrade -y
apt install -y docker.io docker-compose-v2 git gnupg rsync unattended-upgrades
dpkg-reconfigure -plow unattended-upgrades   # automatische Sicherheits-Updates
git clone https://github.com/dorianozi-spec/Dorianozi.git /opt/oz-crm
cd /opt/oz-crm
cp .env.example .env
```

## 3. Geheimnisse eintragen

In der Datei `.env` (`nano .env`) ausfüllen:

- `POSTGRES_PASSWORD` und das gleiche Passwort in `DATABASE_URL` – ein langes Zufallspasswort
- `DATA_ENCRYPTION_KEY` – erzeugen mit `openssl rand -base64 32`
- `DOMAIN` – z. B. `crm.oz-kaelte.de`
- `BACKUP_PASSPHRASE` – langes Passwort für die verschlüsselte Datenbank-Sicherung
- `STORAGEBOX_USER` – z. B. `u123456`

> **Ganz wichtig:** `DATA_ENCRYPTION_KEY` und `BACKUP_PASSPHRASE` zusätzlich **ausgedruckt im Tresor** und im Passwort-Manager aufbewahren. Ohne sie lassen sich die verschlüsselten Daten auch aus dem Backup nicht wiederherstellen.

## 4. Starten und Chef-Zugang anlegen

```bash
docker compose up -d --build
docker compose exec app node node_modules/tsx/dist/cli.mjs scripts/admin-anlegen.ts
```

Danach `https://crm.oz-kaelte.de` öffnen, anmelden und den Zwei-Faktor-Schutz mit der Authenticator-App einrichten.

## 5. Nächtliches Backup einrichten

```bash
# SSH-Schlüssel für die Storage Box erzeugen und hinterlegen
ssh-keygen -t ed25519 -f ~/.ssh/storagebox -N ""
cat ~/.ssh/storagebox.pub | ssh -p 23 u123456@u123456.your-storagebox.de install-ssh-key

# Test
/opt/oz-crm/deploy/backup.sh

# Jede Nacht um 2:30 Uhr
( crontab -l 2>/dev/null; echo "30 2 * * * /opt/oz-crm/deploy/backup.sh >> /var/log/oz-backup.log 2>&1" ) | crontab -
```

Auf der Storage Box liegt dann:

```
OZ-CRM-Backup/
├── LIESMICH.txt
├── Datenbank/
│   ├── ozcrm_2026-12-04.dump.gpg        (verschlüsselt, zum Wiederherstellen)
│   └── …                                 (30 Tage)
└── Ordner/
    └── Kunden/
        └── 10001 Frischmarkt Schneider/
            ├── Stammdaten.txt
            ├── Angebote/  Rechnungen/  Schriftverkehr/
            └── Standorte/
                └── Markt Innenstadt/
                    ├── Standort.txt
                    └── Anlagen/
                        └── Kühlzelle Molkerei/
                            ├── Anlage.txt
                            ├── Wartungsprotokolle/  Dichtheitspruefungen/
                            ├── Arbeitsberichte/  Logbuch/  Fotos/
```

Die Storage Box können Sie am PC als Netzlaufwerk einbinden (Hetzner Robot → Storage Box → „Samba/CIFS“ aktivieren) und die Ordner wie gewohnt im Explorer durchsehen.

**Hinweis Datenschutz:** Der Ordner „Ordner“ enthält Kundendaten lesbar (so gewünscht). Er ist nur über Ihren SSH-Schlüssel bzw. Ihr Storage-Box-Passwort erreichbar. Samba-Zugriff nur aktivieren, wenn Sie ihn wirklich brauchen, und ein starkes Passwort setzen. Schlüssel-, Tresor- und Alarmcodes der Standorte stehen bewusst **nicht** in den lesbaren Dateien, sondern nur im CRM und in der verschlüsselten Datenbank-Sicherung. Ältere Fassungen der Dateien mit diesen Codes liegen noch bis zu ihrem Ablauf im `Papierkorb/` der Storage Box.

## 6. Wiederherstellen (Notfall)

```bash
gpg --decrypt ozcrm_2026-12-04.dump.gpg > ozcrm.dump
docker compose exec -T db pg_restore -U ozcrm -d ozcrm --clean < ozcrm.dump
```

## 7. Updates einspielen

```bash
cd /opt/oz-crm && git pull && docker compose up -d --build
```
