# Zusatzfunktionen einrichten (Outlook, Threema, Telefon, Webseite, Fahrzeuge)

Alle Zusatzfunktionen sind **freiwillig**. Ohne Zugangsdaten bleiben sie einfach ausgeschaltet –
das CRM funktioniert trotzdem vollständig. Den aktuellen Stand sehen Sie im CRM unter
**Einstellungen › Integrationen**.

**Wichtig:** Zugangsdaten nur in die Datei `/opt/oz-crm/.env` auf dem Server schreiben
(`nano /opt/oz-crm/.env`), niemals per Mail oder Chat verschicken. Danach einmal:

```bash
cd /opt/oz-crm && docker compose up -d
```

---

## KI und Lexware Office: entfernt (Dezember 2026)

Die Anbindungen an die KI von Anthropic (Claude) und an Lexware Office wurden auf Wunsch von Dorian komplett
aus dem CRM entfernt. Es gibt keinen Programmcode mehr, der Daten dorthin schickt – auch wenn in einer alten
`.env` noch `ANTHROPIC_API_KEY` oder `LEXWARE_API_KEY` steht (die Zeilen können gelöscht werden).
Belege für Buchhaltung und Steuerberatung: **Finanzen › Ausgaben › „Belege-Export (ZIP)“** (nur Download).
Der neue Threema-Assistent (Abschnitt 3b) nutzt ausschließlich eine KI in Deutschland bzw. auf dem eigenen Server.

---

## 2. Outlook / Microsoft 365

Wofür: E-Mails an z. B. `info@oz-kaelte.de` landen unter **Anfragen** im CRM – mit dem Kunden
verknüpft (über die E-Mail-Adresse). Anhänge lassen sich mit einem Klick als Eingangsrechnung
übernehmen. Antworten direkt aus dem CRM.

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

## 3. Threema (ersetzt WhatsApp seit Dezember 2026)

Warum: WhatsApp (Meta) verarbeitet Nachrichten in den USA. Threema ist ein Schweizer Anbieter mit Servern
in der Schweiz, und im Ende-zu-Ende-Modus kann auch Threema die Inhalte nicht lesen. Die WhatsApp-Anbindung
ist entfernt; alte WhatsApp-Nachrichten bleiben im CRM lesbar.

Wofür: Kunden schreiben an die Threema-ID der Firma → die Nachricht landet unter **Anfragen**, und Sie
antworten direkt aus dem CRM (Kasten „Antworten per Threema“). Kunden brauchen dafür die Threema-App.

Mitarbeiter brauchen **kein** Threema. Optional: Wer doch Threema hat, kann mit seiner ID in
`THREEMA_TEAM_IDS` Notizen direkt in den Posteingang des Büros schicken. Leer lassen = ausgeschaltet.

1. Auf <https://gateway.threema.ch> ein Konto anlegen und eine **Gateway-ID im Ende-zu-Ende-Modus**
   beantragen (beginnt mit `*`). Credits kaufen – jede gesendete Nachricht kostet einen kleinen Betrag.
2. Auf dem Server das Schlüsselpaar erzeugen:
   ```bash
   cd /opt/oz-crm && docker compose exec app node node_modules/tsx/dist/cli.mjs scripts/threema-schluessel.ts
   ```
   Den **öffentlichen** Schlüssel beim Beantragen der ID bei Threema angeben. Den **privaten** Schlüssel
   nur in die `.env` eintragen.
3. In die `.env`:
   ```
   THREEMA_ID="*OZKAELT"
   THREEMA_SECRET="API-Geheimnis aus dem Gateway-Bereich"
   THREEMA_PRIVATE_KEY="privater Schlüssel aus Schritt 2"
   THREEMA_TEAM_IDS=""   # optional, leer lassen – Mitarbeiter brauchen kein Threema
   ```
4. `docker compose up -d`, dann im Gateway-Bereich bei der ID die **Rückruf-Adresse** eintragen:
   `https://crm.oz-kaelte.de/api/threema` (eingehende Nachrichten einschalten).
5. Im CRM unter **Datenschutz › Dienste** „Threema“ freigeben, nachdem der Auftragsverarbeitungsvertrag
   mit der Threema GmbH abgeschlossen ist.
6. Test: vom eigenen Handy an die Gateway-ID schreiben → erscheint unter Anfragen → dort antworten.

