import { NextResponse } from "next/server";
import { getSitzung } from "@/lib/auth";
import { ladeProtokoll } from "@/lib/protokoll-laden";
import { protokollPdf } from "@/lib/pdf";
import { DEFINITIONEN, nummerText } from "@/lib/protokolle";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSitzung();
  if (!s || !s.zweiFaktorOk) return new NextResponse("Kein Zugriff", { status: 403 });
  const p = await ladeProtokoll((await params).id);
  if (!p) return new NextResponse("Nicht gefunden", { status: 404 });
  const pdf = await protokollPdf(p);
  const name = `${DEFINITIONEN[p.typ].kurz} ${nummerText(p.nummer, p.datum)}.pdf`.replace(/[^\wäöüÄÖÜß .-]/g, "-");
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`, "Cache-Control": "no-store" },
  });
}
