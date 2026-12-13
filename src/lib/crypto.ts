// Verschlüsselung sensibler Felder und Dateien mit AES-256-GCM.
//
// Format in der Datenbank (jeweils Base64):
//   neu:  "v2:<kennung>:<iv>:<tag>:<daten>"   kennung = 8 Hex-Zeichen, sagt welcher Schlüssel benutzt wurde
//   alt:  "v1:<iv>:<tag>:<daten>"             ohne Kennung (wird weiter gelesen, beim Schlüsselwechsel umgeschrieben)
// Dateien: "OZK2" + kennung (4 Byte) + iv (12) + tag (16) + daten; alt: iv + tag + daten.
//
// Schlüsselwechsel (docs/sicherheit/BETRIEB.md):
//   DATA_ENCRYPTION_KEY       = aktueller Schlüssel (alles Neue wird damit verschlüsselt)
//   DATA_ENCRYPTION_KEYS_ALT  = frühere Schlüssel, durch Komma getrennt (nur noch zum Lesen)
//   scripts/schluessel-rotieren.ts schreibt alle Werte auf den aktuellen Schlüssel um; danach kann der
//   alte Schlüssel aus der .env entfernt werden.
//
// Prüfwert (tag) immer genau 16 Byte: verkürzte Prüfwerte werden abgelehnt (sonst ließen sich
// Daten mit wenigen Rateversuchen fälschen). Kopf (Version + Kennung) ist als Zusatzdaten (AAD)
// mit geschützt und lässt sich nicht unbemerkt austauschen.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

type Schluessel = { kennung: string; wert: Buffer };

const DATEI_KOPF = Buffer.from("OZK2", "ascii");
const KENNUNG_MUSTER = /^[0-9a-f]{8}$/;

function schluesselAus(raw: string, name: string): Schluessel {
  const wert = Buffer.from(raw.trim(), "base64");
  if (wert.length !== 32) throw new Error(`${name} muss 32 Byte (Base64) lang sein`);
  // Kennung = Anfang eines Hashes über den Schlüssel; verrät nichts über den Schlüssel selbst.
  const kennung = createHash("sha256").update("oz-crm-schluesselkennung\0").update(wert).digest("hex").slice(0, 8);
  return { kennung, wert };
}

let zwischenspeicher: { roh: string; alt: string; aktuell: Schluessel; alle: Schluessel[] } | null = null;

function schluessel(): { aktuell: Schluessel; alle: Schluessel[] } {
  const roh = process.env.DATA_ENCRYPTION_KEY;
  if (!roh) throw new Error("DATA_ENCRYPTION_KEY fehlt in der .env");
  const alt = process.env.DATA_ENCRYPTION_KEYS_ALT ?? "";
  if (zwischenspeicher && zwischenspeicher.roh === roh && zwischenspeicher.alt === alt) return zwischenspeicher;
  const aktuell = schluesselAus(roh, "DATA_ENCRYPTION_KEY");
  const alle = [aktuell];
  for (const teil of alt.split(",").map((s) => s.trim()).filter(Boolean)) {
    const s = schluesselAus(teil, "DATA_ENCRYPTION_KEYS_ALT");
    if (!alle.some((x) => x.kennung === s.kennung)) alle.push(s);
  }
  zwischenspeicher = { roh, alt, aktuell, alle };
  return zwischenspeicher;
}

/** Kennung des aktuellen Schlüssels (8 Hex-Zeichen), z. B. für das Umschlüssel-Skript. */
export function schluesselKennung(): string {
  return schluessel().aktuell.kennung;
}

function aesVerschluesseln(k: Buffer, klar: Buffer, aad: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv, { authTagLength: 16 });
  cipher.setAAD(aad);
  const daten = Buffer.concat([cipher.update(klar), cipher.final()]);
  return { iv, tag: cipher.getAuthTag(), daten };
}

function aesEntschluesseln(k: Buffer, iv: Buffer, tag: Buffer, daten: Buffer, aad?: Buffer): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", k, iv, { authTagLength: 16 });
  if (aad) decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(daten), decipher.final()]);
}

/** Probiert die Schlüssel der Reihe nach (nur für Altwerte ohne Kennung). */
function mitAllenSchluesseln(f: (k: Buffer) => Buffer): Buffer {
  let fehler: unknown;
  for (const s of schluessel().alle) {
    try { return f(s.wert); } catch (e) { fehler = e; }
  }
  throw fehler instanceof Error ? fehler : new Error("Entschlüsseln fehlgeschlagen");
}

function schluesselZu(kennung: string): Buffer {
  const s = schluessel().alle.find((x) => x.kennung === kennung);
  if (!s) throw new Error(`Schlüssel ${kennung} fehlt (DATA_ENCRYPTION_KEYS_ALT prüfen)`);
  return s.wert;
}

export function encrypt(plain: string | null | undefined): string | null {
  if (plain === null || plain === undefined || plain === "") return null;
  const { kennung, wert } = schluessel().aktuell;
  const kopf = `v2:${kennung}`;
  const { iv, tag, daten } = aesVerschluesseln(wert, Buffer.from(plain, "utf8"), Buffer.from(kopf, "ascii"));
  return [kopf, iv.toString("base64"), tag.toString("base64"), daten.toString("base64")].join(":");
}

/** Art eines gespeicherten Werts: "v2" mit Kennung, "v1" (alt, ohne Kennung) oder Klartext. */
export function wertArt(value: string): { art: "v2"; kennung: string } | { art: "v1" } | { art: "klartext" } {
  const teile = value.split(":");
  if (teile.length === 5 && teile[0] === "v2" && KENNUNG_MUSTER.test(teile[1])) return { art: "v2", kennung: teile[1] };
  if (teile.length === 4 && teile[0] === "v1") return { art: "v1" };
  return { art: "klartext" };
}

