import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { passwortHash, passwortPruefen, passwortRegelnFehler } from "./passwort";
import type { Benutzer, Rolle } from "@prisma/client";
import { db } from "./db";
import { LAUFZEIT_STUNDEN, MAX_SITZUNGEN, sitzungGueltig } from "./sitzung-regeln";
export { LEERLAUF_MINUTEN } from "./sitzung-regeln";

// Sitzungs-Cookie nur für crm.oz-kaelte.de (Abschnitt 8 der Sicherheitsliste):
// Präfix "__Host-" zwingt den Browser zu Secure, Path=/ und keiner Domain-Angabe, also gilt das Cookie
// nie für oz-kaelte.de oder andere Subdomains. HttpOnly: kein Zugriff per JavaScript.
// SameSite=Lax statt Strict: Links aus E-Mails ins CRM funktionieren weiter; Formulare von fremden Seiten
// werden trotzdem nicht mit Cookie gesendet, und Next.js prüft bei Server-Aktionen zusätzlich die Herkunft.
const SICHER = process.env.NODE_ENV === "production";
const COOKIE = SICHER ? "__Host-oz_sitzung" : "oz_sitzung";
const COOKIE_OPTIONEN = { httpOnly: true, secure: SICHER, sameSite: "lax" as const, path: "/" };
const AKTIV_SCHREIBEN_SEKUNDEN = 60; // "zuletzt aktiv" höchstens einmal pro Minute speichern
export const MAX_FEHLVERSUCHE = 5;
export const SPERRE_MINUTEN = 15;

export { passwortHash, passwortPruefen, passwortRegelnFehler };

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function sitzungAnlegen(benutzerId: string, zweiFaktorOk = false, verfahren: "passwort" | "passkey" = "passwort") {
  const jar = await cookies();
  // Eine eventuell noch vorhandene Sitzung dieses Browsers beenden, bevor die neue beginnt
  const vorher = jar.get(COOKIE)?.value;
  if (vorher) await db.sitzung.deleteMany({ where: { tokenHash: sha256(vorher) } });
  const token = randomBytes(32).toString("base64url");
  const laeuftAbAm = new Date(Date.now() + LAUFZEIT_STUNDEN * 3600_000);
  const s = await db.sitzung.create({ data: { tokenHash: sha256(token), benutzerId, laeuftAbAm, zweiFaktorOk, verfahren } });
  jar.set(COOKIE, token, { ...COOKIE_OPTIONEN, expires: laeuftAbAm });
  // Gleichzeitige Sitzungen begrenzen: über MAX_SITZUNGEN hinaus endet die älteste (vergessene Geräte)
  const zuViele = await db.sitzung.findMany({ where: { benutzerId }, orderBy: { erstelltAm: "desc" }, skip: MAX_SITZUNGEN, select: { id: true } });
  if (zuViele.length) await db.sitzung.deleteMany({ where: { id: { in: zuViele.map((x) => x.id) } } });
  return s;
}

export async function getSitzung() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const sitzung = await db.sitzung.findUnique({ where: { tokenHash: sha256(token) }, include: { benutzer: true } });
  if (!sitzung) return null;
  const jetzt = new Date();
  if (!sitzungGueltig(sitzung, jetzt)) {
    // abgelaufen oder zu lange nicht benutzt: serverseitig beenden, nicht nur ignorieren
    await db.sitzung.deleteMany({ where: { id: sitzung.id } });
    return null;
  }
  if (jetzt.getTime() - sitzung.zuletztAktivAm.getTime() > AKTIV_SCHREIBEN_SEKUNDEN * 1000)
    await db.sitzung.updateMany({ where: { id: sitzung.id }, data: { zuletztAktivAm: jetzt } });
  return sitzung;
}

/**
 * Nach dem 2FA-Code: neue Sitzung mit neuem Schlüssel statt die alte aufzuwerten (ASVS 7.2.4).
 * Wer den Schlüssel aus der Zeit vor dem Code kennt (z. B. untergeschoben), hat damit nichts in der Hand.
 */
export async function zweiFaktorBestaetigen(sitzungId: string, benutzerId: string) {
  await db.sitzung.deleteMany({ where: { id: sitzungId } });
  await sitzungAnlegen(benutzerId, true);
}

/**
 * 2FA-Code verbrauchen: nur gültig, wenn der Zeitschritt neuer ist als der zuletzt benutzte.
 * Atomar in der Datenbank, damit zwei gleichzeitige Anfragen mit demselben Code nicht beide durchkommen.
 */
export async function totpSchrittVerbrauchen(benutzerId: string, schritt: number): Promise<boolean> {
  const r = await db.benutzer.updateMany({
    where: { id: benutzerId, OR: [{ totpLetzterSchritt: null }, { totpLetzterSchritt: { lt: schritt } }] },
    data: { totpLetzterSchritt: schritt },
  });
  return r.count === 1;
}

export async function abmelden() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.sitzung.deleteMany({ where: { tokenHash: sha256(token) } });
  // Löschen mit denselben Eigenschaften (bei "__Host-" verlangt der Browser Secure auch beim Löschen)
  jar.set(COOKIE, "", { ...COOKIE_OPTIONEN, maxAge: 0 });
}

/** Wie requireBenutzer, gibt aber die ganze Sitzung zurück (z. B. für die erneute Bestätigung). */
export async function requireSitzung(rollen?: Rolle[]) {
  const s = await getSitzung();
  if (!s) redirect("/login");
  if (!s.zweiFaktorOk) redirect(s.benutzer.totpAktiv ? "/login/code" : "/login/zwei-faktor-einrichten");
  if (s.benutzer.mussPasswortAendern) redirect("/login/passwort-festlegen");
  if (rollen && !rollen.includes(s.benutzer.rolle)) redirect("/?keinZugriff=1");
  return s;
}

/** Für alle geschützten Seiten und Aktionen: angemeldet + 2FA erledigt + eigenes Passwort + passende Rolle. */
export async function requireBenutzer(rollen?: Rolle[]): Promise<Benutzer> {
  return (await requireSitzung(rollen)).benutzer;
}

/** Dasselbe für API-Routen (Downloads, Uploads): statt Weiterleitung null, die Route antwortet dann mit 403. */
export async function apiBenutzer(rollen?: Rolle[]): Promise<Benutzer | null> {
  return (await apiSitzung(rollen))?.benutzer ?? null;
}

export async function apiSitzung(rollen?: Rolle[]) {
  const s = await getSitzung();
  if (!s || !s.zweiFaktorOk || s.benutzer.mussPasswortAendern) return null;
  if (rollen && !rollen.includes(s.benutzer.rolle)) return null;
  return s;
}

export const DARF_BEARBEITEN: Rolle[] = ["ADMIN", "BUERO"];
export const NUR_ADMIN: Rolle[] = ["ADMIN"];
/** Wer selbst zu Kunden fährt (Monteure und der Chef als Meister). */
export const DRAUSSEN: Rolle[] = ["ADMIN", "MONTEUR"];
