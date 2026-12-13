// Schreibt den aktuellen Kopf der Protokoll-Hash-Kette als datierte Datei (externer Anker, Abschnitt 14).
// Läuft nachts in deploy/backup.sh:
//   node node_modules/tsx/dist/cli.mjs scripts/ketten-anker.ts /backups/Kettenanker
// Die Dateien gehen mit dem Backup auf die Storage Box (dort zusätzlich durch Snapshots geschützt).
// Wird die Kette später neu berechnet oder ein alter Eintrag verändert, passt sie nicht mehr zu diesen
// Ankern: die Sicherheitslage im CRM und der Wiederherstellungstest vergleichen das automatisch.
// Inhalt: nur Nummer, Hash und Zeitpunkt, keine personenbezogenen Daten.
// Danach wird die ganze Kette geprüft und das Ergebnis gemerkt (Sicherheitslage, Prüfung „Echtheit“).
import { mkdir, readdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "../src/lib/db";
import { protokollKopf, protokollPruefenUndMerken } from "../src/lib/protokoll";

const AUFBEWAHRUNG_TAGE = 800; // länger als die 24 Monate des Protokolls

async function main() {
  const ziel = process.argv[2];
  if (!ziel) throw new Error("Zielordner fehlt, z. B. /backups/Kettenanker");
  await mkdir(ziel, { recursive: true });
  const kopf = await protokollKopf();
  const tag = new Date().toISOString().slice(0, 10);
  const datei = path.join(ziel, `anker_${tag}.json`);
  await writeFile(`${datei}.teil`, JSON.stringify({ erstellt: new Date().toISOString(), seq: kopf?.seq ?? 0, hash: kopf?.hash ?? null, zeitpunkt: kopf?.zeitpunkt ?? null }), { mode: 0o640 });
  await rename(`${datei}.teil`, datei);
  const grenze = Date.now() - AUFBEWAHRUNG_TAGE * 86_400_000;
  for (const name of await readdir(ziel)) {
    const m = /^anker_(\d{4}-\d{2}-\d{2})\.json$/.exec(name);
    if (m && Date.parse(`${m[1]}T00:00:00Z`) < grenze) await unlink(path.join(ziel, name));
  }
  console.log(`Ketten-Anker ${tag}: Protokoll bis Nr. ${kopf?.seq ?? 0}`);
  // Nächtliche Echtheitsprüfung der ganzen Kette; das Ergebnis zeigt die Sicherheitslage im CRM.
  const p = await protokollPruefenUndMerken("nacht");
  if (p.ok) console.log(`Protokoll-Kette geprüft: in Ordnung (${p.geprueft} Einträge)`);
  else {
    console.error(`Protokoll-Kette BESCHÄDIGT: ${p.fehler.length} Fehler, erster bei Nr. ${p.fehler[0]?.seq}`);
    process.exitCode = 2;
  }
}
main().catch((e) => { console.error("Ketten-Anker fehlgeschlagen:", e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => db.$disconnect());
