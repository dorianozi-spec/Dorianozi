// OZ Kältetechnik – kontrollierter Lasttest für Webseite und CRM
// Ohne Zusatzpakete, nur Node.js (ab Version 18).
//
//   node deploy/lasttest.mjs            alles nacheinander (ca. 10 Minuten)
//   node deploy/lasttest.mjs web        nur Webseite (HTML-Seiten)
//   node deploy/lasttest.mjs voll       nur Webseite mit allen Bildern/Schriften
//   node deploy/lasttest.mjs crm        nur CRM-Anmeldeseite
//   node deploy/lasttest.mjs login      nur Login-Schutz (falsche Anmeldungen mit erfundener Adresse)
//   node deploy/lasttest.mjs formular   nur Anfrageformular-Schutz
//   node deploy/lasttest.mjs check      nur kurzer Gesundheitscheck
//
// Sicherheit: gestuft (10 → 50 → 200), kurze Dauer, Pausen dazwischen. Die nächste Stufe
// läuft nur, wenn die vorige gesund war (Fehler < 5 %, 95 % der Antworten < 5 s) und das CRM
// danach normal antwortet. Es werden KEINE Daten im CRM angelegt: Login nur mit einer
// erfundenen Adresse (kein echtes Konto wird gesperrt), Formular nur mit unvollständigen Daten.
//
// Ziele lassen sich für einen Probelauf ändern: WEB=http://localhost:8080 CRM=http://localhost:3000

