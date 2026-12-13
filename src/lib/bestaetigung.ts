import "server-only";
// Bestätigung vor kritischen Admin-Aktionen (ASVS 7.5.1 / 7.5.3): Wer ein neues Konto anlegt, den
// Zwei-Faktor-Schutz eines anderen zurücksetzt oder ein gesperrtes Konto wieder freigibt, gibt dazu seinen
// aktuellen Zwei-Faktor-Code ein. Eine offen gelassene oder untergeschobene Sitzung reicht dafür nicht.
// Jeder Code gilt nur einmal (gleicher Zähler wie bei der Anmeldung), nach 5 falschen Codes 15 Minuten Pause.
import type { Benutzer } from "@prisma/client";
import { decrypt } from "./crypto";
import { totpSchritt } from "./totp";
import { totpSchrittVerbrauchen } from "./auth";
import { fehlversuchBremse } from "./bremse";
import { sicherheitsereignis } from "./sicherheitsereignis";

const bremse = fehlversuchBremse(5, 15 * 60_000);

/** null = bestätigt; sonst Fehlertext für das Formular. */
export async function mitCodeBestaetigen(b: Pick<Benutzer, "id" | "totpSecret">, code: FormDataEntryValue | null | undefined, aktion: string): Promise<string | null> {
  if (bremse.gesperrt(b.id)) return "Zu viele falsche Codes. Bitte in 15 Minuten erneut versuchen.";
  const eingabe = String(code ?? "").replace(/\s/g, "");
  if (!eingabe) return "Bitte zur Bestätigung Ihren aktuellen Zwei-Faktor-Code eingeben.";
  const secret = decrypt(b.totpSecret);
  const schritt = secret ? totpSchritt(secret, eingabe) : null;
  if (schritt === null || !(await totpSchrittVerbrauchen(b.id, schritt))) {
    bremse.fehlversuch(b.id);
    await sicherheitsereignis(b.id, "Bestätigung fehlgeschlagen", b.id, aktion);
    return "Der Zwei-Faktor-Code stimmt nicht oder wurde schon benutzt. Bitte den nächsten Code aus der Authenticator-App eingeben.";
  }
  return null;
}
