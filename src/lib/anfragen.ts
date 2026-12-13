// Bearbeitungsablauf einer Anfrage (CRM 2.0). Reine Logik, ohne Datenbank.
import type { AnfrageStatus, EingangStatus } from "@prisma/client";
import type { Ton } from "@/components/ui";

export const ANFRAGE_STATUS: { wert: AnfrageStatus; text: string; ton: Ton; erklaerung: string }[] = [
  { wert: "NEU", text: "Neu", ton: "akzent", erklaerung: "Noch niemand hat sich gekümmert." },
  { wert: "IN_BEARBEITUNG", text: "In Bearbeitung", ton: "info", erklaerung: "Jemand kümmert sich." },
  { wert: "RUECKFRAGE", text: "Rückfrage erforderlich", ton: "warnung", erklaerung: "Es fehlen Angaben vom Kunden." },
  { wert: "ANGEBOT", text: "Angebot erstellt", ton: "info", erklaerung: "Angebot ist geschrieben, Kunde entscheidet." },
  { wert: "AUFTRAG", text: "Auftrag erteilt", ton: "ok", erklaerung: "Kunde hat beauftragt, weiter unter Aufträge." },
  { wert: "ABGESCHLOSSEN", text: "Abgeschlossen", ton: "neutral", erklaerung: "Erledigt." },
  { wert: "ABGELEHNT", text: "Abgelehnt", ton: "neutral", erklaerung: "Nicht machbar oder kein Interesse." },
];
export const STATUS_TEXT = Object.fromEntries(ANFRAGE_STATUS.map((s) => [s.wert, s.text])) as Record<AnfrageStatus, string>;
export const STATUS_TON = Object.fromEntries(ANFRAGE_STATUS.map((s) => [s.wert, s.ton])) as Record<AnfrageStatus, Ton>;

/** Erlaubte Übergänge. Abgeschlossen/Abgelehnt kann nur "wieder geöffnet" werden. */
export const UEBERGAENGE: Record<AnfrageStatus, AnfrageStatus[]> = {
  NEU: ["IN_BEARBEITUNG", "RUECKFRAGE", "ANGEBOT", "AUFTRAG", "ABGELEHNT"],
  IN_BEARBEITUNG: ["RUECKFRAGE", "ANGEBOT", "AUFTRAG", "ABGESCHLOSSEN", "ABGELEHNT"],
  RUECKFRAGE: ["IN_BEARBEITUNG", "ANGEBOT", "AUFTRAG", "ABGESCHLOSSEN", "ABGELEHNT"],
  ANGEBOT: ["RUECKFRAGE", "AUFTRAG", "ABGESCHLOSSEN", "ABGELEHNT"],
  AUFTRAG: ["ABGESCHLOSSEN"],
  ABGESCHLOSSEN: ["IN_BEARBEITUNG"],
  ABGELEHNT: ["IN_BEARBEITUNG"],
};

export const darfWechseln = (von: AnfrageStatus, nach: AnfrageStatus) => UEBERGAENGE[von].includes(nach);

/** Offen = taucht in "Offen" auf und braucht jemanden. */
export const OFFEN: AnfrageStatus[] = ["NEU", "IN_BEARBEITUNG", "RUECKFRAGE"];
export const istOffen = (s: AnfrageStatus) => OFFEN.includes(s);

/** Altes Feld "status" (NEU/ERLEDIGT) passend halten, damit bisherige Auswertungen (24-h-Antwortzeit) stimmen. */
export const altStatus = (s: AnfrageStatus): EingangStatus => (istOffen(s) ? "NEU" : "ERLEDIGT");

/** Nächster sinnvoller Schritt als ein Knopf (Benutzerführung). */
export function naechsterSchritt(s: AnfrageStatus, hatKunde: boolean): { nach?: AnfrageStatus; text: string } | null {
  if (s === "NEU") return { nach: "IN_BEARBEITUNG", text: "Übernehmen" };
  if (!hatKunde && istOffen(s)) return { text: "Kunde zuordnen oder anlegen" };
  if (s === "IN_BEARBEITUNG" || s === "RUECKFRAGE") return { text: "Angebot schreiben oder Auftrag anlegen" };
  if (s === "ANGEBOT") return { nach: "AUFTRAG", text: "Auftrag erteilt" };
  return null;
}
