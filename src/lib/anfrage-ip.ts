// IP-Adresse der aktuellen Anfrage (Caddy setzt X-Forwarded-For auf die echte Besucher-IP).
// Nur für das Änderungsprotokoll gedacht: dort wird nie die IP selbst gespeichert, sondern ein kurzer HMAC-Fingerabdruck.
import "server-only";
import { headers } from "next/headers";
import { ipAusKopf } from "./bremse";

export async function anfrageIp(): Promise<string | null> {
  try {
    const ip = ipAusKopf((await headers()).get("x-forwarded-for"));
    return ip === "unbekannt" ? null : ip;
  } catch {
    return null; // außerhalb einer Anfrage (Skripte, nächtlicher Lauf)
  }
}
