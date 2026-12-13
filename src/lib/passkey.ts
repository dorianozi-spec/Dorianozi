import "server-only";
// Passkeys (WebAuthn / FIDO2): Anmeldung mit Fingerabdruck, Gesicht oder Geräte-PIN.
// Der private Schlüssel verlässt das Gerät nie; der Server speichert nur den öffentlichen Schlüssel.
// Ein Passkey ist an die Adresse des CRM gebunden: Auf einer nachgemachten Anmeldeseite (Phishing)
// funktioniert er nicht. Mit Benutzerprüfung (PIN/Biometrie) zählt er als vollwertige Mehr-Faktor-
// Anmeldung (Besitz des Geräts + Wissen bzw. Merkmal), darum braucht es danach keinen 2FA-Code.
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { Benutzer } from "@prisma/client";
import { db } from "./db";

const SICHER = process.env.NODE_ENV === "production";
const COOKIE = SICHER ? "__Host-oz_passkey" : "oz_passkey";
const GUELTIG_MINUTEN = 5;
export const MAX_PASSKEYS = 10;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Adresse des CRM, an die Passkeys gebunden sind (aus DOMAIN in der .env). */
export function passkeyUmgebung() {
  const rpID = process.env.WEBAUTHN_RP_ID || process.env.DOMAIN || "localhost";
  const origin = process.env.WEBAUTHN_ORIGIN || (rpID === "localhost" ? "http://localhost:3000" : `https://${rpID}`);
  return { rpID, origin, rpName: "OZ CRM" };
}

/** Nur Anfragen von der eigenen Seite, als JSON (fremde Seiten können so nichts auslösen). */
export function herkunftOk(req: Request): boolean {
  const typ = req.headers.get("content-type") ?? "";
  return req.headers.get("origin") === passkeyUmgebung().origin && typ.split(";")[0].trim() === "application/json";
}

/** Liest den JSON-Körper mit Größengrenze (Antworten von Passkeys sind wenige KB groß). */
export async function jsonLesen(req: Request, maxBytes = 32 * 1024): Promise<Record<string, unknown> | null> {
  const text = await req.text().catch(() => "");
  if (!text || text.length > maxBytes) return null;
  try {
    const j = JSON.parse(text);
    return j && typeof j === "object" && !Array.isArray(j) ? j : null;
  } catch {
    return null;
  }
}

async function challengeMerken(challenge: string, zweck: "anmelden" | "registrieren", benutzerId?: string, sitzungId?: string) {
  await db.passkeyChallenge.deleteMany({ where: { ablaufAm: { lt: new Date() } } });
  const token = randomBytes(32).toString("base64url");
  await db.passkeyChallenge.create({
    data: { id: sha256(token), challenge, zweck, benutzerId, sitzungId, ablaufAm: new Date(Date.now() + GUELTIG_MINUTEN * 60_000) },
  });
  // SameSite=Strict: kommt bei Anfragen von fremden Seiten nicht mit
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: SICHER, sameSite: "strict", path: "/", maxAge: GUELTIG_MINUTEN * 60 });
}

/** Holt die Herausforderung und löscht sie dabei (jede gilt genau einmal, auch bei gleichzeitigen Anfragen). */
async function challengeVerbrauchen(zweck: "anmelden" | "registrieren") {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  jar.set(COOKIE, "", { httpOnly: true, secure: SICHER, sameSite: "strict", path: "/", maxAge: 0 });
  if (!token) return null;
  const c = await db.passkeyChallenge.delete({ where: { id: sha256(token) } }).catch(() => null);
  if (!c || c.zweck !== zweck || c.ablaufAm < new Date()) return null;
  return c;
}

export async function registrierungOptionen(b: Benutzer, sitzungId: string) {
  const { rpID, rpName } = passkeyUmgebung();
  const vorhandene = await db.passkey.findMany({ where: { benutzerId: b.id }, select: { credentialId: true, transports: true } });
  const optionen = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: b.email,
    userDisplayName: b.name,
    userID: new TextEncoder().encode(b.id), // interne ID, keine persönlichen Daten
    attestationType: "none",
    excludeCredentials: vorhandene.map((v) => ({ id: v.credentialId, transports: v.transports as AuthenticatorTransport[] })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    timeout: 120_000,
  });
  await challengeMerken(optionen.challenge, "registrieren", b.id, sitzungId);
  return optionen;
}

