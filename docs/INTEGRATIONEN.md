# Zusatzfunktionen einrichten (KI, Outlook, WhatsApp, Telefon, Lexware)

Alle Zusatzfunktionen sind **freiwillig**. Ohne Zugangsdaten bleiben sie einfach ausgeschaltet –
das CRM funktioniert trotzdem vollständig. Den aktuellen Stand sehen Sie im CRM unter
**Verwaltung → Integrationen**.

**Wichtig:** Zugangsdaten nur in die Datei `/opt/oz-crm/.env` auf dem Server schreiben
(`nano /opt/oz-crm/.env`), niemals per Mail oder Chat verschicken. Danach einmal:

```bash
cd /opt/oz-crm && docker compose up -d
```

---

## 1. KI (Claude von Anthropic) – zuerst einrichten

Wofür: Lieferantenrechnungen per Handyfoto auslesen, Angebotspositionen aus einer kurzen
Beschreibung vorschlagen, E-Mails und WhatsApp-Nachrichten zusammenfassen und einordnen,
WhatsApp-Assistent für die Monteure.

1. Auf <https://console.anthropic.com> ein Konto mit der Firmen-E-Mail anlegen.
2. **Billing**: Zahlungsart hinterlegen, Guthaben aufladen und ein **Monatslimit** setzen (z. B. 30 €).
3. **API Keys** → „Create Key“ (Name: OZ CRM).
4. In die `.env` eintragen: `ANTHROPIC_API_KEY="sk-ant-…"`

Datenschutz: Anthropic verwendet API-Daten nicht zum Training. Einen Auftragsverarbeitungsvertrag
(DPA) gibt es in der Console unter den Rechtsdokumenten – bitte für die Unterlagen herunterladen.
Es werden nur die nötigen Inhalte gesendet (z. B. das Rechnungsfoto, nicht die ganze Kundendatenbank).

## 2. Outlook / Microsoft 365

Wofür: E-Mails an z. B. `info@oz-kaelte.de` landen im **Posteingang** des CRM – von der KI
zusammengefasst, mit Kunde verknüpft, Störungen als „dringend“ markiert. Rechnungen im Anhang
werden automatisch als Ausgabe erfasst. Antworten direkt aus dem CRM.

1. **Microsoft 365 Business Basic** (oder Standard) buchen und die Domain `oz-kaelte.de`
   verbinden (Microsoft führt durch die DNS-Einträge bei IONOS). Postfach `info@oz-kaelte.de` anlegen.
2. <https://entra.microsoft.com> → **App-Registrierungen** → **Neue Registrierung**
   - Name: `OZ CRM`, Kontotyp: „Nur Konten in diesem Organisationsverzeichnis“ → Registrieren.
3. **API-Berechtigungen** → Berechtigung hinzufügen → Microsoft Graph → **Anwendungsberechtigungen**:
   `Mail.ReadWrite` und `Mail.Send` → **Administratorzustimmung erteilen**.
4. **Zertifikate & Geheimnisse** → Neuer geheimer Clientschlüssel (24 Monate) → **Wert** kopieren.
5. In die `.env`:
   ```
   MS_TENANT_ID="Verzeichnis-(Mandanten-)ID"
   MS_CLIENT_ID="Anwendungs-(Client-)ID"
   MS_CLIENT_SECRET="Wert des geheimen Schlüssels"
   MS_POSTFACH="info@oz-kaelte.de"
   CRON_SECRET="langes-zufallswort"     # erzeugen mit: openssl rand -hex 24
   ```
6. **Empfohlen (Sicherheit):** Die App darf sonst alle Postfächer der Firma lesen. In Exchange Online
   den Zugriff auf das eine Postfach beschränken (Exchange „RBAC für Anwendungen“ bzw.
   „Application Access Policy“). Das kann ein IT-Dienstleister in 10 Minuten erledigen.
7. Automatischer Abruf alle 10 Minuten – auf dem Server `crontab -e` und diese Zeile ergänzen:
   ```
   */10 * * * * curl -fsS -H "Authorization: Bearer DEIN_CRON_SECRET" https://crm.oz-kaelte.de/api/cron/posteingang > /dev/null
   ```
   Ohne Cronjob: im CRM unter Posteingang auf „E-Mails abrufen“ klicken.

Hinweis: Das CRM markiert abgeholte E-Mails in Outlook als gelesen. In Outlook bleibt alles erhalten.

## 3. WhatsApp Business

