# Zusatzfunktionen einrichten (KI, Outlook, WhatsApp, Telefon, Lexware)

Alle Zusatzfunktionen sind **freiwillig**. Ohne Zugangsdaten bleiben sie einfach ausgeschaltet –
das CRM funktioniert trotzdem vollständig. Den aktuellen Stand sehen Sie im CRM unter
**Einstellungen › Integrationen**.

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

Wofür: E-Mails an z. B. `info@oz-kaelte.de` landen unter **Anfragen** im CRM – von der KI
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
   Ohne Cronjob: im CRM unter Anfragen auf „E-Mails abrufen“ klicken.

Hinweis: Das CRM markiert abgeholte E-Mails in Outlook als gelesen. In Outlook bleibt alles erhalten.

## 3. WhatsApp Business

Wofür: Monteure schreiben dem Firmen-WhatsApp z. B. „Was steht morgen an?“, „Adresse Bäckerei Müller?“
oder „Welche Dichtheitsprüfungen sind diesen Monat fällig?“ – die KI antwortet aus dem CRM.
Sie kann auch Notizen ins Büro legen („Bitte 10 m Kupferrohr 1/4 bestellen“). Ändern oder löschen
kann sie nichts. Nachrichten von Kunden landen unter Anfragen (optional mit automatischer Antwort).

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

## 4. Eigene Rufnummer mit KI-Telefonagent → Anrufe als Bon-Karten

So funktioniert es: Kunden rufen eine eigene Nummer an (z. B. Ihre Service-Nummer). Ein KI-Telefonagent
nimmt ab, führt ein kurzes Gespräch (Name, Adresse, Anliegen, wie dringend, Rückrufzeit) und schickt
nach dem Auflegen **Zusammenfassung + Gesprächsprotokoll** an das CRM. Dort erscheint jeder Anruf als
**Bon-Karte** unter **Anrufe** – Spalten *Neu → In Arbeit → Erledigt*, Störungen rot markiert.
Auf der Karte: übernehmen, Kunde anlegen, Projekt/Angebot, Einsatz planen, erledigt.

**Schritt 1 – Telefonagent-Dienst wählen.** Wichtig bei der Auswahl:
- deutsche Stimme, Server in der EU, Auftragsverarbeitungsvertrag (AVV) möglich
- eigene deutsche Rufnummer oder Weiterleitung von Ihrer bestehenden Nummer
- **„Webhook nach Gesprächsende“** (sendet die Anrufdaten an eine Internetadresse)
- Beispiele für den deutschsprachigen Markt: zeeg, fonio (Funktionen und Preise vorher prüfen)

**Schritt 2 – Gesprächsleitfaden im Dienst hinterlegen** (Vorschlag):
> „OZ Kälte & Klimatechnik, guten Tag, hier ist der digitale Assistent. Worum geht es?“
> Erfragen: Name, Firma (falls gewerblich), Adresse der Anlage, Rückrufnummer, Anliegen,
> bei Kälte-/Kühlzellen-Ausfall: Temperatur und ob Ware gefährdet ist → als dringend markieren.
> Keine Preise oder festen Termine zusagen – „Wir rufen Sie schnellstmöglich zurück.“

**Schritt 3 – Verbindung zum CRM:**
1. Zufallswort erzeugen: `openssl rand -hex 24` → in die `.env` als `TELEFON_WEBHOOK_SECRET="…"` → `docker compose up -d`.
2. Im Telefon-Dienst als Webhook eintragen: `https://crm.oz-kaelte.de/api/telefon/<TELEFON_WEBHOOK_SECRET>`
3. Die Felder so zuordnen (JSON); andere/englische Namen werden teils auch erkannt:
   ```json
   { "id": "abc123", "nummer": "+4917612345678", "name": "Herr Meier",
     "firma": "Metzgerei Meier", "strasse": "Hauptstr. 5", "plz": "80331", "ort": "München",
     "email": "meier@example.de", "anliegen": "Kühlzelle zu warm",
     "dringend": true, "dauerSek": 95,
     "zusammenfassung": "Kühlzelle zeigt +9 °C, Ware gefährdet. Bittet um Techniker heute.",
     "transkript": "…" }
   ```
   Fehlt etwas (z. B. Kategorie oder „dringend“), ergänzt die Claude-KI es automatisch, wenn der
   `ANTHROPIC_API_KEY` eingetragen ist.

