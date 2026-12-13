# Sicherer Betrieb: Container, Backups, Wiederherstellung

## Gehärtete Container

Alle vier Dienste (`docker-compose.yml`):

- dürfen sich keine zusätzlichen Rechte holen (`no-new-privileges`) und haben alle Linux-Sonderrechte
  abgegeben (`cap_drop: ALL`). Nur die Datenbank behält fünf Rechte, die Postgres zum Start braucht.
- haben Speicher- und Prozessgrenzen (Server: 4 GB RAM).
- App, Caddy und Webseite laufen als Benutzer 1000 (nicht root) mit schreibgeschütztem Dateisystem.
  Schreiben dürfen sie nur in ihre Datenordner (`daten/`, `backups/`, Caddy-Zertifikate) und in
  Zwischenspeicher im Arbeitsspeicher (`tmpfs`).
- Im App-Image gibt es kein npm/npx mehr. Skripte laufen so:
  `docker compose exec app node node_modules/tsx/dist/cli.mjs scripts/<skript>.ts`

### Einmalige Umstellung auf dem Server

Die Ordner `daten/`, `backups/` und das Zertifikats-Volume müssen danach Benutzer 1000 gehören.
Das erledigt ein Skript, das vorher einen Wiederherstellungspunkt anlegt (Datenbank, `.env`, Commit):

```bash
cd /opt/oz-crm && git pull && bash deploy/haertung-umstellen.sh
```

Zurück, falls nötig: `git checkout <Commit aus /root/oz-crm-commit-vor-haertung-…> && docker compose up -d --build`.

## Backups

`deploy/backup.sh` (jede Nacht 2:30 Uhr) sichert:

| Was | Wie | Aufbewahrung |
|---|---|---|
| Datenbank | `pg_dump`, verschlüsselt (`backups/Datenbank/*.dump.gpg`) | 30 Tage |
| Hochgeladene Dateien | `tar` von `daten/` (die Dateien darin sind selbst schon verschlüsselt, siehe unten), nochmals verschlüsselt (`backups/Dateien-verschluesselt/*.tar.gpg`) | 14 Tage |
| Lesbare Ordnerstruktur | Export Kunden/Standorte/Anlagen (`backups/Ordner`) | jeweils aktuell |
| Papierkorb (nur Storage Box) | Was in der Ordnerstruktur gelöscht oder geändert wurde (`Papierkorb/<Datum>/Ordner/…`) | höchstens 30 Tage |
| Lösch-Journal | Nur Tabelle, Datensatz-ID, Datum, Grund-Kategorie (`backups/Loeschjournal/loeschjournal.json`), sobald das Datenschutz-Modul eingespielt ist | jeweils aktuell |

Alles wird per SSH auf die Hetzner Storage Box übertragen. Halb fertige Dateien heißen `*.teil` und
werden nie übertragen. Verschlüsselte Sicherungen gehen nicht in den Papierkorb, damit die Fristen oben
genau gelten. Der Papierkorb wird bei jedem Lauf aufgeräumt (mit `rsync`, weil die Storage Box kein
`find` kennt).

### Verschlüsselung: zwei Modi

1. **Backup-Passwort** (Standard): `BACKUP_PASSPHRASE` in der `.env`. Einfach, aber wer den Server
   übernimmt, kann mit dem Passwort auch alle Backups lesen.
2. **Öffentlicher Schlüssel** (empfohlen): Der Server bekommt nur den öffentlichen Schlüssel und kann
   damit nur verschlüsseln. Lesen kann nur, wer den geheimen Schlüssel hat (offline, z. B. auf einem
   USB-Stick im Tresor und im Passwort-Manager).

   Einrichtung (auf einem eigenen Rechner, nicht auf dem Server):
   ```bash
   gpg --quick-gen-key "OZ CRM Backup <backup@oz-kaelte.de>" rsa4096 encr never
   gpg --armor --export backup@oz-kaelte.de > backup-oeffentlich.asc        # darf auf den Server
   gpg --armor --export-secret-keys backup@oz-kaelte.de > backup-GEHEIM.asc # NIE auf den Server
   ```
   Auf dem Server:
   ```bash
   gpg --import backup-oeffentlich.asc
   gpg --list-keys --with-colons backup@oz-kaelte.de | awk -F: '/^fpr/{print $10; exit}'
   # Ausgabe in die .env: BACKUP_GPG_EMPFAENGER="<Fingerabdruck>"
   ```
   Ältere Backups bleiben mit dem Passwort lesbar; das Passwort also erst löschen, wenn diese abgelaufen sind.

### Schutz gegen Löschen (unveränderliche Kopie)

Der Server hat einen SSH-Schlüssel für die Storage Box und könnte dort auch löschen. Deshalb zusätzlich
in der Hetzner Console für die Storage Box **automatische Snapshots** einschalten (z. B. täglich;
BX11 hat 10 Plätze, der älteste wird automatisch ersetzt). Das Snapshot-Verzeichnis ist über SSH nur
lesbar (laut Hetzner-Doku "Storage Box Snapshots"); verwaltet und gelöscht werden Snapshots nur in der
Hetzner Console (dort Zwei-Faktor-Anmeldung verwenden). Ergänzend eine zweite Kopie an einem anderen Ort
(z. B. monatlich verschlüsselt auf eine externe Festplatte im Büro).

