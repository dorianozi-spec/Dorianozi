import { NextResponse } from "next/server";
import { getSitzung } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateiLesen, mimeVon } from "@/lib/dateien";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const s = await getSitzung();
  if (!s || !s.zweiFaktorOk || s.benutzer.rolle === "MONTEUR") return new NextResponse("Kein Zugriff", { status: 403 });
  const { id, n } = await params;
  const p = await db.posteingang.findUnique({ where: { id } });
  const a = (p?.anhaenge as { name: string; pfad: string }[] | null)?.[Number(n)];
  const inhalt = a ? await dateiLesen(a.pfad) : null;
  if (!a || !inhalt) return new NextResponse("Nicht gefunden", { status: 404 });
  return new NextResponse(new Uint8Array(inhalt), { headers: { "Content-Type": mimeVon(a.pfad), "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(a.name)}`, "Cache-Control": "private, no-store" } });
}
