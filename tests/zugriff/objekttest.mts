// Rechte pro Datensatz (IDOR/BOLA) gegen eine laufende Testinstanz, mit synthetischen Daten:
// Ein Monteur darf Kunde/Standort/Anlage/Protokoll/Einsatz seines eigenen Einsatzes sehen, fremde nicht
// (Antwort 404, als gäbe es sie nicht). Das Büro sieht alles. Fremde Datensätze lassen sich auch über
// Server-Aktionen nicht ändern. Hochgeladene Dateien liegen verschlüsselt auf der Platte.
//
//   ZUGRIFFSTEST_ERLAUBT=ja node node_modules/tsx/dist/cli.mjs tests/zugriff/objekttest.mts
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { encrypt } from "../../src/lib/crypto";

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

async function sitzung(email: string, rolle: "MONTEUR" | "BUERO") {
  const b = await db.benutzer.create({ data: { email, name: `Objekttest ${rolle}`, rolle, passwortHash: "x", totpAktiv: true } });
  const token = randomBytes(32).toString("base64url");
  await db.sitzung.create({ data: { tokenHash: sha256(token), benutzerId: b.id, zweiFaktorOk: true, laeuftAbAm: new Date(Date.now() + 3600_000) } });
  return { b, cookie: `__Host-oz_sitzung=${token}; oz_sitzung=${token}` };
}

async function laden(pfad: string, cookie: string) {
  const res = await fetch(BASIS + pfad, { headers: { cookie, "user-agent": "oz-objekttest" }, redirect: "manual" });
  return { status: res.status, text: await res.text() };
}

/** Server-Aktion direkt aufrufen (Format wie der Browser: Argumente + Formulardaten als multipart). */
function aktionsId(datei: string, name: string) {
  const manifest = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../.next/server/server-reference-manifest.json"), "utf8")).node;
  const e = Object.entries(manifest as Record<string, { filename: string; exportedName: string }>).find(([, v]) => v.filename === datei && v.exportedName === name);
  if (!e) throw new Error(`Aktion ${datei}#${name} nicht im Build`);
  return e[0];
}
async function aktion(id: string, seite: string, cookie: string, args: unknown[], felder: Record<string, string>) {
  const fd = new FormData();
  fd.append("0", JSON.stringify([...args, "$K1"])); // "$K1" = Formulardaten mit Präfix "1_"
  for (const [k, v] of Object.entries(felder)) fd.append(`1_${k}`, v);
  const res = await fetch(BASIS + seite, { method: "POST", body: fd, headers: { cookie, "next-action": id, origin: BASIS, accept: "text/x-component" }, redirect: "manual" });
  return { status: res.status, text: await res.text() };
}

const mails = [`objekttest-m-${kennung}@example.invalid`, `objekttest-b-${kennung}@example.invalid`];
const kundenIds: string[] = [];
const einsatzIds: string[] = [];
const mitarbeiterIds: string[] = [];
const projektIds: string[] = [];
const dateien: string[] = [];
const DATEN_DIR = process.env.DATEN_DIR || path.resolve(import.meta.dirname, "../../daten");

