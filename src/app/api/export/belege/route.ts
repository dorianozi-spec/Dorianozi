import { NextResponse } from "next/server";
import { DARF_BEARBEITEN } from "@/lib/auth";
import { apiBestaetigung } from "@/lib/bestaetigung";
import { belegeZip } from "@/lib/belege-export";
import { protokoll } from "@/lib/protokoll";

export async function GET(req: Request) {
  // Datenexport: nur mit frischer Bestätigung (Code), sonst erst zur Bestätigungsseite
  const pruefung = await apiBestaetigung(req, DARF_BEARBEITEN);
  if (pruefung.antwort) return pruefung.antwort;
  const b = pruefung.benutzer;
  const q = new URL(req.url).searchParams;
  const monat = q.get("monat") ?? new Date().toISOString().slice(0, 7);
  const jahr = q.get("jahr");
  let von: Date, bis: Date, name: string;
  if (jahr && /^\d{4}$/.test(jahr)) { von = new Date(Date.UTC(+jahr, 0, 1)); bis = new Date(Date.UTC(+jahr + 1, 0, 1)); name = jahr; }
  else if (/^\d{4}-\d{2}$/.test(monat)) { von = new Date(`${monat}-01T00:00:00Z`); bis = new Date(Date.UTC(von.getUTCFullYear(), von.getUTCMonth() + 1, 1)); name = monat; }
  else return new NextResponse("Ungültiger Zeitraum", { status: 400 });
  const zip = await belegeZip(von, bis);
  await protokoll(b.id, "Belege-Export", "Finanzen", undefined, name, { kategorie: "export" });
  return new NextResponse(zip as unknown as BodyInit, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="Belege-Export-${name}.zip"`, "Cache-Control": "no-store" } });
}
