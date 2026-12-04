// Holt neue E-Mails aus Outlook ab. Auf dem Server alle 10 Minuten per Cronjob aufrufen:
//   */10 * * * * curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://crm.oz-kaelte.de/api/cron/posteingang
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { mailsAbrufen } from "@/lib/eingang";
import { outlookAktiv } from "@/lib/graph";

export async function GET(req: Request) {
  const soll = process.env.CRON_SECRET ?? "";
  const ist = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (soll.length < 16 || ist.length !== soll.length || !timingSafeEqual(Buffer.from(ist), Buffer.from(soll))) return new NextResponse("Verboten", { status: 403 });
  if (!outlookAktiv()) return NextResponse.json({ ok: false, grund: "Outlook nicht eingerichtet" });
  try {
    return NextResponse.json({ ok: true, ...(await mailsAbrufen()) });
  } catch (e) {
    return NextResponse.json({ ok: false, fehler: e instanceof Error ? e.message : "Fehler" }, { status: 500 });
  }
}
