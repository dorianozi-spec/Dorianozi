// Webhook für WhatsApp Business (Meta). In der Meta-App als Callback-URL eintragen:
//   https://crm.oz-kaelte.de/api/whatsapp   (Verify-Token = WHATSAPP_VERIFY_TOKEN)
import { NextResponse } from "next/server";
import { after } from "next/server";
import { fehlerText } from "@/lib/log";
import { signaturOk, webhookVerarbeiten, whatsappAktiv } from "@/lib/whatsapp";
import { dienstFreigegeben } from "@/lib/datenschutz/dienste";

export async function GET(req: Request) {
  const u = new URL(req.url);
  if (whatsappAktiv() && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new NextResponse(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse("Verboten", { status: 403 });
}

export async function POST(req: Request) {
  if (!whatsappAktiv()) return new NextResponse("Nicht eingerichtet", { status: 404 });
  if (!(await dienstFreigegeben("whatsapp"))) return new NextResponse("Im Datenschutz nicht freigegeben", { status: 503 });
  const roh = await req.text();
  if (!signaturOk(roh, req.headers.get("x-hub-signature-256"))) return new NextResponse("Signatur ungültig", { status: 401 });
  // Meta erwartet sofort "200 OK" – die Verarbeitung läuft danach im Hintergrund.
  after(() => webhookVerarbeiten(JSON.parse(roh)).catch((e) => console.error("WhatsApp-Webhook:", fehlerText(e))));
  return NextResponse.json({ ok: true });
}
