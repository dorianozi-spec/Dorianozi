import "server-only";
// Gemeinsame Antworten der Formular-Schnittstellen (/api/lead, /api/bewerbung).
// Antworten enthalten nie Daten aus dem CRM, nur "ok" oder eine kurze Fehlermeldung.
import { NextResponse } from "next/server";

export const KEIN_CACHE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } as const;

/** HTTP-Status zur Antwort: 200 ok, 422 Angaben fehlen, 429 zu viele, 503 Not-Aus. */
export const statusVon = (r: object) => ("aus" in r ? 503 : "gesperrt" in r ? 429 : "fehler" in r ? 422 : 200);

/** Kleine Seite für Formulare ohne JavaScript. Keine Eingaben in der Adresse, nichts aus dem Formular im HTML. */
export function htmlSeite(titel: string, text: string, status: number, zurueck = "/") {
  const ohne = (s: string) => s.replace(/[<>&"']/g, "");
  return new NextResponse(
    `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${ohne(titel)}</title>` +
      `<body style="font-family:system-ui,sans-serif;max-width:560px;margin:4rem auto;padding:0 1rem;line-height:1.6;color:#0e1c2f">` +
      `<h1 style="font-size:1.5rem">${ohne(titel)}</h1><p>${ohne(text)}</p>` +
      `<p>Mit der Zurück-Taste Ihres Browsers kommen Sie zum Formular; Ihre Eingaben sind dort meist noch vorhanden.</p>` +
      `<p><a href="${ohne(zurueck)}">Zur Webseite</a></p></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", ...KEIN_CACHE } },
  );
}

/** Körper lesen, aber höchstens `max` Bytes (auch wenn keine Content-Length mitkommt). */
export async function koerperLesen(req: Request, max: number): Promise<Buffer | "zu_gross"> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return "zu_gross";
  if (!req.body) return Buffer.alloc(0);
  const teile: Uint8Array[] = [];
  let laenge = 0;
  const leser = req.body.getReader();
  for (;;) {
    const { done, value } = await leser.read();
    if (done) break;
    laenge += value.byteLength;
    if (laenge > max) {
      await leser.cancel().catch(() => {});
      return "zu_gross";
    }
    teile.push(value);
  }
  return Buffer.concat(teile);
}

/** Nur ein einfaches Objekt mit Text-/Wahrheitswerten zulassen (kein Array, keine verschachtelten Objekte). */
export function flachesObjekt(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const aus: Record<string, unknown> = {};
  for (const [k, w] of Object.entries(v)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if (typeof w === "string" || typeof w === "boolean" || typeof w === "number" || w === null) aus[k] = w;
    else return null;
  }
  return aus;
}
