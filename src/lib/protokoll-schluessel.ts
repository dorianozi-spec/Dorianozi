// Eigener Schlüssel der Protokoll-Kette (HMAC), zufällig erzeugt und VERSCHLÜSSELT in der Datenbank abgelegt
// (Tabelle Systemschluessel). So bleibt die Kette auch nach einem Wechsel des Hauptschlüssels prüfbar:
// scripts/schluessel-rotieren.ts schlüsselt diesen Wert wie alle anderen verschlüsselten Texte mit um.
// Wer nur die Datenbank hat, kann den Wert ohne DATA_ENCRYPTION_KEY weder lesen noch gültig ersetzen.
// Bewusst ohne "server-only" (wird auch von Skripten genutzt).
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { decrypt, encrypt, wertArt } from "./crypto";

const ZWECK = "protokoll-kette";
let zwischenspeicher: Buffer | null = null;

/**
 * Liefert den Schlüssel der Kette; legt ihn beim allerersten Aufruf an.
 * Gleichzeitige erste Aufrufe sind sicher: INSERT … ON CONFLICT DO NOTHING, danach wird gelesen.
 */
export async function kettenBasis(tx: Prisma.TransactionClient | typeof db = db): Promise<Buffer> {
  if (zwischenspeicher) return zwischenspeicher;
  const neu = encrypt(randomBytes(32).toString("base64"))!;
  await tx.$executeRaw`INSERT INTO "Systemschluessel" ("id", "zweck", "wert") VALUES (${randomBytes(12).toString("hex")}, ${ZWECK}, ${neu}) ON CONFLICT ("zweck") DO NOTHING`;
  const z = await tx.systemschluessel.findUnique({ where: { zweck: ZWECK } });
  if (!z) throw new Error("Schlüssel der Protokoll-Kette fehlt");
  // Nur verschlüsselte Werte akzeptieren: ein von Hand eingetragener Klartext-Schlüssel wird abgelehnt.
  if (wertArt(z.wert).art === "klartext") throw new Error("Schlüssel der Protokoll-Kette ist nicht verschlüsselt abgelegt");
  const basis = Buffer.from(decrypt(z.wert) ?? "", "base64");
  if (basis.length !== 32) throw new Error("Schlüssel der Protokoll-Kette ist beschädigt");
  zwischenspeicher = basis;
  return basis;
}
