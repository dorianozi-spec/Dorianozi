import "server-only";
// Verbindung Webseite → CRM (Abschnitt 6 von Dorians Sicherheitsliste, 12.12.2026)
//
// Der Browser schickt das Formular nur an die eigene Webseite (oz-kaelte.de/api/anfrage).
// Der Haupt-Caddy auf dem Server leitet es intern an das CRM weiter und hängt dabei einen
// geheimen Dienst-Schlüssel an (Kopfzeile X-OZ-Dienst, Wert LEAD_DIENST_TOKEN aus der .env).
// Der Schlüssel ist nie im Browser, nie in der Webseite und nie im Git-Repository.
// Über crm.oz-kaelte.de ist die Schnittstelle von außen gar nicht erreichbar (Caddy: 404).
//
// Die Schnittstelle kann nur eines: eine neue Anfrage bzw. Bewerbung anlegen. Sie liefert
// keine Daten zurück (nur "ok" oder eine Fehlermeldung) und kann nichts lesen, suchen,
// ändern, löschen oder exportieren.
//
// Not-Aus: In der .env WEBSEITEN_ANNAHME="aus" oder im CRM unter Integrationen den Schalter
// "Webseiten-Anfragen annehmen" ausschalten. Dann nimmt das CRM nichts mehr an (503).
// Schlüssel sperren/erneuern: neuen Wert in LEAD_DIENST_TOKEN eintragen, caddy + app neu starten.
import { lies, schreib } from "./einstellungen";

export { DIENST_KOPF, MIN_SCHLUESSEL, dienstPruefen } from "./dienst-pruefen";

export type WebseitenSchalter = { annahme: boolean; geaendertVon?: string; geaendertAm?: string };
const STANDARD: WebseitenSchalter = { annahme: true };

export const annahmeAusPerEnv = () => (process.env.WEBSEITEN_ANNAHME ?? "").trim().toLowerCase() === "aus";

export async function webseitenSchalter(): Promise<WebseitenSchalter> {
  return lies<WebseitenSchalter>("webseite", STANDARD);
}

/** Nimmt das CRM gerade Anfragen und Bewerbungen von der Webseite an? */
export async function annahmeAktiv(): Promise<boolean> {
  if (annahmeAusPerEnv()) return false;
  try {
    return (await webseitenSchalter()).annahme !== false;
  } catch {
    return true; // Datenbank kurz weg: das Speichern scheitert dann ohnehin mit Fehler
  }
}

export async function annahmeSetzen(an: boolean, von: string) {
  await schreib("webseite", { annahme: an, geaendertVon: von, geaendertAm: new Date().toISOString() });
}

export const ANNAHME_AUS_TEXT = "Das Formular ist gerade nicht verfügbar. Bitte rufen Sie uns an oder schreiben Sie uns eine E-Mail.";
