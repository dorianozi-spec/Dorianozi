import { describe, expect, it, beforeAll } from "vitest";
import { randomBytes } from "node:crypto";

// Feldverschlüsselung (AES-256-GCM): Manipulation und verkürzte Prüfwerte müssen auffallen.
beforeAll(() => {
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

describe("Feldverschlüsselung", async () => {
  const { encrypt, decrypt, encryptBytes, decryptBytes } = await import("@/lib/crypto");

  it("verschlüsselt und entschlüsselt", () => {
    const v = encrypt("Max Muster, 0171 1234567")!;
    expect(v.startsWith("v1:")).toBe(true);
    expect(v).not.toContain("Muster");
    expect(decrypt(v)).toBe("Max Muster, 0171 1234567");
  });

  it("gleicher Text ergibt jedes Mal anderen Geheimtext (zufälliger IV)", () => {
    expect(encrypt("gleich")).not.toBe(encrypt("gleich"));
  });

  it("lehnt veränderte Daten ab", () => {
    const [p, iv, tag, daten] = encrypt("Kundendaten")!.split(":");
    const roh = Buffer.from(daten, "base64");
    roh[0] ^= 1;
    expect(() => decrypt([p, iv, tag, roh.toString("base64")].join(":"))).toThrow();
  });

  it("lehnt verkürzte Prüfwerte ab (GCM-Tag nur 16 Byte)", () => {
    const [p, iv, tag, daten] = encrypt("Kundendaten")!.split(":");
    const kurz = Buffer.from(tag, "base64").subarray(0, 4).toString("base64");
    expect(() => decrypt([p, iv, kurz, daten].join(":"))).toThrow();
  });

  it("Dateien: Manipulation fällt auf", () => {
    const enc = encryptBytes(Buffer.from("%PDF-1.7 Lebenslauf"));
    expect(decryptBytes(enc).toString()).toBe("%PDF-1.7 Lebenslauf");
    enc[enc.length - 1] ^= 1;
    expect(() => decryptBytes(enc)).toThrow();
  });
});
