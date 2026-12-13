// Schlüsselwechsel und Verschlüsselung der Datei-Ablage.
//
//   Probelauf (ändert nichts, zählt nur):
//     docker compose exec -T app node node_modules/tsx/dist/cli.mjs scripts/schluessel-rotieren.ts
//   Ausführen (vorher Backup!):
//     docker compose exec -T app node node_modules/tsx/dist/cli.mjs scripts/schluessel-rotieren.ts --ausfuehren
//
// Was passiert:
//  1. Datenbank: jeder verschlüsselte Text ("v1:…" oder "v2:<alte Kennung>:…") wird mit dem aktuellen
//     Schlüssel (DATA_ENCRYPTION_KEY) neu verschlüsselt. Unverschlüsselte Werte bleiben unberührt.
//  2. Lebensläufe (Bewerbung.datei): ebenso.
//  3. Datei-Ablage (daten/): unverschlüsselte Altdateien werden verschlüsselt, Dateien mit altem
//     Schlüssel neu verschlüsselt. Jede Datei wird vor dem Ersetzen zurückgelesen und verglichen.
//
// Jeder Wert wird nur ersetzt, wenn er sich seit dem Lesen nicht geändert hat. Fehler werden gezählt
// und gemeldet, nie überschrieben. Erst wenn ein Probelauf "0 offen" meldet, darf der alte Schlüssel
// aus DATA_ENCRYPTION_KEYS_ALT entfernt werden (docs/sicherheit/BETRIEB.md).
//
// Rückkehr auf eine ältere Programmversion (vor den Schlüsselkennungen), VOR dem git checkout:
//     … scripts/schluessel-rotieren.ts --zurueck-v1 --ausfuehren
//   schreibt alles ins alte Format "v1" (aktueller Schlüssel) und legt die Dateien wieder unverschlüsselt ab.
import { createHash, randomBytes } from "node:crypto";
import { lstat, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import {
  alsAltformat, brauchtUmschluesseln, bytesAlsAltformat, bytesUmschluesseln, dateiKennung, decryptBytes, schluesselKennung,
  umschluesseln, wertArt,
} from "../src/lib/crypto";
import { dateiEntschluesseln, dateiVerschluesseln } from "../src/lib/datei-schutz";

// Spalten mit verschlüsselten Bytes (bytea). Andere bytea-Spalten werden nicht angefasst.
const BYTES_VERSCHLUESSELT: [tabelle: string, spalte: string][] = [["Bewerbung", "datei"]];
// Tabellen, die nie umgeschrieben werden.
// "Protokoll" hat keine verschlüsselten Spalten, und ein Trigger lässt dort nur Anhängen zu.
const AUSGENOMMEN = new Set(["_prisma_migrations", "Protokoll"]);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const q = (n: string) => {
  if (!NAME.test(n)) throw new Error(`Unerwarteter Name: ${n}`);
  return `"${n}"`;
};

type Bilanz = { geprueft: number; geaendert: number; offen: number; fehler: number };
/** "aktuell" = alles auf den aktuellen Schlüssel im neuen Format; "v1" = zurück ins alte Format (Rückkehr auf alte Version). */
export type Ziel = "aktuell" | "v1";
const neu = (): Bilanz => ({ geprueft: 0, geaendert: 0, offen: 0, fehler: 0 });

export async function datenbankUmschluesseln(db: PrismaClient, ausfuehren: boolean, ziel: Ziel = "aktuell"): Promise<Bilanz> {
  const b = neu();
  const kennung = schluesselKennung();
  const spalten = await db.$queryRawUnsafe<{ tabelle: string; spalte: string }[]>(`
    SELECT c.table_name AS tabelle, c.column_name AS spalte
      FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
     WHERE c.table_schema = 'public' AND c.data_type IN ('text', 'character varying')
       AND EXISTS (SELECT 1 FROM information_schema.columns i WHERE i.table_schema = 'public' AND i.table_name = c.table_name AND i.column_name = 'id')
       AND c.column_name <> 'id'
     ORDER BY 1, 2`);
  for (const { tabelle, spalte } of spalten) {
    if (AUSGENOMMEN.has(tabelle)) continue;
    const T = q(tabelle), S = q(spalte);
    const zeilen = ziel === "v1"
      ? await db.$queryRawUnsafe<{ id: string; wert: string }[]>(`SELECT id::text AS id, ${S} AS wert FROM ${T} WHERE ${S} LIKE 'v2:%'`)
      : await db.$queryRawUnsafe<{ id: string; wert: string }[]>(
        `SELECT id::text AS id, ${S} AS wert FROM ${T} WHERE ${S} LIKE 'v1:%' OR (${S} LIKE 'v2:%' AND ${S} NOT LIKE $1)`,
        `v2:${kennung}:%`,
      );
    for (const z of zeilen) {
      // sieht nur so aus (z. B. Freitext "v1:…")
      if (ziel === "v1" ? wertArt(z.wert).art !== "v2" : !brauchtUmschluesseln(z.wert)) continue;
      b.geprueft++;
      let ersatz: string;
      try { ersatz = ziel === "v1" ? alsAltformat(z.wert) : umschluesseln(z.wert); } catch (e) {
        b.fehler++;
        console.error(`  ✗ ${tabelle}.${spalte} id=${z.id}: ${(e as Error).message}`);
        continue;
      }
      if (!ausfuehren) { b.offen++; continue; }
      const n = await db.$executeRawUnsafe(`UPDATE ${T} SET ${S} = $1 WHERE id::text = $2 AND ${S} = $3`, ersatz, z.id, z.wert)
        .catch((e: Error) => { console.error(`  ✗ ${tabelle}.${spalte} id=${z.id}: ${e.message.split("\n")[0]}`); return -1; });
      if (n === 1) b.geaendert++;
      else if (n === 0) b.offen++; // inzwischen geändert: beim nächsten Lauf erneut
      else b.fehler++;
    }
  }
  for (const [tabelle, spalte] of BYTES_VERSCHLUESSELT) {
    const T = q(tabelle), S = q(spalte);
    const zeilen = await db.$queryRawUnsafe<{ id: string; wert: Buffer }[]>(`SELECT id::text AS id, ${S} AS wert FROM ${T} WHERE ${S} IS NOT NULL`);
    for (const z of zeilen) {
      const roh = Buffer.from(z.wert);
      if (ziel === "v1" ? !dateiKennung(roh) : dateiKennung(roh) === kennung) continue;
      b.geprueft++;
      let ersatz: Buffer | null;
      try { ersatz = ziel === "v1" ? bytesAlsAltformat(roh) : bytesUmschluesseln(roh); } catch (e) {
        b.fehler++;
        console.error(`  ✗ ${tabelle}.${spalte} id=${z.id}: ${(e as Error).message}`);
        continue;
      }
      if (!ersatz) continue;
      if (!ausfuehren) { b.offen++; continue; }
      const n = await db.$executeRawUnsafe(`UPDATE ${T} SET ${S} = $1 WHERE id::text = $2 AND ${S} = $3`, ersatz, z.id, roh)
        .catch((e: Error) => { console.error(`  ✗ ${tabelle}.${spalte} id=${z.id}: ${e.message.split("\n")[0]}`); return -1; });
      if (n === 1) b.geaendert++;
      else if (n === 0) b.offen++;
      else b.fehler++;
    }
  }
  return b;
}

async function* alleDateien(ordner: string): AsyncGenerator<string> {
  for (const e of await readdir(ordner, { withFileTypes: true })) {
    const p = path.join(ordner, e.name);
    if (e.isSymbolicLink()) continue; // Verknüpfungen nie verfolgen
    if (e.isDirectory()) yield* alleDateien(p);
    else if (e.isFile() && !e.name.endsWith(".teil")) yield p;
  }
}

const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");

export async function ablageUmschluesseln(ordner: string, ausfuehren: boolean, ziel: Ziel = "aktuell"): Promise<Bilanz & { klartext: number }> {
  const b = { ...neu(), klartext: 0 };
  const kennung = schluesselKennung();
  try { if (!(await lstat(ordner)).isDirectory()) return b; } catch { return b; }
  for await (const datei of alleDateien(ordner)) {
    const rel = path.relative(ordner, datei);
    const roh = await readFile(datei);
    if (ziel === "v1" ? !dateiKennung(roh) : dateiKennung(roh) === kennung) continue;
    b.geprueft++;
    let klar: Buffer;
    try { klar = dateiKennung(roh) ? decryptBytes(roh) : roh; } catch (e) {
      b.fehler++;
      console.error(`  ✗ ${rel}: ${(e as Error).message}`);
      continue;
    }
    if (!dateiKennung(roh)) b.klartext++;
    if (!ausfuehren) { b.offen++; continue; }
    const enc = ziel === "v1" ? klar : dateiVerschluesseln(klar);
    // Gegenprobe: neu Verschlüsseltes muss wieder genau den alten Inhalt ergeben
    if (hash(dateiEntschluesseln(enc)) !== hash(klar)) { b.fehler++; console.error(`  ✗ ${rel}: Gegenprobe fehlgeschlagen`); continue; }
    const teil = `${datei}.${randomBytes(4).toString("hex")}.teil`;
    try {
      const modus = (await lstat(datei)).mode & 0o777;
      await writeFile(teil, enc, { flag: "wx", mode: modus });
      // Nur ersetzen, wenn die Datei seit dem Lesen unverändert ist
      if (hash(await readFile(datei)) !== hash(roh)) { await rm(teil, { force: true }); b.offen++; continue; }
      await rename(teil, datei);
      b.geaendert++;
    } catch (e) {
      await rm(teil, { force: true });
      b.fehler++;
      console.error(`  ✗ ${rel}: ${(e as Error).message}`);
    }
  }
  return b;
}

async function main() {
  const ausfuehren = process.argv.includes("--ausfuehren");
  const ziel: Ziel = process.argv.includes("--zurueck-v1") ? "v1" : "aktuell";
  const datenOrdner = process.env.DATEN_DIR || path.join(process.cwd(), "daten");
  console.log(`${ausfuehren ? "AUSFÜHREN" : "PROBELAUF (ändert nichts)"} · aktueller Schlüssel ${schluesselKennung()}${ziel === "v1" ? " · ZURÜCK INS ALTE FORMAT" : ""}`);
  const db = new PrismaClient();
  try {
    const d = await datenbankUmschluesseln(db, ausfuehren, ziel);
    console.log(`Datenbank:  ${d.geprueft} zu bearbeiten, ${d.geaendert} umgeschrieben, ${d.offen} offen, ${d.fehler} Fehler`);
    const a = await ablageUmschluesseln(datenOrdner, ausfuehren, ziel);
    console.log(`Dateien:    ${a.geprueft} zu bearbeiten${ziel === "aktuell" ? ` (davon ${a.klartext} unverschlüsselt)` : ""}, ${a.geaendert} umgeschrieben, ${a.offen} offen, ${a.fehler} Fehler`);
    const rest = d.offen + d.fehler + a.offen + a.fehler;
    if (ziel === "v1") console.log(rest === 0 ? "✓ Alles im alten Format: Rückkehr auf die ältere Version möglich." : `Noch ${rest} offen oder fehlerhaft.`);
    else console.log(rest === 0 ? "✓ Alles mit dem aktuellen Schlüssel verschlüsselt." : `Noch ${rest} offen oder fehlerhaft: alten Schlüssel NICHT entfernen.`);
    process.exitCode = d.fehler + a.fehler > 0 ? 2 : 0;
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1]?.includes("schluessel-rotieren")) {
  main().catch((e) => {
    console.error("Fehler:", e.message);
    process.exit(1);
  });
}
