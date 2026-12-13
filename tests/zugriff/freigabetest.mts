// Produktionsfreigabe 13.12.2026 gegen eine laufende Testinstanz, nur mit synthetischen Konten und Daten:
//  - Exporte und Sicherheits-Einstellungen nur mit frischer Bestätigung (10 Minuten), Rücksprung nur intern
//  - Notfall-Codes: Anmeldung und Bestätigung damit, jeder Code nur einmal, nur Hashes in der Datenbank
//  - Einkaufspreise: Büro ohne Recht sieht sie nicht (nicht im HTML/RSC) und kann sie nicht ändern
//  - Recht vergeben nur mit Code des Chefs, entziehen sofort
//  - höchstens 10 Sitzungen je Konto, Gesundheits-Adresse, Sicherheitslage mit echter Kettenprüfung
//
//   ZUGRIFFSTEST_ERLAUBT=ja node node_modules/tsx/dist/cli.mjs tests/zugriff/freigabetest.mts
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { encrypt } from "../../src/lib/crypto";
import { generateSecret, totpCode } from "../../src/lib/totp";
import { passwortHash } from "../../src/lib/passwort";
import { notfallCodeAnzeige, notfallCodeHash, notfallCodeNeu } from "../../src/lib/notfallcode-regeln";
import { MAX_SITZUNGEN } from "../../src/lib/sitzung-regeln";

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
const mail = (n: string) => `freigabetest-${n}-${kennung}@example.invalid`;
const mails: string[] = [];
const IP = `192.0.2.${10 + Math.floor(Math.random() * 200)}`;

async function konto(n: string, rolle: "ADMIN" | "BUERO" | "MONTEUR", geheim?: string, extra: { passwort?: string } = {}) {
  mails.push(mail(n));
  const b = await db.benutzer.create({ data: { email: mail(n), name: `Freigabetest ${n}`, rolle, passwortHash: extra.passwort ? await passwortHash(extra.passwort) : "x", totpAktiv: true, totpSecret: geheim ? encrypt(geheim) : null } });
  const s = await sitzung(b.id, true);
  return { b, ...s };
}
async function sitzung(benutzerId: string, zweiFaktorOk: boolean) {
  const token = randomBytes(32).toString("base64url");
  const s = await db.sitzung.create({ data: { tokenHash: sha256(token), benutzerId, zweiFaktorOk, laeuftAbAm: new Date(Date.now() + 3600_000) } });
  return { sitzungId: s.id, cookie: `__Host-oz_sitzung=${token}; oz_sitzung=${token}` };
}
const bestaetigt = (sitzungId: string, minutenHer: number | null) =>
  db.sitzung.update({ where: { id: sitzungId }, data: { bestaetigtAm: minutenHer === null ? null : new Date(Date.now() - minutenHer * 60_000) } });

const manifest = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../.next/server/server-reference-manifest.json"), "utf8")).node as Record<string, { filename: string; exportedName: string }>;
const aktionsId = (datei: string, name: string) => {
  const e = Object.entries(manifest).find(([, v]) => v.filename === datei && v.exportedName === name);
  if (!e) throw new Error(`Aktion ${datei}#${name} nicht im Build`);
  return e[0];
};
async function aktion(datei: string, name: string, seite: string, cookie: string | null, args: unknown[], felder: Record<string, string> = {}, kopf: Record<string, string> = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(felder)) fd.append(`_1_${k}`, v);
  fd.append("0", JSON.stringify([...args, "$K1"]));
  const headers: Record<string, string> = { "next-action": aktionsId(datei, name), origin: BASIS, accept: "text/x-component", "x-forwarded-for": IP, ...kopf };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(BASIS + seite, { method: "POST", body: fd, headers, redirect: "manual" });
  return { status: res.status, weiter: res.headers.get("x-action-redirect") ?? "", text: await res.text() };
}
async function holen(pfad: string, cookie: string | null, kopf: Record<string, string> = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": IP, ...kopf };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(BASIS + pfad, { headers, redirect: "manual" });
  return { status: res.status, ort: res.headers.get("location") ?? "", text: await res.text() };
}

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
const LOGIN = "src/app/login/actions.ts";
const BENUTZER = "src/lib/aktionen/benutzer.ts";
let materialId: string | null = null;

