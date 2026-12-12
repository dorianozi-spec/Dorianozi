// OZ Kältetechnik – Sicherheits-Check von außen für Webseite und CRM (nur lesen, nichts ändern).
// Ohne Zusatzpakete, nur Node.js (ab Version 18):   node deploy/sicherheitscheck.mjs
// Prüft: HTTPS/TLS-Versionen und Zertifikat, Weiterleitung http → https, Sicherheits-Header
// (Clickjacking, CSP, HSTS …), versteckte Dateien, Zugriffsschutz der Schnittstellen, CORS,
// Schutz der Anmeldung gegen fremde Webseiten (CSRF), Ausgabe-Kodierung (XSS-Probe), Bot-Schutz
// im Formular und die Begrenzung je Absender am Server.
// Ergebnis: Konsole + sicherheitscheck-ergebnis.json

import tls from "node:tls";
import http from "node:http";
import https from "node:https";
import { writeFileSync } from "node:fs";

const WEB = process.env.WEB_HOST ?? "oz-kaelte.de";
const CRM = process.env.CRM_HOST ?? "crm.oz-kaelte.de";
const ergebnis = { zeit: new Date().toISOString(), punkte: [] };
const punkt = (bereich, name, ok, info = "") => {
  ergebnis.punkte.push({ bereich, name, ok, info });
  console.log(`${ok === true ? "✔" : ok === false ? "✖" : "•"} [${bereich}] ${name}${info ? ` – ${info}` : ""}`);
};

function tlsVersuch(host, version) {
  return new Promise((resolve) => {
    const s = tls.connect({
      host, port: 443, servername: host, minVersion: version, maxVersion: version,
      ciphers: version === "TLSv1" || version === "TLSv1.1" ? "DEFAULT@SECLEVEL=0" : undefined, timeout: 8000,
    }, () => {
      const cert = s.getPeerCertificate();
      resolve({ ok: true, protokoll: s.getProtocol(), cipher: s.getCipher()?.name, cert, autorisiert: s.authorized, fehler: s.authorizationError });
      s.end();
    });
    s.on("error", (e) => resolve({ ok: false, fehler: e.code ?? e.message }));
    s.on("timeout", () => { s.destroy(); resolve({ ok: false, fehler: "Zeitüberschreitung" }); });
  });
}

function hole(url, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const mod = url.startsWith("https") ? https : http;
    const req = mod.request(url, { method, headers: { "User-Agent": "OZ-Sicherheitscheck/1.0", ...headers }, timeout: 10000 }, (res) => {
      const teile = [];
      res.on("data", (c) => teile.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(teile).toString("utf8") }));
    });
    req.on("error", (e) => resolve({ status: 0, headers: {}, body: "", fehler: e.code ?? e.message }));
    req.on("timeout", () => req.destroy(new Error("Zeitüberschreitung")));
    if (body) req.write(body);
    req.end();
  });
}

// ---------- 1. HTTPS / TLS ----------
for (const host of [WEB, CRM]) {
  for (const v of ["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3"]) {
    const r = await tlsVersuch(host, v);
    const soll = v === "TLSv1.2" || v === "TLSv1.3";
    punkt("TLS", `${host} ${v.replace("TLSv", "TLS ")}`, r.ok === soll, r.ok ? `angenommen (${r.cipher})` : `abgelehnt (${r.fehler})`);
    if (v === "TLSv1.3" && r.ok) {
      const tage = Math.round((new Date(r.cert.valid_to) - Date.now()) / 86400000);
      punkt("TLS", `${host} Zertifikat`, r.autorisiert && tage > 14, `${r.cert.issuer?.O ?? ""} ${r.cert.issuer?.CN ?? ""}, gültig bis ${r.cert.valid_to} (${tage} Tage), vertrauenswürdig: ${r.autorisiert ? "ja" : r.fehler}`);
    }
  }
  const h = await hole(`http://${host}/`);
  punkt("TLS", `${host} http → https`, [301, 302, 307, 308].includes(h.status) && String(h.headers.location ?? "").startsWith("https://"), `HTTP ${h.status} → ${h.headers.location ?? "-"}`);
}
{
  const w = await hole(`https://www.${WEB}/kontakt`);
  punkt("TLS", `www.${WEB} → ${WEB}`, [301, 308].includes(w.status) && String(w.headers.location ?? "").startsWith(`https://${WEB}/`), `HTTP ${w.status} → ${w.headers.location ?? "-"}`);
}

