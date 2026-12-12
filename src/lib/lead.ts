import "server-only";
// Anfragen von der Webseite ("Leads"): Kontaktformular → Posteingang.
// Wege: 1) Formular der Webseite → https://oz-kaelte.de/api/anfrage (gleiche Adresse wie die Webseite).
//          Der Server leitet intern an /api/lead weiter, mit Dienst-Schlüssel (siehe dienst.ts).
//       2) Fertiges Formular im CRM: https://crm.oz-kaelte.de/anfrage
// Schutz: unsichtbares Honigtopf-Feld, Mindest-Ausfüllzeit, Höchstalter der Seite, Begrenzung je IP
// und insgesamt, Doppel-Absendeschutz (idempotenz), feste Feldliste und Zeichenprüfung (lead-pruefen.ts),
// Not-Aus (dienst.ts). Gespeichert wird verschlüsselt; erst nach dem Speichern gibt es "ok".
import { nachrichtAblegen } from "./eingang";
import { begrenzer } from "./webseite";
import { feld, leadPruefen } from "./lead-pruefen";
import { annahmeAktiv, ANNAHME_AUS_TEXT } from "./dienst";

export { ANLIEGEN } from "./lead-pruefen";

export type LeadErgebnis = { ok: true } | { fehler: string; gesperrt?: true; aus?: true };

const zuViele = begrenzer(5); // max. 5 Anfragen pro Stunde und IP

// Höchstens so viele gültige Anfragen pro Stunde insgesamt (Schutz gegen Flut aus vielen IPs).
// Für einen Handwerksbetrieb mehr als genug; wer darüber liegt, bekommt die Bitte anzurufen.
export const MAX_ANFRAGEN_STUNDE = Number(process.env.MAX_ANFRAGEN_STUNDE) || 100;
const angenommen: number[] = [];
function gesamtVoll(jetzt = Date.now()) {
  while (angenommen.length && angenommen[0] < jetzt - 3600_000) angenommen.shift();
  return angenommen.length >= MAX_ANFRAGEN_STUNDE;
}

// Formular-Zeitstempel (_t): unter 3 Sekunden = Bot, älter als 7 Tage = Seite neu laden
export const MIN_AUSFUELLZEIT_MS = 3000;
export const MAX_FORMULAR_ALTER_MS = 7 * 24 * 3600_000;

// Doppel-Absendeschutz: Die Webseite schickt pro Formular eine zufällige ID (crypto.randomUUID()).
// Gleiche ID = gleiche Anfrage: wird nur einmal gespeichert, auch bei Doppelklick oder erneutem Senden
// nach einem Netzwerkfehler. Laufende Anfragen im Speicher, fertige über die Datenbank (externeId).
export const IDEMPOTENZ_MUSTER = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const laufend = new Map<string, Promise<LeadErgebnis>>();

/** Nimmt Formulardaten (gängige Feldnamen) an. Ergebnis: ok, oder Fehlermeldung. Spam wird still verworfen. */
export async function leadAnnehmen(roh: Record<string, unknown>, ip: string): Promise<LeadErgebnis> {
  if (!(await annahmeAktiv())) return { fehler: ANNAHME_AUS_TEXT, aus: true };
  // Honigtopf: Feld "website" ist für Menschen unsichtbar – Bots füllen es aus
  if (feld(roh.website) || feld(roh.homepage)) return { ok: true };
  const start = Number(roh._t);
  if (Number.isFinite(start) && start > 0) {
    const alter = Date.now() - start;
    if (alter < MIN_AUSFUELLZEIT_MS) return { ok: true };
    if (alter > MAX_FORMULAR_ALTER_MS) return { fehler: "Die Seite ist schon länger geöffnet. Bitte laden Sie sie neu und senden Sie das Formular erneut." };
  }
  const schluessel = typeof roh.idempotenz === "string" && IDEMPOTENZ_MUSTER.test(roh.idempotenz) ? roh.idempotenz.toLowerCase() : undefined;
  if (schluessel) {
    const vorher = laufend.get(schluessel);
    if (vorher) return vorher;
  }
  const arbeit = annehmen(roh, ip, schluessel);
  if (schluessel) {
    laufend.set(schluessel, arbeit);
    // Erfolg 60 Sekunden merken (Doppelklick), bei einem Fehler sofort vergessen (erneut senden möglich)
    arbeit.then(
      () => setTimeout(() => laufend.delete(schluessel), 60_000).unref?.(),
      () => laufend.delete(schluessel),
    );
  }
  return arbeit;
}

async function annehmen(roh: Record<string, unknown>, ip: string, schluessel?: string): Promise<LeadErgebnis> {
  if (zuViele(ip)) return { fehler: "Zu viele Anfragen. Bitte später erneut versuchen oder anrufen.", gesperrt: true };
  const geprueft = leadPruefen(roh);
  if ("fehler" in geprueft) return geprueft;
  if (gesamtVoll()) return { fehler: "Gerade kommen sehr viele Anfragen an. Bitte rufen Sie uns an oder versuchen Sie es später erneut.", gesperrt: true };
  const { lead, nachricht, anzeige } = geprueft;
  const { email, telefon } = lead;
  const text = [
    nachricht ?? "(keine Nachricht)",
    "",
    "— Kontaktdaten —",
    anzeige,
    // Einsatzort laut Anfrage. Wird beim Anlegen als Kunde nicht automatisch zur Rechnungsadresse.
    [lead.strasse, [lead.plz, lead.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ") && `Einsatzort: ${[lead.strasse, [lead.plz, lead.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ")}`,
    email && `E-Mail: ${email}`,
    telefon && `Telefon: ${telefon}`,
    lead.rueckrufZeit && `Erreichbar: ${lead.rueckrufZeit}`,
  ].filter(Boolean).join("\n");
  // KI-Einordnung für Webseiten-Anfragen nur, wenn ausdrücklich eingeschaltet (KI_FUER_ANFRAGEN="an"):
  // Die Angaben sind schon sortiert, und so gehen keine Kundendaten ohne Grund an einen KI-Dienst.
  await nachrichtAblegen({
    quelle: "WEBSEITE", externeId: schluessel ? `web:${schluessel}` : undefined, von: anzeige, kontakt: email ?? telefon,
    betreff: `Webseiten-Anfrage${lead.anliegen ? `: ${lead.anliegen}` : ""}`, text, lead,
    ki: process.env.KI_FUER_ANFRAGEN === "an", dringend: lead.anliegen === "Störung / Reparatur",
  });
  angenommen.push(Date.now());
  return { ok: true };
}
