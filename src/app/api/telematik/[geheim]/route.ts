// Webhook für GPS-Tracker und Tankkarten-Daten.
//   URL: https://crm.oz-kaelte.de/api/telematik/<TELEMATIK_WEBHOOK_SECRET>
// Versteht:
//   • Traccar „Weiterleitung“ (forward.url / forward.json): { position: { latitude, longitude, fixTime, speed, attributes: { ignition, totalDistance } }, device: { uniqueId } }
//   • OsmAnd-/Traccar-Protokoll als GET oder POST mit Parametern: ?id=<geräte-id>&lat=..&lon=..&timestamp=..&speed=..&ignition=true
//   • Einfaches JSON (auch als Liste): { "geraet": "IMEI", "lat": 52.1, "lon": 9.7, "zeit": "2026-12-05T08:00:00Z", "zuendung": true, "kmh": 50, "km": 123456 }
//   • Fertige Fahrten: { "typ": "fahrt", "geraet": "…", "id": "…", "beginn": "…", "ende": "…", "km": 12.3 }
//   • Tankvorgänge (z. B. aus einer UTA-Anbindung): { "typ": "tank", "karte": "…", "kennzeichen": "…", "zeit": "…", "produkt": "Diesel", "liter": 55.2, "betrag": 98.4, "station": "…", "km": 123456 }
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { dienstFreigegeben } from "@/lib/datenschutz/dienste";
import { db } from "@/lib/db";
import { positionVerarbeiten, fahrtUebernehmen, aufraeumen } from "@/lib/telematik";
import { tankImportieren } from "@/lib/tanken";

function geheimOk(g: string) {
  const soll = process.env.TELEMATIK_WEBHOOK_SECRET ?? "";
  if (soll.length < 16) return false;
  const a = Buffer.from(g), b = Buffer.from(soll);
  return a.length === b.length && timingSafeEqual(a, b);
}

type Roh = Record<string, unknown>;
const zahl = (v: unknown) => { const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN; return Number.isFinite(n) ? n : null; };
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const bool = (v: unknown) => (v === true || v === "true" || v === "1" || v === 1 ? true : v === false || v === "false" || v === "0" || v === 0 ? false : null);
function zeit(v: unknown): Date | null {
  if (v == null || v === "") return null;
  const n = zahl(v);
  const d = n !== null ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

async function eins(r: Roh): Promise<string> {
  const typ = text(r.typ) ?? text(r.type);
  if (typ === "tank") {
    const z = zeit(r.zeit ?? r.time);
    if (!z) return "tank: zeit fehlt";
    const e = await tankImportieren([{ zeit: z, karte: text(r.karte ?? r.card), kennzeichen: text(r.kennzeichen ?? r.plate), station: text(r.station), ort: text(r.ort ?? r.city), produkt: text(r.produkt ?? r.product), liter: zahl(r.liter ?? r.quantity), betrag: zahl(r.betrag ?? r.amount), kmStand: zahl(r.km ?? r.odometer) }]);
    return e.neu ? "tank: ok" : "tank: doppelt";
  }
  // Traccar-Format auspacken
  const pos = (r.position as Roh | undefined) ?? r;
  const geraetObj = r.device as Roh | undefined;
  const attr = (pos.attributes as Roh | undefined) ?? {};
  const geraet = text(geraetObj?.uniqueId) ?? text(r.geraet ?? r.deviceId ?? r.imei ?? r.id ?? r.device_id);
  if (!geraet) return "geraet fehlt";
  const f = await db.fahrzeug.findUnique({ where: { gpsGeraet: geraet } });
  if (!f) return `unbekanntes Gerät ${geraet}`;
  if (typ === "fahrt") {
    const b = zeit(r.beginn ?? r.start), e = zeit(r.ende ?? r.end);
    if (!b || !e) return "fahrt: beginn/ende fehlt";
    await fahrtUebernehmen(f.id, { id: text(r.fahrtId ?? r.tripId) ?? undefined, beginn: b, ende: e, km: zahl(r.km ?? r.distance) });
    return "fahrt: ok";
  }
  const lat = zahl(pos.latitude ?? pos.lat), lon = zahl(pos.longitude ?? pos.lon ?? pos.lng);
  const z = zeit(pos.fixTime ?? pos.deviceTime ?? pos.zeit ?? pos.timestamp ?? pos.time) ?? new Date();
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return "position fehlt";
  if (z.getTime() > Date.now() + 10 * 60_000) return "zeit in der Zukunft";
  const meter = zahl(attr.totalDistance ?? attr.odometer);
  const knoten = zahl(pos.speed); // Traccar liefert Knoten
  await positionVerarbeiten(f.id, {
    zeit: z, lat, lon,
    zuendung: bool(attr.ignition ?? pos.ignition ?? r.zuendung),
    kmh: zahl(r.kmh) ?? (knoten !== null ? (geraetObj || pos !== r ? knoten * 1.852 : knoten) : null),
    kmGesamt: zahl(r.km) ?? (meter !== null ? meter / 1000 : null),
  });
  return "ok";
}

async function verarbeiten(liste: Roh[]) {
  const ergebnis: string[] = [];
  for (const r of liste.slice(0, 500)) ergebnis.push(await eins(r));
  if (Math.random() < 0.05) await aufraeumen();
  return NextResponse.json({ ok: true, ergebnis });
}

export async function POST(req: Request, { params }: { params: Promise<{ geheim: string }> }) {
  if (!geheimOk((await params).geheim)) return new NextResponse("Verboten", { status: 403 });
  if (!(await dienstFreigegeben("telematik"))) return new NextResponse("Im Datenschutz nicht freigegeben", { status: 503 });
  const typ = req.headers.get("content-type") ?? "";
  if (typ.includes("json")) {
    const j = await req.json().catch(() => null);
    if (!j) return NextResponse.json({ fehler: "kein JSON" }, { status: 400 });
    return verarbeiten(Array.isArray(j) ? j : [j]);
  }
  const url = new URL(req.url);
  const f = typ.includes("form") ? Object.fromEntries((await req.formData()).entries()) : {};
  return verarbeiten([{ ...Object.fromEntries(url.searchParams), ...f }]);
}

// OsmAnd-Protokoll schickt GET-Anfragen
export async function GET(req: Request, ctx: { params: Promise<{ geheim: string }> }) {
  if (!geheimOk((await ctx.params).geheim)) return new NextResponse("Verboten", { status: 403 });
  const p = Object.fromEntries(new URL(req.url).searchParams);
  if (!p.id && !p.geraet) return NextResponse.json({ ok: true, info: "Telematik-Schnittstelle bereit" });
  return verarbeiten([p]);
}
