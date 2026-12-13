import { NextResponse } from "next/server";
import { apiBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateiLesen, mimeVon } from "@/lib/dateien";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await apiBenutzer(DARF_BEARBEITEN);
  if (!b) return new NextResponse("Kein Zugriff", { status: 403 });
  const a = await db.ausgabe.findUnique({ where: { id: (await params).id } });
  const inhalt = a?.datei ? await dateiLesen(a.datei) : null;
  if (!a || !inhalt) return new NextResponse("Nicht gefunden", { status: 404 });
  return new NextResponse(new Uint8Array(inhalt), { headers: { "Content-Type": mimeVon(a.datei!), "Content-Disposition": "inline", "Cache-Control": "private, no-store" } });
}
