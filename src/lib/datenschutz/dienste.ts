// Freigabe externer Dienste (Art. 28, Art. 44 ff. DSGVO).
// Ein externer Dienst bekommt nur dann personenbezogene Daten, wenn der Chef ihn im CRM freigegeben hat
// (Auftragsverarbeitungsvertrag geprüft, Transfergrundlage bei Drittland). Ohne Freigabe verweigert der Code
// die Übermittlung, auch wenn ein Zugangsschlüssel in der .env steht ("nicht freigegeben = aus").
// Bewusst ohne "server-only" (auch für Skripte nutzbar).
import { db } from "../db";

export type DienstId = "microsoft365" | "threema" | "telefon" | "telematik" | "ki-eu";

export type Dienst = {
  id: DienstId;
  name: string;
  anbieter: string;
  zweck: string;
  daten: string;
  land: string;
  transfer: string;
  vertrag: string;
  /** Ist ein Zugangsschlüssel bzw. eine Verbindung in der .env eingetragen? */
  eingerichtet: () => boolean;
};

const gesetzt = (...namen: string[]) => namen.every((n) => !!process.env[n]?.trim());

export const DIENSTE: Dienst[] = [
  { id: "microsoft365", name: "Outlook (Microsoft 365)", anbieter: "Microsoft Ireland Operations Ltd.", zweck: "E-Mails ins CRM holen, Antworten senden", daten: "E-Mails, Anhänge, Absender", land: "EU/EWR (EU Data Boundary), Übermittlung in die USA in Teilen möglich", transfer: "Data Privacy Framework + Standardvertragsklauseln im Microsoft-DPA", vertrag: "Microsoft Products and Services DPA", eingerichtet: () => gesetzt("MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MS_POSTFACH") },
  { id: "threema", name: "Threema Work / Gateway", anbieter: "Threema GmbH, Pfäffikon SZ (Schweiz)", zweck: "Nachrichten von Kunden in die Anfragen, Notizen vom Team, Antworten aus dem CRM", daten: "Threema-IDs, Anzeigenamen, Zeitpunkte; Inhalte Ende-zu-Ende verschlüsselt (Threema kann sie nicht lesen)", land: "Schweiz", transfer: "Angemessenheitsbeschluss der EU für die Schweiz", vertrag: "Auftragsverarbeitungsvertrag der Threema GmbH", eingerichtet: () => gesetzt("THREEMA_ID", "THREEMA_SECRET", "THREEMA_PRIVATE_KEY") },
  { id: "telefon", name: "Telefonie / KI-Telefon", anbieter: "Telefonanbieter bzw. KI-Telefonagent (laut Einrichtung)", zweck: "Anrufe und Gesprächszusammenfassungen ins CRM", daten: "Rufnummern, Anrufzeiten, Gesprächsinhalte", land: "laut Anbieter (Anforderung: EU/EWR)", transfer: "laut Anbieter", vertrag: "Auftragsverarbeitungsvertrag des Anbieters", eingerichtet: () => gesetzt("TELEFON_WEBHOOK_SECRET") },
  { id: "telematik", name: "Fahrzeug-Ortung (GPS)", anbieter: "GPS-Tracker bzw. eigener Traccar-Server", zweck: "Fahrten und Arbeitszeitprüfung", daten: "Positionen, Zündung, Geschwindigkeit", land: "laut Anbieter (Anforderung: EU/EWR)", transfer: "laut Anbieter", vertrag: "Auftragsverarbeitungsvertrag (entfällt bei eigenem Server); vorher Mitarbeiter informieren und DSFA", eingerichtet: () => gesetzt("TELEMATIK_WEBHOOK_SECRET") },
  { id: "ki-eu", name: "KI-Assistent (EU)", anbieter: "IONOS AI Model Hub (Rechenzentrum Berlin) bzw. eigener Server", zweck: "Persönlicher Assistent des Chefs über Threema: Fragen beantworten, Vorgänge vorschlagen (Ausführung erst nach JA)", daten: "Auszüge aus Anfragen, Anrufen, Angeboten, Rechnungen, Terminen und Kundendaten, soweit für die Frage nötig", land: "Deutschland (keine Übermittlung in die USA)", transfer: "keine Drittlandübermittlung; Adresse im Code auf deutsche bzw. eigene Server beschränkt", vertrag: "Auftragsverarbeitungsvertrag der IONOS SE (entfällt bei eigenem Server)", eingerichtet: () => gesetzt("KI_API_KEY", "KI_MODELL") },
];

export type Freigabe = { freigegeben: boolean; vertragGeprueftAm?: string; von?: string; am?: string; notiz?: string };
const SCHLUESSEL = "datenschutz-dienste";

export async function diensteLesen(): Promise<Record<DienstId, Freigabe>> {
  const e = await db.einstellung.findUnique({ where: { schluessel: SCHLUESSEL } });
  const w = (e?.wert as Partial<Record<DienstId, Freigabe>> | null) ?? {};
  return Object.fromEntries(DIENSTE.map((d) => [d.id, { freigegeben: w[d.id]?.freigegeben === true, ...w[d.id] }])) as Record<DienstId, Freigabe>;
}

export async function dienstSetzen(id: DienstId, f: Freigabe) {
  const alle = await diensteLesen();
  alle[id] = f;
  await db.einstellung.upsert({ where: { schluessel: SCHLUESSEL }, create: { schluessel: SCHLUESSEL, wert: alle }, update: { wert: alle } });
}

export class DienstNichtFreigegeben extends Error {
  constructor(public dienst: DienstId) {
    super(`Der Dienst „${DIENSTE.find((d) => d.id === dienst)?.name ?? dienst}“ ist im Datenschutz noch nicht freigegeben (Sicherheit › Datenschutz › Externe Dienste).`);
    this.name = "DienstNichtFreigegeben";
  }
}

export async function dienstFreigegeben(id: DienstId): Promise<boolean> {
  try {
    return (await diensteLesen())[id]?.freigegeben === true;
  } catch {
    return false; // im Zweifel nichts übermitteln
  }
}

/** Vor jeder Übermittlung an einen externen Dienst aufrufen: wirft, wenn der Dienst nicht freigegeben ist. */
export async function freigabePruefen(id: DienstId): Promise<void> {
  if (!(await dienstFreigegeben(id))) throw new DienstNichtFreigegeben(id);
}
