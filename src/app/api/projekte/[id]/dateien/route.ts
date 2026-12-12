// Upload in die Auftragsakte (Drag & Drop): E-Mails (.eml/.msg), PDFs, Fotos, Office-Dateien.
import { NextResponse } from "next/server";
import { getSitzung } from "@/lib/auth";
import { db } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { dateiSpeichern } from "@/lib/dateien";
import { mailLesen } from "@/lib/mail-lesen";
import { protokoll } from "@/lib/protokoll";
import { dateiTyp, inhaltPasst } from "@/lib/datei-pruefen";

const MAX = 25 * 1024 * 1024;
const ENDUNGEN = ["eml", "msg", "pdf", "jpg", "jpeg", "png", "webp", "heic", "docx", "xlsx", "doc", "xls", "txt", "csv", "dwg", "zip"];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSitzung();
  if (!s || !s.zweiFaktorOk || s.benutzer.rolle === "MONTEUR") return NextResponse.json({ fehler: "Kein Zugriff" }, { status: 403 });
  const { id } = await params;
  const projekt = await db.projekt.findUnique({ where: { id }, select: { id: true } });
  if (!projekt) return NextResponse.json({ fehler: "Auftrag nicht gefunden" }, { status: 404 });
  const datei = (await req.formData()).get("datei");
  if (!(datei instanceof File) || datei.size === 0) return NextResponse.json({ fehler: "Keine Datei" }, { status: 400 });
  const endung = datei.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ENDUNGEN.includes(endung)) return NextResponse.json({ fehler: `Dateityp .${endung} wird nicht unterstützt` }, { status: 415 });
  if (datei.size > MAX) return NextResponse.json({ fehler: "Datei größer als 25 MB" }, { status: 413 });
  const inhalt = Buffer.from(await datei.arrayBuffer());
  // Inhalt muss zur Endung passen (z. B. keine HTML-Seite als .png)
  const echterTyp = inhaltPasst(inhalt, endung);
  if (!echterTyp) return NextResponse.json({ fehler: `Der Inhalt passt nicht zur Endung .${endung}` }, { status: 415 });
  const ordner = `projekte/${id}`;
  const pfad = await dateiSpeichern(inhalt, ordner, datei.name);
  const b = s.benutzer;
  if (endung === "eml" || endung === "msg") {
    let m;
    try { m = await mailLesen(inhalt, datei.name); } catch (e) { return NextResponse.json({ fehler: e instanceof Error ? e.message : "E-Mail nicht lesbar" }, { status: 422 }); }
    const mail = await db.projektEintrag.create({
      data: { projektId: id, art: "EMAIL", benutzerId: b.id, name: datei.name, pfad, typ: endung === "msg" ? "application/vnd.ms-outlook" : "message/rfc822", groesse: datei.size, betreff: m.betreff, von: m.von, an: m.an, mailDatum: m.datum, text: encrypt(m.text.slice(0, 100000)) },
    });
    for (const a of m.anhaenge.slice(0, 20)) {
      if (a.inhalt.length > MAX) continue;
      const ap = await dateiSpeichern(a.inhalt, ordner, a.name);
      await db.projektEintrag.create({ data: { projektId: id, art: "DATEI", benutzerId: b.id, name: a.name, pfad: ap, typ: dateiTyp(a.inhalt)?.typ ?? (a.typ === "text/plain" ? "text/plain" : "application/octet-stream"), groesse: a.inhalt.length, betreff: `Anhang aus: ${m.betreff ?? "E-Mail"}` } });
    }
    await protokoll(b.id, "E-Mail angehängt", "Projekt", id, m.betreff ?? datei.name);
    return NextResponse.json({ ok: true, id: mail.id, anhaenge: m.anhaenge.length });
  }
  const e = await db.projektEintrag.create({ data: { projektId: id, art: "DATEI", benutzerId: b.id, name: datei.name, pfad, typ: echterTyp, groesse: datei.size } });
  await protokoll(b.id, "Datei angehängt", "Projekt", id, datei.name);
  return NextResponse.json({ ok: true, id: e.id });
}
