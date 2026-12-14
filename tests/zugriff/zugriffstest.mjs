#!/usr/bin/env node
// Zugriffsschutz-Regressionstest (ASVS V8): ruft JEDE Seite, JEDE API-Route und JEDE Server-Aktion
// als anonymer Besucher, mit halber Anmeldung (Passwort ok, 2FA fehlt) und mit jeder Rolle auf und
// vergleicht das Ergebnis mit tests/zugriff/erwartung.json.
//
//   Nur gegen eine lokale Test-Instanz mit Testdatenbank! Der Test legt 4 Test-Benutzer
//   (…@example.invalid) samt Sitzungen an und löscht sie am Ende wieder.
//
//   ZUGRIFFSTEST_ERLAUBT=ja BASIS_URL=http://localhost:3000 node tests/zugriff/zugriffstest.mjs
//   node tests/zugriff/zugriffstest.mjs --vorschlag   → Vorschlag für erwartung.json aus dem Quelltext
//
// Neue Seite/Route/Aktion ohne Eintrag in erwartung.json = Test schlägt fehl ("Deny by Default":
// jede neue Route braucht eine bewusste Entscheidung, wer sie aufrufen darf).
// Server-Aktionen werden nur mit Rollen aufgerufen, die sie NICHT dürfen (keine Seiteneffekte).

import { createHash, randomBytes } from "node:crypto";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";

const WURZEL = path.resolve(import.meta.dirname, "../..");
const ERWARTUNG_DATEI = path.join(import.meta.dirname, "erwartung.json");
const PLATZHALTER = "zugriffstest0nicht0vorhanden";
const STUFEN = ["oeffentlich", "dienst", "angemeldet", "bearbeiten", "draussen", "admin", "weiterleitung"];

// ---------- Quelltext durchsuchen ----------
function dateien(ordner, name) {
  const out = [];
  for (const e of readdirSync(ordner)) {
    const p = path.join(ordner, e);
    if (statSync(p).isDirectory()) out.push(...dateien(p, name));
    else if (e === name) out.push(p);
  }
  return out;
}
const lies = (p) => readFileSync(p, "utf8");
const urlAus = (rel) =>
  "/" + rel.split(path.sep).filter((s) => !/^\(.*\)$/.test(s)).join("/").replace(/\/?$/, "");
const mitPlatzhalter = (url) => url.replace(/\[[^\]]+\]/g, PLATZHALTER) || "/";

function stufeAusText(t, seite = false) {
  const r = t.match(/(?:requireBenutzer|apiBenutzer|requireSitzung|apiSitzung|requireBestaetigung|apiBestaetigung)\(([^)]*)\)/);
  if (r) return r[1].includes("NUR_ADMIN") ? "admin" : r[1].includes("DARF_BEARBEITEN") ? "bearbeiten" : r[1].includes("DRAUSSEN") ? "draussen" : "angemeldet";
  if (/dienstPruefen|geheimOk|CRON_SECRET|signaturOk|macOk|WHATSAPP_VERIFY_TOKEN/.test(t)) return "dienst";
  if (/rolle\s*!==\s*"ADMIN"/.test(t)) return "admin";
  if (/rolle\s*===\s*"MONTEUR"/.test(t)) return "bearbeiten";
  if (/getSitzung\(\)/.test(t)) return "angemeldet";
  if (seite && /\bredirect\(/.test(t) && !/\bdb\./.test(t)) return "weiterleitung";
  return "oeffentlich";
}

function seitenAusQuelle() {
  const app = path.join(WURZEL, "src/app");
  const m = {};
  for (const f of dateien(app, "page.tsx")) m[urlAus(path.relative(app, path.dirname(f)))] = stufeAusText(lies(f), true);
  return m;
}

