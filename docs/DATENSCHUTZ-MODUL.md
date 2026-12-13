# Datenschutz-Modul (DSGVO)

Bereich **Sicherheit › Datenschutz** im CRM, nur für die Rolle ADMIN. Das Modul unterstützt die gesetzlichen
Pflichten technisch. Es ersetzt keine rechtliche Prüfung und macht das Unternehmen nicht automatisch
„DSGVO-konform“. Verträge, Datenschutzhinweise, Schulungen und Meldungen an die Behörde bleiben Aufgabe
des Verantwortlichen.

Die ausführlichen Unterlagen (Verarbeitungsverzeichnis, Löschkonzept, TOM, Auftragsverarbeiter,
Abnahme-Liste) liegen bewusst nicht im Repository, sondern im Projektordner des Betreibers.

## Seiten

| Seite | Zweck |
|---|---|
| `/datenschutz` | Übersicht: offene Anfragen mit Frist, Datenpannen mit 72-Stunden-Uhr, Lösch-Automatik, gesperrte Dienste |
| `/datenschutz/anfragen` | Anfragen von Betroffenen (Art. 15, 16, 17, 18, 20, 21, Widerruf) in vier Schritten: zuordnen, Identität prüfen, umsetzen, abschließen |
| `/datenschutz/person?kunde=…` | Alles zu einer Person: gespeicherte Daten, was gelöscht werden darf und was wegen Aufbewahrungspflichten bleiben muss, Widerspruch, Einschränkung, Einwilligungen |
| `/datenschutz/loeschfristen` | Fristenkatalog, Modus der Lösch-Automatik (Vorschau oder automatisch), Aufbewahrungs-Sperren |
| `/datenschutz/vorfaelle` | Datenpannen: Erfassung, Risikobewertung, Meldetext nach Art. 33 Abs. 3 als Entwurf |
| `/datenschutz/dienste` | Freigabe externer Dienste (KI, Microsoft 365, WhatsApp, Lexware, Telefonie, Ortung) |
| `/datenschutz/verzeichnis` | Datenverzeichnis: je Datenart Zweck, Rechtsgrundlage, Speicherort, Zugriff, Frist, Löschung, Empfänger, Drittland |

## Bausteine im Code

| Datei | Inhalt |
|---|---|
| `src/lib/protokoll.ts`, `src/lib/protokoll-kette.ts` | Änderungsprotokoll mit Hash-Kette (HMAC), Kategorien, entschärften Details, Echtheitsprüfung |
| `src/lib/protokoll-schluessel.ts` | eigener Schlüssel der Kette, verschlüsselt in der Tabelle `Systemschluessel`; wird beim Schlüsselwechsel mit umgeschlüsselt |
| `prisma/migrations/20261213120000_datenschutz` | neue Tabellen, Datenbank-Trigger gegen Ändern und vorzeitiges Löschen des Protokolls |
| `src/lib/datenschutz/fristen.ts` | Fristenkatalog und Fristberechnung (Jahresende, Monatsfrist, 72 Stunden) |
| `src/lib/datenschutz/aufbewahrung.ts` | Lösch-Automatik; Standard ist „nur Vorschau“ |
| `src/lib/datenschutz/kunde-loeschen.ts` | Löschung nach Art. 17 mit Prüfung der Aufbewahrungspflichten |
| `src/lib/datenschutz/loeschsperre.ts` | verhindert das Löschen von Adressen, Anlagen und Mitarbeitern mit aufbewahrungspflichtigen Unterlagen |
| `src/lib/datenschutz/journal.ts` | Lösch-Journal (nur Verweise, keine Inhalte) und Wiederanwendung nach einer Wiederherstellung |
| `src/lib/datenschutz/auskunft.ts` | Auskunftsdatei (Art. 15) und Datenübertragung (Art. 20) |
| `src/lib/datenschutz/dienste.ts` | Freigabe-Prüfung vor jeder Übermittlung an einen externen Dienst; ohne Freigabe wird nichts gesendet |
| `src/lib/datenschutz/sperren.ts` | Aufbewahrungs-Sperren (Legal Hold) |
| `src/lib/datenschutz/verzeichnis.ts` | Datenverzeichnis; neue Datenarten hier ergänzen |
| `src/lib/aktionen/datenschutz.ts` | alle Aktionen des Bereichs, nur ADMIN, alle protokolliert |

## Betrieb

- **Nachts vor dem Backup:** `scripts/aufbewahrung.ts` (Lösch-Automatik) und `scripts/loeschjournal-export.ts`
  laufen aus `deploy/backup.sh`.
- **Nach einer Wiederherstellung aus dem Backup:** Lösch-Journal anwenden, damit gelöschte Daten nicht
  zurückkommen. Befehle in `docs/sicherheit/BETRIEB.md` (erst mit `--probe`, dann echt).
- **Neuer externer Dienst:** in `DIENSTE` (dienste.ts) eintragen und vor dem ersten Senden
  `await freigabePruefen("<id>")` aufrufen.
- **Neue Datenart:** in `verzeichnis.ts` und, falls nötig, als Regel in `fristen.ts` ergänzen. Der Test
  `tests/datenschutz-fristen.test.ts` prüft, dass alle Pflichtangaben gefüllt sind.

## Tests

- `tests/datenschutz.test.ts`: Hash-Kette, Entschärfung der Protokoll-Details, IP-Fingerabdruck
- `tests/datenschutz-fristen.test.ts`: Fristen, Zeitumrechnung, Meldetext, Vollständigkeit von Verzeichnis und Fristenkatalog
