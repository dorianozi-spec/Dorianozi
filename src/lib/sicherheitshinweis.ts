import "server-only";
// Sicherheitshinweise an Benutzer (ASVS 6.3.5 und 6.3.7):
//  - Anmeldung von einem neuen Gerät (Browser ohne bekanntes Geräte-Cookie), Sperre nach Fehlversuchen
//  - Änderungen an Zugangsdaten: Passwort, Startpasswort, 2FA eingerichtet/zurückgesetzt, Passkey dazu/weg
// Jedes dieser Ereignisse steht im Zugangs-Protokoll (Mein Zugang › Letzte Änderungen; die Aufrufer
// protokollieren selbst). Ist Outlook eingerichtet, geht zusätzlich eine E-Mail an die Anmelde-Adresse
// (ohne Links). Versandfehler stoppen nie die Anmeldung.
import { after } from "next/server";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import type { Benutzer } from "@prisma/client";
import { db } from "./db";
import { protokoll } from "./protokoll";
import { mailSenden, outlookAktiv } from "./graph";
import { geraetAusAgent, hinweisText, hinweisTitel, type HinweisArt } from "./hinweis-text";

const SICHER = process.env.NODE_ENV === "production";
const GERAET_COOKIE = SICHER ? "__Host-oz_geraet" : "oz_geraet";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

type Angaben = { geraet?: string; ip?: string; details?: string };

/** Hinweis per E-Mail schicken (falls Outlook eingerichtet), erst nach der Antwort an den Browser. */
export async function hinweisSenden(b: Pick<Benutzer, "id" | "email" | "name">, art: HinweisArt, angaben: Angaben = {}) {
  const titel = hinweisTitel(art);
  if (!outlookAktiv()) return;
  const text = hinweisText(art, { name: b.name, zeit: new Date(), ...angaben });
  const senden = async () => {
    try {
      await mailSenden(b.email, `OZ CRM: ${titel}`, text);
    } catch (e) {
      console.error(`Sicherheitshinweis an Benutzer ${b.id} nicht versendet: ${e instanceof Error ? e.message : e}`);
    }
  };
  try { after(senden); } catch { void senden(); } // after() nur innerhalb einer Anfrage verfügbar
}

/**
 * Nach einer vollständigen Anmeldung (Passwort + Code oder Passkey): Ist dieser Browser für das Konto
 * bekannt? Wenn nicht und das Konto schon andere Geräte hatte, gibt es einen Hinweis "neues Gerät".
 */
export async function geraetPruefen(b: Pick<Benutzer, "id" | "email" | "name">, kopf: Headers, ip?: string) {
  const jar = await cookies();
  let kennung = jar.get(GERAET_COOKIE)?.value;
  if (!kennung || !/^[A-Za-z0-9_-]{43}$/.test(kennung)) {
    kennung = randomBytes(32).toString("base64url");
  }
  // Cookie jedes Mal erneuern (400 Tage ist die Obergrenze der Browser)
  jar.set(GERAET_COOKIE, kennung, { httpOnly: true, secure: SICHER, sameSite: "lax", path: "/", maxAge: 400 * 24 * 3600 });
  const kennungHash = sha256(kennung);
  const bekannt = await db.geraet.findUnique({ where: { benutzerId_kennungHash: { benutzerId: b.id, kennungHash } } });
  const bezeichnung = geraetAusAgent(kopf.get("user-agent"));
  if (bekannt) {
    await db.geraet.update({ where: { id: bekannt.id }, data: { zuletztAm: new Date() } });
    return false;
  }
  const bisher = await db.geraet.count({ where: { benutzerId: b.id } });
  await db.geraet.create({ data: { benutzerId: b.id, kennungHash, bezeichnung } });
  // Älteste Einträge begrenzen (höchstens 20 Geräte je Konto merken)
  const alte = await db.geraet.findMany({ where: { benutzerId: b.id }, orderBy: { zuletztAm: "desc" }, skip: 20, select: { id: true } });
  if (alte.length) await db.geraet.deleteMany({ where: { id: { in: alte.map((a) => a.id) } } });
  if (bisher === 0) return false; // allererstes Gerät (Einrichtung): kein Hinweis
  await protokoll(b.id, "Anmeldung von neuem Gerät", "Benutzer", b.id, bezeichnung, { kategorie: "sicherheit", ip: ip ?? null });
  await hinweisSenden(b, "neues-geraet", { geraet: bezeichnung, ip });
  return true;
}
