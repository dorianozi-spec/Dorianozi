// Schnittstelle für das Bewerbungsformular der Webseite. Nur über den Server erreichbar:
//   Browser → https://oz-kaelte.de/api/bewerbung → (Caddy, mit Dienst-Schlüssel) → hier
// Direkt über crm.oz-kaelte.de antwortet Caddy mit 404, ohne Schlüssel antwortet die App mit 403.
// Kann nur eine neue Bewerbung anlegen. Antwort: {ok:true} oder {fehler}, nie Daten aus dem CRM.
import { NextResponse } from "next/server";
import { bewerbungAnnehmen } from "@/lib/bewerbung";
import { DIENST_KOPF, dienstPruefen } from "@/lib/dienst";
import { absenderIp, erlaubtesZiel } from "@/lib/webseite";
import { MAX_LEBENSLAUF } from "@/lib/bewerbung-pruefen";
import { flachesObjekt, htmlSeite, KEIN_CACHE, statusVon } from "@/lib/schnittstelle";

const MAX_BEWERBUNG_BYTES = MAX_LEBENSLAUF + 200_000;

export async function POST(req: Request) {
  if (!dienstPruefen(req.headers.get(DIENST_KOPF))) return NextResponse.json({ fehler: "Nicht erlaubt" }, { status: 403, headers: KEIN_CACHE });
  const typ = (req.headers.get("content-type") ?? "").toLowerCase();
  const willJson = (req.headers.get("accept") ?? "").includes("application/json") || typ.startsWith("application/json");
  // Größe: Caddy begrenzt den Körper bereits; hier zusätzlich über die Angabe des Browsers
  const laenge = Number(req.headers.get("content-length") ?? NaN);
  if (!Number.isFinite(laenge) || laenge > MAX_BEWERBUNG_BYTES) {
    return NextResponse.json({ fehler: "Die Datei ist zu groß (höchstens 10 MB)." }, { status: 413, headers: KEIN_CACHE });
  }
  let roh: Record<string, unknown> | null = {};
  let datei: File | null = null;
  try {
    if (typ.startsWith("application/json")) roh = flachesObjekt(await req.json());
    else if (typ.startsWith("multipart/form-data") || typ.startsWith("application/x-www-form-urlencoded")) {
      const fd = await req.formData();
      for (const [k, v] of fd.entries()) if (typeof v === "string" && roh) roh[k] = v;
      const f = fd.get("datei");
      datei = f instanceof File ? f : null;
      roh = flachesObjekt(roh);
    } else roh = null;
  } catch {
    roh = null;
  }
  if (!roh) return NextResponse.json({ fehler: "Ungültige Daten" }, { status: 400, headers: KEIN_CACHE });
  const r = await bewerbungAnnehmen(roh, datei, absenderIp(req));
  if (willJson) return NextResponse.json("fehler" in r ? { fehler: r.fehler } : { ok: true }, { status: statusVon(r), headers: KEIN_CACHE });
  if ("fehler" in r) return htmlSeite("Bewerbung nicht gesendet", r.fehler, statusVon(r), "/karriere");
  return new NextResponse(null, { status: 303, headers: { Location: erlaubtesZiel(roh._weiter) ?? "/danke", ...KEIN_CACHE } });
}
