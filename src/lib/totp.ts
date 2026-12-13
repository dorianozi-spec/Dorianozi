// Zwei-Faktor-Codes (TOTP nach RFC 6238), kompatibel mit Google/Microsoft Authenticator.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str: string): Buffer {
  const clean = str.replace(/=+$/, "").toUpperCase().replace(/\s/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error("Ungültiges Base32-Zeichen");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateSecret(): string {
  return base32Encode(randomBytes(20));
}

export function totpCode(secret: string, time = Date.now(), step = 30): string {
  const counter = Math.floor(time / 1000 / step);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

/**
 * Prüft einen Code und erlaubt ±1 Zeitfenster (Uhr-Abweichung).
 * Gibt den Zeitschritt des passenden Codes zurück (oder null). Mit dem Schritt verhindert die Anmeldung,
 * dass derselbe Code ein zweites Mal benutzt wird (z. B. abgefangen oder über die Schulter gesehen).
 */
export function totpSchritt(secret: string, code: string, time = Date.now()): number | null {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  let treffer: number | null = null;
  for (const drift of [-1, 0, 1]) {
    const t = time + drift * 30_000;
    const expected = totpCode(secret, t);
    // alle drei Fenster immer vergleichen (gleiche Laufzeit), den Treffer merken
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) treffer = Math.floor(t / 1000 / 30);
  }
  return treffer;
}

/** Prüft einen Code und erlaubt ±1 Zeitfenster (Uhr-Abweichung). */
export function verifyTotp(secret: string, code: string, time = Date.now()): boolean {
  return totpSchritt(secret, code, time) !== null;
}

export function otpauthUrl(secret: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
