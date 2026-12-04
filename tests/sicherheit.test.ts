import { beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { decrypt, encrypt } from "@/lib/crypto";
import { base32Decode, base32Encode, generateSecret, totpCode, verifyTotp } from "@/lib/totp";
import { ordnerName } from "../scripts/export-ordner";

beforeAll(() => {
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

describe("Verschlüsselung", () => {
  it("ver- und entschlüsselt", () => {
    const c = encrypt("0171 1234567")!;
    expect(c).not.toContain("1234567");
    expect(c.startsWith("v1:")).toBe(true);
    expect(decrypt(c)).toBe("0171 1234567");
  });
  it("gleicher Text ergibt unterschiedliche Geheimtexte", () => {
    expect(encrypt("x")).not.toBe(encrypt("x"));
  });
  it("leere Werte bleiben leer", () => {
    expect(encrypt("")).toBeNull();
    expect(decrypt(null)).toBeNull();
  });
  it("erkennt Manipulation", () => {
    const c = encrypt("geheim")!;
    const p = c.split(":");
    p[3] = Buffer.from("anders").toString("base64");
    expect(() => decrypt(p.join(":"))).toThrow();
  });
});

describe("Zwei-Faktor (TOTP)", () => {
  it("RFC-6238-Testvektor", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(totpCode(secret, 59_000)).toBe("287082");
    expect(totpCode(secret, 1111111109_000)).toBe("081804");
  });
  it("Base32 hin und zurück", () => {
    const b = randomBytes(20);
    expect(base32Decode(base32Encode(b)).equals(b)).toBe(true);
  });
  it("prüft Codes mit Zeittoleranz", () => {
    const s = generateSecret();
    const now = Date.now();
    expect(verifyTotp(s, totpCode(s, now), now)).toBe(true);
    expect(verifyTotp(s, totpCode(s, now - 30_000), now)).toBe(true);
    expect(verifyTotp(s, totpCode(s, now - 120_000), now)).toBe(false);
    expect(verifyTotp(s, "abc", now)).toBe(false);
  });
});

describe("Ordnernamen", () => {
  it("entfernt unerlaubte Zeichen", () => {
    expect(ordnerName('Müller / Sohn: "Kälte"')).toBe("Müller - Sohn- -Kälte-");
    expect(ordnerName("  ")).toBe("Ohne Namen");
  });
});
