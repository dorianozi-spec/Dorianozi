// Reine Regeln für Rechte pro Datensatz (ohne Datenbank, damit sie einzeln getestet werden können).

/** Zeitraum um die eigenen Einsätze, in dem ein Monteur Kunde, Standort und Anlagen sehen darf. */
export const FENSTER_TAGE = 30;

/** Was ein Monteur sehen darf; null = keine Einschränkung (Chef, Büro). */
export type Bereich = { kundeIds: string[]; standortIds: string[] } | null;

export function imBereich(r: Bereich, art: "kunde" | "standort", id: string): boolean {
  if (!r) return true;
  return (art === "kunde" ? r.kundeIds : r.standortIds).includes(id);
}
