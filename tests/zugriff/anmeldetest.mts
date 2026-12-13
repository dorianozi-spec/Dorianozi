// Anmelde-Test gegen eine laufende Testinstanz: echte Formulare, echte Cookies, synthetische Benutzer.
// Prüft: keine Konto-Erkennung, neue Sitzung nach 2FA, 2FA-Code nur einmal, Leerlauf-Abmeldung,
// kurze Frist bis zum Code, Startpasswort muss ersetzt werden.
//
//   ZUGRIFFSTEST_ERLAUBT=ja node node_modules/tsx/dist/cli.mjs tests/zugriff/anmeldetest.mts
//
// Formulare werden wie von einem Browser ohne JavaScript abgeschickt (Next.js "progressive enhancement"):
// versteckte Felder aus dem HTML übernehmen, als multipart/form-data senden.
import { createHash, randomBytes, randomInt } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { encrypt } from "../../src/lib/crypto";
import { generateSecret, totpCode } from "../../src/lib/totp";
import { passwortHash } from "../../src/lib/passwort";
import { LEERLAUF_MINUTEN, VOR_2FA_MINUTEN } from "../../src/lib/sitzung-regeln";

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
// Eigener (erfundener) Absender je Lauf, damit die Login-Bremse pro Anschluss Testläufe nicht vermischt
const IP = `198.51.100.${randomInt(1, 254)}`;
const fehler: string[] = [];
let schritte = 0;
function pruefe(ok: boolean, text: string) {
  schritte++;
  if (!ok) fehler.push(text);
}
const wort = () => randomBytes(4).toString("hex");
const zufallsPasswort = () => `Testlauf ${wort()} Gartenzaun ${wort()} Leiter`;

// ---------- kleiner Browser ohne JavaScript ----------
type Antwort = { status: number; ort: string; html: string; cookie: string | null };
const COOKIE_NAMEN = ["__Host-oz_sitzung", "oz_sitzung"];

async function holen(pfad: string, cookie: string | null, init: RequestInit = {}): Promise<Antwort> {
  const headers = new Headers(init.headers);
  headers.set("x-forwarded-for", IP);
  headers.set("user-agent", "oz-anmeldetest");
  if (cookie) headers.set("cookie", COOKIE_NAMEN.map((n) => `${n}=${cookie}`).join("; "));
  const res = await fetch(BASIS + pfad, { ...init, headers, redirect: "manual" });
  let neu: string | null = null;
  for (const c of res.headers.getSetCookie()) {
    const m = c.match(/^(?:__Host-)?oz_sitzung=([^;]*)/);
    if (m) neu = m[1];
  }
  const ort = res.headers.get("location") ? new URL(res.headers.get("location")!, BASIS).pathname : "";
  return { status: res.status, ort, html: await res.text(), cookie: neu };
}

