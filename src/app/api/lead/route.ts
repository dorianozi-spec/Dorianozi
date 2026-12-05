// Schnittstelle für das Kontaktformular der Webseite.
//   <form action="https://crm.oz-kaelte.de/api/lead" method="post"> … </form>
// oder per JavaScript (fetch, JSON). Erlaubte Webseiten: LEAD_WEBSEITEN (Standard: oz-kaelte.de).
import { NextResponse } from "next/server";
import { leadAnnehmen } from "@/lib/lead";

const erlaubt = () => (process.env.LEAD_WEBSEITEN || "https://oz-kaelte.de,https://www.oz-kaelte.de").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);

function cors(origin: string | null): Record<string, string> {
  return origin && erlaubt().includes(origin) ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" } : {};
}

export function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: cors(req.headers.get("origin")) });
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unbekannt";
  const typ = req.headers.get("content-type") ?? "";
  let daten: Record<string, unknown>;
  try {
    daten = typ.includes("application/json") ? await req.json() : Object.fromEntries((await req.formData()).entries());
  } catch {
    return NextResponse.json({ fehler: "Ungültige Daten" }, { status: 400, headers: cors(origin) });
  }
  const r = await leadAnnehmen(daten, ip);
  // Normales HTML-Formular: zurück auf die Webseite (oder Danke-Seite)
  if (!typ.includes("application/json")) {
    const weiter = typeof daten._weiter === "string" ? daten._weiter : "";
    const ziel = "fehler" in r ? `/anfrage?fehler=${encodeURIComponent(r.fehler)}` : weiter && erlaubt().some((e) => weiter.startsWith(e + "/")) ? weiter : "/anfrage/danke";
    return NextResponse.redirect(new URL(ziel, req.url), 303);
  }
  return NextResponse.json(r, { status: "fehler" in r ? 422 : 200, headers: cors(origin) });
}
