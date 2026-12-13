import "server-only";
import { headers } from "next/headers";
import { ipAusKopf } from "./bremse";
import { protokoll } from "./protokoll";

/**
 * Sicherheitsereignis (Konto angelegt/gesperrt, 2FA zurückgesetzt, Passwort geändert, Not-Aus …)
 * im Protokoll unter "Sicherheit" ablegen, mit dem IP-Fingerabdruck der Anfrage (nicht der IP selbst).
 */
export async function sicherheitsereignis(benutzerId: string, aktion: string, objektId: string, details?: string, objekt = "Benutzer") {
  let ip: string | null = null;
  try {
    const roh = ipAusKopf((await headers()).get("x-forwarded-for"));
    ip = roh === "unbekannt" ? null : roh;
  } catch {
    // außerhalb einer Anfrage (Skript): ohne IP
  }
  await protokoll(benutzerId, aktion, objekt, objektId, details, { kategorie: "sicherheit", ip });
}
