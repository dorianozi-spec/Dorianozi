import { NextResponse } from "next/server";
import { getSitzung } from "@/lib/auth";
import { db } from "@/lib/db";
import { belegPdf } from "@/lib/beleg-pdf";
import { firmendaten } from "@/lib/einstellungen";
import { BELEG_TEXT } from "@/lib/kalkulation";
import { abzugNetto } from "@/lib/belege";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSitzung();
  if (!s || !s.zweiFaktorOk || s.benutzer.rolle === "MONTEUR") return new NextResponse("Kein Zugriff", { status: 403 });
  const b = await db.beleg.findUnique({ where: { id: (await params).id }, include: { positionen: true, kunde: true, projekt: true, vorlage: true } });
  if (!b) return new NextResponse("Nicht gefunden", { status: 404 });
  const mahnung = Number(new URL(req.url).searchParams.get("mahnung")) || 0;
  const pdf = await belegPdf(b, await firmendaten(), await abzugNetto(b), mahnung);
  const name = `${mahnung ? "Mahnung" : BELEG_TEXT[b.art]} ${b.nummer ?? "Entwurf"}.pdf`;
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`, "Cache-Control": "no-store" },
  });
}
