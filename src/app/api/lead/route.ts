// Schnittstelle für das Kontaktformular der Webseite.
//   <form action="https://crm.oz-kaelte.de/api/lead" method="post"> … </form>
// oder per JavaScript (fetch, JSON). Erlaubte Webseiten: LEAD_WEBSEITEN (Standard: oz-kaelte.de).
import { NextResponse } from "next/server";
import { leadAnnehmen } from "@/lib/lead";
import { absenderIp, erlaubtesZiel, webseitenCors } from "@/lib/webseite";

export function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: webseitenCors(req.headers.get("origin")) });
}

export async function POST(req: Request) {
  const cors = webseitenCors(req.headers.get("origin"));
  const typ = req.headers.get("content-type") ?? "";
  let daten: Record<string, unknown>;
  try {
    daten = typ.includes("application/json") ? await req.json() : Object.fromEntries((await req.formData()).entries());
  } catch {
    return NextResponse.json({ fehler: "Ungültige Daten" }, { status: 400, headers: cors });
  }
  const r = await leadAnnehmen(daten, absenderIp(req));
  // Normales HTML-Formular: zurück auf die Webseite (oder Danke-Seite)
  if (!typ.includes("application/json")) {
    const ziel = "fehler" in r ? `/anfrage?fehler=${encodeURIComponent(r.fehler)}` : erlaubtesZiel(daten._weiter) ?? "/anfrage/danke";
    return NextResponse.redirect(new URL(ziel, req.url), 303);
  }
  // 429 = "zu viele Anfragen" (Begrenzung je Absender), 422 = Angaben unvollständig
  return NextResponse.json(r, { status: "gesperrt" in r ? 429 : "fehler" in r ? 422 : 200, headers: cors });
}