**Ohne KI-Agent:** Mit **sipgate team** (Einstellungen → Webhooks, gleiche URL) erscheint jeder
verpasste Anruf automatisch als Bon „bitte zurückrufen“. Telefonnotizen kann man auch von Hand anlegen.

## 4b. Anfragen von der Webseite (Leads)

Anfragen aus dem Kontaktformular landen unter **Anfragen** mit Status „Neu“. Dort mit einem Klick
„Als neuen Kunden anlegen“ (mit Dublettenprüfung), danach „Angebot schreiben“ oder „Auftrag anlegen“.

- **Einfachster Weg:** Auf der Webseite einen Knopf „Anfrage stellen“ auf
  `https://crm.oz-kaelte.de/anfrage` verlinken – fertiges Formular im OZ-Design, mit Spamschutz.
  Mit `?anliegen=Wärmepumpe` ist das Anliegen schon vorausgewählt.
- **Formular der eigenen Webseite** (Ordner `webseite/`): sendet an die eigene Adresse
  `https://oz-kaelte.de/api/anfrage` (JSON per fetch oder normales Formular), Bewerbungen an
  `https://oz-kaelte.de/api/bewerbung`. Caddy leitet im Server-Netz an das CRM weiter und hängt den
  Dienst-Schlüssel `LEAD_DIENST_TOKEN` an. Direkt über `crm.oz-kaelte.de/api/lead` ist nichts erreichbar.
  Verstandene Feldnamen: `vorname`, `nachname` (oder `name`), `firma`, `email`, `telefon`, `strasse`,
  `plz`, `ort`, `kundenart`, `anliegen`, `nachricht`, `idempotenz` (Zufalls-ID gegen Doppelklick),
  `_t`, `_seite`, `_weiter`. Fremde Webseiten (IONOS-Baukasten o. Ä.) können nicht mehr direkt senden.
- **Not-Aus:** Unter Integrationen „Not-Aus: Annahme stoppen“ oder `WEBSEITEN_ANNAHME="aus"` in der `.env`.
- Hinweis Datenschutz: Das Formular in die Datenschutzerklärung der Webseite aufnehmen
  (Zweck: Bearbeitung der Anfrage; Speicherort: eigener Server bei Hetzner in Deutschland).

## 5. Lexware Office

**Mit Schnittstelle (empfohlen):**
1. In Lexware Office: **Einstellungen → Erweiterungen → Public API** → API-Schlüssel erzeugen und kopieren.
2. In die `.env`: `LEXWARE_API_KEY="…"` → `docker compose up -d`.
3. Im CRM unter **Integrationen → Lexware Office**: „Verbindung testen“, dann „Jetzt übertragen“.

Was passiert:
- Kunden werden als Kontakte (Rolle Kunde) angelegt.
- Fertige Ausgangsrechnungen werden als PDF mit **unserer** Rechnungsnummer übertragen – so gibt es nur
  einen Nummernkreis (GoBD). Lexware liest sie als Beleg ein.
- Hochgeladene Eingangsrechnungen werden ebenfalls übertragen.
- „Zahlungen abgleichen“: Rechnungen, die in Lexware als bezahlt gelten, werden im CRM auf „bezahlt“ gesetzt.
- Lexware erlaubt 2 Anfragen pro Sekunde – große Mengen dauern daher etwas.

**Ohne Schnittstelle:** Monatlich **Finanzen → Ausgaben → „Export für Lexware“** → ZIP entpacken →
in Lexware Office unter **Belege → Belege hochladen** hineinziehen. Die `Belegliste.csv` dient zur Kontrolle.

---

## 6. GPS-Tracker & UTA-Tankkarte (Fahrzeuge → Fahrten & Tanken)