export async function registrierungPruefen(b: Benutzer, sitzungId: string, antwort: unknown, name: string): Promise<string | null> {
  const c = await challengeVerbrauchen("registrieren");
  if (!c || c.benutzerId !== b.id || c.sitzungId !== sitzungId) return "Die Anfrage ist abgelaufen. Bitte noch einmal versuchen.";
  const { rpID, origin } = passkeyUmgebung();
  let ergebnis;
  try {
    ergebnis = await verifyRegistrationResponse({
      response: antwort as RegistrationResponseJSON,
      expectedChallenge: c.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch {
    return "Der Passkey konnte nicht geprüft werden.";
  }
  if (!ergebnis.verified) return "Der Passkey konnte nicht geprüft werden.";
  const { credential, credentialDeviceType, credentialBackedUp } = ergebnis.registrationInfo;
  if (await db.passkey.count({ where: { benutzerId: b.id } }) >= MAX_PASSKEYS) return `Höchstens ${MAX_PASSKEYS} Passkeys je Konto.`;
  try {
    await db.passkey.create({
      data: {
        benutzerId: b.id,
        credentialId: credential.id,
        publicKey: new Uint8Array(credential.publicKey),
        zaehler: BigInt(credential.counter),
        transports: credential.transports ?? [],
        geraeteTyp: credentialDeviceType,
        gesichert: credentialBackedUp,
        name,
      },
    });
  } catch {
    return "Dieser Passkey ist schon eingerichtet.";
  }
  return null;
}

export async function anmeldungOptionen() {
  const { rpID } = passkeyUmgebung();
  // Ohne Konto-Liste: das Gerät zeigt selbst an, welche Passkeys es für das CRM hat (verrät keine Konten)
  const optionen = await generateAuthenticationOptions({ rpID, userVerification: "required", timeout: 120_000 });
  await challengeMerken(optionen.challenge, "anmelden");
  return optionen;
}

/** Prüft die Antwort des Geräts. Gibt den Benutzer zurück oder null (immer gleiche Antwort nach außen). */
export async function anmeldungPruefen(antwort: unknown): Promise<Benutzer | null> {
  const c = await challengeVerbrauchen("anmelden");
  if (!c) return null;
  const a = antwort as AuthenticationResponseJSON;
  if (typeof a?.id !== "string" || a.id.length > 1024) return null;
  const pk = await db.passkey.findUnique({ where: { credentialId: a.id }, include: { benutzer: true } });
  if (!pk || !pk.benutzer.aktiv) return null;
  // Benutzerkennung im Passkey muss zum Konto gehören (doppelte Absicherung zur Zuordnung über die ID)
  if (a.response?.userHandle && Buffer.from(a.response.userHandle, "base64url").toString("utf8") !== pk.benutzerId) return null;
  const { rpID, origin } = passkeyUmgebung();
  let ergebnis;
  try {
    ergebnis = await verifyAuthenticationResponse({
      response: a,
      expectedChallenge: c.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: { id: pk.credentialId, publicKey: new Uint8Array(pk.publicKey), counter: Number(pk.zaehler), transports: pk.transports as AuthenticatorTransport[] },
      requireUserVerification: true,
    });
  } catch {
    return null; // u. a. falsche Signatur, fremde Adresse, Zähler rückwärts (möglicher Klon)
  }
  if (!ergebnis.verified) return null;
  // Zähler nur weiterschreiben, wenn ihn niemand zwischendurch geändert hat
  const neu = await db.passkey.updateMany({
    where: { id: pk.id, zaehler: pk.zaehler },
    data: { zaehler: BigInt(ergebnis.authenticationInfo.newCounter), zuletztBenutztAm: new Date(), gesichert: ergebnis.authenticationInfo.credentialBackedUp },
  });
  return neu.count === 1 ? pk.benutzer : null;
}
