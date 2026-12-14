// Threema Gateway, Ende-zu-Ende-Modus: Verschlüsselung, Signaturprüfung, Hashes.
// Ohne "server-only" und ohne Datenbank, damit es sich testen lässt.
// Schnittstelle: https://gateway.threema.ch/de/developer/api und /e2e
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import nacl from "tweetnacl";

/** Threema-IDs: 8 Zeichen, Großbuchstaben/Ziffern, Gateway-IDs beginnen mit "*". */
export const THREEMA_ID = /^[A-Z0-9*][A-Z0-9]{7}$/;
export const MAX_TEXT = 3500; // Box höchstens 7812 Byte – mit Reserve für Umlaute und Auffüllung

const hex = (s: string) => Buffer.from(s, "hex");
const istHex = (s: string, bytes?: number) => /^[0-9a-f]*$/i.test(s) && s.length % 2 === 0 && (bytes === undefined || s.length === bytes * 2);

export type Rueckruf = { from: string; to: string; messageId: string; date: string; nonce: string; box: string; mac: string; nickname?: string };

/** Prüft die Signatur des Rückrufs: HMAC-SHA256(from‖to‖messageId‖date‖nonce‖box) mit dem API-Geheimnis. */
export function macOk(r: Rueckruf, geheimnis: string): boolean {
  if (!geheimnis || !istHex(r.mac, 32)) return false;
  const soll = createHmac("sha256", geheimnis).update(r.from + r.to + r.messageId + r.date + r.nonce + r.box).digest();
  const ist = hex(r.mac);
  return soll.length === ist.length && timingSafeEqual(soll, ist);
}

/** Formale Prüfung der Felder, bevor irgendetwas entschlüsselt wird. */
export function rueckrufGueltig(r: Partial<Rueckruf>): r is Rueckruf {
  return !!r.from && THREEMA_ID.test(r.from) && !!r.to && THREEMA_ID.test(r.to) && !!r.messageId && istHex(r.messageId, 8)
    && !!r.date && /^\d{1,12}$/.test(r.date) && !!r.nonce && istHex(r.nonce, 24) && !!r.box && istHex(r.box) && r.box.length <= 7812 * 2 && !!r.mac;
}

export type Inhalt = { typ: "text"; text: string } | { typ: "quittung" } | { typ: "andere"; code: number };

/** Entschlüsselt eine Box. Ergebnis null = Schlüssel passt nicht oder Inhalt beschädigt. */
export function entschluesseln(boxHex: string, nonceHex: string, absenderPublicHex: string, eigenerPrivatHex: string): Inhalt | null {
  const klar = nacl.box.open(hex(boxHex), hex(nonceHex), hex(absenderPublicHex), hex(eigenerPrivatHex));
  if (!klar || klar.length < 2) return null;
  const pad = klar[klar.length - 1];
  if (pad < 1 || pad >= klar.length) return null;
  const daten = klar.subarray(0, klar.length - pad);
  const typ = daten[0];
  if (typ === 0x01) return { typ: "text", text: Buffer.from(daten.subarray(1)).toString("utf8") };
  if (typ === 0x80) return { typ: "quittung" };
  return { typ: "andere", code: typ };
}

/** Verschlüsselt eine Textnachricht (Typ 0x01, PKCS#7-Auffüllung 1–255 Byte, mindestens 32 Byte gesamt). */
export function textVerschluesseln(text: string, empfaengerPublicHex: string, eigenerPrivatHex: string): { nonce: string; box: string } {
  const inhalt = Buffer.concat([Buffer.from([0x01]), Buffer.from(text.slice(0, MAX_TEXT), "utf8")]);
  let pad = 1 + (randomBytes(1)[0] % 255);
  if (inhalt.length + pad < 32) pad = 32 - inhalt.length;
  const klar = Buffer.concat([inhalt, Buffer.alloc(pad, pad)]);
  const nonce = randomBytes(24);
  const box = nacl.box(klar, nonce, hex(empfaengerPublicHex), hex(eigenerPrivatHex));
  return { nonce: nonce.toString("hex"), box: Buffer.from(box).toString("hex") };
}

/** Öffentlichen Schlüssel aus dem privaten berechnen (zur Kontrolle auf der Integrationen-Seite). */
export function oeffentlicherSchluessel(privatHex: string): string {
  return Buffer.from(nacl.box.keyPair.fromSecretKey(hex(privatHex)).publicKey).toString("hex");
}

/** Privaten Schlüssel aus der .env lesen: 64 Hex-Zeichen, optional mit Präfix "private:" (wie im Threema-SDK). */
export function privatSchluessel(roh: string | undefined): string | null {
  const s = (roh ?? "").trim().replace(/^private:/i, "");
  return istHex(s, 32) ? s.toLowerCase() : null;
}
