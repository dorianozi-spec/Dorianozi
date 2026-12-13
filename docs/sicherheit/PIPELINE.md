# Prüf- und Sicherheits-Pipeline (GitHub Actions)

Datei: `.github/workflows/sicherheit.yml`. Läuft bei jedem Push auf `main`, bei jedem Pull Request,
montags früh (neue Lücken in vorhandenen Paketen) und auf Knopfdruck ("Run workflow").
Sie läuft nur auf GitHub-Servern mit einer leeren Testdatenbank und Testschlüsseln. Sie braucht keine
Geheimnisse und verbindet sich nie mit dem echten Server.

| Schritt | Werkzeug | Stoppt bei |
|---|---|---|
| Typprüfung, Unit-Tests, Build | TypeScript, Vitest, Next.js | jedem Fehler |
| Zugriffsschutz-Test | `tests/zugriff/zugriffstest.mjs` | einer Seite, API-Route oder Server-Aktion, die mehr erlaubt als in `tests/zugriff/erwartung.json` steht, oder die dort fehlt |
| DAST-Grundprüfung | OWASP ZAP Baseline (passiv) | nur Bericht (Artefakt `zap-bericht`) |
| Abhängigkeiten | `npm audit`, `npm audit signatures` | Lücke "hoch" oder "kritisch", ungültige Signatur |
| Secret-Scan | gitleaks, ganze Git-Historie | jedem Fund (Ausgabe geschwärzt) |
| Statische Code-Analyse | Semgrep (OWASP Top 10, TypeScript, React, Next.js, Node, Docker, Secrets, GitHub Actions) | Fund der Stufe ERROR, der nicht geprüft in `.github/semgrep-akzeptiert.txt` steht |
| Container | Trivy: Lücken in allen drei Images, Dockerfile-Prüfung | Lücke "hoch"/"kritisch" mit verfügbarem Update, Dockerfile-Fehler "hoch"/"kritisch" |
| Stückliste (SBOM) | Trivy, CycloneDX | nie (Artefakt `sbom`, 90 Tage) |

Alle fremden Bausteine sind auf Version und Prüfsumme festgelegt. Dependabot (`.github/dependabot.yml`)
schlägt wöchentlich Updates vor; jedes Update läuft wieder durch diese Pipeline.

## Regel für den Server

**Nur ein Stand mit grünem Haken bei "Prüfung und Sicherheit" wird auf den Server gespielt.**
Vor jedem Deploy auf GitHub beim letzten Commit von `main` nachsehen (grüner Haken).

## Fristen für bekannte Lücken in Paketen und Images

| Schweregrad | Beheben innerhalb von |
|---|---|
| kritisch | 3 Tagen (bei öffentlich ausgenutzter Lücke: sofort, notfalls Funktion abschalten) |
| hoch | 14 Tagen |
| mittel | 90 Tagen oder mit dem nächsten Update |
| niedrig | mit dem nächsten Update |

## Wenn die Pipeline rot ist

1. Auf den roten Schritt klicken und lesen, was gefunden wurde.
2. Zugriffsschutz-Test: Neue Seite/Route/Aktion? In `tests/zugriff/erwartung.json` eintragen, wer sie
   aufrufen darf (`oeffentlich`, `dienst`, `angemeldet`, `bearbeiten`, `admin`). Vorschlag aus dem Quelltext:
   `node tests/zugriff/zugriffstest.mjs --vorschlag`. Stimmt die Erwartung, aber der Test schlägt fehl,
   ist das eine echte Rechte-Lücke: im Code beheben, nicht in der Erwartung.
3. Paket-Lücke: Paket aktualisieren (`npm update <paket>` oder Dependabot-PR übernehmen). Nur wenn es
   keine Korrektur gibt: Risiko bewerten und dokumentiert entscheiden.
4. Secret gefunden: Das Geheimnis gilt als verbrannt. Sofort beim Anbieter neu erzeugen (rotieren),
   dann aus dem Code entfernen. Ein Löschen aus der Git-Historie allein reicht nicht.
5. Semgrep: Fund prüfen. Nur ein nachweisbarer Fehlalarm darf mit Begründung und Datum in
   `.github/semgrep-akzeptiert.txt`.

## Lokal ausführen

```bash
npm run lint && npm test && npm run build
# Zugriffsschutz-Test gegen eine lokale Testinstanz mit Testdatenbank (nie gegen den Server):
ZUGRIFFSTEST_ERLAUBT=ja BASIS_URL=http://localhost:3000 node tests/zugriff/zugriffstest.mjs
```