Wofür: Monteure schreiben dem Firmen-WhatsApp z. B. „Was steht morgen an?“, „Adresse Bäckerei Müller?“
oder „Welche Dichtheitsprüfungen sind diesen Monat fällig?“ – die KI antwortet aus dem CRM.
Sie kann auch Notizen ins Büro legen („Bitte 10 m Kupferrohr 1/4 bestellen“). Ändern oder löschen
kann sie nichts. Nachrichten von Kunden landen im Posteingang (optional mit automatischer Antwort).

1. Eine **eigene Nummer** für WhatsApp Business bereithalten (z. B. Festnetz oder zweite SIM;
   die Nummer darf noch nicht in einer WhatsApp-App verwendet werden).
2. <https://business.facebook.com> → Business-Konto für die Firma anlegen (später verifizieren).
3. <https://developers.facebook.com> → **App erstellen** → Typ „Business“ → Produkt **WhatsApp** hinzufügen
   → Telefonnummer hinzufügen.
4. Im Business-Konto unter **Systembenutzer** einen Benutzer anlegen, der App Zugriff geben und
   einen **dauerhaften Token** mit `whatsapp_business_messaging` erzeugen.
5. App-Einstellungen → Allgemein → **App-Geheimcode** kopieren.
6. In die `.env`:
   ```
   WHATSAPP_TOKEN="dauerhafter Token"
   WHATSAPP_PHONE_ID="Telefonnummer-ID (nicht die Nummer selbst)"
   WHATSAPP_VERIFY_TOKEN="frei-gewaehltes-wort"
   WHATSAPP_APP_SECRET="App-Geheimcode"
   WHATSAPP_ERLAUBTE_NUMMERN="4917612345678,4915112345678"   # Handys des Teams
   ```
7. `docker compose up -d`, dann bei Meta unter WhatsApp → Konfiguration → **Webhook**:
   - Callback-URL: `https://crm.oz-kaelte.de/api/whatsapp`
   - Verify-Token: dasselbe Wort wie `WHATSAPP_VERIFY_TOKEN`
   - Webhook-Feld **messages** abonnieren.

## 4. Telefon & KI-Telefonassistent

Wofür: Verpasste Anrufe erscheinen automatisch als offener **Rückruf** (Übersicht + Anrufe).
Ein KI-Telefonassistent kann Anrufe annehmen und nach dem Gespräch Zusammenfassung und Protokoll
schicken. Telefonnotizen können auch ohne Anbieter im CRM von Hand erfasst werden.

1. Zufallswort erzeugen: `openssl rand -hex 24` → in die `.env` als `TELEFON_WEBHOOK_SECRET="…"`.
2. Webhook-Adresse: `https://crm.oz-kaelte.de/api/telefon/<TELEFON_WEBHOOK_SECRET>`
3. **sipgate team**: Einstellungen → Webhooks → URL für eingehende **und** ausgehende Anrufe eintragen.
4. **KI-Telefonassistent** (Dienst mit EU-Servern und AV-Vertrag wählen): als „Webhook nach Gesprächsende“
   dieselbe URL eintragen. Erwartetes Format (JSON):
   ```json
   { "id": "abc123", "nummer": "+4917612345678", "name": "Herr Meier",
     "dauerSek": 95, "zusammenfassung": "Kühlzelle fällt aus, bittet um Rückruf",
     "transkript": "…", "rueckruf": true }
   ```
   (`from`, `summary`, `transcript`, `duration`, `callback` werden auch verstanden.)

## 5. Lexware Office

Keine Einrichtung nötig. Monatlich: **Finanzen → Ausgaben → „Export für Lexware“** → ZIP entpacken →
in Lexware Office unter **Belege → Belege hochladen** die Dateien aus „Eingangsrechnungen“
(und „Ausgangsrechnungen“) hineinziehen. Die `Belegliste.csv` dient zur Kontrolle (öffnet in Excel).
Für einen anderen Zeitraum: `/api/export/lexware?monat=2026-11` oder `?jahr=2026`.

---

## Kosten (ungefähr, Stand Dezember 2026 – bitte beim Anbieter prüfen)

| Dienst | Kosten |
|---|---|
| Anthropic (KI) | nach Verbrauch (meist Cent-Beträge je Vorgang) – Monatslimit in der Console setzen |
| Microsoft 365 Business Basic | Monatspreis je Benutzer laut Microsoft |
| WhatsApp Business Cloud API | Antworten auf Kundennachrichten innerhalb von 24 h meist kostenlos; Vorlagen-Nachrichten kosten |
| sipgate team | Monatspreis je Benutzer laut sipgate |