import http from "node:http";
import https from "node:https";
import zlib from "node:zlib";
import { writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const WEB = (process.env.WEB ?? "https://oz-kaelte.de").replace(/\/$/, "");
const CRM = (process.env.CRM ?? "https://crm.oz-kaelte.de").replace(/\/$/, "");
const DAUER = Number(process.env.DAUER ?? 20) * 1000; // Sekunden je Stufe
const PAUSE = Number(process.env.PAUSE ?? 10) * 1000;
const TIMEOUT = 15000;
const STUFEN = (process.env.STUFEN ?? "10,50,200").split(",").map(Number);

const WEBSEITEN = [
  "/", "/privat", "/gewerbe", "/klimaanlage", "/luft-luft-waermepumpe", "/co2-kaelteanlagen",
  "/kuehlzellen", "/klimaanlage-castrop-rauxel", "/klimaanlage-dortmund", "/klimaanlage-recklinghausen",
  "/einsatzgebiet", "/karriere", "/kontakt", "/ueber-uns", "/impressum", "/lebensmittelhandel",
];

const ergebnisse = { gestartet: new Date().toISOString(), web: WEB, crm: CRM, dauerSek: DAUER / 1000, teile: [] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- HTTP ----------
function agentFuer(url, max) {
  const A = url.startsWith("https") ? https.Agent : http.Agent;
  return new A({ keepAlive: true, maxSockets: max, maxFreeSockets: max });
}

/** Eine Anfrage. Ergebnis: { status, ms, bytes, body?, headers, fehler? } */
function anfrage(url, { method = "GET", headers = {}, body, agent, text = false } = {}) {
  return new Promise((resolve) => {
    const start = performance.now();
    const mod = url.startsWith("https") ? https : http;
    let fertig = false;
    const ende = (r) => { if (!fertig) { fertig = true; resolve({ ms: performance.now() - start, ...r }); } };
    const req = mod.request(url, {
      method, agent,
      headers: { "User-Agent": "OZ-Lasttest/1.0", "Accept-Encoding": "gzip, br", Accept: "text/html,*/*", ...headers },
    }, (res) => {
      const teile = [];
      let bytes = 0;
      res.on("data", (c) => { bytes += c.length; if (text) teile.push(c); });
      res.on("end", () => {
        let inhalt;
        if (text) {
          let buf = Buffer.concat(teile);
          try {
            const enc = res.headers["content-encoding"];
            if (enc === "gzip") buf = zlib.gunzipSync(buf);
            else if (enc === "br") buf = zlib.brotliDecompressSync(buf);
            else if (enc === "zstd" && zlib.zstdDecompressSync) buf = zlib.zstdDecompressSync(buf);
          } catch { /* Rohdaten behalten */ }
          inhalt = buf.toString("utf8");
        }
        ende({ status: res.statusCode, bytes, body: inhalt, headers: res.headers });
      });
      res.on("error", (e) => ende({ status: 0, bytes, fehler: e.code ?? e.message }));
    });
    req.setTimeout(TIMEOUT, () => { req.destroy(new Error("TIMEOUT")); });
    req.on("error", (e) => ende({ status: 0, bytes: 0, fehler: e.message === "TIMEOUT" ? "Zeitüberschreitung" : (e.code ?? e.message) }));
    if (body) req.write(body);
    req.end();
  });
}

// ---------- Auswertung ----------
const perz = (sortiert, p) => (sortiert.length ? sortiert[Math.min(sortiert.length - 1, Math.floor((p / 100) * sortiert.length))] : 0);

function auswerten(name, nutzer, messungen, sekunden, okFn) {
  const ms = messungen.map((m) => m.ms).sort((a, b) => a - b);
  const ok = messungen.filter(okFn).length;
  const fehlerArten = {};
  for (const m of messungen) if (!okFn(m)) { const k = m.fehler ?? `HTTP ${m.status}`; fehlerArten[k] = (fehlerArten[k] ?? 0) + 1; }
  const bytes = messungen.reduce((s, m) => s + (m.bytes ?? 0), 0);
  const r = {
    name, nutzer, anfragen: messungen.length,
    proSekunde: +(messungen.length / sekunden).toFixed(1),
    fehlerProzent: messungen.length ? +((100 * (messungen.length - ok)) / messungen.length).toFixed(2) : 100,
    fehlerArten,
    ms: { median: Math.round(perz(ms, 50)), p95: Math.round(perz(ms, 95)), p99: Math.round(perz(ms, 99)), max: Math.round(ms.at(-1) ?? 0) },
    mbitProSekunde: +((bytes * 8) / sekunden / 1e6).toFixed(1),
  };
  r.gesund = r.fehlerProzent < 5 && r.ms.p95 < 5000;
  const fa = Object.keys(fehlerArten).length ? "  Fehler: " + JSON.stringify(fehlerArten) : "";
  console.log(
    `  ${String(nutzer).padStart(4)} gleichzeitig | ${String(r.anfragen).padStart(6)} Anfragen | ${String(r.proSekunde).padStart(6)}/s | ` +
    `Fehler ${String(r.fehlerProzent).padStart(5)} % | Antwortzeit Median ${r.ms.median} ms, 95 % unter ${r.ms.p95} ms, max ${r.ms.max} ms | ${r.mbitProSekunde} Mbit/s` + fa,
  );
  return r;
}

/** n virtuelle Nutzer arbeiten `dauer` ms lang ohne Pause ihre Aufgabe ab. */
async function stufe(n, dauer, aufgabe) {
  const messungen = [];
  const bis = Date.now() + dauer;
  const start = performance.now();
  await Promise.all(Array.from({ length: n }, async (_, i) => {
    await sleep((i / n) * 1000); // in der ersten Sekunde gleichmäßig hochfahren
    while (Date.now() < bis) messungen.push(...[].concat(await aufgabe(i)));
  }));
  return { messungen, sekunden: (performance.now() - start) / 1000 };
}

async function crmGesund() {
  for (let versuch = 1; versuch <= 3; versuch++) {
    const r = await anfrage(`${CRM}/login`, { agent: false });
    const w = await anfrage(`${WEB}/`, { agent: false });
    if (r.status === 200 && r.ms < 5000 && w.status === 200) return { ok: true, crmMs: Math.round(r.ms), webMs: Math.round(w.ms) };
    console.log(`  ! Gesundheitscheck ${versuch}/3: CRM ${r.status || r.fehler} (${Math.round(r.ms)} ms), Webseite ${w.status || w.fehler}. Warte 30 s …`);
    await sleep(30000);
  }
  return { ok: false };
}

async function gestuft(titel, url, aufgabeFabrik, okFn, stufen = STUFEN) {
  console.log(`\n▶ ${titel}`);
  const teil = { titel, stufen: [] };
  ergebnisse.teile.push(teil);
  for (const n of stufen) {
    const agent = agentFuer(url, n);
    const { messungen, sekunden } = await stufe(n, DAUER, aufgabeFabrik(agent));
    agent.destroy();
    const r = auswerten(titel, n, messungen, sekunden, okFn);
    teil.stufen.push(r);
    speichern();
    await sleep(PAUSE);
    const g = await crmGesund();
    r.danachGesund = g;
    if (!g.ok) { console.log("  ✖ CRM antwortet nicht normal. Test wird zum Schutz beendet."); teil.abbruch = "CRM nach Stufe nicht gesund"; speichern(); return false; }
    if (!r.gesund) { console.log("  ■ Grenze erreicht (zu viele Fehler oder zu langsam). Höhere Stufen werden zum Schutz übersprungen."); teil.abbruch = `Grenze bei ${n}`; break; }
  }
  speichern();
  return true;
}

function speichern() {
  ergebnisse.beendet = new Date().toISOString();
  writeFileSync("lasttest-ergebnis.json", JSON.stringify(ergebnisse, null, 2));
}

// ---------- Teil 1: Webseite (HTML-Seiten) ----------
async function teilWeb() {
  return gestuft("Webseite: Seitenaufrufe (nur HTML)", WEB, (agent) => async (i) => {
    const pfad = WEBSEITEN[(Math.random() * WEBSEITEN.length) | 0];
    return anfrage(WEB + pfad, { agent });
  }, (m) => m.status === 200);
}

// ---------- Teil 2: Webseite komplett (Seite + Bilder, Schriften, CSS, JS) ----------
async function dateienDerStartseite() {
  const r = await anfrage(`${WEB}/`, { agent: false, text: true });
  const links = new Set();
  for (const m of (r.body ?? "").matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) if (!/\.(svg|png)$/.test(m[1]) || m[1].includes("logo")) links.add(m[1]);
  for (const m of (r.body ?? "").matchAll(/srcset="([^"]+)"/g)) {
    const mittel = m[1].split(",").map((s) => s.trim().split(" ")[0]).find((s) => s.includes("-800")) ;
    if (mittel) links.add(mittel);
  }
  return [...links];
}

async function teilVoll() {
  const dateien = await dateienDerStartseite();
  console.log(`\n  (Ein kompletter Besuch = Startseite + ${dateien.length} Dateien wie Bilder, Schriften, CSS)`);
  ergebnisse.dateienJeBesuch = dateien.length;
  const stufen = STUFEN.filter((n) => n <= 50); // 200 würde nur den eigenen Internetanschluss messen
  return gestuft("Webseite: komplette Besuche (mit Bildern)", WEB, (agent) => async () => {
    const seite = await anfrage(`${WEB}/`, { agent });
    if (seite.status !== 200) return seite;
    const teile = await Promise.all(dateien.slice(0, 6).map((d) => anfrage(WEB + d, { agent })));
    const rest = await Promise.all(dateien.slice(6).map((d) => anfrage(WEB + d, { agent })));
    const alle = [seite, ...teile, ...rest];
    const schlecht = alle.find((a) => a.status !== 200);
    // Ein Besuch zählt als eine Messung: Gesamtzeit bis alles geladen ist
    return { status: schlecht ? schlecht.status : 200, fehler: schlecht?.fehler, ms: seite.ms + Math.max(...teile.map((t) => t.ms), 0) + Math.max(...rest.map((t) => t.ms), 0), bytes: alle.reduce((s, a) => s + a.bytes, 0) };
  }, (m) => m.status === 200, stufen);
}

// ---------- Teil 3: CRM-Anmeldeseite ----------
async function teilCrm() {
  return gestuft("CRM: Anmeldeseite aufrufen", CRM, (agent) => async () => anfrage(`${CRM}/login`, { agent }), (m) => m.status === 200);
}

// ---------- Teil 4: Login-Schutz ----------
// Falsche Anmeldungen mit einer erfundenen Adresse (gibt es nicht im CRM → kein Konto wird gesperrt,
// kein Eintrag im Protokoll). Gemessen wird: Wie viele Rateversuche pro Sekunde lässt der Server zu,
// und wie stark bremst das die Anmeldeseite für echte Nutzer?
function htmlDecode(s) {
  return s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

async function loginFormular() {
  const r = await anfrage(`${CRM}/login`, { agent: false, text: true });
  const form = (r.body ?? "").match(/<form[\s\S]*?<\/form>/)?.[0] ?? "";
  const felder = [];
  for (const tag of form.matchAll(/<input\b[^>]*>/g)) {
    const t = tag[0];
    if (!/type="hidden"/.test(t)) continue;
    const name = t.match(/name="([^"]*)"/)?.[1];
    if (name) felder.push([htmlDecode(name), htmlDecode(t.match(/value="([^"]*)"/)?.[1] ?? "")]);
  }
  return felder;
}

function multipart(felder) {
  const grenze = "----OZLasttest" + randomBytes(8).toString("hex");
  const body = felder.map(([k, v]) => `--${grenze}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join("") + `--${grenze}--\r\n`;
  return { body, typ: `multipart/form-data; boundary=${grenze}` };
}

async function teilLogin() {
  console.log("\n▶ Login-Schutz: falsche Anmeldungen (erfundene Adresse, kein echtes Konto)");
  const teil = { titel: "Login-Schutz", stufen: [] };
  ergebnisse.teile.push(teil);
  const versteckt = await loginFormular();
  if (!versteckt.length) { console.log("  ! Anmeldeformular nicht gefunden – Teil übersprungen."); teil.abbruch = "Formular nicht gefunden"; return true; }
  const versuch = (agent) => {
    const email = `lasttest-${randomBytes(4).toString("hex")}@example.invalid`;
    const { body, typ } = multipart([...versteckt, ["email", email], ["passwort", "Lasttest-falsch-" + randomBytes(3).toString("hex")]]);
    return anfrage(`${CRM}/login`, { method: "POST", agent, text: true, body, headers: { "Content-Type": typ, Origin: CRM, "Accept-Encoding": "identity" } });
  };
  const probe = await versuch(false);
  const erkannt = (b) => /Passwort ist falsch/.test(b ?? "");
  const gebremst = (b) => /von diesem Internetanschluss/.test(b ?? ""); // Login-Bremse pro Anschluss (ab Dez. 2026)
  teil.probe = { status: probe.status, ms: Math.round(probe.ms), antwortErkannt: erkannt(probe.body) };
  console.log(`  Probe: HTTP ${probe.status}, ${Math.round(probe.ms)} ms, Antwort erkannt: ${erkannt(probe.body) ? "ja (Passwort falsch)" : gebremst(probe.body) ? "ja (Anschluss schon gebremst)" : "NEIN"}`);
  if (!erkannt(probe.body) && !gebremst(probe.body)) { teil.abbruch = "Antwort nicht erkannt"; teil.probeAuszug = (probe.body ?? "").slice(0, 400); speichern(); return true; }

  // Ruhewert der Anmeldeseite
  const ruhe = [];
  for (let i = 0; i < 5; i++) ruhe.push((await anfrage(`${CRM}/login`, { agent: false })).ms);
  teil.anmeldeseiteRuheMs = Math.round(ruhe.sort((a, b) => a - b)[2]);
  console.log(`  Anmeldeseite ohne Last: ${teil.anmeldeseiteRuheMs} ms`);

  for (const n of [5, 20]) {
    const agent = agentFuer(CRM, n);
    // Parallel: ein "echter Nutzer" ruft alle 0,5 s die Anmeldeseite auf
    let laeuft = true;
    const echt = [];
    const beobachter = (async () => { while (laeuft) { echt.push((await anfrage(`${CRM}/login`, { agent: false })).ms); await sleep(500); } })();
    const { messungen, sekunden } = await stufe(n, 15000, () => versuch(agent));
    laeuft = false; await beobachter; agent.destroy();
    const r = auswerten("Login-Schutz", n, messungen, sekunden, (m) => m.status === 200 && (erkannt(m.body) || gebremst(m.body)));
    const gebremstAnzahl = messungen.filter((m) => gebremst(m.body)).length;
    for (const m of messungen) delete m.body;
    echt.sort((a, b) => a - b);
    r.anmeldeseiteWaehrendDessenMs = { median: Math.round(perz(echt, 50)), max: Math.round(echt.at(-1) ?? 0) };
    r.statusCodes = messungen.reduce((o, m) => ((o[m.status] = (o[m.status] ?? 0) + 1), o), {});
    r.gesperrteAntworten = gebremstAnzahl + (r.statusCodes[429] ?? 0);
    r.geprueftePasswoerter = messungen.length - r.gesperrteAntworten;
    console.log(`     → ${messungen.length} Rateversuche in ${sekunden.toFixed(0)} s, davon vom Server abgewiesen (gebremst): ${r.gesperrteAntworten}, tatsächlich geprüft: ${r.geprueftePasswoerter}. ` +
      `Anmeldeseite für echte Nutzer währenddessen: Median ${r.anmeldeseiteWaehrendDessenMs.median} ms, max ${r.anmeldeseiteWaehrendDessenMs.max} ms`);
    teil.stufen.push(r);
    speichern();
    await sleep(PAUSE);
    const g = await crmGesund();
    r.danachGesund = g;
    if (!g.ok) { teil.abbruch = "CRM nach Stufe nicht gesund"; speichern(); return false; }
    if (!r.gesund) { teil.abbruch = `Grenze bei ${n}`; break; }
  }
  speichern();
  return true;
}

// ---------- Teil 5: Anfrageformular-Schutz ----------
// Unvollständige Anfragen (ohne Namen) → das CRM legt nichts an. Erwartet: 5 Antworten
// "Bitte Ihren vollständigen Namen …", ab der 6. "Zu viele Anfragen". Danach Versuch, die Sperre
// mit einer gefälschten Absender-Adresse (X-Forwarded-For) zu umgehen – das muss scheitern.
// Hinweis: Danach nimmt das Formular von diesem Internetanschluss 1 Stunde lang nichts mehr an.
async function teilFormular() {
  console.log("\n▶ Anfrageformular: Schutz vor Massen-Anfragen (unvollständige Testdaten, nichts wird angelegt)");
  const teil = { titel: "Anfrageformular-Schutz", antworten: [] };
  ergebnisse.teile.push(teil);
  const senden = (extra = {}) => anfrage(`${CRM}/api/lead`, {
    method: "POST", agent: false, text: true,
    headers: { "Content-Type": "application/json", Origin: WEB, Accept: "application/json", ...extra },
    body: JSON.stringify({ nachricht: "LASTTEST – bitte ignorieren", telefon: "0000" }),
  });
  for (let i = 1; i <= 8; i++) {
    const r = await senden();
    let text = r.body ?? "";
    try { text = JSON.parse(text).fehler ?? text; } catch { /* */ }
    const art = /Zu viele/.test(text) ? "gesperrt" : /Namen/.test(text) ? "angenommen (abgelehnt wegen fehlendem Namen)" : `anders: HTTP ${r.status} ${text.slice(0, 80)}`;
    teil.antworten.push({ nr: i, status: r.status, art });
    console.log(`  Anfrage ${i}: HTTP ${r.status} → ${art}`);
  }
  for (const ip of ["203.0.113.7", "198.51.100.23", "192.0.2.99"]) {
    const r = await senden({ "X-Forwarded-For": ip, "X-Real-IP": ip });
    let text = r.body ?? "";
    try { text = JSON.parse(text).fehler ?? text; } catch { /* */ }
    const umgangen = !/Zu viele/.test(text);
    teil.antworten.push({ nr: `gefälscht ${ip}`, status: r.status, art: umgangen ? "SPERRE UMGANGEN" : "gesperrt" });
    console.log(`  Mit gefälschter Absender-IP ${ip}: ${umgangen ? "SPERRE UMGANGEN ✖" : "weiterhin gesperrt ✔"}`);
  }
  const gesperrtAb = teil.antworten.find((a) => a.art === "gesperrt")?.nr;
  teil.sperreGreiftAb = gesperrtAb ?? null;
  teil.faelschungUmgehtSperre = teil.antworten.some((a) => a.art === "SPERRE UMGANGEN");
  speichern();
  return true;
}

// ---------- Ablauf ----------
const teile = { web: teilWeb, voll: teilVoll, crm: teilCrm, login: teilLogin, formular: teilFormular };
const wahl = process.argv[2] ?? "alle";

console.log(`OZ Lasttest – Webseite ${WEB}, CRM ${CRM}, Stufen ${STUFEN.join("/")}, je ${DAUER / 1000} s`);
const g0 = await crmGesund();
ergebnisse.vorher = g0;
console.log(`Gesundheitscheck vorher: ${g0.ok ? `ok (CRM ${g0.crmMs} ms, Webseite ${g0.webMs} ms)` : "NICHT OK – Test wird nicht gestartet"}`);
if (!g0.ok) { speichern(); process.exit(1); }
if (wahl !== "check") {
  const liste = wahl === "alle" ? ["web", "voll", "crm", "login", "formular"] : [wahl];
  for (const t of liste) {
    if (!teile[t]) { console.log(`Unbekannter Teil: ${t}`); process.exit(1); }
    const weiter = await teile[t]();
    if (!weiter) break;
  }
}
const g1 = await crmGesund();
ergebnisse.nachher = g1;
speichern();
console.log(`\nGesundheitscheck nachher: ${g1.ok ? `ok (CRM ${g1.crmMs} ms, Webseite ${g1.webMs} ms)` : "NICHT OK"}`);
console.log("Ergebnis gespeichert in lasttest-ergebnis.json");
