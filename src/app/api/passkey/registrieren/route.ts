// Passkey zum eigenen Konto hinzufügen (nur angemeldet mit 2FA und mit aktuellem Passwort).
//   1. {"schritt":"optionen","passwort":"…"}       → Herausforderung für das Gerät
//   2. {"schritt":"pruefen","antwort":…,"name":"…"} → gespeichert
import { NextResponse } from "next/server";
import { getSitzung, passwortPruefen } from "@/lib/auth";
import { herkunftOk, jsonLesen, MAX_PASSKEYS, registrierungOptionen, registrierungPruefen } from "@/lib/passkey";
import { fehlversuchBremse, ipAusKopf, LOGIN_FENSTER_MINUTEN, LOGIN_MAX_JE_IP } from "@/lib/bremse";
import { db } from "@/lib/db";
import { protokoll } from "@/lib/protokoll";
import { geraetAusAgent } from "@/lib/hinweis-text";
import { hinweisSenden } from "@/lib/sicherheitshinweis";

const KEIN_CACHE = { "Cache-Control": "no-store" };
const bremse = fehlversuchBremse(LOGIN_MAX_JE_IP, LOGIN_FENSTER_MINUTEN * 60_000);
const antwort = (body: object, status = 200) => NextResponse.json(body, { status, headers: KEIN_CACHE });

export async function POST(req: Request) {
  const s = await getSitzung();
  if (!s || !s.zweiFaktorOk || s.benutzer.mussPasswortAendern || !s.benutzer.aktiv) return antwort({ fehler: "Kein Zugriff" }, 403);
  if (!herkunftOk(req)) return antwort({ fehler: "Nicht erlaubt" }, 403);
  const ip = ipAusKopf(req.headers.get("x-forwarded-for"));
  if (bremse.gesperrt(ip)) return antwort({ fehler: `Zu viele Fehlversuche. Bitte in ${LOGIN_FENSTER_MINUTEN} Minuten erneut versuchen.` }, 429);
  const body = await jsonLesen(req);
  if (body?.schritt === "optionen") {
    // Neues Anmeldeverfahren nur mit dem aktuellen Passwort (wer nur ein offenes Gerät hat, kann keins hinzufügen)
    if (typeof body.passwort !== "string" || !(await passwortPruefen(s.benutzer.passwortHash, body.passwort))) {
      bremse.fehlversuch(ip);
      return antwort({ fehler: "Das Passwort stimmt nicht." }, 400);
    }
    if (await db.passkey.count({ where: { benutzerId: s.benutzer.id } }) >= MAX_PASSKEYS) return antwort({ fehler: `Höchstens ${MAX_PASSKEYS} Passkeys je Konto.` }, 400);
    return antwort(await registrierungOptionen(s.benutzer, s.id));
  }
  if (body?.schritt === "pruefen") {
    const name = (typeof body.name === "string" ? body.name : "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 60) || "Passkey";
    const fehler = await registrierungPruefen(s.benutzer, s.id, body.antwort, name);
    if (fehler) return antwort({ fehler }, 400);
    await protokoll(s.benutzer.id, "Passkey hinzugefügt", "Benutzer", s.benutzer.id, name, { kategorie: "sicherheit", ip });
    await hinweisSenden(s.benutzer, "passkey-hinzugefuegt", { details: name, geraet: geraetAusAgent(req.headers.get("user-agent")), ip });
    return antwort({ ok: true });
  }
  return antwort({ fehler: "Ungültige Anfrage" }, 400);
}
