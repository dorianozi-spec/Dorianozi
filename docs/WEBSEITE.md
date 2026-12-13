# Firmen-Webseite oz-kaelte.de

Der Ordner `webseite/` **ist** die fertige Webseite: reine HTML-Dateien, ein Stylesheet, ein kleines
JavaScript, Schriften und Bilder. Es gibt keinen Build-Schritt, kein Node.js und kein npm.
Was in diesem Ordner liegt, sehen die Besucher genau so.

| Datei / Ordner | Wofür |
| --- | --- |
| `index.html`, `kontakt.html`, … | je eine Seite (Adresse ohne `.html`, z. B. `oz-kaelte.de/kontakt`) |
| `privat.html`, `gewerbe.html`, `branchen.html` | Übersichten für Privatkunden, Unternehmen und Branchen |
| `klimaanlage.html`, `co2-kaelteanlagen.html`, … | 8 Leistungsseiten (2 privat, 4 gewerblich, Wartung, Störungsdienst) |
| `lebensmittelhandel.html`, `rechenzentren.html`, … | 11 Branchenseiten |
| `klimaanlage-<ort>.html` | 30 Ortsseiten im Umkreis von 40 km, mit Stadtteilen (für Google) |
| `einsatzgebiet.html` | Karte mit allen Städten |
| `karriere-<stelle>.html` | 4 Stellenanzeigen (mit Google-for-Jobs-Daten) |
| `assets/css/style.css` | das ganze Design (Farben und Schriften stehen oben in der Datei) |
| `assets/js/main.js` | Formulare, sanftes Einblenden, Start-Hinweis, Förderfrist |
| `assets/fonts/` | Archivo (Überschriften) und Source Sans 3 (Text), selbst gehostet |
| `assets/img/` | Logo, Favicon, Vorschaubild fürs Teilen (`og-bild.png`) |
| `bild-prompts.txt` | Texte für einen KI-Bildgenerator, eine pro Bildstelle |
| `.htaccess` | gleiche Regeln für einen Apache-Server (falls die Seite einmal umzieht) |
| `Caddyfile`, `Dockerfile` | kleiner Webserver für die Seite auf dem Hetzner-Server |

## Formulare

Anfrage- und Bewerbungsformular schicken an die **eigene Adresse der Webseite**
(`/api/anfrage` und `/api/bewerbung`, gleiche Domain, kein CORS). Der Haupt-Caddy leitet im Server-Netz an
das CRM weiter und hängt den geheimen Dienst-Schlüssel `LEAD_DIENST_TOKEN` an; der Browser sieht ihn nie.
Die Schnittstelle kann nur neu anlegen und gibt nur „ok“ oder eine Fehlermeldung zurück.
Anfragen landen unter **Anfragen** (Status „Neu“, 24-Stunden-Ziel), Bewerbungen verschlüsselt unter
**Planung › Bewerbungen**. Schutz: unsichtbares Honigtopf-Feld, Mindestzeit von 3 Sekunden, Höchstalter
der Seite 7 Tage, Begrenzung pro Absender (Caddy 20/Minute, CRM 5/Stunde) und insgesamt (100/Stunde),
Doppel-Absendeschutz über `idempotenz` (crypto.randomUUID()), feste Feldliste, Zeichen- und Unicode-Prüfung,
höchstens 64 KB je Anfrage. Lebensläufe werden am Inhalt geprüft (nur PDF, JPG, PNG, WebP, höchstens 10 MB).
Not-Aus: im CRM unter Integrationen oder `WEBSEITEN_ANNAHME="aus"` in der `.env`.

Antworten für JavaScript: 200 `{ok:true}` (erst nach dem Speichern), 422 `{fehler}` (Angaben),
429 (zu viele), 503 (Not-Aus), 413 (zu groß). Ohne JavaScript: Weiterleitung auf `/danke` bzw. kurze Fehlerseite.

Die Formulare funktionieren erst, wenn die Seite unter oz-kaelte.de online ist.

