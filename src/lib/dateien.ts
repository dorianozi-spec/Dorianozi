import "server-only";
// Ablage für hochgeladene Dateien (Eingangsrechnungen, E-Mail-Anhänge).
// Auf dem Server liegt der Ordner unter /opt/oz-crm/daten und wird nachts mitgesichert.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";

export const DATEN_DIR = process.env.DATEN_DIR || path.join(process.cwd(), "daten");
export const ERLAUBT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const MAX_GROESSE = 15 * 1024 * 1024;

const sauber = (s: string) => s.normalize("NFKD").replace(/[^\w.\- äöüÄÖÜß]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "datei";

/** Speichert eine Datei und gibt den relativen Pfad zurück (z. B. "belege/2026-12/ab12-Rechnung.pdf"). */
export async function dateiSpeichern(inhalt: Buffer, ordner: string, name: string): Promise<string> {
  const rel = path.posix.join(ordner, `${randomBytes(4).toString("hex")}-${sauber(name)}`);
  const ziel = path.join(DATEN_DIR, rel);
  await mkdir(path.dirname(ziel), { recursive: true });
  await writeFile(ziel, inhalt);
  return rel;
}

export async function dateiLesen(rel: string): Promise<Buffer | null> {
  const ziel = path.resolve(DATEN_DIR, rel);
  if (!ziel.startsWith(path.resolve(DATEN_DIR) + path.sep)) return null; // kein Ausbruch aus dem Ordner
  try { return await readFile(ziel); } catch { return null; }
}

export const mimeVon = (rel: string) => ({ pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", webp: "image/webp" })[rel.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
