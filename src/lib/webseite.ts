// Gemeinsame Helfer für die Schnittstellen der Firmen-Webseite (/api/lead, /api/bewerbung).
// Erlaubte Webseiten (CORS): LEAD_WEBSEITEN in der .env, Standard: oz-kaelte.de und www.oz-kaelte.de.

export const erlaubteWebseiten = () =>
  (process.env.LEAD_WEBSEITEN || "https://oz-kaelte.de,https://www.oz-kaelte.de").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);

export function webseitenCors(origin: string | null): Record<string, string> {
  return origin && erlaubteWebseiten().includes(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Accept", Vary: "Origin" }
    : {};
}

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