## „Öffnet bald“-Seite (Standard bis zum Start)

Solange die Firma noch nicht in die Handwerksrolle eingetragen ist, zeigt der Server nur eine einzelne Seite
aus `webseite/bald/` („Ab dem 01.04.2027 sind wir für Sie da“, Tageszähler, Impressum, Datenschutz, kein Formular,
keine Leistungsliste). Die volle Webseite liegt fertig daneben.

- Umschalten auf die volle Webseite: in `/opt/oz-crm/.env` die Zeile `WEBSEITE_ORDNER="/srv"` ergänzen,
  dann `docker compose up -d --build`. Ohne diese Zeile gilt `/srv/bald`.
- Im Impressum der Bald-Seite steht Dorian persönlich. Nach dem Notartermin auf „OZ Kälte & Klimatechnik GmbH in Gründung“ ändern.

## Online stellen (einmalig, zusammen mit Dorian)

1. **IONOS → Domains → oz-kaelte.de → DNS**
   - A-Eintrag `@` auf `116.203.54.22`
   - A-Eintrag `www` auf `116.203.54.22`
   - vorhandene AAAA-Einträge für `@` und `www` löschen (sie zeigen sonst auf die IONOS-Parkseite)
   - Der Eintrag `crm` bleibt wie er ist.
2. **Auf dem Server** in `/opt/oz-crm/.env` eine Zeile ergänzen: `WEBSEITE_DOMAIN="oz-kaelte.de"`
3. **Aktualisieren:** `cd /opt/oz-crm && git pull && docker compose up -d --build`
4. **Prüfen:** `https://oz-kaelte.de` aufrufen, eine Testanfrage schicken, im CRM unter Anfragen nachsehen.

Wenn etwas nicht startet: `docker compose run --rm caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`
zeigt Fehler im Caddyfile. Solange `WEBSEITE_DOMAIN` fehlt, läuft die Webseite nur intern
(`webseite.localhost`) und ändert nichts an der öffentlichen Adresse.

## Nach dem Start: bei Google sichtbar werden

1. **Google Search Console**: Domain `oz-kaelte.de` hinzufügen (Bestätigung per TXT-Eintrag bei IONOS),
   dann unter „Sitemaps“ `https://oz-kaelte.de/sitemap.xml` einreichen.
2. **Google-Unternehmensprofil** anlegen: gleicher Name und gleiche Telefonnummer wie auf der
   Webseite, Kategorie „Klimaanlagenservice“ bzw. „Kältetechniker“, Einsatzgebiet 40 km.
   Die Anschrift ist privat: im Profil als **Servicegebiet ohne Adresse** anlegen (Adresse ausblenden).
   Danach die Adresse des Profils in den Google-Daten jeder Seite ergänzen (`"sameAs": ["…"]` im JSON-LD-Block `HVACBusiness`).
3. Nach jedem Auftrag um eine **Google-Bewertung** bitten. Bewertungen sind im Umkreis der wichtigste Hebel.
4. Optional: Bing Webmaster Tools (übernimmt die Daten aus der Search Console).

## Inhalte ändern

- Texte direkt in der jeweiligen HTML-Datei ändern. Kopf- und Fußzeile sind in jeder Datei gleich:
  Eine Änderung am Menü oder an der Fußzeile muss in **allen** HTML-Dateien gemacht werden.
- Nach einer Änderung an `style.css` oder `main.js` die Zahl hinter `?v=` in allen HTML-Dateien
  um eins erhöhen, damit Browser die neue Datei laden.
- Neue Seite: vorhandene Seite kopieren, Titel, Beschreibung, `canonical` und `og:url` (ohne `.html`)
  anpassen, in `sitemap.xml` eintragen und im Menü bzw. in der Fußzeile verlinken.