export function decrypt(value: string | null | undefined): string | null {
  if (!value) return null;
  const art = wertArt(value);
  const teile = value.split(":");
  if (art.art === "v2") {
    const [, kennung, iv, tag, daten] = teile;
    const aad = Buffer.from(`v2:${kennung}`, "ascii");
    return aesEntschluesseln(schluesselZu(kennung), Buffer.from(iv, "base64"), Buffer.from(tag, "base64"), Buffer.from(daten, "base64"), aad).toString("utf8");
  }
  if (art.art === "v1") {
    const [, iv, tag, daten] = teile;
    return mitAllenSchluesseln((k) => aesEntschluesseln(k, Buffer.from(iv, "base64"), Buffer.from(tag, "base64"), Buffer.from(daten, "base64"))).toString("utf8");
  }
  return value; // unverschlüsselter Altwert
}

/** true, wenn der Wert verschlüsselt ist, aber nicht mit dem aktuellen Schlüssel im neuen Format. */
export function brauchtUmschluesseln(value: string | null | undefined): boolean {
  if (!value) return false;
  const art = wertArt(value);
  if (art.art === "v1") return true;
  return art.art === "v2" && art.kennung !== schluesselKennung();
}

/** Liest einen verschlüsselten Wert und verschlüsselt ihn neu mit dem aktuellen Schlüssel. */
export function umschluesseln(value: string): string {
  if (!brauchtUmschluesseln(value)) return value;
  const klar = decrypt(value);
  if (klar === null || klar === "") throw new Error("Leerer Wert nach dem Entschlüsseln");
  return encrypt(klar)!;
}

/**
 * Nur für die Rückkehr auf eine ältere Programmversion (vor den Schlüsselkennungen): schreibt einen Wert
 * im alten Format "v1:…" mit dem aktuellen Schlüssel. Die alte Version kann "v2:…" nicht lesen.
 */
export function alsAltformat(value: string): string {
  if (wertArt(value).art !== "v2") return value;
  const klar = decrypt(value)!;
  const { iv, tag, daten } = aesVerschluesseln(schluessel().aktuell.wert, Buffer.from(klar, "utf8"), Buffer.alloc(0));
  return ["v1", iv.toString("base64"), tag.toString("base64"), daten.toString("base64")].join(":");
}

/** Gegenstück für Bytes (Lebensläufe): altes Format iv + tag + daten, ohne Kopf. */
export function bytesAlsAltformat(daten: Buffer | Uint8Array): Buffer | null {
  if (!hatDateiKopf(daten)) return null;
  const { iv, tag, daten: enc } = aesVerschluesseln(schluessel().aktuell.wert, decryptBytes(daten), Buffer.alloc(0));
  return Buffer.concat([iv, tag, enc]);
}

/** Verschlüsselt Dateien (z. B. Lebensläufe, Belege). */
export function encryptBytes(daten: Buffer): Buffer {
  const { kennung, wert } = schluessel().aktuell;
  const kopf = Buffer.concat([DATEI_KOPF, Buffer.from(kennung, "hex")]);
  const { iv, tag, daten: enc } = aesVerschluesseln(wert, daten, kopf);
  return Buffer.concat([kopf, iv, tag, enc]);
}

/** true, wenn die Bytes im neuen Dateiformat (mit Kopf und Kennung) vorliegen. */
export function hatDateiKopf(daten: Buffer | Uint8Array): boolean {
  const b = Buffer.from(daten.buffer, daten.byteOffset, daten.byteLength);
  return b.length >= 8 + 12 + 16 && b.subarray(0, 4).equals(DATEI_KOPF);
}

/** Kennung des Schlüssels einer verschlüsselten Datei (oder null bei Altformat). */
export function dateiKennung(daten: Buffer | Uint8Array): string | null {
  const b = Buffer.from(daten.buffer, daten.byteOffset, daten.byteLength);
  return hatDateiKopf(b) ? b.subarray(4, 8).toString("hex") : null;
}

export function decryptBytes(daten: Buffer | Uint8Array): Buffer {
  const b = Buffer.from(daten);
  if (hatDateiKopf(b)) {
    const kennung = b.subarray(4, 8).toString("hex");
    const s = schluessel().alle.find((x) => x.kennung === kennung);
    if (s) return aesEntschluesseln(s.wert, b.subarray(8, 20), b.subarray(20, 36), b.subarray(36), b.subarray(0, 8));
    // Kein passender Schlüssel: könnte ein Altwert sein, dessen zufälliger IV zufällig mit "OZK2" beginnt.
    try {
      return mitAllenSchluesseln((k) => aesEntschluesseln(k, b.subarray(0, 12), b.subarray(12, 28), b.subarray(28)));
    } catch {
      throw new Error(`Schlüssel ${kennung} fehlt (DATA_ENCRYPTION_KEYS_ALT prüfen)`);
    }
  }
  return mitAllenSchluesseln((k) => aesEntschluesseln(k, b.subarray(0, 12), b.subarray(12, 28), b.subarray(28)));
}

/** Datei-Bytes neu mit dem aktuellen Schlüssel verschlüsseln (falls nötig). */
export function bytesUmschluesseln(daten: Buffer | Uint8Array): Buffer | null {
  if (dateiKennung(daten) === schluesselKennung()) return null;
  return encryptBytes(decryptBytes(daten));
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
