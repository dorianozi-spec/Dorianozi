import { describe, expect, it, beforeEach } from "vitest";
import { createCipheriv, randomBytes } from "node:crypto";
import {
  brauchtUmschluesseln, bytesUmschluesseln, dateiKennung, decrypt, decryptBytes, encrypt, encryptBytes,
  schluesselKennung, umschluesseln, wertArt,
} from "@/lib/crypto";

// Feldverschlüsselung (AES-256-GCM): Manipulation, verkürzte Prüfwerte, Schlüsselversionen und Schlüsselwechsel.
const neuerSchluessel = () => randomBytes(32).toString("base64");

/** Erzeugt einen Wert im alten Format "v1:iv:tag:daten" (so wie er vor den Schlüsselversionen gespeichert wurde). */
function altV1(text: string, schluessel: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(schluessel, "base64"), iv, { authTagLength: 16 });
  const d = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), d.toString("base64")].join(":");
}
function altBytes(daten: Buffer, schluessel: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(schluessel, "base64"), iv, { authTagLength: 16 });
  const d = Buffer.concat([c.update(daten), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), d]);
}

let A: string;
beforeEach(() => {
  A = neuerSchluessel();
  process.env.DATA_ENCRYPTION_KEY = A;
  delete process.env.DATA_ENCRYPTION_KEYS_ALT;
});

describe("Feldverschlüsselung", () => {
  it("verschlüsselt und entschlüsselt (neues Format mit Schlüsselkennung)", () => {
    const v = encrypt("Max Muster, 0171 1234567")!;
    expect(v.startsWith(`v2:${schluesselKennung()}:`)).toBe(true);
    expect(v).not.toContain("Muster");
    expect(decrypt(v)).toBe("Max Muster, 0171 1234567");
  });

  it("gleicher Text ergibt jedes Mal anderen Geheimtext (zufälliger IV)", () => {
    expect(encrypt("gleich")).not.toBe(encrypt("gleich"));
  });

  it("lehnt veränderte Daten ab", () => {
    const t = encrypt("Kundendaten")!.split(":");
    const roh = Buffer.from(t[4], "base64");
    roh[0] ^= 1;
    t[4] = roh.toString("base64");
    expect(() => decrypt(t.join(":"))).toThrow();
  });

  it("lehnt verkürzte Prüfwerte ab (GCM-Tag nur 16 Byte)", () => {
    const t = encrypt("Kundendaten")!.split(":");
    t[3] = Buffer.from(t[3], "base64").subarray(0, 4).toString("base64");
    expect(() => decrypt(t.join(":"))).toThrow();
  });

  it("Kennung austauschen fällt auf", () => {
    const B = neuerSchluessel();
    process.env.DATA_ENCRYPTION_KEYS_ALT = B;
    const v = encrypt("Kundendaten")!.split(":");
    process.env.DATA_ENCRYPTION_KEY = B;
    process.env.DATA_ENCRYPTION_KEYS_ALT = A;
    v[1] = schluesselKennung(); // Kennung von B, Daten mit A verschlüsselt
    expect(() => decrypt(v.join(":"))).toThrow();
  });

  it("Kopf ist mitgeschützt: Herabstufen auf das alte Format v1 fällt auf", () => {
    const [, , iv, tag, daten] = encrypt("Kundendaten")!.split(":");
    expect(() => decrypt(["v1", iv, tag, daten].join(":"))).toThrow();
    const b = encryptBytes(Buffer.from("Beleg"));
    expect(() => decryptBytes(b.subarray(8))).toThrow(); // ohne Kopf als Altdatei ausgegeben
  });

  it("liest Altwerte im Format v1 weiter", () => {
    const alt = altV1("0231 555", A);
    expect(wertArt(alt).art).toBe("v1");
    expect(decrypt(alt)).toBe("0231 555");
    expect(brauchtUmschluesseln(alt)).toBe(true);
  });

  it("unverschlüsselte Altwerte bleiben lesbar", () => {
    expect(decrypt("Klartext von früher")).toBe("Klartext von früher");
    expect(brauchtUmschluesseln("Klartext von früher")).toBe(false);
  });
});

