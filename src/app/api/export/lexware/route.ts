import { NextResponse } from "next/server";
import { getSitzung } from "@/lib/auth";
import { lexwareZip } from "@/lib/lexware";
import { protokoll } from "@/lib/protokoll";

export async function GET(req: Request) {
  const s = await getSitzung();
  if (!s || !s.zweiFaktorOk || s.benutzer.rolle === "MONTEUR") return new NextResponse("Kein Zugriff", { status: 403 });
  const q = new URL(req.url).searchParams;
  const monat = q.get("monat") ?? new Date().toISOString().slice(0, 7);
  const jahr = q.get("jahr");
  let von: Date, bis: Date, name: string;
  if (jahr && /^\d{4}$/.test(jahr)) { von = new Date(Date.UTC(+jahr, 0, 1)); bis = new Date(Date.UTC(+jahr + 1, 0, 1)); name = jahr; }
  else if (/^\d{4}-\d{2}$/.test(monat)) { von = new Date(`${monat}-01T00:00:00Z`); bis = new Date(Date.UTC(von.getUTCFullYear(), von.getUTCMonth() + 1, 1)); name = monat; }
  else return new NextResponse("Ungültiger Zeitraum", { status: 400 });
  const zip = await lexwareZip(von, bis);
  await protokoll(s.benutzer.id, "Lexware-Export", "Finanzen", undefined, name);
  return new NextResponse(zip as unknown as BodyInit, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="Lexware-Export-${name}.zip"`, "Cache-Control": "no-store" } });
}
