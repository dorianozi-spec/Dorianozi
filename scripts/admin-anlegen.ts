// Legt den ersten Chef-Zugang an:  npm run admin:anlegen
import { createInterface } from "node:readline";
import { PrismaClient } from "@prisma/client";
import { passwortHash, neuesPasswortPruefen } from "../src/lib/passwort";
import { protokoll } from "../src/lib/protokoll";
import { db as appDb } from "../src/lib/db";

async function main() {
  const rl = createInterface({ input: process.stdin });
  const zeilen = rl[Symbol.asyncIterator]();
  const frage = async (t: string) => {
    process.stdout.write(t);
    const r = await zeilen.next();
    return r.done ? "" : String(r.value);
  };
  const name = (await frage("Name: ")).trim();
  const email = (await frage("E-Mail: ")).trim().toLowerCase();
  const pw = await frage("Passwort (mind. 12 Zeichen): ");
  rl.close();
  if (!name || !email) throw new Error("Name und E-Mail sind Pflicht.");
  const { fehler, leakUngeprueft } = await neuesPasswortPruefen(pw, [email, name]);
  if (fehler) throw new Error(fehler);
  if (leakUngeprueft) console.log("Hinweis: Prüfung auf geleakte Passwörter war nicht erreichbar.");
  const db = new PrismaClient();
  const b = await db.benutzer.upsert({
    where: { email },
    create: { name, email, rolle: "ADMIN", passwortHash: await passwortHash(pw) },
    // Vorhandener Zugang: Passwort neu, 2FA wird zurückgesetzt (Notfall, z. B. Handy verloren)
    update: { name, rolle: "ADMIN", passwortHash: await passwortHash(pw), aktiv: true, fehlversuche: 0, gesperrtBis: null, totpAktiv: false, totpSecret: null, totpLetzterSchritt: null },
  });
  // Notfall-Zugang: alle bisherigen Sitzungen, Passkeys und Notfall-Codes dieses Kontos beenden
  // (das Handy mit Passkey/Codes ist vermutlich weg), und im Änderungsprotokoll festhalten.
  await db.sitzung.deleteMany({ where: { benutzerId: b.id } });
  const pk = await db.passkey.deleteMany({ where: { benutzerId: b.id } });
  await db.notfallCode.deleteMany({ where: { benutzerId: b.id } });
  await protokoll(null, "Notfallzugang über Server-Skript", "Benutzer", b.id, `Chef-Zugang neu gesetzt, 2FA zurückgesetzt${pk.count ? `, ${pk.count} Passkey(s) entfernt` : ""}`, { kategorie: "sicherheit" });
  await db.$disconnect();
  await appDb.$disconnect();
  console.log(`✓ Admin ${email} ist angelegt. Beim ersten Login wird der Zwei-Faktor-Schutz eingerichtet.`);
}

main().catch((e) => {
  console.error("Fehler:", e.message);
  process.exit(1);
});
