// Nach einer Wiederherstellung aus dem Backup: bereits gelöschte Daten erneut löschen.
//   node node_modules/tsx/dist/cli.mjs scripts/loeschjournal-anwenden.ts /backups/Loeschjournal/loeschjournal.json --probe
//   node node_modules/tsx/dist/cli.mjs scripts/loeschjournal-anwenden.ts /backups/Loeschjournal/loeschjournal.json
// --probe zeigt nur an, was passieren würde. Danach läuft die Lösch-Automatik (fristbasierte Löschungen
// sind reproduzierbar) im eingestellten Modus.
import { readFile } from "node:fs/promises";
import { db } from "../src/lib/db";
import { journalAnwenden, type JournalDatei } from "../src/lib/datenschutz/journal";
import { aufbewahrungLauf } from "../src/lib/datenschutz/aufbewahrung";
import { protokoll, protokollPruefen } from "../src/lib/protokoll";

async function main() {
  const pfad = process.argv[2];
  const probe = process.argv.includes("--probe");
  if (!pfad) throw new Error("Pfad zur loeschjournal.json fehlt");
  const datei = JSON.parse(await readFile(pfad, "utf8")) as JournalDatei;
  if (datei.version !== 1 || !Array.isArray(datei.eintraege)) throw new Error("Unbekanntes Dateiformat");
  const r = await journalAnwenden(datei, probe);
  console.log(`${probe ? "PROBE – nichts geändert. " : ""}Lösch-Journal vom ${datei.erstellt}: ${r.geprueft} Einträge, ${r.angewendet} ${probe ? "würden erneut gelöscht" : "erneut gelöscht"}, ${r.schonWeg} waren schon weg, ${r.unbekannt} unbekannt.`);
  const kette = await protokollPruefen();
  const kopf = datei.protokollKopf;
  console.log(`Protokoll-Kette: ${kette.ok ? "in Ordnung" : "BESCHÄDIGT"} (${kette.geprueft} Einträge, bis Nr. ${kette.letzteSeq ?? 0}). Stand laut Export: Nr. ${kopf?.seq ?? 0}.`);
  if (kopf && (kette.letzteSeq ?? 0) < kopf.seq) console.log("Hinweis: Das Backup ist älter als der Export – Protokoll-Einträge nach dem Backup fehlen (erwartbar bei einer Wiederherstellung).");
  if (!probe) {
    const lauf = await aufbewahrungLauf({ ausfuehren: true });
    console.log(`Lösch-Automatik danach (${lauf.modus}): ${lauf.summe} gelöscht.`);
    await protokoll(null, "Lösch-Journal nach Wiederherstellung angewendet", "Datenschutz", "loeschjournal", `${r.angewendet} erneut gelöscht`, { kategorie: "datenschutz" });
  }
}
main().catch((e) => { console.error("Fehlgeschlagen:", e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => db.$disconnect());
