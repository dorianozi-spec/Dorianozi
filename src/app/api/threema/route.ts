// Rückruf-Adresse für Threema Gateway (Ende-zu-Ende-Modus, eingehende Nachrichten).
// Im Threema-Gateway-Verwaltungsbereich als Callback-URL eintragen:
//   https://crm.oz-kaelte.de/api/threema
// Jede Anfrage trägt eine Signatur (mac) mit dem API-Geheimnis. Ohne gültige Signatur wird nichts gelesen.
import { NextResponse, after } from "next/server";
import { fehlerText } from "@/lib/log";
import { rueckrufVerarbeiten, threemaAktiv } from "@/lib/threema";
import { macOk, rueckrufGueltig, type Rueckruf } from "@/lib/threema-krypto";
import { dienstFreigegeben } from "@/lib/datenschutz/dienste";

export async function POST(req: Request) {
  if (!threemaAktiv()) return new NextResponse("Nicht eingerichtet", { status: 404 });
  if (Number(req.headers.get("content-length") ?? 0) > 32_000) return new NextResponse("Zu groß", { status: 413 });
  let felder: Partial<Rueckruf>;
  try {
    const f = await req.formData();
    felder = Object.fromEntries(["from", "to", "messageId", "date", "nonce", "box", "mac", "nickname"].map((k) => [k, typeof f.get(k) === "string" ? String(f.get(k)) : undefined]));
  } catch {
    return new NextResponse("Nicht autorisiert", { status: 401 });
  }
  // Ohne vollständige, signierte Felder ist der Absender nicht Threema: wie fehlende Anmeldung behandeln
  if (!rueckrufGueltig(felder)) return new NextResponse("Nicht autorisiert", { status: 401 });
  if (!macOk(felder, process.env.THREEMA_SECRET ?? "")) return new NextResponse("Signatur ungültig", { status: 401 });
  if (!(await dienstFreigegeben("threema"))) return new NextResponse("Im Datenschutz nicht freigegeben", { status: 503 });
  try {
    const danach = await rueckrufVerarbeiten(felder);
    // Der Assistent braucht ggf. länger: Threema sofort bestätigen, Antwort danach senden
    if (danach) after(() => danach().catch((e) => console.error("Threema-Assistent:", fehlerText(e))));
  } catch (e) {
    // Kein 200: Threema versucht es noch dreimal im Abstand von 5 Minuten
    console.error("Threema-Rückruf:", fehlerText(e));
    return new NextResponse("Fehler", { status: 500 });
  }
  return new NextResponse("ok", { status: 200 });
}
