// Auftragsablauf (CRM 2.0): Schritte, nächster Schritt, Statusfarben. Reine Logik.
import type { ProjektStatus } from "@prisma/client";
import type { Ton } from "@/components/ui";

export const AUFTRAG_TON: Record<ProjektStatus, Ton> = { ANFRAGE: "neutral", ANGEBOT: "info", AUFTRAG: "akzent", IN_ARBEIT: "warnung", ERLEDIGT: "ok", ABGERECHNET: "ok", VERLOREN: "neutral" };

/** Die Schritte eines Auftrags in fester Reihenfolge ("Verloren" ist ein Nebenausgang). */
export const AUFTRAG_SCHRITTE: ProjektStatus[] = ["ANFRAGE", "ANGEBOT", "AUFTRAG", "IN_ARBEIT", "ERLEDIGT", "ABGERECHNET"];

/** Genau ein nächster Schritt je Status (Hauptknopf). */
export const WEITER: Partial<Record<ProjektStatus, [ProjektStatus, string]>> = {
  ANFRAGE: ["ANGEBOT", "Angebot ist raus"], ANGEBOT: ["AUFTRAG", "Auftrag erhalten"], AUFTRAG: ["IN_ARBEIT", "Arbeiten begonnen"], IN_ARBEIT: ["ERLEDIGT", "Fertig melden"], ERLEDIGT: ["ABGERECHNET", "Abgerechnet"],
};

/** Was in diesem Schritt zu tun ist (kurz, für die Kopfzeile des Auftrags). */
export const JETZT_DRAN: Record<ProjektStatus, string> = {
  ANFRAGE: "Angebot schreiben oder direkt beauftragen lassen.",
  ANGEBOT: "Auf die Antwort des Kunden warten, bei Zusage auf „Auftrag erhalten“.",
  AUFTRAG: "Einsatz einplanen und Techniker zuweisen.",
  IN_ARBEIT: "Arbeiten erledigen, Protokolle ausfüllen, Unterschrift einholen.",
  ERLEDIGT: "Schlussrechnung schreiben.",
  ABGERECHNET: "Fertig. Zahlungseingang unter Angebote & Rechnungen prüfen.",
  VERLOREN: "Kunde hat abgesagt.",
};

/** Welcher Reiter beim Öffnen sinnvoll ist: nur das, was der aktuelle Schritt braucht. */
export const START_REITER: Record<ProjektStatus, string> = {
  ANFRAGE: "angebote", ANGEBOT: "angebote", AUFTRAG: "termine", IN_ARBEIT: "termine", ERLEDIGT: "angebote", ABGERECHNET: "ueberblick", VERLOREN: "ueberblick",
};