try {
  const monteur = await sitzung(mails[0], "MONTEUR");
  const buero = await sitzung(mails[1], "BUERO");
  const m = await db.mitarbeiter.create({ data: { vorname: "Objekt", nachname: `Test ${kennung}`, benutzerId: monteur.b.id } });
  mitarbeiterIds.push(m.id);

  // Zwei Kunden mit Standort, Anlage und Protokoll; nur für den ersten hat der Monteur einen Einsatz
  const anlegen = async (n: number) => {
    const k = await db.kunde.create({ data: { typ: "GEWERBE", firma: `Objekttest-${n}-${kennung}` } });
    kundenIds.push(k.id);
    const s = await db.standort.create({ data: { kundeId: k.id, bezeichnung: `Standort ${n}` } });
    const a = await db.anlage.create({ data: { standortId: s.id, bezeichnung: `Anlage ${n}` } });
    const p = await db.protokolleintrag.create({ data: { typ: "ARBEITSBERICHT", standortId: s.id, anlageId: a.id, monteurName: "Test", datum: new Date(), daten: encrypt(JSON.stringify({})) } });
    return { k, s, a, p };
  };
  const eigen = await anlegen(1);
  const fremd = await anlegen(2);
  const jetzt = Date.now();
  const e1 = await db.einsatz.create({ data: { titel: "Eigener Einsatz", beginn: new Date(jetzt + 3600_000), ende: new Date(jetzt + 7200_000), standortId: eigen.s.id, mitarbeiter: { connect: { id: m.id } } } });
  const e2 = await db.einsatz.create({ data: { titel: "Fremder Einsatz", beginn: new Date(jetzt + 3600_000), ende: new Date(jetzt + 7200_000), standortId: fremd.s.id } });
  einsatzIds.push(e1.id, e2.id);

  const paare: [string, string][] = [
    [`/kunden/${eigen.k.id}`, `/kunden/${fremd.k.id}`],
    [`/standorte/${eigen.s.id}`, `/standorte/${fremd.s.id}`],
    [`/standorte/${eigen.s.id}/arbeitsbericht`, `/standorte/${fremd.s.id}/arbeitsbericht`],
    [`/anlagen/${eigen.a.id}`, `/anlagen/${fremd.a.id}`],
    [`/anlagen/${eigen.a.id}/logbuch`, `/anlagen/${fremd.a.id}/logbuch`],
    [`/anlagen/${eigen.a.id}/protokoll?typ=DICHTHEIT`, `/anlagen/${fremd.a.id}/protokoll?typ=DICHTHEIT`],
    [`/protokolle/${eigen.p.id}`, `/protokolle/${fremd.p.id}`],
    [`/plantafel/${e1.id}`, `/plantafel/${e2.id}`],
    [`/api/protokolle/${eigen.p.id}/pdf`, `/api/protokolle/${fremd.p.id}/pdf`],
    [`/api/anlagen/${eigen.a.id}/logbuch-pdf`, `/api/anlagen/${fremd.a.id}/logbuch-pdf`],
  ];
  for (const [ok, verboten] of paare) {
    const a = await laden(ok, monteur.cookie);
    pruefe(a.status === 200, `Monteur, eigener Datensatz ${ok}: erwartet 200, bekommen ${a.status}`);
    const v = await laden(verboten, monteur.cookie);
    pruefe(v.status === 404, `Monteur, fremder Datensatz ${verboten}: erwartet 404, bekommen ${v.status}`);
    const bv = await laden(verboten, buero.cookie);
    pruefe(bv.status === 200, `Büro, ${verboten}: erwartet 200, bekommen ${bv.status}`);
  }

  // Listen: fremder Kunde taucht beim Monteur nicht auf, beim Büro schon
  for (const liste of ["/kunden", "/anlagen", "/protokolle"]) {
    const mt = (await laden(liste, monteur.cookie)).text;
    const bt = (await laden(liste, buero.cookie)).text;
    pruefe(mt.includes(`Objekttest-1-${kennung}`), `Liste ${liste}: eigener Kunde fehlt beim Monteur`);
    pruefe(!mt.includes(`Objekttest-2-${kennung}`), `Liste ${liste}: fremder Kunde beim Monteur sichtbar`);
    pruefe(bt.includes(`Objekttest-2-${kennung}`), `Liste ${liste}: Büro sieht fremden Kunden nicht`);
  }

  // Server-Aktion: Wartung eintragen nur an eigener Anlage
  const id = aktionsId("src/lib/aktionen/anlagen.ts", "pruefungErledigt");
  const am = "2026-12-01";
  await aktion(id, `/anlagen/${fremd.a.id}`, monteur.cookie, [fremd.a.id, "wartung", "$undefined"], { am });
  await aktion(id, `/anlagen/${eigen.a.id}`, monteur.cookie, [eigen.a.id, "wartung", "$undefined"], { am });
  const [af, ae] = await Promise.all([db.anlage.findUniqueOrThrow({ where: { id: fremd.a.id } }), db.anlage.findUniqueOrThrow({ where: { id: eigen.a.id } })]);
  pruefe(af.letzteWartung === null, "Monteur konnte Wartung an fremder Anlage eintragen");
  pruefe(ae.letzteWartung !== null, "Monteur konnte Wartung an eigener Anlage nicht eintragen (Aktionsaufruf im Test kaputt?)");

  // Datei-Ablage: Upload in die Auftragsakte liegt verschlüsselt auf der Platte, Download liefert das Original
  const pr = await db.projekt.create({ data: { titel: `Objekttest ${kennung}`, kundeId: eigen.k.id } });
  projektIds.push(pr.id);
  const original = Buffer.from(`%PDF-1.7\n% synthetischer Testbeleg ${kennung}\n%%EOF\n`);
  const fd = new FormData();
  fd.append("datei", new File([original], `Testbeleg ${kennung}.pdf`, { type: "application/pdf" }));
  const hoch = await fetch(`${BASIS}/api/projekte/${pr.id}/dateien`, { method: "POST", body: fd, headers: { cookie: buero.cookie, origin: BASIS }, redirect: "manual" });
  const antwort = await hoch.json().catch(() => ({})) as { id?: string };
  pruefe(hoch.status === 200 && !!antwort.id, `Upload in die Auftragsakte: erwartet 200, bekommen ${hoch.status}`);
  if (antwort.id) {
    const eintrag = await db.projektEintrag.findUniqueOrThrow({ where: { id: antwort.id } });
    dateien.push(path.join(DATEN_DIR, eintrag.pfad!));
    const roh = readFileSync(path.join(DATEN_DIR, eintrag.pfad!));
    pruefe(roh.subarray(0, 4).toString() === "OZK2", "Datei liegt nicht im verschlüsselten Format auf der Platte");
    pruefe(!roh.includes(Buffer.from(kennung)), "Dateiinhalt im Klartext auf der Platte");
    const runter = await fetch(`${BASIS}/api/dateien/projekt/${antwort.id}`, { headers: { cookie: buero.cookie } });
    pruefe(runter.status === 200 && Buffer.from(await runter.arrayBuffer()).equals(original), `Download liefert nicht das Original (Status ${runter.status})`);
    const mon = await fetch(`${BASIS}/api/dateien/projekt/${antwort.id}`, { headers: { cookie: monteur.cookie } });
    pruefe(mon.status === 403, `Monteur lädt Datei der Auftragsakte: erwartet 403, bekommen ${mon.status}`);
  }
} catch (e) {
  fehler.push(`Abbruch: ${(e as Error).message}`);
} finally {
  for (const d of dateien) rmSync(d, { force: true });
  await db.projekt.deleteMany({ where: { id: { in: projektIds } } });
  await db.einsatz.deleteMany({ where: { id: { in: einsatzIds } } });
  await db.kunde.deleteMany({ where: { id: { in: kundenIds } } }); // Standorte, Anlagen, Protokolle hängen daran (Cascade)
  await db.mitarbeiter.deleteMany({ where: { id: { in: mitarbeiterIds } } });
  await db.benutzer.deleteMany({ where: { email: { in: mails } } });
  await db.$disconnect();
}

if (fehler.length) {
  for (const f of fehler) console.error("FEHLER:", f);
  console.error(`\n${fehler.length} von ${schritte} Prüfungen fehlgeschlagen.`);
  process.exit(1);
}
console.log(`Rechte pro Datensatz ok: ${schritte} Prüfungen (Monteur eigene/fremde Datensätze, Listen, Büro, Server-Aktion, verschlüsselte Datei-Ablage).`);
