// CSP-Verstoßberichte (ASVS 3.4.7): Der Browser meldet, wenn die Content-Security-Policy etwas blockiert hat –
// z. B. ein eingeschleustes Skript. Die Meldung wird gekürzt und bereinigt als eine JSON-Zeile ins
// Container-Log geschrieben (docker compose logs app | grep csp-verstoss). Keine Datenbank: Berichte kommen
// ohne Anmeldung, niemand soll damit das Änderungsprotokoll füllen können. Ohne "server-only", testbar.

export const CSP_BERICHT_PFAD = "/api/csp-bericht";
export const MAX_BERICHT_BYTES = 16 * 1024;

/** Steuerzeichen raus, Länge begrenzen (keine gefälschten Log-Zeilen). */
const sauber = (v: unknown, max = 200) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").slice(0, max) : undefined);

/** Nur Herkunft + Pfad einer Adresse, ohne Abfrage (?…) und Anker (#…) – dort könnten Daten stehen. */
function adresse(v: unknown): string | undefined {
  const s = sauber(v, 500);
  if (!s) return undefined;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) return s.slice(0, 40); // "inline", "eval", "self" …
  try {
    const u = new URL(s);
    return sauber(u.protocol === "http:" || u.protocol === "https:" ? `${u.origin}${u.pathname}` : `${u.protocol}`, 200);
  } catch {
    return undefined;
  }
}

export type CspVerstoss = { richtlinie?: string; blockiert?: string; seite?: string; quelle?: string; zeile?: number; art?: string };

function eintrag(k: Record<string, unknown>): CspVerstoss | null {
  const r: CspVerstoss = {
    richtlinie: sauber(k["effective-directive"] ?? k.effectiveDirective ?? k["violated-directive"], 60),
    blockiert: adresse(k["blocked-uri"] ?? k.blockedURL),
    seite: adresse(k["document-uri"] ?? k.documentURL),
    quelle: adresse(k["source-file"] ?? k.sourceFile),
    zeile: typeof (k["line-number"] ?? k.lineNumber) === "number" ? Number(k["line-number"] ?? k.lineNumber) : undefined,
    art: sauber(k.disposition, 10),
  };
  return r.richtlinie || r.blockiert ? r : null;
}

/** Beide Formate lesen: report-uri ({"csp-report": {…}}) und Reporting-API ([{type:"csp-violation", body:{…}}]). Höchstens 20 Einträge. */
export function cspBerichtLesen(roh: unknown): CspVerstoss[] {
  const liste: CspVerstoss[] = [];
  if (Array.isArray(roh)) {
    for (const r of roh.slice(0, 20)) {
      if (r && typeof r === "object" && (r as { type?: unknown }).type === "csp-violation" && (r as { body?: unknown }).body && typeof (r as { body: unknown }).body === "object") {
        const e = eintrag((r as { body: Record<string, unknown> }).body);
        if (e) liste.push(e);
      }
    }
  } else if (roh && typeof roh === "object" && (roh as Record<string, unknown>)["csp-report"] && typeof (roh as Record<string, unknown>)["csp-report"] === "object") {
    const e = eintrag((roh as Record<string, Record<string, unknown>>)["csp-report"]);
    if (e) liste.push(e);
  }
  return liste;
}
