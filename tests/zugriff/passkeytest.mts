// Passkey-Test gegen eine laufende Testinstanz, mit einem Software-Authenticator (wie ein Handy, nur in
// Node nachgebaut: ES256-Schlüssel, CBOR, Signatur nach WebAuthn). Synthetische Benutzer.
// Prüft Einrichten, Anmelden und alles, was abgelehnt werden muss: fremde Adresse, falsche Domain,
// Wiederholung, Zähler rückwärts, ohne Benutzerprüfung, verfälschte Signatur, fremde Sitzung, falsches
// Passwort, deaktiviertes Konto, Entfernen durch Fremde, 2FA-Zurücksetzen entfernt Passkeys.
// Dazu der Hinweis "Anmeldung von neuem Gerät" (nicht beim ersten und nicht bei bekannten Geräten).
//
//   ZUGRIFFSTEST_ERLAUBT=ja node node_modules/tsx/dist/cli.mjs tests/zugriff/passkeytest.mts
import { createHash, generateKeyPairSync, randomBytes, randomInt, sign, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { passwortHash } from "../../src/lib/passwort";
import { encrypt } from "../../src/lib/crypto";
import { generateSecret, totpCode } from "../../src/lib/totp";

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
const ORIGIN = new URL(BASIS).origin;
const IP = `198.51.100.${randomInt(1, 254)}`;
const kennung = randomBytes(3).toString("hex");
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest();
const b64 = (b: Buffer) => b.toString("base64url");
const fehler: string[] = [];
let schritte = 0;
const pruefe = (ok: boolean, text: string) => { schritte++; if (!ok) fehler.push(text); };

// ---------- Mini-CBOR (nur was WebAuthn braucht) ----------
function kopf(major: number, n: number): Buffer {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(n, 1); return b;
}
type Cbor = number | string | Buffer | Map<number | string, Cbor>;
function cbor(v: Cbor): Buffer {
  if (typeof v === "number") return v >= 0 ? kopf(0, v) : kopf(1, -1 - v);
  if (typeof v === "string") { const t = Buffer.from(v, "utf8"); return Buffer.concat([kopf(3, t.length), t]); }
  if (Buffer.isBuffer(v)) return Buffer.concat([kopf(2, v.length), v]);
  const teile = [kopf(5, v.size)];
  for (const [k, w] of v) teile.push(cbor(k), cbor(w));
  return Buffer.concat(teile);
}

// ---------- Software-Authenticator ----------
type Geraet = { credId: Buffer; schluessel: KeyObject; cose: Buffer; zaehler: number; userHandle?: string };
function neuesGeraet(): Geraet {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  const cose = cbor(new Map<number, Cbor>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]));
  return { credId: randomBytes(16), schluessel: privateKey, cose, zaehler: 0 };
}
const UP = 0x01, UV = 0x04, AT = 0x40;
function zaehlerBytes(n: number) { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; }

function registrieren(g: Geraet, o: { challenge: string; rp: { id: string }; user: { id: string } }, abw: { origin?: string } = {}) {
  const clientData = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: o.challenge, origin: abw.origin ?? ORIGIN, crossOrigin: false }));
  const idLaenge = Buffer.alloc(2); idLaenge.writeUInt16BE(g.credId.length);
  const authData = Buffer.concat([sha(o.rp.id), Buffer.from([UP | UV | AT]), zaehlerBytes(0), Buffer.alloc(16), idLaenge, g.credId, g.cose]);
  const att = cbor(new Map<string, Cbor>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
  g.userHandle = o.user.id;
  return { id: b64(g.credId), rawId: b64(g.credId), type: "public-key", authenticatorAttachment: "platform", clientExtensionResults: {}, response: { clientDataJSON: b64(clientData), attestationObject: b64(att), transports: ["internal"] } };
}