try {
  const pw = `Freigabe-${randomBytes(6).toString("hex")}-Test!`;
  const admin = await konto("chef", "ADMIN", geheim, { passwort: pw });
  const buero = await konto("buero", "BUERO");
  const monteur = await konto("monteur", "MONTEUR");

  // 1. Exporte: ohne frische Bestätigung → Bestätigungsseite (zurück zur Herkunftsseite), Monteur → 403
  for (const pfad of ["/api/export/lexware?monat=2026-11", "/api/zeiten/export?monat=2026-11"]) {
    const ohne = await holen(pfad, buero.cookie, { referer: `${BASIS}/finanzen/ausgaben` });
    pruefe(ohne.status === 303 && ohne.ort.startsWith("/login/bestaetigen?weiter=%2Ffinanzen%2Fausgaben"), `${pfad} ohne Bestätigung: ${ohne.status} ${ohne.ort}`);
    const fremd = await holen(pfad, buero.cookie, { referer: "https://boese.example/x" });
    pruefe(fremd.status === 303 && fremd.ort === "/login/bestaetigen?weiter=%2F", `${pfad} fremde Herkunft nicht auf / begrenzt: ${fremd.ort}`);
    await bestaetigt(buero.sitzungId, 2);
    const mit = await holen(pfad, buero.cookie);
    pruefe(mit.status === 200, `${pfad} mit frischer Bestätigung: ${mit.status}`);
    await bestaetigt(buero.sitzungId, 11);
    pruefe((await holen(pfad, buero.cookie)).status === 303, `${pfad}: Bestätigung gilt länger als 10 Minuten`);
    await bestaetigt(buero.sitzungId, null);
    pruefe((await holen(pfad, monteur.cookie)).status === 403, `${pfad}: Monteur nicht abgewiesen`);
  }

  // 2. Erneut bestätigen: falscher Code nein, richtiger ja, Rücksprung nur intern
  const falsch = await aktion(LOGIN, "erneutBestaetigen", "/login/bestaetigen", admin.cookie, ["/finanzen", "$undefined"], { code: "000000" });
  pruefe(!(await db.sitzung.findUniqueOrThrow({ where: { id: admin.sitzungId } })).bestaetigtAm && falsch.weiter === "", "Falscher Code hat bestätigt");
  const gut = await aktion(LOGIN, "erneutBestaetigen", "/login/bestaetigen", admin.cookie, ["https://boese.example/klau", "$undefined"], { code: await naechsterCode() });
  pruefe(!!(await db.sitzung.findUniqueOrThrow({ where: { id: admin.sitzungId } })).bestaetigtAm, `Richtiger Code hat nicht bestätigt (${gut.status})`);
  pruefe(gut.weiter !== "" && !gut.weiter.includes("boese"), `Rücksprung nach außen möglich: ${gut.weiter}`);
  pruefe((await db.protokoll.count({ where: { benutzerId: admin.b.id, aktion: "erneut bestätigt", kategorie: "SICHERHEIT" } })) === 1, "Bestätigung nicht protokolliert");

  // 3. Notfall-Codes erzeugen: nur frisch bestätigt; in der Datenbank nur Hashes
  await bestaetigt(admin.sitzungId, null);
  const ohneFrisch = await aktion(BENUTZER, "notfallCodesNeu", "/sicherheit", admin.cookie, ["$undefined"]);
  pruefe((await db.notfallCode.count({ where: { benutzerId: admin.b.id } })) === 0 && ohneFrisch.weiter.startsWith("/login/bestaetigen"), `Notfall-Codes ohne Bestätigung erzeugt (${ohneFrisch.weiter})`);
  await bestaetigt(admin.sitzungId, 1);
  const neu = await aktion(BENUTZER, "notfallCodesNeu", "/sicherheit", admin.cookie, ["$undefined"]);
  const Z = "[23456789ABCDEFGHJKMNPQRSTUVWXYZ]";
  const gezeigt = [...new Set([...neu.text.matchAll(new RegExp(`\\b(${Z}{5})-(${Z}{5})\\b`, "g"))].map((x) => x[1] + x[2]))];
  const gespeichert = await db.notfallCode.findMany({ where: { benutzerId: admin.b.id } });
  pruefe(gespeichert.length === 10 && gezeigt.length === 10, `Erwartet 10 Codes, gespeichert ${gespeichert.length}, angezeigt ${gezeigt.length}`);
  pruefe(gespeichert.every((c) => !gezeigt.some((g) => c.codeHash.includes(g))) && gezeigt.every((g) => gespeichert.some((c) => c.codeHash === notfallCodeHash(admin.b.id, g))),
    "Codes im Klartext gespeichert oder Hash passt nicht");

  // 4. Anmeldung mit Notfall-Code (Handy verloren): einmal ja, zweites Mal nein
  const halb = await sitzung(admin.b.id, false);
  const code = gezeigt[0];
  const mitNotfall = await aktion(LOGIN, "codePruefen", "/login/code", halb.cookie, ["$undefined"], { code: notfallCodeAnzeige(code).toLowerCase() });
  // Erfolg = Sitzung wird erneuert (alte gelöscht, neue mit zweitem Faktor) und es geht zu /sicherheit?notfall=1
  pruefe(!(await db.sitzung.findUnique({ where: { id: halb.sitzungId } })) && mitNotfall.weiter.startsWith("/sicherheit?notfall=1"), `Anmeldung mit Notfall-Code klappt nicht (${mitNotfall.weiter})`);
  pruefe(!!(await db.notfallCode.findFirst({ where: { benutzerId: admin.b.id, codeHash: notfallCodeHash(admin.b.id, code) } }))?.benutztAm, "Notfall-Code nicht als benutzt markiert");
  const halb2 = await sitzung(admin.b.id, false);
  await aktion(LOGIN, "codePruefen", "/login/code", halb2.cookie, ["$undefined"], { code });
  pruefe((await db.sitzung.findUnique({ where: { id: halb2.sitzungId } }))?.zweiFaktorOk === false, "Notfall-Code ließ sich zweimal benutzen");
  // fremder Code eines anderen Kontos gilt nicht
  const halbBuero = await sitzung(buero.b.id, false);
  await aktion(LOGIN, "codePruefen", "/login/code", halbBuero.cookie, ["$undefined"], { code: gezeigt[1] });
  pruefe((await db.sitzung.findUnique({ where: { id: halbBuero.sitzungId } }))?.zweiFaktorOk === false, "Notfall-Code eines anderen Kontos angenommen");
  pruefe((await db.protokoll.count({ where: { benutzerId: admin.b.id, aktion: "angemeldet mit Notfall-Code" } })) === 1, "Anmeldung mit Notfall-Code nicht protokolliert");
  // Erneute Bestätigung auch mit Notfall-Code
  await bestaetigt(admin.sitzungId, null);
  await aktion(LOGIN, "erneutBestaetigen", "/login/bestaetigen", admin.cookie, ["/sicherheit", "$undefined"], { code: gezeigt[2] });
  pruefe(!!(await db.sitzung.findUniqueOrThrow({ where: { id: admin.sitzungId } })).bestaetigtAm, "Bestätigung mit Notfall-Code klappt nicht");
  await db.sitzung.deleteMany({ where: { id: { in: [halb.sitzungId, halb2.sitzungId, halbBuero.sitzungId] } } });

  // 5. Einkaufspreise: Büro ohne Recht sieht EK nicht und kann ihn nicht ändern
  const m = await db.material.create({ data: { bezeichnung: `Freigabetest Kältemittel ${kennung}`, ekPreis: 13.37, vkPreis: 99.91 } });
  materialId = m.id;
  const enthaeltEk = (t: string) => /13[,.]37/.test(t);
  const sichtBuero = await holen("/material", buero.cookie);
  pruefe(sichtBuero.status === 200 && sichtBuero.text.includes("99,91") && !enthaeltEk(sichtBuero.text), `Büro ohne Recht: EK sichtbar oder Seite fehlt (${sichtBuero.status})`);
  const sichtChef = await holen("/material", admin.cookie);
  pruefe(enthaeltEk(sichtChef.text), "Chef sieht den Einkaufspreis nicht");
  await aktion("src/lib/aktionen/belege.ts", "materialPreis", "/material", buero.cookie, [m.id, "$undefined"], { ekPreis: "1", vkPreis: "88,5" });
  const nachher = await db.material.findUniqueOrThrow({ where: { id: m.id } });
  pruefe(nachher.ekPreis === 13.37 && nachher.vkPreis === 88.5, `Büro ohne Recht: EK geändert (${nachher.ekPreis}) oder VK nicht (${nachher.vkPreis})`);

  // 6. Recht vergeben nur mit Code des Chefs; entziehen sofort; Monteur gar nicht
  await aktion(BENUTZER, "einkaufsrechtUmschalten", "/benutzer", admin.cookie, [buero.b.id, "$undefined"], {});
  pruefe(!(await db.benutzer.findUniqueOrThrow({ where: { id: buero.b.id } })).darfEinkaufspreise, "Recht ohne Code vergeben");
  await aktion(BENUTZER, "einkaufsrechtUmschalten", "/benutzer", monteur.cookie, [buero.b.id, "$undefined"], { bestaetigung: await naechsterCode() });
  pruefe(!(await db.benutzer.findUniqueOrThrow({ where: { id: buero.b.id } })).darfEinkaufspreise, "Monteur konnte das Recht vergeben");
  await aktion(BENUTZER, "einkaufsrechtUmschalten", "/benutzer", admin.cookie, [buero.b.id, "$undefined"], { bestaetigung: await naechsterCode() });
  pruefe((await db.benutzer.findUniqueOrThrow({ where: { id: buero.b.id } })).darfEinkaufspreise, "Recht mit gültigem Code nicht vergeben");
  pruefe(enthaeltEk((await holen("/material", buero.cookie)).text), "Büro mit Recht sieht den Einkaufspreis nicht");
  await aktion(BENUTZER, "einkaufsrechtUmschalten", "/benutzer", admin.cookie, [buero.b.id, "$undefined"], {});
  pruefe(!(await db.benutzer.findUniqueOrThrow({ where: { id: buero.b.id } })).darfEinkaufspreise, "Recht ließ sich nicht sofort entziehen");
  pruefe(!enthaeltEk((await holen("/material", buero.cookie)).text), "Nach Entzug noch EK sichtbar");

  // 7. Höchstens 10 Sitzungen je Konto (älteste fällt weg)
  await db.benutzer.update({ where: { id: admin.b.id }, data: { fehlversuche: 0, gesperrtBis: null } });
  for (let i = 0; i < MAX_SITZUNGEN + 2; i++) await aktion(LOGIN, "anmelden", "/login", null, ["$undefined"], { email: mail("chef"), passwort: pw });
  const anzahl = await db.sitzung.count({ where: { benutzerId: admin.b.id } });
  pruefe(anzahl === MAX_SITZUNGEN, `Nach ${MAX_SITZUNGEN + 2} Anmeldungen ${anzahl} Sitzungen offen`);

  // 8. Gesundheits-Adresse und Sicherheitslage
  const gesund = await holen("/api/gesund", null);
  pruefe(gesund.status === 200 && gesund.text === "ok", `/api/gesund: ${gesund.status} ${gesund.text.slice(0, 40)}`);
  const chef2 = await sitzung(admin.b.id, true);
  const lage = await holen("/sicherheit/lage", chef2.cookie);
  pruefe(lage.status === 200 && lage.text.includes("Produktionsfreigabe") && lage.text.includes("NOT VERIFIED"), `Sicherheitslage: ${lage.status}`);
  pruefe(!/\b192\.0\.2\.\d+\b/.test(lage.text), "Sicherheitslage zeigt IP-Adressen");
  const vpn = await holen("/sicherheit/lage", chef2.cookie, { "x-forwarded-for": "10.8.0.5" });
  pruefe(vpn.text.includes("kommt bereits über das VPN"), "VPN-Verbindung wird nicht erkannt");
  await db.einstellung.deleteMany({ where: { schluessel: "protokoll-pruefung" } });
  pruefe((await holen("/sicherheit/lage", buero.cookie)).status !== 200, "Büro kann die Sicherheitslage öffnen");
  await aktion("src/lib/aktionen/sicherheitslage.ts", "ketteJetztPruefen", "/sicherheit/lage", buero.cookie, ["$undefined"]);
  pruefe(!(await db.einstellung.findUnique({ where: { schluessel: "protokoll-pruefung" } })), "Büro konnte die Kettenprüfung auslösen");
  await aktion("src/lib/aktionen/sicherheitslage.ts", "ketteJetztPruefen", "/sicherheit/lage", chef2.cookie, ["$undefined"]);
  const gemerkt = (await db.einstellung.findUnique({ where: { schluessel: "protokoll-pruefung" } }))?.wert as { ok?: boolean; geprueft?: number } | undefined;
  pruefe(gemerkt?.ok === true && (gemerkt.geprueft ?? 0) > 0, `Kettenprüfung nicht gespeichert: ${JSON.stringify(gemerkt)}`);
  const lage2 = await holen("/sicherheit/lage", chef2.cookie);
  pruefe(/Änderungsprotokoll unverändert[\s\S]{0,40}/.test(lage2.text) && lage2.text.includes("keiner verändert, entfernt oder eingeschoben"), "Kettenprüfung erscheint nicht als geprüft");
} catch (e) {
  fehler.push(`Abbruch: ${(e as Error).message}`);
} finally {
  if (materialId) await db.material.deleteMany({ where: { id: materialId } });
  const ids = (await db.benutzer.findMany({ where: { email: { in: mails } }, select: { id: true } })).map((b) => b.id);
  await db.benutzer.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}

if (fehler.length) {
  for (const f of fehler) console.error("FEHLER:", f);
  console.error(`\n${fehler.length} von ${schritte} Prüfungen fehlgeschlagen.`);
  process.exit(1);
}
console.log(`Freigabe-Test ok: ${schritte} Prüfungen (Bestätigung vor Exporten, Notfall-Codes, Einkaufspreise, Sitzungsgrenze, Sicherheitslage).`);
