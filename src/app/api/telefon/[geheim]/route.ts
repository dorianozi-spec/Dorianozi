// Webhook für Telefonie und KI-Telefonassistent.
//   URL: https://crm.oz-kaelte.de/api/telefon/<TELEFON_WEBHOOK_SECRET>
// Versteht:
//   • sipgate "Push-API" (Formular: event=newCall / hangup, from, to, direction, callId, cause)
//   • JSON von einem KI-Telefonassistenten (z. B. nach Gesprächsende):
//     { "id": "...", "nummer": "+49...", "name": "...", "richtung": "ein", "dauerSek": 95,
//       "zusammenfassung": "...", "transkript": "...", "rueckruf": true }
//     optional: "anliegen", "dringend", "email", "strasse", "plz", "ort", "firma"
//     (englische Feldnamen from/summary/transcript/callback/duration/urgent/street/zip/city/company gehen auch)
import { NextResponse, after } from "next/server";
import { anrufEinordnen } from "@/lib/anrufe";
import { timingSafeEqual } from "node:crypto";
import { dienstFreigegeben } from "@/lib/datenschutz/dienste";
import { db } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { kundeFinden } from "@/lib/eingang";
import { melden } from "@/lib/assistent/melden";

function geheimOk(g: string) {
  const soll = process.env.TELEFON_WEBHOOK_SECRET ?? "";
  if (soll.length < 16) return false;
  const a = Buffer.from(g), b = Buffer.from(soll);
  return a.length === b.length && timingSafeEqual(a, b);
}

const t = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export async function POST(req: Request, { params }: { params: Promise<{ geheim: string }> }) {
  if (!geheimOk((await params).geheim)) return new NextResponse("Verboten", { status: 403 });
  if (!(await dienstFreigegeben("telefon"))) return new NextResponse("Im Datenschutz nicht freigegeben", { status: 503 });
  const typ = req.headers.get("content-type") ?? "";
  if (typ.includes("application/x-www-form-urlencoded") || typ.includes("multipart/form-data")) {
    const f = await req.formData();
    const event = String(f.get("event") ?? "");
    const callId = t(f.get("callId"));
    if (event === "newCall" && callId) {
      const ein = f.get("direction") !== "out";
      const nummer = t(f.get(ein ? "from" : "to"));
      await db.anruf.upsert({
        where: { externeId: `sipgate:${callId}` },
        create: { externeId: `sipgate:${callId}`, quelle: "sipgate", richtung: ein ? "EIN" : "AUS", nummer, kundeId: nummer ? await kundeFinden(nummer) : null, rueckruf: ein },
        update: {},
      });
    } else if (event === "hangup" && callId) {
      const a = await db.anruf.findUnique({ where: { externeId: `sipgate:${callId}` } });
      if (a) {
        const angenommen = f.get("cause") === "normalClearing" && a.richtung === "EIN";
        await db.anruf.update({ where: { id: a.id }, data: { dauerSek: Math.round((Date.now() - a.zeit.getTime()) / 1000), rueckruf: a.richtung === "EIN" && !angenommen, ...(a.richtung === "AUS" || angenommen ? { status: "ERLEDIGT" as const, erledigt: true, erledigtAm: new Date() } : { anliegen: encrypt("Verpasster Anruf – bitte zurückrufen") }) } });
        if (a.richtung === "EIN" && !angenommen) after(() => melden.anruf({ name: a.name, nummer: a.nummer, verpasst: true }).then(() => undefined));
      }
    }
    return new NextResponse("", { status: 200 });
  }
  let j: Record<string, unknown>;
  try { j = await req.json(); } catch { return NextResponse.json({ fehler: "JSON erwartet" }, { status: 400 }); }
  const nummer = t(j.nummer) ?? t(j.from) ?? t(j.phone);
  const id = t(j.id) ?? t(j.callId);
  const daten = {
    quelle: "ki-agent",
    richtung: (String(j.richtung ?? j.direction ?? "ein").toLowerCase().startsWith("a") || j.direction === "outbound" ? "AUS" : "EIN") as "EIN" | "AUS",
    nummer,
    name: t(j.name),
    kundeId: nummer ? await kundeFinden(nummer) : null,
    dauerSek: Number.isFinite(Number(j.dauerSek ?? j.duration)) ? Math.round(Number(j.dauerSek ?? j.duration)) : null,
    zusammenfassung: encrypt(t(j.zusammenfassung) ?? t(j.summary)),
    transkript: encrypt((t(j.transkript) ?? t(j.transcript))?.slice(0, 100000)),
    rueckruf: Boolean(j.rueckruf ?? j.callback ?? true),
    anliegen: encrypt((t(j.anliegen) ?? t(j.betreff) ?? t(j.title))?.slice(0, 120)),
    dringend: Boolean(j.dringend ?? j.urgent ?? false),
    kontakt: encrypt(JSON.stringify({ email: t(j.email), strasse: t(j.strasse) ?? t(j.street), plz: t(j.plz) ?? t(j.zip), ort: t(j.ort) ?? t(j.city), firma: t(j.firma) ?? t(j.company) })),
  };
  const a = id ? await db.anruf.upsert({ where: { externeId: `agent:${id}` }, create: { ...daten, externeId: `agent:${id}` }, update: daten }) : await db.anruf.create({ data: daten });
  after(() => anrufEinordnen(a.id));
  if (daten.richtung === "EIN") after(() => melden.anruf({ name: daten.name, nummer, anliegen: t(j.zusammenfassung) ?? t(j.summary) ?? t(j.anliegen), dringend: daten.dringend }).then(() => undefined));
  return NextResponse.json({ ok: true, id: a.id });
}
