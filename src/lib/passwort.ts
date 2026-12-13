import { hash, verify } from "@node-rs/argon2";
import { createHash } from "node:crypto";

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

export const PASSWORT_MIN = 12;
export const PASSWORT_MAX = 128; // lange Passphrasen erlaubt (ASVS: mind. 64), Obergrenze gegen Überlast beim Hashen

// Wörter, die jeder über die Firma weiß (ASVS 6.2.11): Ein Passwort nur aus diesen Wörtern plus Zahlen
// und Sonderzeichen ist leicht zu erraten, z. B. "OzKaelte2027!!".
const FIRMENWOERTER = [
  "oz", "kaelte", "kälte", "kalte", "klima", "klimatechnik", "kaeltetechnik", "kältetechnik", "technik", "crm",
  "castrop", "rauxel", "waltrop", "ruhrgebiet", "pott", "passwort", "password", "kennwort", "geheim", "admin",
  "qwertz", "qwerty", "asdf", "hallo", "willkommen", "sommer", "winter",
];

/** Schnelle Regeln ohne Netz. kontext: E-Mail und Name der Person (werden ebenfalls nicht als Passwort akzeptiert). */
export function passwortRegelnFehler(pw: string, kontext: (string | null | undefined)[] = []): string | null {
  if (pw.length < PASSWORT_MIN) return `Das Passwort muss mindestens ${PASSWORT_MIN} Zeichen lang sein.`;
  if (pw.length > PASSWORT_MAX) return `Das Passwort darf höchstens ${PASSWORT_MAX} Zeichen lang sein.`;
  const woerter = [...FIRMENWOERTER];
  for (const k of kontext) for (const teil of (k ?? "").toLowerCase().split(/[^a-zäöüß]+/)) if (teil.length >= 3) woerter.push(teil);
  let rest = pw.toLowerCase();
  for (const w of woerter.sort((a, b) => b.length - a.length)) rest = rest.split(w).join("");
  rest = rest.replace(/[^a-zäöüß]/g, "");
  if (rest.length < 6 || new Set(rest).size < 4)
    return "Dieses Passwort ist zu leicht zu erraten (Firmenname, Ort, Ihr Name oder einfache Folgen). Tipp: drei, vier zufällige Wörter.";
  return null;
}

/**
 * Prüfung gegen bekannte, geleakte Passwörter ("Have I Been Pwned", k-Anonymität):
 * Gesendet werden nur die ersten 5 Zeichen des SHA-1-Werts, nie das Passwort. Die Antwort enthält
 * Hunderte passende Endungen (mit Auffüllung), der Abgleich passiert hier.
 * Ergebnis: true = geleakt, false = nicht gefunden, null = Dienst nicht erreichbar.
 */
export async function passwortGeleakt(pw: string, abruf: typeof fetch = fetch): Promise<boolean | null> {
  if (process.env.PASSWORT_LEAK_PRUEFUNG === "aus") return null;
  const sha1 = createHash("sha1").update(pw, "utf8").digest("hex").toUpperCase();
  const [kopf, rest] = [sha1.slice(0, 5), sha1.slice(5)];
  try {
    const res = await abruf(`https://api.pwnedpasswords.com/range/${kopf}`, {
      headers: { "Add-Padding": "true", "User-Agent": "oz-crm-passwortpruefung" },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
      redirect: "error", // keiner Weiterleitung folgen (ASVS 15.3.2)
    });
    if (!res.ok) return null;
    for (const zeile of (await res.text()).split("\n")) {
      const [endung, anzahl] = zeile.trim().split(":");
      if (endung === rest && Number(anzahl) > 0) return true;
    }
    return false;
  } catch {
    return null;
  }
}

/** Alle Prüfungen für ein neues Passwort. leakUngeprueft = Dienst war nicht erreichbar (wird protokolliert). */
export async function neuesPasswortPruefen(pw: string, kontext: (string | null | undefined)[] = []) {
  const fehler = passwortRegelnFehler(pw, kontext);
  if (fehler) return { fehler, leakUngeprueft: false };
  const geleakt = await passwortGeleakt(pw);
  if (geleakt)
    return { fehler: "Dieses Passwort taucht in bekannten Datenlecks auf und ist deshalb unsicher. Bitte ein anderes wählen.", leakUngeprueft: false };
  return { fehler: null, leakUngeprueft: geleakt === null };
}
