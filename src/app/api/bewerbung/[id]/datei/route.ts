// Lebenslauf einer Bewerbung herunterladen – nur für den Chef (ADMIN).
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { decryptBytes } from "@/lib/crypto";
import { protokoll } from "@/lib/protokoll";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await requireBenutzer(NUR_ADMIN);
  const { id } = await params;
  const bw = await db.bewerbung.findUnique({ where: { id }, select: { datei: true, dateiName: true, dateiTyp: true } });
  if (!bw?.datei) return new NextResponse("Nicht gefunden", { status: 404 });
  await protokoll(b.id, "Lebenslauf geöffnet", "Bewerbung", id, undefined, { kategorie: "zugriff" });
  return new NextResponse(new Uint8Array(decryptBytes(bw.datei)), {
    headers: {
      "Content-Type": bw.dateiTyp ?? "application/octet-stream",
      "Content-Disposition": `inline; filename="${(bw.dateiName ?? "Lebenslauf").replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