function apiAusQuelle() {
  const app = path.join(WURZEL, "src/app");
  const m = {};
  for (const f of dateien(path.join(app, "api"), "route.ts")) {
    const t = lies(f);
    const url = urlAus(path.relative(app, path.dirname(f)));
    for (const [, art] of t.matchAll(/export (?:async )?function (GET|POST|PUT|PATCH|DELETE)\b/g)) m[`${art} ${url}`] = stufeAusText(t);
  }
  return m;
}

function aktionenAusQuelle() {
  const m = {};
  const kandidaten = [...dateien(path.join(WURZEL, "src"), "actions.ts"), ...dateien(path.join(WURZEL, "src"), "aktion.ts")];
  const ordner = path.join(WURZEL, "src/lib/aktionen");
  if (existsSync(ordner)) kandidaten.push(...readdirSync(ordner).filter((d) => d.endsWith(".ts")).map((d) => path.join(ordner, d)));
  for (const f of kandidaten) {
    const t = lies(f);
    if (!/^["']use server["']/m.test(t)) continue;
    // Alle Funktionen der Datei, damit auch Prüfungen in Hilfsfunktionen (z. B. statusWechseln) erkannt werden.
    const bloecke = {};
    for (const teil of t.split(/(?=^(?:export )?async function )/m)) {
      const n = teil.match(/^(export )?async function (\w+)/);
      if (n) bloecke[n[2]] = { text: teil, export: Boolean(n[1]) };
    }
    const stufeVon = (name, besucht = new Set()) => {
      besucht.add(name);
      const eigen = stufeAusText(bloecke[name].text);
      if (eigen !== "oeffentlich") return eigen;
      for (const [, aufruf] of bloecke[name].text.matchAll(/\b(\w+)\(/g))
        if (bloecke[aufruf] && !besucht.has(aufruf)) {
          const s = stufeVon(aufruf, besucht);
          if (s !== "oeffentlich") return s;
        }
      return eigen;
    };
    for (const [name, b] of Object.entries(bloecke))
      if (b.export) m[`${path.relative(WURZEL, f).split(path.sep).join("/")}#${name}`] = stufeVon(name);
  }
  return m;
}

const quelle = () => ({ seiten: seitenAusQuelle(), api: apiAusQuelle(), aktionen: aktionenAusQuelle() });

if (process.argv.includes("--vorschlag")) {
  console.log(JSON.stringify(quelle(), null, 2));
  process.exit(0);
}

// ---------- Sicherheitsriegel: nie gegen den echten Server ----------
const BASIS = process.env.BASIS_URL ?? "http://localhost:3000";
const host = new URL(BASIS).hostname;
if (process.env.ZUGRIFFSTEST_ERLAUBT !== "ja" || !["localhost", "127.0.0.1", "::1"].includes(host)) {
  console.error("Abbruch: nur mit ZUGRIFFSTEST_ERLAUBT=ja gegen localhost (Testinstanz mit Testdatenbank).");
  process.exit(2);
}
const dbUrl = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1|postgres|db)(:\d+)?\//.test(dbUrl)) {
  console.error("Abbruch: DATABASE_URL zeigt nicht auf eine lokale Testdatenbank.");
  process.exit(2);
}

// ---------- Erwartung prüfen (vollständig?) ----------
const erwartung = JSON.parse(lies(ERWARTUNG_DATEI));
const gefunden = quelle();
const fehler = [];
const hinweise = [];
for (const art of ["seiten", "api", "aktionen"]) {
  for (const k of Object.keys(gefunden[art])) {
    const soll = erwartung[art]?.[k];
    if (!soll) fehler.push(`Kein Eintrag in erwartung.json (${art}): ${k}  (Quelltext deutet auf "${gefunden[art][k]}")`);
    else if (!STUFEN.includes(soll)) fehler.push(`Unbekannte Stufe "${soll}" für ${k}`);
    else if (soll !== gefunden[art][k]) hinweise.push(`${art} ${k}: erwartet "${soll}", Quelltext deutet auf "${gefunden[art][k]}"`);
  }
  for (const k of Object.keys(erwartung[art] ?? {})) if (!(k in gefunden[art])) hinweise.push(`Veralteter Eintrag (${art}): ${k}`);
}

// ---------- Test-Benutzer und Sitzungen ----------
const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const ROLLEN = { ADMIN: "ADMIN", BUERO: "BUERO", MONTEUR: "MONTEUR" };
const sitzungen = {};
const testMails = [];

async function anlegen(name, rolle, zweiFaktorOk) {
  const email = `zugriffstest-${name}@example.invalid`;
  testMails.push(email);
  await db.benutzer.deleteMany({ where: { email } });
  const b = await db.benutzer.create({
    data: { email, name: `Zugriffstest ${name}`, rolle, passwortHash: "kein-login-moeglich", totpAktiv: true },
  });
  const token = randomBytes(32).toString("base64url");
  await db.sitzung.create({
    data: { tokenHash: sha256(token), benutzerId: b.id, zweiFaktorOk, laeuftAbAm: new Date(Date.now() + 3600_000) },
  });
  return token;
}

// Erwartetes Verhalten je Besucher und Stufe
const BESUCHER = ["anonym", "ohne2fa", "MONTEUR", "BUERO", "ADMIN"];
function darf(besucher, stufe) {
  if (stufe === "oeffentlich") return true;
  if (stufe === "dienst") return false; // Maschinen-Schnittstellen: ohne Schlüssel nie
  if (besucher === "anonym" || besucher === "ohne2fa") return false;
  if (stufe === "angemeldet") return true;
  if (stufe === "bearbeiten") return besucher !== "MONTEUR";
  if (stufe === "draussen") return besucher !== "BUERO";
  return besucher === "ADMIN";
}
const ZIEL = { anonym: "/login", ohne2fa: "/login/code", MONTEUR: "/?keinZugriff=1", BUERO: "/?keinZugriff=1", ADMIN: "/?keinZugriff=1" };

function kopf(besucher) {
  const h = { "user-agent": "oz-zugriffstest" };
  const t = sitzungen[besucher];
  if (t) h.cookie = `__Host-oz_sitzung=${t}; oz_sitzung=${t}`;
  return h;
}
const pfadVon = (loc) => {
  if (!loc) return "";
  const u = new URL(loc, BASIS);
  return u.pathname + u.search;
};

let geprueft = 0;
async function seiteTesten(url, stufe, besucher) {
  const dynamisch = url.includes("[");
  const res = await fetch(BASIS + mitPlatzhalter(url), { headers: kopf(besucher), redirect: "manual" });
  await res.arrayBuffer();
  geprueft++;
  const ziel = pfadVon(res.headers.get("location"));
  if (stufe === "weiterleitung") {
    // Alte Adressen: liefern selbst nie Inhalt, nur eine Weiterleitung innerhalb der Seite (das Ziel prüft die Rechte).
    const intern = res.headers.get("location") && new URL(res.headers.get("location"), BASIS).origin === new URL(BASIS).origin;
    if (!((res.status >= 300 && res.status < 400 && intern) || (dynamisch && res.status === 404)))
      fehler.push(`Seite ${url} als ${besucher}: erwartet interne Weiterleitung, bekommen ${res.status} ${ziel}`);
    return;
  }
  if (darf(besucher, stufe)) {
    if (url.startsWith("/login")) return; // Login-Seiten leiten je nach Zustand weiter
    if (!dynamisch && res.status !== 200) fehler.push(`Seite ${url} als ${besucher}: erwartet 200, bekommen ${res.status} ${ziel}`);
    return;
  }
  const ok = (res.status >= 300 && res.status < 400 && ziel === ZIEL[besucher]) || (dynamisch && res.status === 404);
  if (!ok) fehler.push(`Seite ${url} als ${besucher}: NICHT gesperrt (Status ${res.status} ${ziel})`);
}

async function apiTesten(schluessel, stufe, besucher) {
  const [art, url] = schluessel.split(" ");
  if (darf(besucher, stufe)) return; // erlaubte Aufrufe hier nicht ausführen (Exporte, Schreibzugriffe)
  const init = { method: art, headers: { ...kopf(besucher) }, redirect: "manual" };
  if (art !== "GET") {
    init.headers["content-type"] = "application/json";
    init.body = "{}";
  }
  const res = await fetch(BASIS + mitPlatzhalter(url), init);
  await res.arrayBuffer();
  geprueft++;
  const ziel = pfadVon(res.headers.get("location"));
  const gesperrt = [401, 403, 404, 405].includes(res.status) || (res.status >= 300 && res.status < 400 && ziel === ZIEL[besucher]);
  if (!gesperrt) fehler.push(`API ${schluessel} als ${besucher}: NICHT gesperrt (Status ${res.status} ${ziel})`);
}

function aktionsListe() {
  const datei = path.join(WURZEL, ".next/server/server-reference-manifest.json");
  if (!existsSync(datei)) throw new Error("Kein Build gefunden (.next). Erst `npm run build`.");
  const node = JSON.parse(lies(datei)).node;
  return Object.entries(node).map(([id, v]) => {
    const seite = Object.keys(v.workers).find((w) => w.endsWith("/page")) ?? "app/page";
    return { id, schluessel: `${v.filename}#${v.exportedName}`, seite: mitPlatzhalter(urlAus(seite.replace(/^app\//, "").replace(/\/?page$/, "")) || "/") };
  });
}

async function aktionTesten(a, stufe, besucher) {
  if (darf(besucher, stufe)) return; // nur verbotene Aufrufe: keine Seiteneffekte
  const res = await fetch(BASIS + a.seite, {
    method: "POST",
    headers: { ...kopf(besucher), "next-action": a.id, "content-type": "text/plain;charset=UTF-8", origin: new URL(BASIS).origin, accept: "text/x-component" },
    body: "[]",
    redirect: "manual",
  });
  await res.arrayBuffer();
  geprueft++;
  const ziel = (res.headers.get("x-action-redirect") ?? "").split(";")[0];
  if (ziel !== ZIEL[besucher]) fehler.push(`Aktion ${a.schluessel} als ${besucher}: NICHT gesperrt (Status ${res.status}, Weiterleitung "${ziel}")`);
}

async function inReihe(aufgaben, parallel = 4) {
  let i = 0;
  await Promise.all(Array.from({ length: parallel }, async () => { while (i < aufgaben.length) await aufgaben[i++](); }));
}

try {
  sitzungen.ohne2fa = await anlegen("ohne2fa", ROLLEN.ADMIN, false);
  for (const r of Object.keys(ROLLEN)) sitzungen[r] = await anlegen(r.toLowerCase(), r, true);

  const aufgaben = [];
  for (const b of BESUCHER) {
    for (const [url, stufe] of Object.entries(erwartung.seiten)) if (url in gefunden.seiten) aufgaben.push(() => seiteTesten(url, stufe, b));
    for (const [k, stufe] of Object.entries(erwartung.api)) if (k in gefunden.api) aufgaben.push(() => apiTesten(k, stufe, b));
    for (const a of aktionsListe()) {
      const stufe = erwartung.aktionen[a.schluessel];
      if (stufe) aufgaben.push(() => aktionTesten(a, stufe, b));
      else if (b === "anonym") fehler.push(`Aktion im Build ohne Eintrag in erwartung.json: ${a.schluessel}`);
    }
  }
  await inReihe(aufgaben);
} finally {
  await db.benutzer.deleteMany({ where: { email: { in: testMails } } });
  await db.$disconnect();
}

for (const h of hinweise) console.log("Hinweis: " + h);
if (fehler.length) {
  for (const f of fehler) console.log("FEHLER: " + f);
  console.log(`\n${fehler.length} Fehler bei ${geprueft} Aufrufen.`);
  process.exit(1);
}
console.log(`Zugriffsschutz ok: ${geprueft} Aufrufe geprüft (Seiten, API, Server-Aktionen × anonym, ohne 2FA, Monteur, Büro, Admin).`);
