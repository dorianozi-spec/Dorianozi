// Prüft Schlüsselwechsel und verschlüsselte Datei-Ablage gegen eine echte (Test-)Datenbank.
//   ZUGRIFFSTEST_ERLAUBT=ja node node_modules/tsx/dist/cli.mjs tests/zugriff/schluesseltest.mts
// Nur synthetische Testdaten. Schreibt die GANZE Datenbank auf einen Zufallsschlüssel um und danach
// zurück auf DATA_ENCRYPTION_KEY: darum nur gegen eine Testdatenbank (wie die anderen Zugriffstests).
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

if (process.env.ZUGRIFFSTEST_ERLAUBT !== "ja") {
  console.error("Nur gegen eine Testdatenbank: ZUGRIFFSTEST_ERLAUBT=ja setzen.");
  process.exit(1);
}
const K = process.env.DATA_ENCRYPTION_KEY!;
if (!K) throw new Error("DATA_ENCRYPTION_KEY fehlt");
const B = randomBytes(32).toString("base64");

const { decrypt, decryptBytes, encrypt, encryptBytes, schluesselKennung } = await import("../../src/lib/crypto");
const { ablageLesen } = await import("../../src/lib/datei-schutz");
const { datenbankUmschluesseln, ablageUmschluesseln } = await import("../../scripts/schluessel-rotieren");

let ok = 0, fehler = 0;
function pruefe(name: string, bedingung: boolean, info = "") {
  if (bedingung) { ok++; console.log(`  ok    ${name}`); }
  else { fehler++; console.log(`  FEHLER ${name} ${info}`); }
}
function altV1(text: string, schluessel: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(schluessel, "base64"), iv, { authTagLength: 16 });
  const d = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), d.toString("base64")].join(":");
}
/** So hat die frühere Programmversion gelesen (ohne Kennung, ohne Zusatzdaten): für die Rückkehr-Prüfung. */
function wieFrueher(value: string, schluessel: string) {
  const [p, iv, tag, d] = value.split(":");
  if (p !== "v1") return value;
  const x = createDecipheriv("aes-256-gcm", Buffer.from(schluessel, "base64"), Buffer.from(iv, "base64"), { authTagLength: 16 });
  x.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([x.update(Buffer.from(d, "base64")), x.final()]).toString("utf8");
}
function bytesWieFrueher(b: Buffer, schluessel: string) {
  const x = createDecipheriv("aes-256-gcm", Buffer.from(schluessel, "base64"), b.subarray(0, 12), { authTagLength: 16 });
  x.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([x.update(b.subarray(28)), x.final()]);
}
const setze = (aktuell: string, alt?: string) => {
  process.env.DATA_ENCRYPTION_KEY = aktuell;
  if (alt) process.env.DATA_ENCRYPTION_KEYS_ALT = alt; else delete process.env.DATA_ENCRYPTION_KEYS_ALT;
};

const db = new PrismaClient();
const ordner = await mkdtemp(path.join(tmpdir(), "oz-ablage-"));
const marke = `schluesseltest-${randomBytes(4).toString("hex")}`;
let kundeId = "", bewerbungId = "", ausgabeId = "";
const exportZiel = await mkdtemp(path.join(tmpdir(), "oz-export-"));

