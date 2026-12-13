# OZ CRM: Design-System und Navigation (CRM 2.0)

Kurze Regeln, damit jede Seite gleich aussieht und gleich funktioniert. Alles Zentrale liegt in wenigen Dateien:

| Was | Datei |
| --- | --- |
| Farben, Schrift, Abstände, Radien, Knöpfe, Felder, Status-Chips, Tabellen, Reiter, Filter, Dialog | `src/app/globals.css` |
| Hauptnavigation (9 Bereiche, Reiter, Rollen) | `src/lib/bereiche.ts` |
| Bausteine (Kopf, Abschnitt, Chip, Kennzahl, Filter, Suche, SortKopf, Seiten, SeitenReiter) | `src/components/ui.tsx` |
| Symbole (statt Emojis) | `src/components/symbole.tsx` |
| Zurück-Pfeil, Brotkrumen, Listen-Gedächtnis, Warnung bei ungespeicherten Änderungen | `src/components/verlauf.tsx` |

## Farben und Schrift

- Marke: Nachtblau `nacht` (#0b2a45) für die Seitenleiste, Eisblau `eis`/`oz-600` (#0067c7) für Hauptaktionen und Links, Polarblau `polar` (#19d3ff) nur als Akzent auf dunklem Grund.
- Fläche `bg-flaeche` (weiß bzw. dunkel im Dunkelmodus), Seitengrund `bg-grund`. Nie `bg-white` direkt verwenden.
- Grauer Hilfstext mindestens `text-slate-500` (erreicht 4,5:1 auf Fläche und Seitengrund). `text-slate-400` nicht für Text.
- Schrift: Archivo für Überschriften (`font-titel`), Source Sans 3 für Text. Beide liegen lokal in `src/app/schriften/` (keine externen Server).
- Freie Farben aus Daten (z. B. Mitarbeiterfarbe): Schriftfarbe mit `schriftAuf(farbe)` aus `src/lib/format.ts` setzen.

## Bausteine

- Seite beginnt mit `<Kopf titel unter>`; Aktionen rechts im Kopf, höchstens eine Hauptaktion (`btn-primaer`), Rest `btn-zweit` oder `btn-leise`.
- Inhalte in `<Abschnitt titel>` (schlichte Fläche, kein Schatten). Keine verschachtelten Rahmen.
- Status immer als Chip: `chip-neutral`, `chip-info`, `chip-ok`, `chip-warnung`, `chip-gefahr`, `chip-akzent`. Farbe nie allein: der Text sagt den Status.
- Hinweise: `hinweis-info`, `hinweis-ok`, `hinweis-warnung`, `hinweis-gefahr`.
- Tabellen: `<div className="flaeche-plan overflow-x-auto"><table className="tabelle">`. Am Handy scrollt nur die Tabelle, nie die Seite.
- Keine Emojis in Überschriften, Knöpfen oder Navigation; Symbole über `<Zeichen name=… />`.

## Navigation

- Genau 9 Hauptbereiche: Übersicht, Anfragen, Kunden, Aufträge, Planung, Anlagen, Dokumente, Einstellungen, Sicherheit.
- Jeder Bereich hat Reiter (zweite Ebene). Keine dritte Menüebene. Jede Seite gehört zu genau einem Bereich.
- Neue Seite: Reiter in `src/lib/bereiche.ts` eintragen (mit `rollen`, falls nicht für alle), Seite mit `requireBenutzer(...)` schützen. Der Test `tests/navigation.test.ts` prüft, dass Sichtbarkeit und Seitenschutz übereinstimmen.
- Handy: untere Leiste mit vier Knöpfen plus „Mehr“. Büro: vier Bereiche. Monteur: Heute · Aufträge · Woche · Zeiten (`handyLeiste` in `src/lib/bereiche.ts`); die Einsatz-Akte gehört dort zu „Aufträge“.
- Monteur draußen: Stempeluhr (`src/components/stempeluhr.tsx`) auf Heute, in der Einsatz-Akte und unter Zeiten. Große Knöpfe (mind. 56 px), ein Fingertipp je Schritt, Pausen-Hinweis nach ArbZG § 4.

## Adressen, Zurück und Zustand

- Jede Detailseite hat eine eigene Adresse (`/kunden/<id>`, `/anfragen/<id>`, `/auftraege/<id>` …). Reiter einer Detailseite stehen als `?tab=` in der Adresse.
- Listen speichern Suche, Filter, Sortierung und Seite in der Adresse (`?q=…&status=…&sort=…&seite=…`).
- Detailseiten zeigen oben `<Zurueck href="/liste" text="Kunden" />`. Der Pfeil führt zur zuletzt benutzten Listenansicht mit allen Filtern und stellt die Scrollposition wieder her. Browser-Zurück und Alt+← funktionieren normal.
- Rücksprungziele werden immer mit `sicheresZiel()` geprüft: nur interne Pfade des CRM, kein fremder Server, keine API.
- Alte Adressen (`/posteingang`, `/projekte`) leiten einmalig auf die neuen Seiten weiter.
- Formulare: Wer mit ungespeicherten Änderungen einen Link anklickt oder das Fenster schließt, wird gefragt. Formulare, bei denen das stört, bekommen `data-kein-warnen`.

## Barrierefreiheit (Ziel WCAG 2.2 AA)

- Sichtbarer Fokus überall, „Zum Inhalt springen“ als erstes Element, Knöpfe und Eingabefelder mindestens 40 px hoch.
- Jedes Formularfeld hat ein sichtbares Label oder `aria-label`.
- Bewegungen werden bei „Bewegung reduzieren“ abgeschaltet.
