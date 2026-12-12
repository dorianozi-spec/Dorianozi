// Gemeinsame Helfer für die Schnittstellen der Firmen-Webseite (/api/lead, /api/bewerbung).
// Die Webseite schickt Formulare an ihre eigene Adresse (oz-kaelte.de/api/anfrage), daher kein CORS mehr.
// LEAD_WEBSEITEN (Standard: oz-kaelte.de, www.oz-kaelte.de) gilt nur noch für erlaubte Weiterleitungsziele.

export const erlaubteWebseiten = () =>
  (process.env.LEAD_WEBSEITEN || "https://oz-kaelte.de,https://www.oz-kaelte.de").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);

/** Weiterleitungsziel nur auf eine erlaubte Webseite (kein offener Redirect). */
export function erlaubtesZiel(weiter: unknown): string | null {
  return typeof weiter === "string" && erlaubteWebseiten().some((e) => weiter.startsWith(e + "/")) ? weiter : null;
}

export const absenderIp = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unbekannt";

/** Einfache Begrenzung: höchstens `max` Versuche pro Stunde und IP (nur im Arbeitsspeicher, nicht gespeichert). */
export function begrenzer(max: number) {
  const versuche = new Map<string, number[]>();
  return (ip: string) => {
    const jetzt = Date.now();
    const liste = (versuche.get(ip) ?? []).filter((t) => t > jetzt - 3600_000);
    liste.push(jetzt);
    versuche.set(ip, liste);
    if (versuche.size > 5000) versuche.clear();
    return liste.length > max;
  };
}
