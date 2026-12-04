// Legt den ersten Chef-Zugang an:  npm run admin:anlegen
import { createInterface } from "node:readline";
import { PrismaClient } from "@prisma/client";
import { passwortHash, passwortRegelnFehler } from "../src/lib/passwort";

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
  const fehler = passwortRegelnFehler(pw);
  if (!name || !email || fehler) throw new Error(fehler ?? "Name und E-Mail sind Pflicht.");
  const db = new PrismaClient();
  await db.benutzer.upsert({
    where: { email },
    create: { name, email, rolle: "ADMIN", passwortHash: await passwortHash(pw) },
    // Vorhandener Zugang: Passwort neu, 2FA wird zurückgesetzt (Notfall, z. B. Handy verloren)
    update: { name, rolle: "ADMIN", passwortHash: await passwortHash(pw), aktiv: true, fehlversuche: 0, gesperrtBis: null, totpAktiv: false, totpSecret: null },
  });
  await db.$disconnect();
  console.log(`✓ Admin ${email} ist angelegt. Beim ersten Login wird der Zwei-Faktor-Schutz eingerichtet.`);
}

main().catch((e) => {
  console.error("Fehler:", e.message);
  process.exit(1);
});
