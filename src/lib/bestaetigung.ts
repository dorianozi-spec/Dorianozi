import "server-only";
// Bestätigung vor kritischen Aktionen (ASVS 7.5.1 / 7.5.3).
//
// 1. Admin-Aktionen mit Code im selben Formular (mitCodeBestaetigen): Konto anlegen, Zwei-Faktor eines
//    anderen zurücksetzen, gesperrtes Konto freigeben, Einkaufspreis-Recht vergeben.
// 2. Erneute Bestätigung für eine kurze Zeit (requireBestaetigung / apiBestaetigung): Exporte von Kunden-
//    und Mitarbeiterdaten, eigene Passkeys und Notfall-Codes, Freigabe externer Dienste, Lösch-Automatik,
//    endgültiges Löschen, Webseiten-Annahme. Wer nicht in den letzten 10 Minuten bestätigt hat, landet auf
//    /login/bestaetigen und kommt danach zurück. Normale Arbeit (Kunden, Aufträge, Protokolle) fragt nie.
//
// Eine offen gelassene oder untergeschobene Sitzung reicht also nicht. Jeder Code gilt nur einmal
// (gleicher Zähler wie bei der Anmeldung), nach 5 falschen Codes 15 Minuten Pause. Ein Notfall-Code
// wird ebenfalls angenommen und ist danach verbraucht.
import type { Benutzer, Rolle } from "@prisma/client";
import { redirect } from "next/navigation";
import { decrypt } from "./crypto";
import { totpSchritt } from "./totp";
import { apiSitzung, requireSitzung, totpSchrittVerbrauchen } from "./auth";
import { fehlversuchBremse } from "./bremse";
import { sicherheitsereignis } from "./sicherheitsereignis";
import { notfallCodeEinloesen, notfallCodesOffen } from "./notfallcodes";
import { notfallCodeNormal } from "./notfallcode-regeln";
import { frischBestaetigt } from "./sitzung-regeln";
import { sicheresZiel } from "./bereiche";

const bremse = fehlversuchBremse(5, 15 * 60_000);

export const BESTAETIGEN_PFAD = "/login/bestaetigen";

/** null = bestätigt; sonst Fehlertext für das Formular. Nimmt den Zwei-Faktor-Code oder einen Notfall-Code. */
export async function mitCodeBestaetigen(b: Pick<Benutzer, "id" | "totpSecret">, code: FormDataEntryValue | null | undefined, aktion: string): Promise<string | null> {
  if (bremse.gesperrt(b.id)) return "Zu viele falsche Codes. Bitte in 15 Minuten erneut versuchen.";
  const roh = String(code ?? "");
  const eingabe = roh.replace(/\s/g, "");
  if (!eingabe) return "Bitte zur Bestätigung Ihren aktuellen Zwei-Faktor-Code eingeben.";
  if (notfallCodeNormal(roh)) {
    if (await notfallCodeEinloesen(b.id, roh)) {
      await sicherheitsereignis(b.id, "Notfall-Code benutzt", b.id, `${aktion}; noch ${await notfallCodesOffen(b.id)} übrig`);
      return null;
    }
    bremse.fehlversuch(b.id);
    await sicherheitsereignis(b.id, "Bestätigung fehlgeschlagen", b.id, `${aktion} (Notfall-Code)`);
    return "Dieser Notfall-Code stimmt nicht oder wurde schon benutzt.";
  }
  const secret = decrypt(b.totpSecret);
  const schritt = secret ? totpSchritt(secret, eingabe) : null;
  if (schritt === null || !(await totpSchrittVerbrauchen(b.id, schritt))) {
    bremse.fehlversuch(b.id);
    await sicherheitsereignis(b.id, "Bestätigung fehlgeschlagen", b.id, aktion);
    return "Der Zwei-Faktor-Code stimmt nicht oder wurde schon benutzt. Bitte den nächsten Code aus der Authenticator-App eingeben.";
  }
  return null;
}

/** Adresse der Bestätigungsseite; "weiter" wird nur als internes CRM-Ziel übernommen. */
export function bestaetigenUrl(weiter: string): string {
  return `${BESTAETIGEN_PFAD}?weiter=${encodeURIComponent(sicheresZiel(weiter))}`;
}

/**
 * Für Seiten und Server-Aktionen: Benutzer mit passender Rolle UND frischer Bestätigung.
 * Sonst Weiterleitung zur Bestätigung (danach zurück nach "weiter").
 */
export async function requireBestaetigung(weiter: string, rollen?: Rolle[]): Promise<Benutzer> {
  const s = await requireSitzung(rollen);
  if (!frischBestaetigt(s)) redirect(bestaetigenUrl(weiter));
  return s.benutzer;
}

/**
 * Für Download-Routen (Exporte). Ergebnis: { benutzer } oder { antwort } (403 ohne Recht,
 * 303 zur Bestätigung ohne frische Bestätigung; danach geht es zurück zur Seite, von der der Export kam).
 */
export async function apiBestaetigung(req: Request, rollen?: Rolle[]): Promise<{ benutzer: Benutzer; antwort?: undefined } | { antwort: Response; benutzer?: undefined }> {
  const s = await apiSitzung(rollen);
  if (!s) return { antwort: new Response("Kein Zugriff", { status: 403, headers: { "Cache-Control": "no-store" } }) };
  if (frischBestaetigt(s)) return { benutzer: s.benutzer };
  let weiter = "/";
  try {
    const ref = new URL(req.headers.get("referer") ?? "");
    weiter = ref.pathname + ref.search;
  } catch {
    // kein Referer: zurück zur Startseite
  }
  return { antwort: new Response(null, { status: 303, headers: { Location: bestaetigenUrl(weiter), "Cache-Control": "no-store" } }) };
}
