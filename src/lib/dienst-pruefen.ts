// Dienst-Schlüssel prüfen (Webseite → CRM). Ohne Datenbank, damit es sich testen lässt (tests/sicherheit.test.ts).
import { createHash, timingSafeEqual } from "node:crypto";

export const DIENST_KOPF = "x-oz-dienst";
export const MIN_SCHLUESSEL = 32;

/** Prüft den Dienst-Schlüssel. Ohne (ausreichend langen) Schlüssel in der .env wird alles abgewiesen. */
export function dienstPruefen(kopf: string | null, soll = process.env.LEAD_DIENST_TOKEN ?? ""): boolean {
  if (soll.length < MIN_SCHLUESSEL || !kopf) return false;
  // Über den Hash vergleichen: gleich lang und in konstanter Zeit (verrät nichts über die Länge)
  const a = createHash("sha256").update(kopf).digest();
  const b = createHash("sha256").update(soll).digest();
  return timingSafeEqual(a, b);
}
