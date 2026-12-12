// Verschlüsselung sensibler Felder mit AES-256-GCM.
// Format in der Datenbank: "v1:<iv>:<tag>:<daten>" (jeweils Base64).
// Prüfwert (tag) immer genau 16 Byte: verkürzte Prüfwerte werden abgelehnt (sonst ließen sich
// Daten mit wenigen Rateversuchen fälschen).
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const PREFIX = "v1";

function key(): Buffer {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (!raw) throw new Error("DATA_ENCRYPTION_KEY fehlt in der .env");
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new Error("DATA_ENCRYPTION_KEY muss 32 Byte (Base64) lang sein");
  return buf;
}

export function encrypt(plain: string | null | undefined): string | null {
  if (plain === null || plain === undefined || plain === "") return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv, { authTagLength: 16 });
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64"), tag.toString("base64"), data.toString("base64")].join(":");
}

export function decrypt(value: string | null | undefined): string | null {
  if (!value) return null;
  const parts = value.split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) return value; // unverschlüsselter Altwert
  const [, iv, tag, data] = parts;
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"), { authTagLength: 16 });
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

/** Verschlüsselt Dateien (z. B. Lebensläufe). Format: iv (12 Byte) + tag (16 Byte) + Daten. */
export function encryptBytes(daten: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv, { authTagLength: 16 });
  const enc = Buffer.concat([cipher.update(daten), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]);
}

export function decryptBytes(daten: Buffer | Uint8Array): Buffer {
  const b = Buffer.from(daten);
  const decipher = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([decipher.update(b.subarray(28)), decipher.final()]);
}

/** Entschlüsselt die genannten Felder eines Objekts (gibt eine Kopie zurück). */
export function decryptFields<T extends Record<string, unknown>, K extends keyof T>(obj: T, fields: readonly K[]): T {
  const copy = { ...obj };
  for (const f of fields) copy[f] = decrypt(obj[f] as string | null) as T[K];
  return copy;
}

export const VERSCHLUESSELT = {
  kunde: ["email", "telefon", "mobil", "notizen"] as const,
  ansprechpartner: ["telefon", "email"] as const,
  standort: ["telefonVorOrt", "zugangsinfo", "notizen"] as const,
  anlage: ["notizen"] as const,
};
