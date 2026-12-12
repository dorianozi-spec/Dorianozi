// Schnittstelle für das Bewerbungsformular der Webseite (oz-kaelte.de/karriere).
//   <form action="https://crm.oz-kaelte.de/api/bewerbung" method="post" enctype="multipart/form-data"> … </form>
// oder per JavaScript (fetch mit FormData, Header "Accept: application/json").
import { NextResponse } from "next/server";
import { bewerbungAnnehmen } from "@/lib/bewerbung";
import { absenderIp, erlaubtesZiel, webseitenCors } from "@/lib/webseite";
import { MAX_LEBENSLAUF } from "@/lib/bewerbung-pruefen";

export function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: webseitenCors(req.headers.get("origin")) });
}

const html = (titel: string, text: string, zurueck: string | null) =>
  new NextResponse(
    `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titel}</title>` +
      `<body style="font-family:system-ui,sans-serif;max-width:560px;margin:4rem auto;padding:0 1rem;line-height:1.6;color:#0e1c2f">` +
      `<h1 style="font-size:1.5rem">${titel}</h1><p>${text.replace(/[<>&"]/g, "")}</p>${zurueck ? `<p><a href="${zurueck.replace(/"/g, "")}">← Zurück zur Webseite</a></p>` : ""}</body></html>`,
    { status: 422, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const cors = webseitenCors(origin);
  const typ = req.headers.get("content-type") ?? "";
  const willJson = (req.headers.get("accept") ?? "").includes("application/json") || typ.includes("application/json");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_LEBENSLAUF + 200_000) {
    return NextResponse.json({ fehler: "Die Datei ist zu groß (höchstens 10 MB)." }, { status: 413, headers: cors });
  }
  let roh: Record<string, unknown> = {};
  let datei: File | null = null;
  try {
    if (typ.includes("application/json")) roh = await req.json();
    else {
      const fd = await req.formData();
      for (const [k, v] of fd.entries()) if (typeof v === "string") roh[k] = v;
      const f = fd.get("datei");
      datei = f instanceof File ? f : null;
    }
  } catch {
    return NextResponse.json({ fehler: "Ungültige Daten" }, { status: 400, headers: cors });
  }
  const r = await bewerbungAnnehmen(roh, datei, absenderIp(req));
  if (willJson) return NextResponse.json(r, { status: "gesperrt" in r ? 429 : "fehler" in r ? 422 : 200, headers: cors });
  // Normales HTML-Formular (ohne JavaScript): zurück auf die Danke-Seite der Webseite
  const weiter = erlaubtesZiel(roh._weiter);
  if ("fehler" in r) return html("Bewerbung nicht gesendet", r.fehler, weiter ? new URL("/karriere/#bewerben", weiter).href : null);
  return weiter ? NextResponse.redirect(weiter, 303) : new NextResponse("Danke! Deine Bewerbung ist angekommen.", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