**Wozu:** Fahrten außerhalb der Arbeitszeit werden am Fahrzeug notiert und müssen als „dienstlich“ oder „privat“ eingestuft werden. Tankvorgänge der UTA-Karte werden automatisch geprüft:
außerhalb der Arbeitszeit, falscher Kraftstoff, Shop-Einkäufe, mehr Liter als der Tank fasst, zweimal in 6 Stunden, km-Stand rückwärts und – mit GPS – ob das Fahrzeug zur Tankzeit überhaupt unterwegs war.

**Datenschutz (wichtig, vor dem Einbau):**
1. Jeden Fahrer schriftlich informieren – Vorlage unter *Fahrzeuge → Fahrten & Tanken → Mitarbeiter-Info* (Art. 13 DSGVO). Bei Betriebsrat: Zustimmung nötig (§ 87 Abs. 1 Nr. 6 BetrVG).
2. Private Nutzung der Fahrzeuge sollte schriftlich ausgeschlossen sein (Dienstwagen-/Tankkartenregelung). Ist Privatnutzung erlaubt, darf in der Freizeit nicht geortet werden.
3. Das CRM löscht automatisch: Positionen nach 30 Tagen, Fahrten nach 12 Monaten, Tankdaten nach 24 Monaten. Nur ADMIN sieht die Daten, jeder Aufruf steht im Protokoll.
4. Mit dem Tracker-Anbieter einen AV-Vertrag (Art. 28 DSGVO) abschließen.

**GPS-Tracker:** Jeder Tracker mit Zündungs-Erkennung, dessen Portal Positionen per Webhook weiterleiten kann (z. B. Teltonika-Geräte über Traccar, eigener Traccar-Server oder Tracker-Portal mit „Forward URL“).
- `TELEMATIK_WEBHOOK_SECRET` in die `.env` (mind. 16 Zeichen), neu starten.
- Weiterleitung auf `https://crm.oz-kaelte.de/api/telematik/<TELEMATIK_WEBHOOK_SECRET>` stellen.
- Verstanden werden: Traccar-JSON (`position` + `device`), OsmAnd-Parameter (`?id=…&lat=…&lon=…&timestamp=…&ignition=true`) und einfaches JSON `{ "geraet", "lat", "lon", "zeit", "zuendung", "kmh", "km" }`, fertige Fahrten mit `"typ": "fahrt"`.
- Geräte-ID (IMEI) beim Fahrzeug unter *Bearbeiten → GPS-Tracker & Tankkarte* eintragen.

**UTA-Tankkarte:** UTA bietet keinen offenen Webhook für Kleinbetriebe; die Transaktionen kommen als Datei-Export (UTA-Portal / App, für Großkunden auch per FTP).
- Im UTA-Portal die Transaktionen als **CSV** exportieren und unter *Fahrzeuge → Fahrten & Tanken* hochladen. Spalten (Datum, Uhrzeit, Kartennummer, Kennzeichen, Tankstelle, Produkt, Menge, Betrag, km-Stand) werden automatisch erkannt, doppelte übersprungen.
- Automatisch geht es über denselben Webhook mit `"typ": "tank"` (z. B. von einem Fuhrpark-Dienstleister mit UTA-Anbindung).
- Tipp: In der UTA-Kartenverwaltung zusätzlich Produkt-Beschränkung (nur Diesel/AdBlue) und Tageslimits setzen – dann geht privates Tanken gar nicht erst durch.
- Die monatliche UTA-Rechnung bleibt der Buchungsbeleg (Finanzen → Ausgaben).

## Kosten (ungefähr, Stand Dezember 2026 – bitte beim Anbieter prüfen)

| Dienst | Kosten |
|---|---|
| Anthropic (KI) | nach Verbrauch (meist Cent-Beträge je Vorgang) – Monatslimit in der Console setzen |
| Microsoft 365 Business Basic | Monatspreis je Benutzer laut Microsoft |
| WhatsApp Business Cloud API | Antworten auf Kundennachrichten innerhalb von 24 h meist kostenlos; Vorlagen-Nachrichten kosten |
| sipgate team | Monatspreis je Benutzer laut sipgate |
