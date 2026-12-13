// Verschlüsselte Ablage für hochgeladene Dateien (Belege, E-Mail-Anhänge, Auftragsakte).
// Ohne "server-only", damit auch Skripte (Ordner-Export, Umschlüsseln) die Dateien lesen können.
//
// Auf der Festplatte liegt jede Datei mit AES-256-GCM verschlüsselt (Kopf "OZK2" + Schlüsselkennung,
// siehe crypto.ts). Wer nur die Festplatte oder den Daten-Ordner in die Hände bekommt, kann die
// Dateien ohne DATA_ENCRYPTION_KEY nicht lesen. Ältere, noch unverschlüsselte Dateien bleiben lesbar,
// bis scripts/dateien-verschluesseln.ts sie umgestellt hat.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { decryptBytes, encryptBytes, hatDateiKopf } from "./crypto";

export const dateiVerschluesseln = (inhalt: Buffer): Buffer => encryptBytes(inhalt);

/** Verschlüsselte Datei entschlüsseln; alte Klartext-Datei unverändert zurückgeben. Manipulation → Fehler. */
export function dateiEntschluesseln(roh: Buffer): Buffer {
  return hatDateiKopf(roh) ? decryptBytes(roh) : roh;
}

/** Löst einen relativen Pfad im Ablage-Ordner auf; null, wenn er aus dem Ordner herausführen würde. */
export function ablagePfad(basis: string, rel: string): string | null {
  const ziel = path.resolve(basis, rel);
  return ziel.startsWith(path.resolve(basis) + path.sep) ? ziel : null;
}

/** Liest eine Datei aus der Ablage und entschlüsselt sie. null, wenn sie fehlt oder der Pfad unzulässig ist. */
export async function ablageLesen(basis: string, rel: string): Promise<Buffer | null> {
  const ziel = ablagePfad(basis, rel);
  if (!ziel) return null;
  let roh: Buffer;
  try { roh = await readFile(ziel); } catch { return null; }
  return dateiEntschluesseln(roh);
}
