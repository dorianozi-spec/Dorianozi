import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import nacl from "tweetnacl";
import { entschluesseln, macOk, oeffentlicherSchluessel, privatSchluessel, rueckrufGueltig, textVerschluesseln, type Rueckruf } from "../src/lib/threema-krypto";

const h = (b: Uint8Array) => Buffer.from(b).toString("hex");
const crm = nacl.box.keyPair(), kunde = nacl.box.keyPair();

describe("Threema Ende-zu-Ende", () => {
  it("verschlüsselt und entschlüsselt Text (Umlaute, Auffüllung)", () => {
    const { nonce, box } = textVerschluesseln("Kühlzelle +9 °C – bitte heute kommen", h(kunde.publicKey), h(crm.secretKey));
    expect(nonce).toHaveLength(48);
    expect(entschluesseln(box, nonce, h(crm.publicKey), h(kunde.secretKey))).toEqual({ typ: "text", text: "Kühlzelle +9 °C – bitte heute kommen" });
  });
  it("kurze Nachrichten werden auf mindestens 32 Byte aufgefüllt", () => {
    for (let i = 0; i < 50; i++) {
      const { nonce, box } = textVerschluesseln("ok", h(kunde.publicKey), h(crm.secretKey));
      const klar = nacl.box.open(Buffer.from(box, "hex"), Buffer.from(nonce, "hex"), crm.publicKey, kunde.secretKey)!;
      expect(klar.length).toBeGreaterThanOrEqual(32);
      expect(klar[klar.length - 1]).toBe(klar.length - 3);
    }
  });
  it("falscher Schlüssel ergibt null statt Absturz", () => {
    const { nonce, box } = textVerschluesseln("geheim", h(kunde.publicKey), h(crm.secretKey));
    expect(entschluesseln(box, nonce, h(nacl.box.keyPair().publicKey), h(kunde.secretKey))).toBeNull();
  });
  it("erkennt Zustellbestätigungen", () => {
    const nonce = nacl.randomBytes(24);
    const klar = Buffer.concat([Buffer.from([0x80, 0x01]), Buffer.alloc(8, 1), Buffer.alloc(30, 30)]);
    const box = nacl.box(klar, nonce, crm.publicKey, kunde.secretKey);
    expect(entschluesseln(h(box), h(nonce), h(kunde.publicKey), h(crm.secretKey))).toEqual({ typ: "quittung" });
  });
  it("öffentlicher Schlüssel aus privatem, Präfix private: wird akzeptiert", () => {
    expect(oeffentlicherSchluessel(h(crm.secretKey))).toBe(h(crm.publicKey));
    expect(privatSchluessel(`private:${h(crm.secretKey)}`)).toBe(h(crm.secretKey));
    expect(privatSchluessel("zu-kurz")).toBeNull();
  });
});

describe("Threema-Rückruf prüfen", () => {
  const geheim = "testgeheimnis";
  const basis = { from: "ECHOECHO", to: "*OZKAELT", messageId: "0123456789abcdef", date: "1765740000", nonce: "ab".repeat(24), box: "cd".repeat(40) };
  const mit = (r: typeof basis, k = geheim): Rueckruf => ({ ...r, mac: createHmac("sha256", k).update(r.from + r.to + r.messageId + r.date + r.nonce + r.box).digest("hex") });
  it("akzeptiert eine korrekte Signatur", () => {
    const r = mit(basis);
    expect(rueckrufGueltig(r)).toBe(true);
    expect(macOk(r, geheim)).toBe(true);
  });
  it("lehnt falsches Geheimnis und veränderte Inhalte ab", () => {
    expect(macOk(mit(basis, "anderes"), geheim)).toBe(false);
    expect(macOk({ ...mit(basis), box: "ce".repeat(40) }, geheim)).toBe(false);
    expect(macOk(mit(basis), "")).toBe(false);
  });
  it("lehnt kaputte Felder ab", () => {
    expect(rueckrufGueltig({ ...mit(basis), from: "kurz" })).toBe(false);
    expect(rueckrufGueltig({ ...mit(basis), nonce: "zz" })).toBe(false);
    expect(rueckrufGueltig({ ...mit(basis), box: "ab".repeat(8000) })).toBe(false);
  });
});