// ---------- 2. Sicherheits-Header (Clickjacking, CSP, HSTS …) ----------
const HEADER = ["strict-transport-security", "content-security-policy", "x-frame-options", "x-content-type-options", "referrer-policy", "permissions-policy"];
for (const url of [`https://${WEB}/`, `https://${WEB}/kontakt`, `https://${CRM}/login`, `https://${CRM}/anfrage`]) {
  const r = await hole(url);
  const fehlt = HEADER.filter((k) => !r.headers[k]);
  punkt("Header", `${url} (HTTP ${r.status})`, fehlt.length === 0, fehlt.length ? `fehlt: ${fehlt.join(", ")}` : "alle 6 Sicherheits-Header da");
  const csp = String(r.headers["content-security-policy"] ?? "");
  const xfo = String(r.headers["x-frame-options"] ?? "");
  punkt("Clickjacking", url, /frame-ancestors/.test(csp) || /deny|sameorigin/i.test(xfo), `X-Frame-Options: ${xfo || "-"}; CSP frame-ancestors: ${csp.match(/frame-ancestors [^;]+/)?.[0] ?? "-"}`);
  const verraet = ["server", "x-powered-by", "via"].filter((k) => r.headers[k]).map((k) => `${k}: ${r.headers[k]}`);
  punkt("Header", `${url} verrät Technik`, verraet.length === 0 ? true : null, verraet.join("; ") || "nichts");
  ergebnis[`header ${url}`] = Object.fromEntries(HEADER.concat("server", "x-powered-by", "via", "cache-control").map((k) => [k, r.headers[k] ?? null]));
}

// ---------- 3. Versteckte Dateien dürfen nicht abrufbar sein ----------
for (const [host, pfade] of [[WEB, ["/.env", "/.git/config", "/Caddyfile", "/Dockerfile", "/LIESMICH.md", "/bild-prompts.txt", "/.htaccess", "/bald/"]], [CRM, ["/.env", "/.git/config", "/package.json", "/prisma/schema.prisma", "/.next/BUILD_ID"]]]) {
  for (const p of pfade) {
    const r = await hole(`https://${host}${p}`);
    punkt("Dateien", `${host}${p}`, r.status === 404 || r.status === 403 || (r.status >= 300 && r.status < 400 && /login/.test(r.headers.location ?? "")), `HTTP ${r.status}`);
  }
}

// ---------- 4. Zugriffsschutz (ohne Anmeldung kein Zugriff) ----------
for (const p of ["/", "/kunden", "/personal", "/finanzen", "/benutzer"]) {
  const r = await hole(`https://${CRM}${p}`);
  const zuLogin = r.status >= 300 && r.status < 400 && /\/login/.test(r.headers.location ?? "");
  punkt("Zugriff", `CRM ${p} ohne Anmeldung`, zuLogin || r.status === 401 || r.status === 403, zuLogin ? "→ Anmeldeseite" : `HTTP ${r.status}`);
}
for (const p of ["/api/export/lexware", "/api/zeiten/export", "/api/kunden/test/auskunft", "/api/dateien/ausgabe/test", "/api/bewerbung/test/datei", "/api/protokolle/test/pdf", "/api/cron/posteingang", "/api/telefon/falsch", "/api/telematik/falsch"]) {
  const r = await hole(`https://${CRM}${p}`);
  const zuLogin = r.status >= 300 && r.status < 400 && /\/login/.test(r.headers.location ?? "");
  punkt("Zugriff", `Schnittstelle ${p}`, zuLogin || [401, 403, 404, 405].includes(r.status), zuLogin ? "→ Anmeldeseite" : `HTTP ${r.status}`);
}

// ---------- 5. CORS: Nur die eigene Webseite darf Anfragen per Skript schicken ----------
for (const [origin, darf] of [[`https://${WEB}`, true], ["https://boese-seite.example", false]]) {
  const r = await hole(`https://${CRM}/api/lead`, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "POST" } });
  const acao = r.headers["access-control-allow-origin"];
  punkt("Zugriff", `CORS /api/lead von ${origin}`, darf ? acao === origin : !acao, `Access-Control-Allow-Origin: ${acao ?? "-"}`);
}