- **Fotos (so bleibt die Seite schnell):** Jedes Foto wird mit `scripts/webseite-foto.py` aufbereitet
  (braucht Python mit Pillow): `python3 scripts/webseite-foto.py foto.jpg lebensmittelhandel 4/3 webseite/assets/img/fotos`.
  Das Skript dreht Handyfotos richtig, entfernt alle Metadaten (auch den GPS-Standort), schneidet auf
  das Seitenverhältnis zu und legt drei Größen (480, 800, 1200 px) als AVIF und WebP an, meist 15 bis 90 KB.
  Jede Bildstelle ist im HTML mit einem Kommentar markiert (`<!-- Bildstelle "…": … Geplanter Alt-Text: … -->`).
  Der Platzhalter `<div class="bildstelle" …>` wird ersetzt durch:
  ```html
  <picture>
    <source type="image/avif" srcset="/assets/img/fotos/<name>-480.avif 480w, /assets/img/fotos/<name>-800.avif 800w, /assets/img/fotos/<name>-1200.avif 1200w" sizes="(max-width: 960px) 100vw, 600px">
    <img class="bild" src="/assets/img/fotos/<name>-800.webp" srcset="/assets/img/fotos/<name>-480.webp 480w, /assets/img/fotos/<name>-800.webp 800w, /assets/img/fotos/<name>-1200.webp 1200w" sizes="(max-width: 960px) 100vw, 600px" alt="<Alt-Text>" style="--verhaeltnis: 4 / 3" width="1200" height="900" loading="lazy" decoding="async">
  </picture>
  ```
  Der Browser lädt so nur die passende Größe im kleinsten Format, und erst kurz bevor das Bild sichtbar wird.
  Die Branchenseiten haben je eine Bildstelle (z. B. Kühlmöbel beim Lebensmittelhandel), die Texte für
  den Bildgenerator stehen in `bild-prompts.txt`.
- **Startseiten-Bild:** `assets/img/buehne-ruhrgebiet.svg` ist eine eigene Zeichnung (Abendstimmung
  im Ruhrgebiet mit Klimaanlage, Wärmepumpe, Kälteanlage auf dem Dach und Servicewagen), eingebunden
  als Hintergrund über `.buehne-start` in `style.css`. Unterseiten haben weiter das feine Raster.
- **Anfrageformular:** Erste Frage ist immer „Privat- oder Gewerbekunde?“ (`kundenart`). Danach sieht
  der Kunde nur die passenden Leistungen. Pflicht: Vor- und Nachname, Anschrift (Straße, PLZ, Ort),
  Telefon oder E-Mail, bei Gewerbe der Firmenname. Das CRM prüft dasselbe noch einmal
  (`src/lib/lead-pruefen.ts`) und zeigt die Kundenart als Abzeichen in der Anfrage.
- **Private Anschrift:** Die Straße steht nur im Impressum (Pflicht nach § 5 DDG). Nicht auf Kontakt,
  Fußzeile oder in den Google-Daten (JSON-LD) ergänzen. Sobald es eine Geschäftsadresse gibt, das Impressum umstellen.
- **Impressum:** Sobald die GmbH eingetragen ist, Registergericht, HRB-Nummer und USt-IdNr. ergänzen
  und „in Gründung“ entfernen (Impressum, Datenschutz, Fußzeile, `legalName` in den Google-Daten).

## Start am 1. April 2027

Alle Hinweise „Ab 1. April 2027 …“ tragen das Merkmal `data-bis-start` und werden ab diesem Tag
automatisch ausgeblendet (`assets/js/main.js`). Danach können sie auch ganz aus dem HTML gelöscht werden.

## Förderfrist BAFA

Der Hinweis zur Bundesförderung für Kälte- und Klimaanlagen (Anträge nur bis 31.12.2026) trägt
`data-bis="2026-12-31"` und verschwindet nach diesem Tag von selbst. Den Text im Förder-Kasten
(Gewerbe, CO₂-Kälteanlagen, Kühlzellen, Sonderanlagen) danach an die dann gültigen Programme anpassen.
