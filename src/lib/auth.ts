import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { passwortHash, passwortPruefen, passwortRegelnFehler } from "./passwort";
import type { Benutzer, Rolle } from "@prisma/client";
import { db } from "./db";

// Sitzungs-Cookie nur für crm.oz-kaelte.de (Abschnitt 8 der Sicherheitsliste):
// Präfix "__Host-" zwingt den Browser zu Secure, Path=/ und keiner Domain-Angabe, also gilt das Cookie
// nie für oz-kaelte.de oder andere Subdomains. HttpOnly: kein Zugriff per JavaScript.
// SameSite=Lax statt Strict: Links aus E-Mails ins CRM funktionieren weiter; Formulare von fremden Seiten
// werden trotzdem nicht mit Cookie gesendet, und Next.js prüft bei Server-Aktionen zusätzlich die Herkunft.
const SICHER = process.env.NODE_ENV === "production";
const COOKIE = SICHER ? "__Host-oz_sitzung" : "oz_sitzung";
const COOKIE_OPTIONEN = { httpOnly: true, secure: SICHER, sameSite: "lax" as const, path: "/" };
const LAUFZEIT_STUNDEN = 12;
export const MAX_FEHLVERSUCHE = 5;
export const SPERRE_MINUTEN = 15;

export { passwortHash, passwortPruefen, passwortRegelnFehler };

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function sitzungAnlegen(benutzerId: string) {
  const token = randomBytes(32).toString("base64url");
  const laeuftAbAm = new Date(Date.now() + LAUFZEIT_STUNDEN * 3600_000);
  await db.sitzung.create({ data: { tokenHash: sha256(token), benutzerId, laeuftAbAm } });
  const jar = await cookies();
  jar.set(COOKIE, token, { ...COOKIE_OPTIONEN, expires: laeuftAbAm });
}

export async function getSitzung() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const sitzung = await db.sitzung.findUnique({ where: { tokenHash: sha256(token) }, include: { benutzer: true } });
  if (!sitzung || sitzung.laeuftAbAm < new Date() || !sitzung.benutzer.aktiv) return null;
  return sitzung;
}

export async function zweiFaktorBestaetigen(sitzungId: string) {
  await db.sitzung.update({ where: { id: sitzungId }, data: { zweiFaktorOk: true } });
}

export async function abmelden() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.sitzung.deleteMany({ where: { tokenHash: sha256(token) } });
  // Löschen mit denselben Eigenschaften (bei "__Host-" verlangt der Browser Secure auch beim Löschen)
  jar.set(COOKIE, "", { ...COOKIE_OPTIONEN, maxAge: 0 });
}

/** Für alle geschützten Seiten und Aktionen: angemeldet + 2FA erledigt + passende Rolle. */
export async function requireBenutzer(rollen?: Rolle[]): Promise<Benutzer> {
  const s = await getSitzung();
  if (!s) redirect("/login");
  if (!s.zweiFaktorOk) redirect(s.benutzer.totpAktiv ? "/login/code" : "/login/zwei-faktor-einrichten");
  if (rollen && !rollen.includes(s.benutzer.rolle)) redirect("/?keinZugriff=1");
  return s.benutzer;
}

export const DARF_BEARBEITEN: Rolle[] = ["ADMIN", "BUERO"];
export const NUR_ADMIN: Rolle[] = ["ADMIN"];
/** Wer selbst zu Kunden fährt (Monteure und der Chef als Meister). */
export const DRAUSSEN: Rolle[] = ["ADMIN", "MONTEUR"];