## Wiederherstellungstest

```bash
bash /opt/oz-crm/deploy/wiederherstellung-test.sh            # neuestes Backup
bash /opt/oz-crm/deploy/wiederherstellung-test.sh <datei>    # bestimmtes Backup
```

Das Skript entschlüsselt das Backup, spielt es in eine Wegwerf-Datenbank ohne Netzwerk ein und vergleicht
die Anzahl der Einträge je Tabelle mit der echten Datenbank. Es zeigt nur Zahlen, keine Inhalte, und
verändert die echte Datenbank nicht. Empfehlung: einmal im Monat ausführen und das Ergebnis notieren.

### Echte Wiederherstellung: Lösch-Journal anwenden

Nach dem Einspielen eines alten Datenbank-Backups und **bevor** die App wieder für Nutzer freigegeben wird,
muss alles, was seit dem Backup gelöscht wurde (z. B. nach einem Löschantrag), wieder gelöscht werden:

```bash
docker compose exec -T app node node_modules/tsx/dist/cli.mjs scripts/loeschjournal-anwenden.ts /backups/Loeschjournal/loeschjournal.json --probe   # nur anzeigen
docker compose exec -T app node node_modules/tsx/dist/cli.mjs scripts/loeschjournal-anwenden.ts /backups/Loeschjournal/loeschjournal.json           # anwenden
```

Ist der Server weg, liegt die Datei auf der Storage Box unter `OZ-CRM-Backup/Loeschjournal/`.

Im Modus "öffentlicher Schlüssel" liegt der geheime Schlüssel nicht auf dem Server: den Test dann auf
einem eigenen Rechner mit Docker ausführen oder den Schlüssel nur für den Test importieren und danach
wieder löschen (`gpg --delete-secret-keys`).

## Eigener Datenbank-Zugang für die App (vorbereitet)

Heute verbindet sich die App mit dem Datenbank-Hauptbenutzer. Besser: eine eigene Rolle, die nur Daten
lesen und schreiben, aber keine Tabellen anlegen/löschen und keine Serverbefehle ausführen darf.
Schemaänderungen (Migrationen) laufen dann mit einem getrennten Zugang (`MIGRATIONS_DATABASE_URL`), den
die App selbst nicht sieht. Diese Umstellung ändert die Datenbank und Zugangsdaten und wird nur nach
ausdrücklicher Freigabe durchgeführt:

    bash deploy/db-rollen.sh pruefen      # nur anzeigen
    bash deploy/db-rollen.sh einrichten   # sichert vorher DB und .env, stellt bei Problemen automatisch zurück

Danach gilt für Updates: `git pull && docker compose build app && bash deploy/db-rollen.sh migrieren && docker compose up -d app`.
Zurück zum Hauptbenutzer: `bash deploy/db-rollen.sh zurueck`.

## Nachweise für die Sicherheitslage

Die Seite Sicherheit › Sicherheitslage liest diese Dateien (für die App nur lesbar eingebunden):

- `backups/status/backup.json` – jede Nacht von `deploy/backup.sh` (Ergebnis, Prüfsummen, Kopie auf der Storage Box, Snapshots)
- `backups/status/wiederherstellung.json` – von `deploy/wiederherstellung-test.sh` (monatlich, z. B. Cron `0 4 1 * *`)
- `backups/status/server.json` – von `deploy/server-pruefen.sh` (nachts nach dem Backup, nur lesend)
- `backups/Kettenanker/anker_<Datum>.json` – nächtlicher Kopf der Protokoll-Kette; nachts wird die Kette außerdem geprüft

Fehlt eine Datei, zeigt die Seite „nicht geprüft“, nie „in Ordnung“.

## Verschlüsselte Ablage und Schlüsselwechsel

**Was verschlüsselt ist:** sensible Datenbank-Felder (Telefon, E-Mail, Notizen, Zugangsinfos,
Protokolldaten, Unterschriften, Lebensläufe …) und alle hochgeladenen Dateien in `daten/` (Belege,
E-Mail-Anhänge, Auftragsakte). Verfahren: AES-256-GCM mit `DATA_ENCRYPTION_KEY`. Jeder Wert trägt eine
Schlüsselkennung (8 Zeichen, verrät nichts über den Schlüssel), dadurch sind mehrere Schlüssel parallel
lesbar. Die lesbare Ordnerstruktur im Backup wird beim Export entschlüsselt (gewollt: Notfall-Zugriff
ohne CRM) und nur verschlüsselt übertragen.

**Vorhandene Dateien einmalig verschlüsseln** (nach dem Update, nur nach Freigabe):

    cd /opt/oz-crm && bash deploy/ablage-verschluesseln.sh

Das Skript sichert vorher Datenbank und `daten/` unter `/root`, macht einen Probelauf, verschlüsselt,
prüft jede Datei durch Zurücklesen und kontrolliert am Ende, dass nichts offen ist.

