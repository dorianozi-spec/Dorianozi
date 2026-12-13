// Exportiert das Lösch-Journal (nur Verweise, keine Inhalte) und den aktuellen Kopf der Protokoll-Hash-Kette.
// Läuft nachts in deploy/backup.sh:
//   node node_modules/tsx/dist/cli.mjs scripts/loeschjournal-export.ts /backups/Loeschjournal
// Ergebnis: <Ziel>/loeschjournal.json (wird über eine .teil-Datei geschrieben und dann umbenannt).
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "../src/lib/db";
import { journalAlsDatei } from "../src/lib/datenschutz/journal";
import { protokollKopf } from "../src/lib/protokoll";

async function main() {
  const ziel = process.argv[2];
  if (!ziel) throw new Error("Zielordner fehlt, z. B. /backups/Loeschjournal");
  await mkdir(ziel, { recursive: true });
  const datei = await journalAlsDatei(await protokollKopf());
  const pfad = path.join(ziel, "loeschjournal.json");
  await writeFile(pfad + ".teil", JSON.stringify(datei, null, 1), { mode: 0o640 });
  await rename(pfad + ".teil", pfad);
  console.log(`Lösch-Journal exportiert: ${datei.eintraege.length} Einträge, Protokoll-Kette bis Nr. ${datei.protokollKopf?.seq ?? 0}`);
}
main().catch((e) => { console.error("Lösch-Journal-Export fehlgeschlagen:", e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => db.$disconnect());
