// Kritische Admin-Aktionen gegen eine laufende Testinstanz, mit synthetischen Konten (ASVS 6.4.6, 7.4.5, 7.5.1, 7.5.3):
// Konto anlegen, Konto freigeben und Zwei-Faktor zurücksetzen nur mit dem aktuellen Zwei-Faktor-Code des Admins,
// jeder Code nur einmal, nach 5 falschen Codes Pause. Startpasswort erzeugt das CRM (ein mitgeschicktes Passwort
// wird ignoriert). Sperren und "Überall abmelden" wirken sofort.
//
//   ZUGRIFFSTEST_ERLAUBT=ja node node_modules/tsx/dist/cli.mjs tests/zugriff/admintest.mts
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { encrypt } from "../../src/lib/crypto";
import { generateSecret, totpCode } from "../../src/lib/totp";
import { passwortPruefen } from "../../src/lib/passwort";

const BASIS = process.env.BASIS_URL ?? "http://localhost:3000";
const host = new URL(BASIS).hostname;
if (process.env.ZUGRIFFSTEST_ERLAUBT !== "ja" || !["localhost", "127.0.0.1", "::1"].includes(host)) {
  console.error("Abbruch: nur mit ZUGRIFFSTEST_ERLAUBT=ja gegen localhost (Testinstanz mit Testdatenbank).");
  process.exit(2);
}
if (!/@(localhost|127\.0\.0\.1|postgres|db)(:\d+)?\//.test(process.env.DATABASE_URL ?? "")) {
  console.error("Abbruch: DATABASE_URL zeigt nicht auf eine lokale Testdatenbank.");
  process.exit(2);
}

const db = new PrismaClient();
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const kennung = randomBytes(3).toString("hex");
const fehler: string[] = [];
let schritte = 0;
const pruefe = (ok: boolean, text: string) => {
  schritte++;
  if (!ok) fehler.push(text);
};
const mail = (n: string) => `admintest-${n}-${kennung}@example.invalid`;
const mails: string[] = [];

async function konto(n: string, rolle: "ADMIN" | "BUERO" | "MONTEUR", geheim?: string) {
  mails.push(mail(n));
  const b = await db.benutzer.create({ data: { email: mail(n), name: `Admintest ${n}`, rolle, passwortHash: "x", totpAktiv: true, totpSecret: geheim ? encrypt(geheim) : null } });
  const token = randomBytes(32).toString("base64url");
  await db.sitzung.create({ data: { tokenHash: sha256(token), benutzerId: b.id, zweiFaktorOk: true, laeuftAbAm: new Date(Date.now() + 3600_000) } });
  return { b, cookie: `__Host-oz_sitzung=${token}; oz_sitzung=${token}` };
}

const manifest = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../.next/server/server-reference-manifest.json"), "utf8")).node as Record<string, { filename: string; exportedName: string }>;
const aktionsId = (name: string) => {
  const e = Object.entries(manifest).find(([, v]) => v.filename === "src/lib/aktionen/benutzer.ts" && v.exportedName === name);
  if (!e) throw new Error(`Aktion ${name} nicht im Build`);
  return e[0];
};
async function aktion(name: string, cookie: string, args: unknown[], felder: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(felder)) fd.append(`_1_${k}`, v);
  fd.append("0", JSON.stringify([...args, "$K1"])); // Wurzel zuletzt, wie der Browser (sonst kommen die Felder nicht an)
  const res = await fetch(BASIS + "/benutzer", { method: "POST", body: fd, headers: { cookie, "next-action": aktionsId(name), origin: BASIS, accept: "text/x-component" }, redirect: "manual" });
  return { status: res.status, text: await res.text() };
}

