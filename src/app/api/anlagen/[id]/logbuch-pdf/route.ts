import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSitzung } from "@/lib/auth";
import { decryptFields, VERSCHLUESSELT } from "@/lib/crypto";
import { logbuchPdf } from "@/lib/pdf";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSitzung();
  if (!s || !s.zweiFaktorOk) return new NextResponse("Kein Zugriff", { status: 403 });
  const a = await db.anlage.findUnique({ where: { id: (await params).id }, include: { standort: { include: { kunde: true } }, logbuch: { orderBy: { datum: "asc" } } } });
  if (!a) return new NextResponse("Nicht gefunden", { status: 404 });
  const pdf = await logbuchPdf({ ...a, standort: { ...a.standort, kunde: decryptFields(a.standort.kunde, VERSCHLUESSELT.kunde) } }, a.logbuch);
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`Logbuch ${a.bezeichnung}.pdf`)}`, "Cache-Control": "no-store" },
  });
}