describe("Schlüsselwechsel", () => {
  it("nach dem Wechsel: alte Werte mit DATA_ENCRYPTION_KEYS_ALT lesbar, neue mit neuem Schlüssel", () => {
    const vorher = encrypt("Zugangscode 1234")!;
    const v1 = altV1("ganz alt", A);
    const kennungA = schluesselKennung();

    const B = neuerSchluessel();
    process.env.DATA_ENCRYPTION_KEY = B;
    process.env.DATA_ENCRYPTION_KEYS_ALT = A;
    expect(schluesselKennung()).not.toBe(kennungA);
    expect(decrypt(vorher)).toBe("Zugangscode 1234");
    expect(decrypt(v1)).toBe("ganz alt");
    expect(brauchtUmschluesseln(vorher)).toBe(true);

    const nachher = umschluesseln(vorher);
    expect(nachher.startsWith(`v2:${schluesselKennung()}:`)).toBe(true);
    expect(brauchtUmschluesseln(nachher)).toBe(false);
    expect(umschluesseln(nachher)).toBe(nachher); // schon aktuell: bleibt gleich

    // Alter Schlüssel entfernt: umgeschriebene Werte lesbar, nicht umgeschriebene nicht mehr
    delete process.env.DATA_ENCRYPTION_KEYS_ALT;
    expect(decrypt(nachher)).toBe("Zugangscode 1234");
    expect(() => decrypt(vorher)).toThrow(/Schlüssel .* fehlt/);
    expect(() => decrypt(v1)).toThrow();
  });

  it("falscher Schlüssel in der .env wird erkannt", () => {
    process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(16).toString("base64");
    expect(() => encrypt("x")).toThrow(/32 Byte/);
    process.env.DATA_ENCRYPTION_KEY = A;
    process.env.DATA_ENCRYPTION_KEYS_ALT = "kaputt";
    expect(() => encrypt("x")).toThrow(/DATA_ENCRYPTION_KEYS_ALT/);
  });
});

describe("Dateien", () => {
  it("Manipulation fällt auf", () => {
    const enc = encryptBytes(Buffer.from("%PDF-1.7 Lebenslauf"));
    expect(decryptBytes(enc).toString()).toBe("%PDF-1.7 Lebenslauf");
    enc[enc.length - 1] ^= 1;
    expect(() => decryptBytes(enc)).toThrow();
  });

  it("Kopf mit Kennung; alte Dateien ohne Kopf bleiben lesbar", () => {
    const enc = encryptBytes(Buffer.from("Beleg"));
    expect(enc.subarray(0, 4).toString()).toBe("OZK2");
    expect(dateiKennung(enc)).toBe(schluesselKennung());
    const alt = altBytes(Buffer.from("alter Lebenslauf"), A);
    expect(dateiKennung(alt)).toBeNull();
    expect(decryptBytes(alt).toString()).toBe("alter Lebenslauf");
    expect(decryptBytes(new Uint8Array(alt)).toString()).toBe("alter Lebenslauf");
  });

  it("Schlüsselwechsel für Dateien", () => {
    const enc = encryptBytes(Buffer.from("Rechnung"));
    const alt = altBytes(Buffer.from("alt"), A);
    process.env.DATA_ENCRYPTION_KEY = neuerSchluessel();
    process.env.DATA_ENCRYPTION_KEYS_ALT = A;
    const neu = bytesUmschluesseln(enc)!;
    const neuAlt = bytesUmschluesseln(alt)!;
    expect(dateiKennung(neu)).toBe(schluesselKennung());
    expect(bytesUmschluesseln(neu)).toBeNull();
    delete process.env.DATA_ENCRYPTION_KEYS_ALT;
    expect(decryptBytes(neu).toString()).toBe("Rechnung");
    expect(decryptBytes(neuAlt).toString()).toBe("alt");
    expect(() => decryptBytes(enc)).toThrow(/Schlüssel .* fehlt/);
  });
});
