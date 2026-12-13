// Freigabe externer Dienste (Art. 28, Art. 44 ff. DSGVO).
// Ein externer Dienst bekommt nur dann personenbezogene Daten, wenn der Chef ihn im CRM freigegeben hat
// (Auftragsverarbeitungsvertrag geprüft, Transfergrundlage bei Drittland). Ohne Freigabe verweigert der Code
// die Übermittlung, auch wenn ein Zugangsschlüssel in der .env steht ("nicht freigegeben = aus").
// Bewusst ohne "server-only" (auch für Skripte nutzbar).
import { db } from "../db";

export type DienstId = "anthropic" | "microsoft365" | "whatsapp" | "lexware" | "telefon" | "telematik";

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
  { id: "anthropic", name: "KI (Claude)", anbieter: "Anthropic (Claude API)", zweck: "Mails und Nachrichten einordnen, Antwortvorschläge, Rechnungen auslesen, Angebotsvorschläge", daten: "Nachrichtentexte, Rechnungsbilder, Anruf-Notizen", land: "USA", transfer: "EU-US Data Privacy Framework und/oder Standardvertragsklauseln (beim Anbieter prüfen)", vertrag: "Data Processing Addendum des Anbieters", eingerichtet: () => gesetzt("ANTHROPIC_API_KEY") },
  { id: "microsoft365", name: "Outlook (Microsoft 365)", anbieter: "Microsoft Ireland Operations Ltd.", zweck: "E-Mails ins CRM holen, Antworten senden", daten: "E-Mails, Anhänge, Absender", land: "EU/EWR (EU Data Boundary), Übermittlung in die USA in Teilen möglich", transfer: "Data Privacy Framework + Standardvertragsklauseln im Microsoft-DPA", vertrag: "Microsoft Products and Services DPA", eingerichtet: () => gesetzt("MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MS_POSTFACH") },
  { id: "whatsapp", name: "WhatsApp Business", anbieter: "Meta (WhatsApp Business Cloud API)", zweck: "Kunden-Nachrichten in die Anfragen, Team-Assistent", daten: "Telefonnummern, Profilnamen, Nachrichten", land: "USA", transfer: "Data Privacy Framework / Data Transfer Addendum des Anbieters", vertrag: "WhatsApp Business Data Processing Terms", eingerichtet: () => gesetzt("WHATSAPP_TOKEN") },
  { id: "lexware", name: "Lexware Office", anbieter: "Haufe-Lexware GmbH & Co. KG", zweck: "Kontakte, Rechnungen und Belege an die Buchhaltung übertragen", daten: "Kundenkontakte, Rechnungen, Eingangsbelege", land: "EU/EWR", transfer: "–", vertrag: "Auftragsverarbeitungsvertrag des Anbieters", eingerichtet: () => gesetzt("LEXWARE_API_KEY") },
  { id: "telefon", name: "Telefonie / KI-Telefon", anbieter: "Telefonanbieter bzw. KI-Telefonagent (laut Einrichtung)", zweck: "Anrufe und Gesprächszusammenfassungen ins CRM", daten: "Rufnummern, Anrufzeiten, Gesprächsinhalte", land: "laut Anbieter (Anforderung: EU/EWR)", transfer: "laut Anbieter", vertrag: "Auftragsverarbeitungsvertrag des Anbieters", eingerichtet: () => gesetzt("TELEFON_WEBHOOK_SECRET") },
  { id: "telematik", name: "Fahrzeug-Ortung (GPS)", anbieter: "GPS-Tracker bzw. eigener Traccar-Server", zweck: "Fahrten und Arbeitszeitprüfung", daten: "Positionen, Zündung, Geschwindigkeit", land: "laut Anbieter (Anforderung: EU/EWR)", transfer: "laut Anbieter", vertrag: "Auftragsverarbeitungsvertrag (entfällt bei eigenem Server); vorher Mitarbeiter informieren und DSFA", eingerichtet: () => gesetzt("TELEMATIK_WEBHOOK_SECRET") },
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
