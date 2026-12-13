// Abrufe zu externen Diensten (Microsoft 365, Lexware, WhatsApp, Passwort-Leak-Prüfung) – ASVS 15.3.2:
// Weiterleitungen werden nicht verfolgt (redirect: "error"). Eine umgeleitete Antwort könnte sonst den
// Zugangsschlüssel an eine fremde Adresse tragen oder auf interne Adressen zeigen (SSRF). Dazu eine feste
// Zeitgrenze, damit ein hängender Dienst keine Verbindungen der App blockiert. Ohne "server-only", testbar.

export const STANDARD_ZEIT_MS = 30_000;

export function externAbruf(url: string, init: RequestInit = {}, zeitMs = STANDARD_ZEIT_MS): Promise<Response> {
  return fetch(url, { ...init, redirect: "error", signal: init.signal ?? AbortSignal.timeout(zeitMs) });
}
