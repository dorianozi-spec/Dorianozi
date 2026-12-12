// Schnittstelle für das Anfrageformular der Webseite. Nur über den Server erreichbar:
//   Browser → https://oz-kaelte.de/api/anfrage → (Caddy, mit Dienst-Schlüssel) → hier
// Direkt über crm.oz-kaelte.de/api/lead antwortet Caddy mit 404, ohne Schlüssel antwortet die App mit 403.
// Kann nur eine neue Anfrage anlegen. Antwort: {ok:true} oder {fehler}, nie Daten aus dem CRM.
// Formate: JSON (fetch) oder normales HTML-Formular ohne JavaScript (application/x-www-form-urlencoded).
import { NextResponse } from "next/server";
import { leadAnnehmen } from "@/lib/lead";
import { DIENST_KOPF, dienstPruefen } from "@/lib/dienst";
import { absenderIp, erlaubtesZiel } from "@/lib/webseite";
import { flachesObjekt, htmlSeite, KEIN_CACHE, koerperLesen, statusVon } from "@/lib/schnittstelle";

export const MAX_ANFRAGE_BYTES = 64 * 1024;

export async function POST(req: Request) {
  if (!dienstPruefen(req.headers.get(DIENST_KOPF))) return NextResponse.json({ fehler: "Nicht erlaubt" }, { status: 403, headers: KEIN_CACHE });
  const typ = (req.headers.get("content-type") ?? "").toLowerCase();
  const istJson = typ.startsWith("application/json");
  const willJson = istJson || (req.headers.get("accept") ?? "").includes("application/json");
  if (!istJson && !typ.startsWith("application/x-www-form-urlencoded")) {
    return NextResponse.json({ fehler: "Ungültiges Format" }, { status: 415, headers: KEIN_CACHE });
  }
  const koerper = await koerperLesen(req, MAX_ANFRAGE_BYTES);
  if (koerper === "zu_gross") return NextResponse.json({ fehler: "Zu viele Daten" }, { status: 413, headers: KEIN_CACHE });
  let daten: Record<string, unknown> | null;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(koerper);
    daten = istJson ? flachesObjekt(JSON.parse(text)) : flachesObjekt(Object.fromEntries(new URLSearchParams(text)));
  } catch {
    daten = null;
  }
  if (!daten) return NextResponse.json({ fehler: "Ungültige Daten" }, { status: 400, headers: KEIN_CACHE });

  const r = await leadAnnehmen(daten, absenderIp(req));
  if (willJson) return NextResponse.json("fehler" in r ? { fehler: r.fehler } : { ok: true }, { status: statusVon(r), headers: KEIN_CACHE });
  // Ohne JavaScript: bei Erfolg auf die Danke-Seite der Webseite, sonst kurze Fehlerseite
  if ("fehler" in r) return htmlSeite("Anfrage nicht gesendet", r.fehler, statusVon(r));
  return new NextResponse(null, { status: 303, headers: { Location: erlaubtesZiel(daten._weiter) ?? "/danke", ...KEIN_CACHE } });
}
