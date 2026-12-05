import { NextResponse } from "next/server";
import { getSitzung } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateiLesen } from "@/lib/dateien";

const ANZEIGEN = ["application/pdf", "image/jpeg", "image/png", "image/webp", "text/plain"];

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSitzung();
  if (!s || !s.zweiFaktorOk || s.benutzer.rolle === "MONTEUR") return new NextResponse("Kein Zugriff", { status: 403 });
  const e = await db.projektEintrag.findUnique({ where: { id: (await params).id } });
  const inhalt = e?.pfad ? await dateiLesen(e.pfad) : null;
  if (!e || !inhalt) return new NextResponse("Nicht gefunden", { status: 404 });
  const typ = e.typ ?? "application/octet-stream";
  return new NextResponse(new Uint8Array(inhalt), {
    headers: { "Content-Type": ANZEIGEN.includes(typ) ? typ : "application/octet-stream", "Content-Disposition": `${ANZEIGEN.includes(typ) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(e.name ?? "datei")}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
