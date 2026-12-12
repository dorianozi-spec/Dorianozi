# OZ Kälte CRM

Kunden- und Anlagenverwaltung für die **OZ Kälte & Klimatechnik GmbH** – gebaut für den Kälte- und Klima-Handwerksbetrieb.
Läuft im Browser am PC und als App auf dem Handy (iPhone/Android, „Zum Home-Bildschirm“). Alle Daten liegen auf dem eigenen Server bei Hetzner in Deutschland.

## Was Etappe 1 kann

- **Sicherer Login** mit Passwort und Zwei-Faktor-Code (Authenticator-App), Sperre nach 5 Fehlversuchen, zusätzlich Login-Bremse pro Internetanschluss (20 Fehlversuche in 15 Minuten)
- **Rollen**: Chef/Admin, Büro, Monteur (Monteure sehen alles Nötige, können aber nichts löschen)
- **Kunden** (Gewerbe/Privat) mit automatischer Kundennummer ab 10001, Ansprechpartnern, Suche
- **Standorte** je Kunde mit Zugangsinfos (Schlüssel, Codes) und Navigation-Knopf
- **Anlagen** je Standort: Klima, Kälte, Wärmepumpe; Kältemittel, Füllmenge, automatisch berechnetes **CO₂-Äquivalent und Dichtheitsprüf-Intervall nach F-Gas-Verordnung (EU) 2024/573**, nächste Wartung
- **Übersicht (Dashboard)**: überfällige und bald fällige Prüfungen/Wartungen, neue Kunden, Schnellsuche
- **Verschlüsselung**: Telefonnummern, E-Mails, Notizen und Zugangsinfos werden einzeln mit AES-256-GCM verschlüsselt gespeichert
- **Änderungsprotokoll**: wer hat wann was angelegt, geändert, gelöscht
- **DSGVO**: Datenauskunft je Kunde als Datei, endgültiges Löschen
- **Backup jede Nacht**: verschlüsselte Datenbank-Sicherung + lesbare Ordnerstruktur auf einer Hetzner Storage Box

Fahrplan der weiteren Etappen (Handy-Protokolle, Kalender/Personal/KFZ/Versicherungen, Kalkulation/Finanzen, KI-Assistentin, Telefon-KI): siehe Projekt-Dokument „OZ Kälte-CRM – Aufbau & Fahrplan“.

## Einrichtung auf Hetzner

Schnell-Installation auf einem frischen Server (als root):

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/dorianozi-spec/Dorianozi/main/deploy/install.sh)
```

Ausführliche Schritt-für-Schritt-Anleitung: [docs/HETZNER-EINRICHTUNG.md](docs/HETZNER-EINRICHTUNG.md)

## Firmen-Webseite

Der Ordner `webseite/` enthält die öffentliche Webseite oz-kaelte.de als reine HTML-Dateien (kein Build-Schritt).
Sie läuft auf demselben Server neben dem CRM; Anfragen und Bewerbungen landen direkt im CRM.
Online stellen, Inhalte ändern, Fotos einbauen: [docs/WEBSEITE.md](docs/WEBSEITE.md)

## Für Entwickler

Technik: Next.js (React) + TypeScript, PostgreSQL mit Prisma, Tailwind CSS, Docker Compose mit Caddy (automatisches HTTPS).

```bash
cp .env.example .env              # DATABASE_URL auf lokale Datenbank, Schlüssel erzeugen
npm ci
npm run schluessel:erzeugen       # Wert in DATA_ENCRYPTION_KEY eintragen
npx prisma migrate dev
npm run admin:anlegen
npm run dev
npm test                          # F-Gas-Berechnung, Verschlüsselung, 2FA
```

Lasttest (Webseite, CRM-Anmeldeseite, Login-Bremse, Formular-Schutz; gestuft 10/50/200, legt keine Daten an):

```bash
node deploy/lasttest.mjs          # Ergebnis in lasttest-ergebnis.json, Teile: web, voll, crm, login, formular
```

Sicherheits-Check von außen (TLS, Sicherheits-Header, Clickjacking, versteckte Dateien, Zugriffsschutz, CORS, CSRF, XSS-Probe, Begrenzung je Absender; ändert nichts):

```bash
node deploy/sicherheitscheck.mjs  # Ergebnis in sicherheitscheck-ergebnis.json
```

Begrenzung je Absender (IP) im Haupt-Caddy (`deploy/Caddyfile`, Zusatzmodul rate_limit aus `deploy/caddy/Dockerfile`):
Webseite 600 Anfragen/Minute, CRM 1.200/Minute, Anmelden 30/Minute, Formulare 20/Minute. Darüber: HTTP 429.

Ordnerstruktur:

| Pfad | Inhalt |
|---|---|
| `src/app/(app)/` | Seiten nach dem Login (Übersicht, Kunden, Standorte, Anlagen, Benutzer, Konto) |
| `src/app/login/` | Login, Zwei-Faktor-Code, Zwei-Faktor-Einrichtung |
| `src/lib/aktionen/` | Speichern/Löschen (Server-Aktionen mit Rechteprüfung und Protokoll) |
| `src/lib/fgas.ts` | Kältemittel-Tabelle (GWP) und Prüfintervalle |
| `src/lib/crypto.ts` | Feldverschlüsselung |
| `scripts/` | Admin anlegen, Backup-Ordnerstruktur erzeugen |
| `deploy/` | Caddy-Konfiguration, Backup-Skript |