// Codes in aufsteigender Reihenfolge (jeder Zeitschritt nur einmal gültig, ±1 Schritt erlaubt)
const geheim = generateSecret();
let letzter = 0;
async function naechsterCode() {
  for (;;) {
    const jetzt = Math.floor(Date.now() / 30_000);
    const s = Math.max(letzter + 1, jetzt - 1);
    if (s <= jetzt + 1) { letzter = s; return totpCode(geheim, s * 30_000 + 1000); }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
const falscherCode = async () => {
  const gueltig = new Set([-1, 0, 1].map((d) => totpCode(geheim, Date.now() + d * 30_000)));
  let c = "000000";
  while (gueltig.has(c)) c = String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
  return c;
};

try {
  const admin = await konto("chef", "ADMIN", geheim);
  const ziel = await konto("ziel", "BUERO");
  const monteur = await konto("monteur", "MONTEUR");

  // 1. Konto anlegen
  const neu = (n: string) => ({ name: `Admintest neu ${n}`, email: mail(n), rolle: "ADMIN", passwort: "Selbst-Gewaehlt-12345!" });
  mails.push(mail("neu1"), mail("neu2"), mail("neu3"));
  await aktion("benutzerAnlegen", admin.cookie, ["$undefined"], neu("neu1"));
  pruefe(!(await db.benutzer.findUnique({ where: { email: mail("neu1") } })), "Konto ohne Zwei-Faktor-Code angelegt");
  await aktion("benutzerAnlegen", admin.cookie, ["$undefined"], { ...neu("neu1"), bestaetigung: await falscherCode() });
  pruefe(!(await db.benutzer.findUnique({ where: { email: mail("neu1") } })), "Konto mit falschem Code angelegt");
  const code1 = await naechsterCode();
  const a1 = await aktion("benutzerAnlegen", admin.cookie, ["$undefined"], { ...neu("neu1"), bestaetigung: code1 });
  const angelegt = await db.benutzer.findUnique({ where: { email: mail("neu1") } });
  pruefe(!!angelegt, `Konto mit gültigem Code nicht angelegt (Status ${a1.status})`);
  if (angelegt) {
    pruefe(angelegt.mussPasswortAendern, "Neues Konto muss das Startpasswort nicht ersetzen");
    pruefe(!(await passwortPruefen(angelegt.passwortHash, "Selbst-Gewaehlt-12345!")), "Vom Admin gewähltes Passwort wurde übernommen");
    const start = a1.text.match(/Startpasswort: ([A-Za-z0-9]{4}(?:-[A-Za-z0-9]{4}){3})/)?.[1];
    pruefe(!!start && (await passwortPruefen(angelegt.passwortHash, start)), "Erzeugtes Startpasswort nicht angezeigt oder passt nicht");
  }
  await aktion("benutzerAnlegen", admin.cookie, ["$undefined"], { ...neu("neu2"), bestaetigung: code1 });
  pruefe(!(await db.benutzer.findUnique({ where: { email: mail("neu2") } })), "Derselbe Zwei-Faktor-Code ließ sich zweimal benutzen");
  await aktion("benutzerAnlegen", monteur.cookie, ["$undefined"], { ...neu("neu3"), bestaetigung: await naechsterCode() });
  pruefe(!(await db.benutzer.findUnique({ where: { email: mail("neu3") } })), "Monteur konnte ein Konto anlegen");

  // 2. Zwei-Faktor zurücksetzen
  await aktion("zweiFaktorZuruecksetzen", admin.cookie, [ziel.b.id, "$undefined"], {});
  pruefe((await db.benutzer.findUniqueOrThrow({ where: { id: ziel.b.id } })).totpAktiv, "Zwei-Faktor ohne Code zurückgesetzt");
  await aktion("zweiFaktorZuruecksetzen", admin.cookie, [ziel.b.id, "$undefined"], { bestaetigung: await naechsterCode() });
  const z2 = await db.benutzer.findUniqueOrThrow({ where: { id: ziel.b.id } });
  pruefe(!z2.totpAktiv && z2.mussPasswortAendern, "Zwei-Faktor mit gültigem Code nicht zurückgesetzt");
  pruefe((await db.sitzung.count({ where: { benutzerId: ziel.b.id } })) === 0, "Nach Zwei-Faktor-Zurücksetzen noch Sitzungen offen");

  // 3. Überall abmelden (ohne Code, Schutzmaßnahme) – nur durch den Admin
  await db.sitzung.createMany({ data: [1, 2].map(() => ({ tokenHash: sha256(randomBytes(32).toString("hex")), benutzerId: ziel.b.id, zweiFaktorOk: true, laeuftAbAm: new Date(Date.now() + 3600_000) })) });
  await aktion("sitzungenBeenden", monteur.cookie, [ziel.b.id, "$undefined"], {});
  pruefe((await db.sitzung.count({ where: { benutzerId: ziel.b.id } })) === 2, "Monteur konnte fremde Sitzungen beenden");
  await aktion("sitzungenBeenden", admin.cookie, [ziel.b.id, "$undefined"], {});
  pruefe((await db.sitzung.count({ where: { benutzerId: ziel.b.id } })) === 0, "Admin konnte Sitzungen nicht beenden");
  const eigen = await aktion("sitzungenBeenden", admin.cookie, [admin.b.id, "$undefined"], {});
  pruefe(eigen.status === 200 && (await db.sitzung.count({ where: { benutzerId: admin.b.id } })) === 1, "Admin hat sich über fremde Abmeldung selbst abgemeldet");

  // 4. Sperren sofort, Freigeben nur mit Code
  await aktion("benutzerAktivUmschalten", admin.cookie, [ziel.b.id, "$undefined"], {});
  pruefe(!(await db.benutzer.findUniqueOrThrow({ where: { id: ziel.b.id } })).aktiv, "Sperren ohne Code hat nicht gewirkt");
  await aktion("benutzerAktivUmschalten", admin.cookie, [ziel.b.id, "$undefined"], {});
  pruefe(!(await db.benutzer.findUniqueOrThrow({ where: { id: ziel.b.id } })).aktiv, "Konto ohne Code wieder freigegeben");
  await aktion("benutzerAktivUmschalten", admin.cookie, [ziel.b.id, "$undefined"], { bestaetigung: await naechsterCode() });
  pruefe((await db.benutzer.findUniqueOrThrow({ where: { id: ziel.b.id } })).aktiv, "Konto mit gültigem Code nicht freigegeben");

  // 5. Bremse: nach 5 falschen Codes hilft auch ein richtiger nicht (15 Minuten)
  for (let i = 0; i < 4; i++) await aktion("benutzerAnlegen", admin.cookie, ["$undefined"], { ...neu("neu2"), bestaetigung: await falscherCode() });
  const gebremst = await aktion("benutzerAnlegen", admin.cookie, ["$undefined"], { ...neu("neu2"), bestaetigung: await naechsterCode() });
  pruefe(!(await db.benutzer.findUnique({ where: { email: mail("neu2") } })) && /Zu viele falsche Codes/.test(gebremst.text), "Nach 5 falschen Codes nicht gebremst");
  const fehlgeschlagen = await db.protokoll.count({ where: { benutzerId: admin.b.id, aktion: "Bestätigung fehlgeschlagen" } });
  pruefe(fehlgeschlagen >= 5, `Fehlgeschlagene Bestätigungen nicht protokolliert (${fehlgeschlagen})`);
  // Alle Admin-Aktionen an Konten stehen im Protokoll unter "Sicherheit"
  const ereignisse = await db.protokoll.findMany({ where: { benutzerId: admin.b.id }, select: { aktion: true, kategorie: true } });
  const arten = new Set(ereignisse.map((e) => e.aktion));
  pruefe(["Bestätigung fehlgeschlagen", "angelegt", "Sitzungen beendet", "2FA zurückgesetzt", "deaktiviert", "aktiviert"].every((x) => arten.has(x)) && ereignisse.every((e) => e.kategorie === "SICHERHEIT"),
    `Admin-Aktionen nicht als Sicherheitsereignis protokolliert: ${JSON.stringify(ereignisse.map((e) => [e.aktion, e.kategorie]))}`);
} catch (e) {
  fehler.push(`Abbruch: ${(e as Error).message}`);
} finally {
  const ids = (await db.benutzer.findMany({ where: { email: { in: mails } }, select: { id: true } })).map((b) => b.id);
  await db.benutzer.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}

if (fehler.length) {
  for (const f of fehler) console.error("FEHLER:", f);
  console.error(`\n${fehler.length} von ${schritte} Prüfungen fehlgeschlagen.`);
  process.exit(1);
}
console.log(`Admin-Aktionen ok: ${schritte} Prüfungen (Code-Bestätigung, einmalige Codes, Bremse, Startpasswort, Überall abmelden, Sperren/Freigeben).`);
