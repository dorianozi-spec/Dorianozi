import type { Rolle } from "@prisma/client";

// Regeln für Sitzungen, ohne Datenbank und Cookies (damit sie einzeln getestet werden können).
export const LAUFZEIT_STUNDEN = 12; // absolute Höchstdauer einer Sitzung (ASVS 7.3.2)
export const VOR_2FA_MINUTEN = 10; // nach dem Passwort bleibt so lange Zeit für den 2FA-Code
/** Erneute Bestätigung (Code) für Exporte und Sicherheits-Einstellungen gilt so lange (ASVS 7.5.3). */
export const BESTAETIGUNG_MINUTEN = 10;
/** Höchstens so viele gleichzeitige Sitzungen pro Konto; bei mehr wird die älteste beendet (ASVS 7.4). */
export const MAX_SITZUNGEN = 10;
/** Abmeldung nach Leerlauf (ASVS 7.3.1), je nach Reichweite der Rolle. */
export const LEERLAUF_MINUTEN: Record<Rolle, number> = { ADMIN: 30, BUERO: 60, MONTEUR: 120 };

export type SitzungFuerPruefung = {
  laeuftAbAm: Date;
  erstelltAm: Date;
  zuletztAktivAm: Date;
  zweiFaktorOk: boolean;
  benutzer: { aktiv: boolean; rolle: Rolle };
};

/** Ist die Sitzung (noch) gültig? */
export function sitzungGueltig(s: SitzungFuerPruefung, jetzt = new Date()): boolean {
  if (s.laeuftAbAm <= jetzt || !s.benutzer.aktiv) return false;
  if (!s.zweiFaktorOk && jetzt.getTime() - s.erstelltAm.getTime() > VOR_2FA_MINUTEN * 60_000) return false;
  if (jetzt.getTime() - s.zuletztAktivAm.getTime() > LEERLAUF_MINUTEN[s.benutzer.rolle] * 60_000) return false;
  return true;
}

/** Wurde in dieser Sitzung in den letzten BESTAETIGUNG_MINUTEN der Code erneut eingegeben? */
export function frischBestaetigt(s: { bestaetigtAm: Date | null }, jetzt = new Date()): boolean {
  if (!s.bestaetigtAm) return false;
  const alter = jetzt.getTime() - s.bestaetigtAm.getTime();
  return alter >= -60_000 && alter <= BESTAETIGUNG_MINUTEN * 60_000;
}
