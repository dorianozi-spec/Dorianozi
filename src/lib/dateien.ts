import "server-only";
// Ablage für hochgeladene Dateien (Eingangsrechnungen, E-Mail-Anhänge).
// Auf dem Server liegt der Ordner unter /opt/oz-crm/daten und wird nachts mitgesichert.
// Dateien werden verschlüsselt abgelegt (datei-schutz.ts) und beim Lesen entschlüsselt.
import { mkdir, rename, statfs, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { ablageLesen, dateiVerschluesseln } from "./datei-schutz";

export const DATEN_DIR = process.env.DATEN_DIR || path.join(process.cwd(), "daten");
export const ERLAUBT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const MAX_GROESSE = 15 * 1024 * 1024;

const sauber = (s: string) => s.normalize("NFKD").replace(/[^\w.\- äöüÄÖÜß]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "datei";

/** Mindestens so viel Platz muss nach dem Speichern frei bleiben, damit die Datenbank nicht wegen voller Platte stehen bleibt. */
const MIN_FREI = (Number(process.env.MIN_FREIER_SPEICHER_MB) || 2048) * 1024 * 1024;

export class SpeicherVoll extends Error {
  constructor() {
    super("Der Speicher auf dem Server ist fast voll. Datei wurde nicht gespeichert – bitte den Chef informieren.");
  }
}

async function platzPruefen(bytes: number) {
  let frei: number;
  try {
    await mkdir(DATEN_DIR, { recursive: true });
    const s = await statfs(DATEN_DIR);
    frei = s.bavail * s.bsize;
  } catch {
    return; // Dateisystem meldet nichts: nicht blockieren
  }
  if (frei - bytes < MIN_FREI) {
    console.error(`Ablage: nur noch ${Math.round(frei / 1048576)} MB frei, Upload abgelehnt.`);
    throw new SpeicherVoll();
  }
}

/** Speichert eine Datei und gibt den relativen Pfad zurück (z. B. "belege/2026-12/ab12-Rechnung.pdf"). */
export async function dateiSpeichern(inhalt: Buffer, ordner: string, name: string): Promise<string> {
  await platzPruefen(inhalt.length);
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
