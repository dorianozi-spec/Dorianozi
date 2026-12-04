import { hash, verify } from "@node-rs/argon2";

// Argon2id mit den von OWASP empfohlenen Mindestwerten
export async function passwortHash(pw: string) {
  return hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function passwortPruefen(hashWert: string, pw: string) {
  try {
    return await verify(hashWert, pw);
  } catch {
    return false;
  }
}

export function passwortRegelnFehler(pw: string): string | null {
  if (pw.length < 12) return "Das Passwort muss mindestens 12 Zeichen lang sein.";
  return null;
}