function bestaetigen(g: Geraet, o: { challenge: string; rpId: string }, abw: { origin?: string; rpId?: string; flags?: number; zaehler?: number; signaturKaputt?: boolean } = {}) {
  const zaehler = abw.zaehler ?? ++g.zaehler;
  const clientData = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: o.challenge, origin: abw.origin ?? ORIGIN, crossOrigin: false }));
  const authData = Buffer.concat([sha(abw.rpId ?? o.rpId), Buffer.from([abw.flags ?? (UP | UV)]), zaehlerBytes(zaehler)]);
  const sig = sign("sha256", Buffer.concat([authData, sha(clientData)]), g.schluessel);
  if (abw.signaturKaputt) sig[sig.length - 1] ^= 1;
  return { id: b64(g.credId), rawId: b64(g.credId), type: "public-key", authenticatorAttachment: "platform", clientExtensionResults: {}, response: { clientDataJSON: b64(clientData), authenticatorData: b64(authData), signature: b64(sig), userHandle: g.userHandle } };
}

// ---------- HTTP mit Cookies ----------
class Browser {
  cookies = new Map<string, string>();
  // Cookie-Name je nach Modus: "__Host-oz_sitzung" (Produktion, auch bei "next start") oder "oz_sitzung"
  constructor(sitzung?: string) { if (sitzung) { this.cookies.set("oz_sitzung", sitzung); this.cookies.set("__Host-oz_sitzung", sitzung); } }
  sitzung() { return this.cookies.get("__Host-oz_sitzung") ?? this.cookies.get("oz_sitzung"); }
  async post(pfad: string, daten: object, kopf: Record<string, string> = {}) {
    const res = await fetch(BASIS + pfad, {
      method: "POST", redirect: "manual", body: JSON.stringify(daten),
      headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": IP, cookie: this.kopf(), ...kopf },
    });
    this.merken(res);
    return { status: res.status, json: await res.json().catch(() => ({})) as Record<string, unknown> };
  }
  async get(pfad: string) {
    const res = await fetch(BASIS + pfad, { redirect: "manual", headers: { cookie: this.kopf(), "x-forwarded-for": IP } });
    this.merken(res);
    return res.status;
  }
  kopf() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "); }
  merken(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [paar] = c.split(";");
      const i = paar.indexOf("=");
      const [k, v] = [paar.slice(0, i), paar.slice(i + 1)];
      if (v && !/max-age=0/i.test(c)) this.cookies.set(k, v); else this.cookies.delete(k);
    }
  }
}

async function benutzer(rolle: "BUERO" | "ADMIN", pw: string) {
  const b = await db.benutzer.create({ data: { email: `passkeytest-${rolle.toLowerCase()}-${kennung}@example.invalid`, name: `Passkeytest ${rolle}`, rolle, passwortHash: await passwortHash(pw), totpAktiv: true } });
  const token = randomBytes(32).toString("base64url");
  await db.sitzung.create({ data: { tokenHash: createHash("sha256").update(token).digest("hex"), benutzerId: b.id, zweiFaktorOk: true, laeuftAbAm: new Date(Date.now() + 3600_000) } });
  return { b, token };
}

function aktionsId(datei: string, name: string) {
  const manifest = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../.next/server/server-reference-manifest.json"), "utf8")).node;
  const e = Object.entries(manifest as Record<string, { filename: string; exportedName: string }>).find(([, v]) => v.filename === datei && v.exportedName === name);
  if (!e) throw new Error(`Aktion ${datei}#${name} nicht im Build`);
  return e[0];
}
async function aktion(id: string, token: string, args: unknown[], felder?: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(felder ?? {})) fd.append(`_1_${k}`, v);
  // Wurzel "0" zuletzt (wie der Browser): der Server liest die Teile der Reihe nach, "$K1" findet sonst noch keine Felder
  fd.append("0", JSON.stringify(felder ? [...args, "$K1"] : args)); // "$K1" = Formulardaten mit Präfix "_1_" (wie der Browser)
  const res = await fetch(BASIS + "/sicherheit", { method: "POST", body: fd, headers: { cookie: `__Host-oz_sitzung=${token}; oz_sitzung=${token}`, "next-action": id, origin: BASIS, accept: "text/x-component" }, redirect: "manual" });
  return res.status;
}

