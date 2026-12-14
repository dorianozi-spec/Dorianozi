// Morgenüberblick für den Chef per Threema. Auf dem Server werktags um 7 Uhr per Cronjob aufrufen:
//   0 7 * * 1-6 curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://crm.oz-kaelte.de/api/cron/morgen
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { anChef, chefId } from "@/lib/assistent/melden";
import { ueberblick } from "@/lib/assistent/werkzeuge";

export async function GET(req: Request) {
  const soll = process.env.CRON_SECRET ?? "";
  const ist = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (soll.length < 16 || ist.length !== soll.length || !timingSafeEqual(Buffer.from(ist), Buffer.from(soll))) return new NextResponse("Verboten", { status: 403 });
  if (!chefId()) return NextResponse.json({ ok: false, grund: "THREEMA_CHEF_ID nicht gesetzt" });
  const gesendet = await anChef(`☀️ Guten Morgen, Dorian. Stand heute:\n\n${await ueberblick()}\n\nFrag mich einfach, wenn du Details brauchst.`);
  return NextResponse.json({ ok: gesendet });
}
