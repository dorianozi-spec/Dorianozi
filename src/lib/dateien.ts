import "server-only";
// Ablage für hochgeladene Dateien (Eingangsrechnungen, E-Mail-Anhänge).
// Auf dem Server liegt der Ordner unter /opt/oz-crm/daten und wird nachts mitgesichert.
// Dateien werden verschlüsselt abgelegt (datei-schutz.ts) und beim Lesen entschlüsselt.
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { ablageLesen, dateiVerschluesseln } from "./datei-schutz";

export const DATEN_DIR = process.env.DATEN_DIR || path.join(process.cwd(), "daten");
export const ERLAUBT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const MAX_GROESSE = 15 * 1024 * 1024;

const sauber = (s: string) => s.normalize("NFKD").replace(/[^\w.\- äöüÄÖÜß]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "datei";

/** Speichert eine Datei und gibt den relativen Pfad zurück (z. B. "belege/2026-12/ab12-Rechnung.pdf"). */
export async function dateiSpeichern(inhalt: Buffer, ordner: string, name: string): Promise<string> {
  const rel = path.posix.join(ordner, `${randomBytes(4).toString("hex")}-${sauber(name)}`);
  const ziel = path.join(DATEN_DIR, rel);
  await mkdir(path.dirname(ziel), { recursive: true });
  // Erst unter Hilfsnamen schreiben, dann umbenennen: nie eine halbe Datei unter dem echten Namen.
  const teil = `${ziel}.${randomBytes(4).toString("hex")}.teil`;
  await writeFile(teil, dateiVerschluesseln(inhalt), { flag: "wx", mode: 0o640 });
  await rename(teil, ziel);
  return rel;
}

/** Liest und entschlüsselt eine Datei; null, wenn sie fehlt oder der Pfad aus dem Ordner herausführt. */
export async function dateiLesen(rel: string): Promise<Buffer | null> {
  try {
    return await ablageLesen(DATEN_DIR, rel);
  } catch (e) {
    // Prüfwert stimmt nicht (Datei verändert) oder Schlüssel fehlt: nicht ausliefern, nur den Pfad melden.
    console.error(`Datei ${rel} nicht entschlüsselbar: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}

export const mimeVon = (rel: string) => ({ pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", webp: "image/webp" })[rel.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
