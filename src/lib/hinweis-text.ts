// Texte für Sicherheitshinweise an Benutzer (ohne "server-only", damit testbar: tests/hinweis.test.ts).

/** Grobe Gerätebezeichnung aus dem User-Agent, z. B. "Chrome · Windows". Keine Versionsnummern. */
export function geraetAusAgent(ua: string | null | undefined): string {
  const u = ua ?? "";
  const browser = /Edg\//.test(u) ? "Edge" : /OPR\/|Opera/.test(u) ? "Opera" : /Firefox\//.test(u) ? "Firefox" : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "Unbekannter Browser";
  const system = /iPhone|iPad/.test(u) ? "iPhone/iPad" : /Android/.test(u) ? "Android" : /Windows/.test(u) ? "Windows" : /Mac OS X|Macintosh/.test(u) ? "Mac" : /Linux/.test(u) ? "Linux" : "unbekanntes System";
  return `${browser} · ${system}`;
}

export type HinweisArt =
  | "neues-geraet" | "gesperrt" | "passwort-geaendert" | "startpasswort-ersetzt" | "zwei-faktor-eingerichtet"
  | "zwei-faktor-zurueckgesetzt" | "passkey-hinzugefuegt" | "passkey-entfernt" | "notfall-code-benutzt" | "notfall-codes-neu";

const TITEL: Record<HinweisArt, string> = {
  "neues-geraet": "Anmeldung von einem neuen Gerät",
  gesperrt: "Anmeldung nach Fehlversuchen vorübergehend gesperrt",
  "passwort-geaendert": "Ihr Passwort wurde geändert",
  "startpasswort-ersetzt": "Ihr Startpasswort wurde ersetzt",
  "zwei-faktor-eingerichtet": "Zwei-Faktor-Schutz eingerichtet",
  "zwei-faktor-zurueckgesetzt": "Ihr Zwei-Faktor-Schutz wurde zurückgesetzt",
  "passkey-hinzugefuegt": "Neuer Passkey eingerichtet",
  "passkey-entfernt": "Passkey entfernt",
  "notfall-code-benutzt": "Anmeldung mit einem Notfall-Code",
  "notfall-codes-neu": "Neue Notfall-Codes erzeugt",
};

export const hinweisTitel = (art: HinweisArt) => TITEL[art];

/** Klartext der E-Mail. Enthält keine Passwörter, Codes oder Links (Phishing-Schutz: keine Links in Sicherheitsmails). */
export function hinweisText(art: HinweisArt, angaben: { name: string; zeit: Date; geraet?: string; ip?: string; details?: string }): string {
  const zeit = angaben.zeit.toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });
  const zeilen = [
    `Hallo ${angaben.name},`,
    "",
    `${TITEL[art]}: ${zeit} Uhr.`,
    angaben.geraet ? `Gerät: ${angaben.geraet}` : null,
    angaben.ip ? `Internetanschluss (IP): ${angaben.ip}` : null,
    angaben.details ? `Details: ${angaben.details}` : null,
    "",
    "Waren Sie das? Dann ist nichts zu tun.",
    "Wenn nicht: Melden Sie sich im CRM an (Adresse wie immer selbst eintippen, keinen Link aus einer E-Mail benutzen), ändern Sie Ihr Passwort unter Sicherheit › Mein Zugang und melden Sie alle anderen Geräte ab. Informieren Sie den Chef.",
    "",
    "Diese Nachricht wurde automatisch vom OZ CRM verschickt.",
  ];
  return zeilen.filter((z) => z !== null).join("\n");
}
