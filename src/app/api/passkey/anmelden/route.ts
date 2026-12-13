// Anmeldung mit Passkey (ohne Passwort und ohne 2FA-Code, siehe src/lib/passkey.ts).
//   1. {"schritt":"optionen"}            → Herausforderung für das Gerät
//   2. {"schritt":"pruefen","antwort":…} → Sitzung, Antwort {"weiter": "/"}
import { NextResponse } from "next/server";
import { sitzungAnlegen } from "@/lib/auth";
import { anmeldungOptionen, anmeldungPruefen, herkunftOk, jsonLesen } from "@/lib/passkey";
import { fehlversuchBremse, ipAusKopf, LOGIN_FENSTER_MINUTEN, LOGIN_MAX_JE_IP } from "@/lib/bremse";
import { protokoll } from "@/lib/protokoll";
import { geraetPruefen } from "@/lib/sicherheitshinweis";

const KEIN_CACHE = { "Cache-Control": "no-store" };
// Fehlversuche je Anschluss wie beim Passwort; dazu eine Grenze für das Anfordern von Herausforderungen
const bremse = fehlversuchBremse(LOGIN_MAX_JE_IP, LOGIN_FENSTER_MINUTEN * 60_000);
const anforderungen = fehlversuchBremse(60, LOGIN_FENSTER_MINUTEN * 60_000);
const antwort = (body: object, status = 200) => NextResponse.json(body, { status, headers: KEIN_CACHE });

export async function POST(req: Request) {
  if (!herkunftOk(req)) return antwort({ fehler: "Nicht erlaubt" }, 403);
  const ip = ipAusKopf(req.headers.get("x-forwarded-for"));
  if (bremse.gesperrt(ip) || anforderungen.gesperrt(ip))
    return antwort({ fehler: `Zu viele Versuche von diesem Internetanschluss. Bitte in ${LOGIN_FENSTER_MINUTEN} Minuten erneut versuchen.` }, 429);
  const body = await jsonLesen(req);
  if (body?.schritt === "optionen") {
    anforderungen.fehlversuch(ip);
    return antwort(await anmeldungOptionen());
  }
  if (body?.schritt === "pruefen") {
    const b = await anmeldungPruefen(body.antwort);
    if (!b) {
      bremse.fehlversuch(ip);
      return antwort({ fehler: "Der Passkey wurde nicht erkannt. Bitte mit Passwort und Code anmelden." }, 400);
    }
    await sitzungAnlegen(b.id, true, "passkey");
    await protokoll(b.id, "Anmeldung mit Passkey", "Benutzer", b.id, undefined, { kategorie: "sicherheit", ip });
    await geraetPruefen(b, req.headers, ip);
    return antwort({ weiter: b.mussPasswortAendern ? "/login/passwort-festlegen" : "/" });
  }
  return antwort({ fehler: "Ungültige Anfrage" }, 400);
}