Sicherheit: Jeder Rückruf trägt eine Signatur mit dem API-Geheimnis; ohne gültige Signatur wird nichts
gelesen. Inhalte werden erst im CRM entschlüsselt und dort verschlüsselt gespeichert.

Die alten WhatsApp-Zeilen in der `.env` (`WHATSAPP_…`) können gelöscht werden.

## 3b. KI-Assistent für den Chef über Threema (ohne USA)

Dorian schreibt dem CRM per Threema wie einer Büro-Mitarbeiterin, z. B. „Wer hat heute angerufen?“,
„Welche Angebote warten auf Freigabe?“, „Antworte auf die Anfrage von Müller, dass wir Donnerstag kommen“.
Der Assistent liest mit Büro-Rechten (Anrufe, Anfragen, Angebote, offene Rechnungen, Eingangsrechnungen,
Termine, Kunden). **Alles, was etwas sendet oder ändert, wird nur vorbereitet** – ausgeführt wird erst,
wenn Dorian mit **JA** antwortet (NEIN bricht ab, nach 15 Minuten verfällt der Vorschlag).
Möglich sind: Anfrage per E-Mail/Threema beantworten, Angebot freigeben (festschreiben), Anruf abhaken,
Notiz ins Büro legen. Löschen, Zahlungen und Rechte gibt es bewusst nicht. Jede Ausführung steht im
Änderungsprotokoll mit „über Threema-Assistent“.

Dazu kommen **Meldungen**: neue Anrufe (KI-Telefon) und verpasste Anrufe (sipgate), neue Anfragen
(E-Mail, Webseite, Threema), neue Eingangsrechnungen und morgens ein Überblick.

**Datenort:** Die KI läuft beim IONOS AI Model Hub (Rechenzentrum Berlin, Daten werden laut IONOS nicht
zum Training verwendet) oder später auf dem eigenen Mini-PC. Der Code akzeptiert nur
`*.inference.de-txl.ionos.com`, `localhost`, `127.0.0.1` und das eigene VPN (10.8.0.x) –
eine US-Adresse (OpenAI, Anthropic, Google …) wird abgelehnt, auch wenn sie in der `.env` steht.
Weitere EU-Server nur bewusst über `KI_ERLAUBTE_HOSTS`.

Einrichten (Schlüssel trägt Dorian selbst ein):

1. Threema (Abschnitt 3) einrichten.
2. Bei IONOS den **AI Model Hub** buchen, im Data Center Designer einen API-Schlüssel (Token) erzeugen,
   Auftragsverarbeitungsvertrag abschließen.
3. Modell wählen, das **Tool Calling** kann (Liste: https://docs.ionos.com/cloud/ai/ai-model-hub/how-tos/tool-calling).
   Die genaue Modell-ID zeigt:
   ```bash
   curl -s -H "Authorization: Bearer $KI_API_KEY" https://openai.inference.de-txl.ionos.com/v1/models
   ```
4. In die `.env`: `KI_API_KEY`, `KI_MODELL`, `THREEMA_CHEF_ID` (Dorians private Threema-ID, 8 Zeichen),
   `THREEMA_CHEF_EMAIL` (Dorians Anmelde-E-Mail im CRM).
5. Im CRM unter **Datenschutz › Dienste** „KI-Assistent (EU)“ freigeben.
6. Morgenüberblick (Mo–Sa, 7 Uhr) per Cronjob auf dem Server:
   ```
   0 7 * * 1-6 curl -fsS -H "Authorization: Bearer DEIN_CRON_SECRET" https://crm.oz-kaelte.de/api/cron/morgen > /dev/null
   ```

Später auf dem Mini-PC: `KI_API_URL=http://127.0.0.1:11434/v1` (z. B. Ollama mit einem Modell mit Tool Calling),
dann verlässt nichts mehr das Haus.

---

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
   Der Kunde wird im CRM über die Rufnummer erkannt.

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
| Microsoft 365 Business Basic | Monatspreis je Benutzer laut Microsoft |
| Threema Gateway | einmalige Einrichtung plus Credits je Nachricht – aktuelle Preise auf gateway.threema.ch |
| IONOS AI Model Hub | Abrechnung nach verbrauchten Tokens – aktuelle Preise bei IONOS |
| sipgate team | Monatspreis je Benutzer laut sipgate |