try {
  setze(K);
  // Ausgangslage: ein Altwert v1, ein Wert v2, Lebenslauf im Altformat, Klartext-Datei, verschlüsselte Datei
  const pdf = Buffer.from("%PDF-1.7 synthetischer Beleg " + marke);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(K, "base64"), iv, { authTagLength: 16 });
  const enc = Buffer.concat([c.update(Buffer.from("Lebenslauf " + marke)), c.final()]);
  const lebenslaufAlt = Buffer.concat([iv, c.getAuthTag(), enc]);
  const kunde = await db.kunde.create({ data: { firma: marke, telefon: altV1("0231 000111", K), email: encrypt(`${marke}@example.invalid`), notizen: "Klartext-Notiz" } });
  kundeId = kunde.id;
  const bw = await db.bewerbung.create({ data: { stelle: "Test", name: encrypt(marke)!, kontakt: encrypt("{}")!, datei: new Uint8Array(lebenslaufAlt) } });
  bewerbungId = bw.id;
  await mkdir(path.join(ordner, "belege"), { recursive: true });
  await writeFile(path.join(ordner, "belege", "alt.pdf"), pdf);
  await writeFile(path.join(ordner, "belege", "neu.pdf"), encryptBytes(pdf));

  console.log("Probelauf mit neuem Schlüssel (alter Schlüssel nur zum Lesen):");
  setze(B, K);
  const p = await datenbankUmschluesseln(db, false);
  const pa = await ablageUmschluesseln(ordner, false);
  pruefe("Probelauf findet Altwerte", p.offen >= 4 && p.geaendert === 0, JSON.stringify(p));
  pruefe("Probelauf: keine Entschlüsselungsfehler in der Datenbank", p.fehler === 0, JSON.stringify(p));
  pruefe("Probelauf findet beide Dateien, davon 1 Klartext", pa.offen === 2 && pa.klartext === 1 && pa.geaendert === 0, JSON.stringify(pa));
  pruefe("Probelauf ändert nichts", (await db.kunde.findUnique({ where: { id: kundeId } }))!.telefon!.startsWith("v1:"));
  pruefe("Probelauf: Klartext-Datei unverändert", (await readFile(path.join(ordner, "belege", "alt.pdf"))).equals(pdf));

  console.log("Ausführen:");
  const a = await datenbankUmschluesseln(db, true);
  const aa = await ablageUmschluesseln(ordner, true);
  pruefe("alle Werte umgeschrieben", a.geaendert === p.offen && a.fehler === 0 && a.offen === 0, JSON.stringify(a));
  pruefe("beide Dateien verschlüsselt", aa.geaendert === 2 && aa.fehler === 0, JSON.stringify(aa));

  setze(B); // alter Schlüssel entfernt
  const k2 = (await db.kunde.findUnique({ where: { id: kundeId } }))!;
  pruefe("Kunde: neues Format mit neuer Kennung", k2.telefon!.startsWith(`v2:${schluesselKennung()}:`) && k2.email!.startsWith(`v2:${schluesselKennung()}:`));
  pruefe("Kunde: nur mit neuem Schlüssel lesbar", decrypt(k2.telefon) === "0231 000111" && decrypt(k2.email) === `${marke}@example.invalid`);
  pruefe("Klartext-Feld bleibt Klartext", k2.notizen === "Klartext-Notiz");
  const bw2 = (await db.bewerbung.findUnique({ where: { id: bewerbungId } }))!;
  pruefe("Lebenslauf neu verschlüsselt und lesbar", decryptBytes(bw2.datei!).toString() === "Lebenslauf " + marke);
  const rohAlt = await readFile(path.join(ordner, "belege", "alt.pdf"));
  pruefe("Datei liegt jetzt verschlüsselt auf der Platte", !rohAlt.includes(Buffer.from(marke)) && rohAlt.subarray(0, 4).toString() === "OZK2");
  pruefe("Datei über die Ablage lesbar", (await ablageLesen(ordner, "belege/alt.pdf"))!.equals(pdf) && (await ablageLesen(ordner, "belege/neu.pdf"))!.equals(pdf));
  pruefe("Ablage: Ausbruch aus dem Ordner abgelehnt", (await ablageLesen(ordner, "../etc/passwd")) === null);
  const nochmal = await datenbankUmschluesseln(db, false);
  pruefe("zweiter Probelauf: nichts mehr offen", nochmal.offen === 0 && nochmal.fehler === 0, JSON.stringify(nochmal));

  const manipuliert = Buffer.from(rohAlt);
  manipuliert[manipuliert.length - 1] ^= 1;
  await writeFile(path.join(ordner, "belege", "alt.pdf"), manipuliert);
  let geworfen = false;
  try { await ablageLesen(ordner, "belege/alt.pdf"); } catch { geworfen = true; }
  pruefe("veränderte Datei wird abgelehnt", geworfen);
  await writeFile(path.join(ordner, "belege", "alt.pdf"), rohAlt);

  console.log("Zurück auf den Schlüssel aus der .env:");
  setze(K, B);
  const z = await datenbankUmschluesseln(db, true);
  const za = await ablageUmschluesseln(ordner, true);
  pruefe("zurückgeschrieben ohne Fehler", z.fehler === 0 && z.offen === 0 && za.fehler === 0 && za.geaendert === 2, JSON.stringify({ z, za }));
  setze(K);
  const k3 = (await db.kunde.findUnique({ where: { id: kundeId } }))!;
  pruefe("wieder mit dem .env-Schlüssel lesbar", decrypt(k3.telefon) === "0231 000111");

  console.log("Rückkehr auf die frühere Programmversion (--zurueck-v1):");
  const r = await datenbankUmschluesseln(db, true, "v1");
  const ra = await ablageUmschluesseln(ordner, true, "v1");
  pruefe("ins alte Format geschrieben ohne Fehler", r.fehler === 0 && r.offen === 0 && r.geaendert >= 4 && ra.geaendert === 2 && ra.fehler === 0, JSON.stringify({ r, ra }));
  const k4 = (await db.kunde.findUnique({ where: { id: kundeId } }))!;
  pruefe("frühere Version kann Felder lesen", wieFrueher(k4.telefon!, K) === "0231 000111" && wieFrueher(k4.email!, K) === `${marke}@example.invalid`);
  const bw4 = (await db.bewerbung.findUnique({ where: { id: bewerbungId } }))!;
  pruefe("frühere Version kann Lebenslauf lesen", bytesWieFrueher(Buffer.from(bw4.datei!), K).toString() === "Lebenslauf " + marke);
  pruefe("Dateien wieder unverschlüsselt (frühere Version liest sie direkt)", (await readFile(path.join(ordner, "belege", "alt.pdf"))).equals(pdf) && (await readFile(path.join(ordner, "belege", "neu.pdf"))).equals(pdf));
  const wieder = await datenbankUmschluesseln(db, true);
  const wiederA = await ablageUmschluesseln(ordner, true);
  pruefe("und wieder ins neue Format", wieder.fehler === 0 && wieder.offen === 0 && wiederA.geaendert === 2, JSON.stringify({ wieder, wiederA }));

  console.log("Backup-Ordnerstruktur (export-ordner) aus verschlüsselter Ablage:");
  const pr = await db.projekt.create({ data: { titel: `Akte ${marke}`, kundeId, eintraege: { create: { art: "DATEI", name: "Beleg.pdf", pfad: "belege/alt.pdf", typ: "application/pdf" } } } });
  const au = await db.ausgabe.create({ data: { datum: new Date("2026-12-01T00:00:00Z"), lieferant: marke, netto: 1, brutto: 1.19, datei: "belege/neu.pdf" } });
  ausgabeId = au.id;
  execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/export-ordner.ts", exportZiel], { env: { ...process.env, DATEN_DIR: ordner }, stdio: "pipe" });
  const alle = (readdirSync(exportZiel, { recursive: true }) as string[]).map((d) => path.join(exportZiel, d));
  const akte = alle.find((d) => d.includes(`Akte ${marke}`) && d.endsWith("Beleg.pdf"));
  const eingang = alle.find((d) => d.includes("Eingangsrechnungen") && d.includes(marke));
  pruefe("Auftragsakte im Backup-Ordner lesbar", !!akte && (await readFile(akte)).equals(pdf), String(akte));
  pruefe("Eingangsrechnung im Backup-Ordner lesbar", !!eingang && (await readFile(eingang)).equals(pdf), String(eingang));
  await db.projekt.delete({ where: { id: pr.id } });
} finally {
  setze(K);
  if (ausgabeId) await db.ausgabe.delete({ where: { id: ausgabeId } }).catch(() => {});
  await db.projekt.deleteMany({ where: { kundeId } }).catch(() => {});
  if (kundeId) await db.kunde.delete({ where: { id: kundeId } }).catch(() => {});
  if (bewerbungId) await db.bewerbung.delete({ where: { id: bewerbungId } }).catch(() => {});
  await rm(ordner, { recursive: true, force: true });
  await rm(exportZiel, { recursive: true, force: true });
  await db.$disconnect();
}

console.log(`\n${ok} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
