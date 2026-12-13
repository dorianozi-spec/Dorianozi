import { NextResponse } from "next/server";
import { apiBenutzer } from "@/lib/auth";
import { darfProtokoll } from "@/lib/objektrechte";
import { ladeProtokoll } from "@/lib/protokoll-laden";
import { protokollPdf } from "@/lib/pdf";
import { protokoll } from "@/lib/protokoll";
import { DEFINITIONEN, nummerText } from "@/lib/protokolle";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await apiBenutzer();
  if (!b) return new NextResponse("Kein Zugriff", { status: 403 });
  const p = await ladeProtokoll((await params).id);
  if (!p || !(await darfProtokoll(b, p))) return new NextResponse("Nicht gefunden", { status: 404 });
  const pdf = await protokollPdf(p);
  await protokoll(b.id, "Protokoll-PDF geöffnet", "Protokolleintrag", p.id, undefined, { kategorie: "zugriff" });
  const name = `${DEFINITIONEN[p.typ].kurz} ${nummerText(p.nummer, p.datum)}.pdf`.replace(/[^\wäöüÄÖÜß .-]/g, "-");
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`, "Cache-Control": "no-store" },
  });
}
