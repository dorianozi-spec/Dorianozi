// Dateien im Ordner daten/ löschen und auflisten (für Lösch-Automatik und Art. 17).
// Bewusst ohne "server-only", damit auch die nächtlichen Skripte (scripts/*.ts) es nutzen können.
import { createHash } from "node:crypto";
import { readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";

export const datenDir = () => process.env.DATEN_DIR || path.join(process.cwd(), "daten");

/** Sicherer absoluter Pfad innerhalb von daten/ oder null (kein Ausbruch mit "../"). */
export function sichererPfad(rel: string | null | undefined): string | null {
  if (!rel || typeof rel !== "string") return null;
  const basis = path.resolve(datenDir());
  const ziel = path.resolve(basis, rel);
  return ziel.startsWith(basis + path.sep) ? ziel : null;
}

/** Löscht eine Datei aus daten/. Gibt true zurück, wenn sie existierte. */
export async function dateiEntfernen(rel: string | null | undefined): Promise<boolean> {
  const ziel = sichererPfad(rel);
  if (!ziel) return false;
  try { await unlink(ziel); return true; } catch { return false; }
}

/** Kennung einer Datei für das Lösch-Journal: Hash des Pfads statt Dateiname (der Name kann einen Kundennamen enthalten). */
export const dateiKennung = (rel: string) => "sha256:" + createHash("sha256").update(rel.split(path.sep).join("/")).digest("hex");

/** Alle Dateien in daten/ (relativ, mit Änderungszeit). */
export async function alleDateien(): Promise<{ rel: string; geaendert: Date }[]> {
  const basis = path.resolve(datenDir());
  const out: { rel: string; geaendert: Date }[] = [];
  async function gehe(ordner: string, tiefe: number) {
    if (tiefe > 6) return;
    let eintraege: import("node:fs").Dirent[];
    try { eintraege = await readdir(ordner, { withFileTypes: true }); } catch { return; }
    for (const e of eintraege) {
      const voll = path.join(ordner, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) await gehe(voll, tiefe + 1);
      else if (e.isFile()) {
        const s = await stat(voll);
        out.push({ rel: path.relative(basis, voll).split(path.sep).join("/"), geaendert: s.mtime });
      }
    }
  }
  await gehe(basis, 0);
  return out;
}
