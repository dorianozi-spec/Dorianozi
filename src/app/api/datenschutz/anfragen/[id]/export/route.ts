// Auskunft (Art. 15) bzw. Datenübertragung (Art. 20) als Datei. Nur für den Chef, nur zu einer Datenschutz-Anfrage
// mit bestätigter Identität und zugeordneter Person. Jeder Abruf wird protokolliert (Kategorie Export).
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { NUR_ADMIN } from "@/lib/auth";
import { apiBestaetigung } from "@/lib/bestaetigung";
import { protokoll } from "@/lib/protokoll";
import { bewerbungAuskunft, kundenAuskunft, mitarbeiterAuskunft } from "@/lib/datenschutz/auskunft";
import { ipAusKopf } from "@/lib/bremse";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  // Datenexport: nur mit frischer Bestätigung (Code), sonst erst zur Bestätigungsseite
  const pruefung = await apiBestaetigung(req, NUR_ADMIN);
  if (pruefung.antwort) return pruefung.antwort;
  const b = pruefung.benutzer;
  const { id } = await params;
  const a = await db.datenschutzAnfrage.findUnique({ where: { id } });
  if (!a) return new NextResponse("Nicht gefunden", { status: 404 });
  if (a.art !== "AUSKUNFT" && a.art !== "UEBERTRAGBARKEIT") return new NextResponse("Für diese Anfrage gibt es keine Datei.", { status: 400 });
  if (a.identitaet !== "BESTAETIGT") return new NextResponse("Erst die Identität der Person bestätigen.", { status: 409 });
  const auskunft = a.kundeId ? await kundenAuskunft(a.kundeId, a.nummer, a.art === "UEBERTRAGBARKEIT")
    : a.mitarbeiterId ? await mitarbeiterAuskunft(a.mitarbeiterId, a.nummer)
    : a.bewerbungId ? await bewerbungAuskunft(a.bewerbungId, a.nummer)
    : null;
  if (!auskunft) return new NextResponse("Keine Person zugeordnet oder Daten nicht mehr vorhanden.", { status: 404 });
  await db.datenschutzAnfrage.update({ where: { id }, data: { exportAm: new Date() } });
  const ip = ipAusKopf(req.headers.get("x-forwarded-for"));
  await protokoll(b.id, a.art === "AUSKUNFT" ? "Auskunft erstellt (Art. 15)" : "Datenübertragung erstellt (Art. 20)", "DatenschutzAnfrage", id, `Nr. ${a.nummer}`, { kategorie: "export", ip: ip === "unbekannt" ? null : ip });
  return new NextResponse(JSON.stringify(auskunft, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="Datenauskunft_Anfrage_${a.nummer}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