function versteckteFelder(html: string): [string, string][] {
  const form = html.match(/<form[^>]*>([\s\S]*?)<\/form>/)?.[1] ?? "";
  const felder: [string, string][] = [];
  for (const m of form.matchAll(/<input type="hidden" name="([^"]+)"(?: value="([^"]*)")?\/?>/g))
    felder.push([m[1], (m[2] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")]);
  return felder;
}

/** Seite laden, Formular mit den eigenen Feldern absenden (wie ohne JavaScript). */
async function absenden(pfad: string, cookie: string | null, werte: Record<string, string>): Promise<Antwort> {
  const seite = await holen(pfad, cookie);
  const fd = new FormData();
  for (const [k, v] of versteckteFelder(seite.html)) fd.append(k, v);
  if (![...fd.keys()].some((k) => k.startsWith("$ACTION"))) throw new Error(`Kein Formular auf ${pfad} (Status ${seite.status} ${seite.ort})`);
  for (const [k, v] of Object.entries(werte)) fd.append(k, v);
  return holen(pfad, cookie, { method: "POST", body: fd, headers: { origin: BASIS } });
}

const meldung = (html: string) =>
  (html.match(/role="alert"[^>]*>([^<]*)</)?.[1] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim();

// ---------- Testbenutzer ----------
const MAILS = { a: `anmeldetest-a-${wort()}@example.invalid`, f: `anmeldetest-f-${wort()}@example.invalid` };
const PW_A = zufallsPasswort();
const PW_F = zufallsPasswort();
const SECRET_A = generateSecret();
const SECRET_F = generateSecret();

async function anlegen(email: string, pw: string, secret: string, mussPasswortAendern: boolean) {
  return db.benutzer.create({
    data: { email, name: "Anmeldetest", rolle: "BUERO", passwortHash: await passwortHash(pw), totpSecret: encrypt(secret), totpAktiv: true, mussPasswortAendern },
  });
}

/** Ein Code, dessen Zeitschritt noch nicht benutzt wurde (der nächste, falls der aktuelle schon verbraucht ist). */
async function frischerCode(benutzerId: string, secret: string) {
  const b = await db.benutzer.findUniqueOrThrow({ where: { id: benutzerId } });
  const jetzt = Math.floor(Date.now() / 30_000);
  const schritt = b.totpLetzterSchritt !== null && b.totpLetzterSchritt >= jetzt ? jetzt + 1 : jetzt;
  return totpCode(secret, schritt * 30_000 + 1000);
}

try {
  const a = await anlegen(MAILS.a, PW_A, SECRET_A, false);
  const f = await anlegen(MAILS.f, PW_F, SECRET_F, true);

  // 1) Keine Konto-Erkennung: unbekannt, falsches Passwort und gesperrt sehen gleich aus
  const unbekannt = meldung((await absenden("/login", null, { email: `gibt-es-nicht-${wort()}@example.invalid`, passwort: "Irgendwas Langes 123" })).html);
  const falsch = meldung((await absenden("/login", null, { email: MAILS.a, passwort: "Falsches Passwort 123" })).html);
  for (let i = 0; i < 5; i++) await absenden("/login", null, { email: MAILS.a, passwort: `Falsch ${i} Falsch Falsch` });
  const gesperrt = await absenden("/login", null, { email: MAILS.a, passwort: PW_A });
  pruefe(unbekannt.length > 0 && unbekannt === falsch && falsch === meldung(gesperrt.html),
    `Meldungen unterscheiden sich: "${unbekannt}" / "${falsch}" / "${meldung(gesperrt.html)}"`);
  pruefe(!gesperrt.cookie && gesperrt.status !== 303, "Gesperrtes Konto bekam trotz richtigem Passwort eine Sitzung");
  // Fehlversuche und Sperre stehen im Protokoll unter "Sicherheit", mit IP-Fingerabdruck
  const fehl = await db.protokoll.findMany({ where: { objektId: a.id, aktion: { in: ["Anmeldung fehlgeschlagen", "gesperrt"] } }, select: { aktion: true, kategorie: true, ipHash: true } });
  pruefe(fehl.filter((e) => e.aktion === "Anmeldung fehlgeschlagen").length >= 5 && fehl.some((e) => e.aktion === "gesperrt") && fehl.every((e) => e.kategorie === "SICHERHEIT" && Boolean(e.ipHash)),
    `Fehlversuche nicht als Sicherheitsereignis protokolliert: ${JSON.stringify(fehl.map((e) => [e.aktion, e.kategorie, Boolean(e.ipHash)]))}`);
  await db.benutzer.update({ where: { id: a.id }, data: { fehlversuche: 0, gesperrtBis: null } });

  // 2) Passwort richtig → nur Sitzung ohne 2FA
  const login = await absenden("/login", null, { email: MAILS.a, passwort: PW_A });
  pruefe(login.status === 303 && login.ort === "/login/code" && Boolean(login.cookie), `Login: erwartet 303 → /login/code, bekommen ${login.status} ${login.ort}`);
  const c1 = login.cookie!;
  const ohne2fa = await holen("/", c1);
  pruefe(ohne2fa.status >= 300 && ohne2fa.ort === "/login/code", `Ohne 2FA erreichbar: ${ohne2fa.status} ${ohne2fa.ort}`);

  // 3) 2FA-Code → neue Sitzung, alte ungültig
  const code1 = await frischerCode(a.id, SECRET_A);
  const mitCode = await absenden("/login/code", c1, { code: code1 });
  pruefe(mitCode.status === 303 && mitCode.ort === "/" && Boolean(mitCode.cookie) && mitCode.cookie !== c1,
    `Nach 2FA keine neue Sitzung: ${mitCode.status} ${mitCode.ort} neu=${Boolean(mitCode.cookie && mitCode.cookie !== c1)}`);
  const c2 = mitCode.cookie!;
  const anm = await db.protokoll.findFirst({ where: { objektId: a.id, aktion: "angemeldet" }, orderBy: { zeitpunkt: "desc" }, select: { kategorie: true, ipHash: true } });
  pruefe(anm?.kategorie === "SICHERHEIT" && Boolean(anm.ipHash), `Anmeldung nicht als Sicherheitsereignis protokolliert: ${JSON.stringify(anm)}`);
  const altNachCode = await holen("/", c1);
  pruefe(altNachCode.status >= 300 && altNachCode.ort === "/login", `Alter Sitzungsschlüssel gilt nach 2FA noch: ${altNachCode.status} ${altNachCode.ort}`);
  pruefe((await holen("/", c2)).status === 200, "Neue Sitzung nach 2FA funktioniert nicht");

  // 4) Derselbe Code ein zweites Mal → abgelehnt; ein neuer Code → geht
  const login2 = await absenden("/login", null, { email: MAILS.a, passwort: PW_A });
  const nochmal = await absenden("/login/code", login2.cookie, { code: code1 });
  pruefe(nochmal.status !== 303 && /schon benutzt/.test(meldung(nochmal.html)), `2FA-Code doppelt angenommen: ${nochmal.status} "${meldung(nochmal.html)}"`);
  const neuerCode = await absenden("/login/code", login2.cookie, { code: await frischerCode(a.id, SECRET_A) });
  pruefe(neuerCode.status === 303 && neuerCode.ort === "/", `Neuer Code abgelehnt: ${neuerCode.status} "${meldung(neuerCode.html)}"`);

  // 5) Leerlauf: länger als erlaubt nichts getan → abgemeldet, Sitzung gelöscht
  await db.sitzung.update({ where: { tokenHash: sha256(c2) }, data: { zuletztAktivAm: new Date(Date.now() - (LEERLAUF_MINUTEN.BUERO + 1) * 60_000) } });
  const leerlauf = await holen("/", c2);
  pruefe(leerlauf.status >= 300 && leerlauf.ort === "/login", `Nach Leerlauf nicht abgemeldet: ${leerlauf.status} ${leerlauf.ort}`);
  pruefe(!(await db.sitzung.findUnique({ where: { tokenHash: sha256(c2) } })), "Sitzung nach Leerlauf nicht gelöscht");

  // 6) Zwischen Passwort und Code nur begrenzt Zeit
  const login3 = await absenden("/login", null, { email: MAILS.a, passwort: PW_A });
  await db.sitzung.update({ where: { tokenHash: sha256(login3.cookie!) }, data: { erstelltAm: new Date(Date.now() - (VOR_2FA_MINUTEN + 1) * 60_000) } });
  const zuSpaet = await holen("/login/code", login3.cookie);
  pruefe(zuSpaet.status >= 300 && zuSpaet.ort === "/login", `Code-Seite nach Frist noch offen: ${zuSpaet.status} ${zuSpaet.ort}`);

  // 7) Startpasswort: erst eigenes Passwort, vorher kein Zugang zu Seiten und Downloads
  const lf = await absenden("/login", null, { email: MAILS.f, passwort: PW_F });
  const lfCode = await absenden("/login/code", lf.cookie, { code: await frischerCode(f.id, SECRET_F) });
  pruefe(lfCode.status === 303 && lfCode.ort === "/login/passwort-festlegen", `Startpasswort: erwartet → /login/passwort-festlegen, bekommen ${lfCode.status} ${lfCode.ort}`);
  const cf = lfCode.cookie!;
  const seite = await holen("/kunden", cf);
  pruefe(seite.status >= 300 && seite.ort === "/login/passwort-festlegen", `Mit Startpasswort Seite erreichbar: ${seite.status} ${seite.ort}`);
  const download = await holen("/api/zeiten/export", cf);
  pruefe(download.status === 403, `Mit Startpasswort Download erreichbar: ${download.status}`);
  const schwach = await absenden("/login/passwort-festlegen", cf, { alt: PW_F, neu: "OzKaelte2027!!", neu2: "OzKaelte2027!!" });
  pruefe(/leicht zu erraten/.test(meldung(schwach.html)), `Schwaches Passwort angenommen: "${meldung(schwach.html)}"`);
  const eigenes = zufallsPasswort();
  const gesetzt = await absenden("/login/passwort-festlegen", cf, { alt: PW_F, neu: eigenes, neu2: eigenes });
  pruefe(gesetzt.status === 303 && gesetzt.ort === "/", `Eigenes Passwort nicht gespeichert: ${gesetzt.status} "${meldung(gesetzt.html)}"`);
  pruefe(!(await db.benutzer.findUniqueOrThrow({ where: { id: f.id } })).mussPasswortAendern, "mussPasswortAendern nicht zurückgesetzt");
  pruefe((await holen("/kunden", cf)).status === 200, "Nach eigenem Passwort kein Zugang");
} catch (e) {
  fehler.push(`Abbruch: ${(e as Error).message}`);
} finally {
  await db.benutzer.deleteMany({ where: { email: { in: Object.values(MAILS) } } });
  await db.$disconnect();
}

if (fehler.length) {
  for (const f of fehler) console.error("FEHLER:", f);
  console.error(`\n${fehler.length} von ${schritte} Prüfungen fehlgeschlagen.`);
  process.exit(1);
}
console.log(`Anmeldung ok: ${schritte} Prüfungen (Konto-Erkennung, Sitzung nach 2FA, Code nur einmal, Leerlauf, Frist bis zum Code, Startpasswort).`);