// ---------- 6. CSRF: Anmeldeformular von fremder Webseite abschicken ----------
{
  const seite = await hole(`https://${CRM}/login`);
  const form = seite.body.match(/<form[\s\S]*?<\/form>/)?.[0] ?? "";
  const dec = (s) => s.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const felder = [...form.matchAll(/<input\b[^>]*type="hidden"[^>]*>/g)].map((t) => [dec(t[0].match(/name="([^"]*)"/)?.[1] ?? ""), dec(t[0].match(/value="([^"]*)"/)?.[1] ?? "")]);
  const grenze = "----OZCheck" + Date.now();
  const body = [...felder, ["email", "csrf-probe@example.invalid"], ["passwort", "falsch-falsch-123"]].map(([k, v]) => `--${grenze}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join("") + `--${grenze}--\r\n`;
  const r = await hole(`https://${CRM}/login`, { method: "POST", body, headers: { "Content-Type": `multipart/form-data; boundary=${grenze}`, Origin: "https://boese-seite.example" } });
  const ausgefuehrt = /Passwort ist falsch|Internetanschluss/.test(r.body);
  punkt("Zugriff", "CSRF: Anmeldung von fremder Webseite", !ausgefuehrt, ausgefuehrt ? "wurde AUSGEFÜHRT" : `abgewiesen (HTTP ${r.status})`);
}

// ---------- 7. Ausgabe-Kodierung: eingeschleuster Code darf nicht als Code zurückkommen ----------
{
  const probe = `<script>alert("oz")</script><img src=x onerror=alert(1)>`;
  for (const url of [`https://${CRM}/anfrage?fehler=${encodeURIComponent(probe)}`, `https://${CRM}/login?fehler=${encodeURIComponent(probe)}`, `https://${WEB}/${encodeURIComponent(probe)}`]) {
    const r = await hole(url);
    const roh = r.body.includes(`<script>alert("oz")</script>`) || r.body.includes("<img src=x onerror=alert(1)>");
    punkt("Ausgabe", `XSS-Probe ${url.split("?")[0]}`, !roh, roh ? "Code kommt UNVERÄNDERT zurück" : `sicher kodiert bzw. nicht angezeigt (HTTP ${r.status})`);
  }
}

// ---------- 8. Bot-Schutz im Webseiten-Formular ----------
{
  const r = await hole(`https://${WEB}/kontakt`);
  punkt("Bots", "Honigtopf-Feld im Anfrageformular", /name="(website|homepage)"/.test(r.body), /name="(website|homepage)"/.test(r.body) ? "vorhanden" : "nicht gefunden");
  punkt("Bots", "Ausfüllzeit-Prüfung im Anfrageformular", /name="_t"/.test(r.body) || /_t/.test(r.body), /name="_t"/.test(r.body) ? "vorhanden" : "per Skript");
}

// ---------- 9. Begrenzung je Absender am Server (Caddy) ----------
// 35 schnelle Anmelde-Aufrufe ohne Zugangsdaten (zählen nicht als Fehlversuch für ein Konto).
{
  const codes = {};
  for (let i = 0; i < 35; i++) {
    const r = await hole(`https://${CRM}/login/code`, { method: "POST", headers: { Origin: `https://${CRM}` } });
    codes[r.status] = (codes[r.status] ?? 0) + 1;
  }
  punkt("Begrenzung", "Server bremst schnelle Anmelde-Aufrufe (35 in Folge)", (codes[429] ?? 0) > 0, `Antworten: ${JSON.stringify(codes)}`);
}

const schlecht = ergebnis.punkte.filter((p) => p.ok === false);
console.log(`\n${ergebnis.punkte.length} Prüfungen, davon ${schlecht.length} nicht in Ordnung.`);
writeFileSync("sicherheitscheck-ergebnis.json", JSON.stringify(ergebnis, null, 2));
console.log("Ergebnis gespeichert in sicherheitscheck-ergebnis.json");
