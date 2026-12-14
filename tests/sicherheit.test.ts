import { beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { decrypt, encrypt } from "@/lib/crypto";
import { base32Decode, base32Encode, generateSecret, totpCode, verifyTotp } from "@/lib/totp";
import { ordnerName, zugangHinweis } from "../scripts/export-ordner";

beforeAll(() => {
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

describe("Verschlüsselung", () => {
  it("ver- und entschlüsselt", () => {
    const c = encrypt("0171 1234567")!;
    expect(c).not.toContain("1234567");
    expect(c.startsWith("v2:")).toBe(true);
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
    p[4] = Buffer.from("anders").toString("base64");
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

describe("CSV-Export: Schutz gegen Formeln", () => {
  it("entschärft Texte, die Excel als Formel ausführen würde", async () => {
    const { csvText } = await import("@/lib/csv");
    expect(csvText('=HYPERLINK("http://x","Klick")')).toBe(`"'=HYPERLINK(""http://x"",""Klick"")"`);
    expect(csvText("+49 176")).toBe(`"'+49 176"`);
    expect(csvText("-1+1")).toBe(`"'-1+1"`);
    expect(csvText("@SUMME(A1)")).toBe(`"'@SUMME(A1)"`);
    expect(csvText("\t=1")).toBe(`"'\t=1"`);
    expect(csvText("Kälte Müller GmbH")).toBe(`"Kälte Müller GmbH"`);
    expect(csvText("Zeile1\nZeile2")).toBe(`"Zeile1 Zeile2"`);
    expect(csvText(null)).toBe(`""`);
  });
});

describe("Hochgeladene Dateien am Inhalt erkennen", () => {
  it("lässt nur echte Dateien zur Endung durch", async () => {
    const { inhaltPasst } = await import("@/lib/datei-pruefen");
    const pdf = new TextEncoder().encode("%PDF-1.7 ...");
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]);
    expect(inhaltPasst(pdf, "pdf")).toBe("application/pdf");
    expect(inhaltPasst(png, "PNG")).toBe("image/png");
    expect(inhaltPasst(html, "png")).toBeNull();
    expect(inhaltPasst(html, "pdf")).toBeNull();
    expect(inhaltPasst(pdf, "jpg")).toBeNull();
    expect(inhaltPasst(zip, "docx")).toMatch(/wordprocessingml/);
    expect(inhaltPasst(png, "docx")).toBeNull();
    expect(inhaltPasst(new Uint8Array([0x41, 0, 0x42]), "txt")).toBeNull();
    expect(inhaltPasst(html, "txt")).toBe("text/plain");
    expect(inhaltPasst(pdf, "exe")).toBeNull();
  });
});

describe("Lesbare Backup-Ordnerstruktur", () => {
  it("schreibt keine Schlüssel- oder Zugangscodes", () => {
    const h = zugangHinweis("Schlüsseltresor 4711, Alarm 0815");
    expect(h).not.toContain("4711");
    expect(h).not.toContain("0815");
    expect(h).toContain("nur im CRM");
    expect(zugangHinweis(null)).toBeNull();
  });
});