**Schlüsselwechsel** (z. B. jährlich, bei Personalwechsel oder Verdacht auf Abfluss), nur nach Freigabe:

1. Neuen Schlüssel erzeugen: `openssl rand -base64 32`, sofort im Passwort-Manager und ausgedruckt im
   Tresor ablegen.
2. In der `.env`: bisherigen Wert von `DATA_ENCRYPTION_KEY` nach `DATA_ENCRYPTION_KEYS_ALT` verschieben
   (mehrere durch Komma), neuen Wert in `DATA_ENCRYPTION_KEY` eintragen. `docker compose up -d app`.
   Ab jetzt wird alles Neue mit dem neuen Schlüssel verschlüsselt, Altes bleibt lesbar.
3. `bash deploy/ablage-verschluesseln.sh` schreibt alle Felder, Lebensläufe und Dateien auf den neuen
   Schlüssel um (mit Wiederherstellungspunkt).
4. Erst wenn die Kontrolle "Alles mit dem aktuellen Schlüssel verschlüsselt" meldet: alten Schlüssel aus
   `DATA_ENCRYPTION_KEYS_ALT` entfernen, `docker compose up -d app`.
5. Den alten Schlüssel noch so lange im Tresor aufheben, wie Backups existieren, die ihn brauchen
   (Datenbank 30 Tage, Dateien 14 Tage, unveränderliche Kopien entsprechend länger).

Zum Wiederherstellen eines Backups braucht man also beides: das Backup-Passwort bzw. den geheimen
Backup-Schlüssel **und** den `DATA_ENCRYPTION_KEY`, der zum Zeitpunkt des Backups galt.

## Hochgeladene Dateien: Grenzen und Fotos

- **Fotos** (Auftragsakte, Lebensläufe): GPS-Ort, Kamera/Handy, Seriennummer, Aufnahmezeit und Kommentare
  (EXIF, XMP, IPTC) werden beim Hochladen entfernt, nur die Drehung bleibt. Das Bild selbst wird nicht neu
  berechnet (keine Qualitätsverluste). Unterstützt: JPEG, PNG, WebP, HEIC.
- **Belege und E-Mail-Anhänge** bleiben unverändert (Aufbewahrungspflicht, Originalzustand).
- **Pixelgrenze:** Bilder über 120 Megapixel werden abgelehnt (Schutz vor "Pixel-Flut"-Dateien, die beim
  Anzeigen den Speicher füllen). Normale Handyfotos (12 bis 108 Megapixel) gehen durch.
- **Tagesgrenzen je Benutzer:** Auftragsakte 300 Dateien bzw. 3 GB in 24 Stunden, Belege 200 in
  24 Stunden. Änderbar in der `.env` (`UPLOAD_DATEIEN_JE_TAG`, `UPLOAD_MB_JE_TAG`, `UPLOAD_BELEGE_JE_TAG`).
- **Freier Speicher:** Bleiben nach dem Speichern weniger als 2 GB frei (`MIN_FREIER_SPEICHER_MB`), lehnt
  das CRM Uploads ab und schreibt "Ablage: nur noch … MB frei" ins Log. So bleibt Platz für die Datenbank.

## Meldungen über blockierte Inhalte (CSP-Berichte)

Blockiert der Browser etwas, das die Content-Security-Policy nicht erlaubt (z. B. ein eingeschleustes
Skript oder ein Bild von einer fremden Adresse), meldet er das an `/api/csp-bericht`. Das CRM schreibt
jede Meldung als eine Zeile ins Container-Log, ohne Abfrageteil der Adressen:

    docker compose logs app | grep csp-verstoss

Einzelne Meldungen können von Browser-Erweiterungen der Mitarbeiter kommen. Viele gleichartige
Meldungen zu `script-src` auf derselben Seite sind ein Warnsignal (möglicher Einschleusungsversuch).
Die Meldeadresse ist ohne Anmeldung erreichbar (Browser schicken keine Anmeldung mit), darum: höchstens
16 KB je Meldung, 60 Meldungen je Absender in 15 Minuten, 1.000 je Stunde insgesamt, keine Datenbank.

## Benutzer verwalten (nur Chef)

- **Neues Konto:** Das Startpasswort erzeugt das CRM und zeigt es einmal an. Bitte persönlich oder am
  Telefon übergeben, nie per E-Mail. Die Person ersetzt es beim ersten Login und richtet die
  Zwei-Faktor-Anmeldung ein.
- **Bestätigung mit Zwei-Faktor-Code:** Konto anlegen, gesperrtes Konto freigeben und Zwei-Faktor
  zurücksetzen gehen nur mit dem aktuellen Code aus Ihrer Authenticator-App. Jeder Code gilt einmal;
  direkt nach der Anmeldung also den nächsten Code abwarten. Nach 5 falschen Codes 15 Minuten Pause,
  jeder Fehlversuch steht im Änderungsprotokoll ("Bestätigung fehlgeschlagen").
- **Sperren** und **Überall abmelden** wirken sofort und ohne Code (Schutzmaßnahmen, z. B. bei
  verlorenem Handy).
