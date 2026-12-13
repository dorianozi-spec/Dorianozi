// Gesundheitsprüfung für Docker und Überwachung (Abschnitt 22): Läuft die App und erreicht sie die Datenbank?
// Antwortet nur "ok" bzw. "gestört", ohne Versionen, Pfade, Fehlertexte oder Datenbankangaben.
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const KOPF = { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" };

export async function GET() {
  try {
    await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise((_, nein) => setTimeout(() => nein(new Error("Zeitüberschreitung")), 3000)),
    ]);
    return new Response("ok", { status: 200, headers: KOPF });
  } catch {
    return new Response("gestört", { status: 503, headers: KOPF });
  }
}
