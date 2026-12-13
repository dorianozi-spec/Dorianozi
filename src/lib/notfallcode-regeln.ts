// Notfall-Codes (Wiederherstellungscodes), reine Regeln ohne Datenbank (damit sie einzeln testbar sind).
// 10 Zeichen aus 31 gut lesbaren Zeichen (ohne 0/O, 1/I/L) ≈ 49 Bit Zufall je Code. Angezeigt als "ABCDE-FGHJK".
import { createHash, randomInt } from "node:crypto";

export const NOTFALL_ZEICHEN = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const NOTFALL_ANZAHL = 10;
const LAENGE = 10;
const MUSTER = new RegExp(`^[${NOTFALL_ZEICHEN}]{${LAENGE}}$`);

/** Eingabe vereinheitlichen (Groß/klein, Leerzeichen, Bindestrich egal). null = kein Notfall-Code. */
export function notfallCodeNormal(eingabe: unknown): string | null {
  if (typeof eingabe !== "string" || eingabe.length > 40) return null;
  const s = eingabe.toUpperCase().replace(/[\s-]/g, "");
  return MUSTER.test(s) ? s : null;
}

export function notfallCodeNeu(): string {
  return Array.from({ length: LAENGE }, () => NOTFALL_ZEICHEN[randomInt(NOTFALL_ZEICHEN.length)]).join("");
}

export const notfallCodeAnzeige = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;

/** Gespeichert wird nur dieser Hash (an das Konto gebunden). Bei 49 Bit Zufall reicht SHA-256 ohne Rechenbremse. */
export function notfallCodeHash(benutzerId: string, normal: string): string {
  return createHash("sha256").update(`oz-notfallcode\0${benutzerId}\0${normal}`).digest("hex");
}