const PW = `Kaeltekreis-${randomBytes(6).toString("hex")}-Verdichter`;
const mails: string[] = [];

try {
  const buero = await benutzer("BUERO", PW);
  const admin = await benutzer("ADMIN", PW);
  mails.push(buero.b.email, admin.b.email);
  const g = neuesGeraet();

  // --- Einrichten ---
  const anonym = new Browser();
  pruefe((await anonym.post("/api/passkey/registrieren", { schritt: "optionen", passwort: PW })).status === 403, "Einrichten ohne Anmeldung nicht abgelehnt");
  const ich = new Browser(buero.token);
  pruefe((await ich.post("/api/passkey/registrieren", { schritt: "optionen", passwort: PW }, { origin: "https://boese.example" })).status === 403, "Einrichten von fremder Seite (Origin) nicht abgelehnt");
  pruefe((await ich.post("/api/passkey/registrieren", { schritt: "optionen", passwort: PW }, { "content-type": "text/plain" })).status === 403, "Einrichten ohne JSON nicht abgelehnt");
  pruefe((await ich.post("/api/passkey/registrieren", { schritt: "optionen", passwort: "falsch-falsch-falsch" })).status === 400, "Einrichten mit falschem Passwort nicht abgelehnt");

  // Herausforderung aus einer anderen Sitzung desselben Benutzers zählt nicht
  const zweiteSitzung = randomBytes(32).toString("base64url");
  await db.sitzung.create({ data: { tokenHash: createHash("sha256").update(zweiteSitzung).digest("hex"), benutzerId: buero.b.id, zweiFaktorOk: true, laeuftAbAm: new Date(Date.now() + 3600_000) } });
  const fremd = new Browser(zweiteSitzung);
  const oFremd = await fremd.post("/api/passkey/registrieren", { schritt: "optionen", passwort: PW });
  const ichMitFremderChallenge = new Browser(buero.token);
  for (const [k, v] of fremd.cookies) if (!k.endsWith("oz_sitzung")) ichMitFremderChallenge.cookies.set(k, v);
  pruefe((await ichMitFremderChallenge.post("/api/passkey/registrieren", { schritt: "pruefen", antwort: registrieren(neuesGeraet(), oFremd.json as never), name: "x" })).status === 400, "Herausforderung einer anderen Sitzung angenommen");

  // Falsche Adresse beim Einrichten
  const oFalsch = await ich.post("/api/passkey/registrieren", { schritt: "optionen", passwort: PW });
  pruefe((await ich.post("/api/passkey/registrieren", { schritt: "pruefen", antwort: registrieren(neuesGeraet(), oFalsch.json as never, { origin: "https://crm-oz-kaelte.example" }), name: "x" })).status === 400, "Einrichten mit fremder Adresse (Phishing-Seite) angenommen");

  const o = await ich.post("/api/passkey/registrieren", { schritt: "optionen", passwort: PW });
  pruefe(o.status === 200 && typeof o.json.challenge === "string", `Optionen zum Einrichten: ${o.status}`);
  const opt = o.json as { challenge: string; rp: { id: string }; user: { id: string }; authenticatorSelection?: { userVerification?: string; residentKey?: string } };
  pruefe(opt.authenticatorSelection?.userVerification === "required" && opt.authenticatorSelection?.residentKey === "required", "Benutzerprüfung/auffindbarer Schlüssel nicht verlangt");
  const r = await ich.post("/api/passkey/registrieren", { schritt: "pruefen", antwort: registrieren(g, opt), name: "Testgerät <b>" });
  pruefe(r.status === 200, `Einrichten fehlgeschlagen: ${r.status} ${JSON.stringify(r.json)}`);
  const pk = await db.passkey.findFirst({ where: { benutzerId: buero.b.id } });
  pruefe(!!pk && pk.name === "Testgerät b" && pk.credentialId === b64(g.credId), `Passkey nicht (richtig) gespeichert: ${pk?.name}`);
  pruefe((await ich.post("/api/passkey/registrieren", { schritt: "pruefen", antwort: registrieren(g, opt), name: "nochmal" })).status === 400, "Wiederholung der Einrichtung angenommen");

  // --- Anmelden ---
  const anmelden = async (b: Browser, abw: Parameters<typeof bestaetigen>[2] = {}, geraet = g) => {
    const oa = await b.post("/api/passkey/anmelden", { schritt: "optionen" });
    const ant = bestaetigen(geraet, oa.json as never, abw);
    return { ...(await b.post("/api/passkey/anmelden", { schritt: "pruefen", antwort: ant })), ant, oa };
  };
  const neu = new Browser();
  const ok = await anmelden(neu);
  pruefe(ok.status === 200 && ok.json.weiter === "/", `Anmelden mit Passkey: ${ok.status} ${JSON.stringify(ok.json)}`);
  pruefe(!!neu.sitzung() && (await neu.get("/")) === 200, "Nach Passkey-Anmeldung keine gültige Sitzung");
  const s = await db.sitzung.findFirst({ where: { benutzerId: buero.b.id, verfahren: "passkey" } });
  pruefe(!!s && s.zweiFaktorOk, "Sitzung nicht als Passkey-Anmeldung mit vollem Zugang angelegt");
  pruefe(Number((await db.passkey.findUniqueOrThrow({ where: { id: pk!.id } })).zaehler) === 1, "Zähler nicht gespeichert");

  // Wiederholung derselben Antwort (abgefangen und noch einmal geschickt)
  pruefe((await new Browser().post("/api/passkey/anmelden", { schritt: "pruefen", antwort: ok.ant })).status === 400, "Antwort ohne Herausforderung angenommen");
  const w = await anmelden(new Browser(), { zaehler: g.zaehler }); // gleicher Zählerstand wie zuletzt
  pruefe(w.status === 400, "Zähler nicht gestiegen (möglicher Klon) trotzdem angenommen");
  pruefe((await anmelden(new Browser(), { origin: "https://crm-oz-kaelte.example" })).status === 400, "Anmeldung über fremde Adresse (Phishing) angenommen");
  pruefe((await anmelden(new Browser(), { rpId: "oz-kaelte.example" })).status === 400, "Anmeldung mit falscher Domain angenommen");
  pruefe((await anmelden(new Browser(), { flags: UP })).status === 400, "Anmeldung ohne Benutzerprüfung (PIN/Biometrie) angenommen");
  pruefe((await anmelden(new Browser(), { signaturKaputt: true })).status === 400, "Verfälschte Signatur angenommen");
  pruefe((await anmelden(new Browser(), {}, neuesGeraet())).status === 400, "Unbekannter Passkey angenommen");
  pruefe((await new Browser().post("/api/passkey/anmelden", { schritt: "optionen" }, { origin: "https://boese.example" })).status === 403, "Anmelden von fremder Seite (Origin) nicht abgelehnt");
  const nachFehlern = await anmelden(new Browser());
  pruefe(nachFehlern.status === 200, `Echte Anmeldung nach abgelehnten Versuchen geht nicht mehr: ${nachFehlern.status}`);

  // Hinweis "neues Gerät": erstes Gerät nie, weiteres unbekanntes Gerät ja, bekanntes Gerät nicht noch einmal
  const neueGeraete = () => db.protokoll.count({ where: { objektId: buero.b.id, aktion: "Anmeldung von neuem Gerät" } });
  pruefe((await neueGeraete()) === 1, `Hinweis "neues Gerät": erwartet 1 (zweiter Browser), gefunden ${await neueGeraete()}`);
  pruefe([...neu.cookies.keys()].some((k) => k.endsWith("oz_geraet")), "Kein Geräte-Cookie gesetzt");
  pruefe((await anmelden(neu)).status === 200 && (await neueGeraete()) === 1, "Bekanntes Gerät löst trotzdem einen Hinweis aus");
  pruefe((await db.geraet.count({ where: { benutzerId: buero.b.id } })) === 2, "Bekannte Geräte nicht gespeichert");

  // Deaktiviertes Konto
  await db.benutzer.update({ where: { id: buero.b.id }, data: { aktiv: false } });
  pruefe((await anmelden(new Browser())).status === 400, "Deaktiviertes Konto konnte sich mit Passkey anmelden");
  await db.benutzer.update({ where: { id: buero.b.id }, data: { aktiv: true } });

  // Entfernen: Fremder kann nicht, Besitzer nur mit frischer Bestätigung (Code, 10 Minuten)
  const entfernen = aktionsId("src/lib/aktionen/benutzer.ts", "passkeyEntfernen");
  const frischBestaetigen = (token: string) => db.sitzung.update({ where: { tokenHash: createHash("sha256").update(token).digest("hex") }, data: { bestaetigtAm: new Date() } });
  await frischBestaetigen(admin.token);
  await aktion(entfernen, admin.token, [pk!.id, "$undefined"]);
  pruefe(!!(await db.passkey.findUnique({ where: { id: pk!.id } })), "Fremder Benutzer konnte Passkey entfernen");
  await aktion(entfernen, buero.token, [pk!.id, "$undefined"]);
  pruefe(!!(await db.passkey.findUnique({ where: { id: pk!.id } })), "Passkey ohne erneute Bestätigung entfernt");
  await frischBestaetigen(buero.token);
  await aktion(entfernen, buero.token, [pk!.id, "$undefined"]);
  pruefe(!(await db.passkey.findUnique({ where: { id: pk!.id } })), "Besitzer konnte Passkey nicht entfernen (Aktionsaufruf im Test kaputt?)");
  pruefe((await anmelden(new Browser())).status === 400, "Entfernter Passkey funktioniert noch");

  // 2FA-Zurücksetzen durch den Admin entfernt Passkeys
  const g2 = neuesGeraet();
  const o2 = await ich.post("/api/passkey/registrieren", { schritt: "optionen", passwort: PW });
  await ich.post("/api/passkey/registrieren", { schritt: "pruefen", antwort: registrieren(g2, o2.json as never), name: "Zweitgerät" });
  pruefe((await db.passkey.count({ where: { benutzerId: buero.b.id } })) === 1, "Zweiter Passkey nicht eingerichtet");
  // Kritische Admin-Aktion: nur mit dem aktuellen Zwei-Faktor-Code des Admins
  const geheim = generateSecret();
  await db.benutzer.update({ where: { id: admin.b.id }, data: { totpSecret: encrypt(geheim), totpLetzterSchritt: null } });
  await aktion(aktionsId("src/lib/aktionen/benutzer.ts", "zweiFaktorZuruecksetzen"), admin.token, [buero.b.id, "$undefined"], { bestaetigung: totpCode(geheim) });
  pruefe((await db.passkey.count({ where: { benutzerId: buero.b.id } })) === 0, "2FA-Zurücksetzen hat Passkeys nicht entfernt");
} catch (e) {
  fehler.push(`Abbruch: ${(e as Error).message}`);
} finally {
  await db.benutzer.deleteMany({ where: { email: { in: mails } } }); // Passkeys und Sitzungen hängen daran
  await db.$disconnect();
}

if (fehler.length) {
  for (const f of fehler) console.error("FEHLER:", f);
  console.error(`\n${fehler.length} von ${schritte} Prüfungen fehlgeschlagen.`);
  process.exit(1);
}
console.log(`Passkeys ok: ${schritte} Prüfungen (Einrichten, Anmelden, Phishing-Adresse, falsche Domain, Wiederholung, Zähler, ohne PIN/Biometrie, Signatur, fremde Sitzung, Entfernen, 2FA-Zurücksetzen, Hinweis neues Gerät).`);
