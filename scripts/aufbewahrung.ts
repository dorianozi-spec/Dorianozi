// Nächtliche Lösch-Automatik (vor dem Backup, siehe deploy/backup.sh):
//   node node_modules/tsx/dist/cli.mjs scripts/aufbewahrung.ts
// Löscht nur, wenn der Chef sie im CRM (Sicherheit › Datenschutz › Löschfristen) auf "automatisch" gestellt hat.
// Sonst wird nur gezählt, was fällig wäre (Vorschau im CRM).
import { db } from "../src/lib/db";
import { aufbewahrungLauf } from "../src/lib/datenschutz/aufbewahrung";
import { REGEL } from "../src/lib/datenschutz/fristen";

async function main() {
  const r = await aufbewahrungLauf({ ausfuehren: true });
  console.log(`Lösch-Automatik (${r.modus}${r.ausgefuehrt ? "" : ", nur Vorschau"}): ${r.summe} gelöscht`);
  for (const [id, e] of Object.entries(r.regeln)) {
    if (e && (e.anzahl || e.fehler)) console.log(`  ${REGEL[id as keyof typeof REGEL].titel}: ${e.anzahl} fällig${r.ausgefuehrt ? `, ${e.geloescht} gelöscht` : ""}${e.fehler ? ` FEHLER: ${e.fehler}` : ""}`);
  }
}
main().catch((e) => { console.error("Lösch-Automatik fehlgeschlagen:", e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => db.$disconnect());
