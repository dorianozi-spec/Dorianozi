import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { generateSecret, totpCode, totpSchritt, verifyTotp } from "@/lib/totp";
import { LEERLAUF_MINUTEN, sitzungGueltig, VOR_2FA_MINUTEN } from "@/lib/sitzung-regeln";
import { passwortGeleakt, passwortRegelnFehler } from "@/lib/passwort";

const MIN = 60_000;

describe("2FA-Codes", () => {
  const secret = generateSecret();
  const t = Date.UTC(2026, 11, 13, 9, 0, 15);
  it("liefert den Zeitschritt des passenden Codes", () => {
    expect(totpSchritt(secret, totpCode(secret, t), t)).toBe(Math.floor(t / 30_000));
    expect(totpSchritt(secret, totpCode(secret, t - 30_000), t)).toBe(Math.floor(t / 30_000) - 1);
    expect(totpSchritt(secret, totpCode(secret, t + 30_000), t)).toBe(Math.floor(t / 30_000) + 1);
  });
  it("lehnt falsche, alte und kaputte Codes ab", () => {
    expect(totpSchritt(secret, totpCode(secret, t - 90_000), t)).toBeNull();
    expect(totpSchritt(secret, "12345", t)).toBeNull();
    expect(totpSchritt(secret, "abcdef", t)).toBeNull();
    expect(verifyTotp(secret, totpCode(secret, t), t)).toBe(true);
  });
});

describe("Sitzungen", () => {
  const jetzt = new Date("2026-12-13T10:00:00Z");
  const basis = (rolle: "ADMIN" | "BUERO" | "MONTEUR", aktivVorMin: number, extra = {}) => ({
    laeuftAbAm: new Date(jetzt.getTime() + 60 * MIN),
    erstelltAm: new Date(jetzt.getTime() - 300 * MIN),
    zuletztAktivAm: new Date(jetzt.getTime() - aktivVorMin * MIN),
    zweiFaktorOk: true,
    benutzer: { aktiv: true, rolle },
    ...extra,
  });
  it("meldet nach Leerlauf ab, je Rolle", () => {
    for (const rolle of ["ADMIN", "BUERO", "MONTEUR"] as const) {
      expect(sitzungGueltig(basis(rolle, LEERLAUF_MINUTEN[rolle] - 1), jetzt)).toBe(true);
      expect(sitzungGueltig(basis(rolle, LEERLAUF_MINUTEN[rolle] + 1), jetzt)).toBe(false);
    }
    expect(LEERLAUF_MINUTEN.ADMIN).toBeLessThanOrEqual(30);
  });
  it("beendet abgelaufene Sitzungen und gesperrte Benutzer", () => {
    expect(sitzungGueltig(basis("ADMIN", 1, { laeuftAbAm: new Date(jetzt.getTime() - 1) }), jetzt)).toBe(false);
    expect(sitzungGueltig(basis("ADMIN", 1, { benutzer: { aktiv: false, rolle: "ADMIN" } }), jetzt)).toBe(false);
  });
  it("gibt nach dem Passwort nur kurz Zeit für den 2FA-Code", () => {
    const vor = (min: number) => basis("BUERO", 0, { zweiFaktorOk: false, erstelltAm: new Date(jetzt.getTime() - min * MIN) });
    expect(sitzungGueltig(vor(VOR_2FA_MINUTEN - 1), jetzt)).toBe(true);
    expect(sitzungGueltig(vor(VOR_2FA_MINUTEN + 1), jetzt)).toBe(false);
  });
});

describe("Passwortregeln", () => {
  it("Länge 12 bis 128", () => {
    expect(passwortRegelnFehler("Kurz-Wort-1")).toMatch(/mindestens 12/);
    expect(passwortRegelnFehler("x".repeat(129))).toMatch(/höchstens 128/);
    expect(passwortRegelnFehler("Blumenwiese Sonnendeck Regen")).toBeNull();
    expect(passwortRegelnFehler("ä".repeat(3) + "Blumen-Teich-Leiter")).toBeNull();
  });
  it("lehnt Firmenwörter, Namen und einfache Folgen ab", () => {
    expect(passwortRegelnFehler("OzKaelte2027!!")).toMatch(/leicht zu erraten/);
    expect(passwortRegelnFehler("Castrop-Rauxel-44581")).toMatch(/leicht zu erraten/);
    expect(passwortRegelnFehler("aaaaaaaaaaaaaaa")).toMatch(/leicht zu erraten/);
    expect(passwortRegelnFehler("Mustermann2026!!", ["max.mustermann@example.invalid", "Max Mustermann"])).toMatch(/leicht zu erraten/);
    expect(passwortRegelnFehler("Mustermann2026!!")).toBeNull();
  });
});

describe("Prüfung auf geleakte Passwörter (k-Anonymität)", () => {
  const pw = "Blumenwiese Sonnendeck Regen";
  const sha1 = createHash("sha1").update(pw).digest("hex").toUpperCase();
  const antwort = (text: string, status = 200) => (async (url: string | URL | Request) => {
    gesehen.push(String(url));
    return new Response(text, { status });
  }) as typeof fetch;
  let gesehen: string[] = [];
  it("sendet nur die ersten 5 Zeichen des Hashes, nie das Passwort", async () => {
    gesehen = [];
    await passwortGeleakt(pw, antwort("0000000000000000000000000000000000A:1\r\n"));
    expect(gesehen).toEqual([`https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`]);
    expect(gesehen[0]).not.toContain(sha1.slice(5));
    expect(gesehen[0]).not.toContain(encodeURIComponent(pw));
  });
  it("erkennt Treffer, ignoriert Auffüllzeilen (Anzahl 0)", async () => {
    expect(await passwortGeleakt(pw, antwort(`AAAA:3\r\n${sha1.slice(5)}:42\r\n`))).toBe(true);
    expect(await passwortGeleakt(pw, antwort(`${sha1.slice(5)}:0\r\nBBBB:7\r\n`))).toBe(false);
  });
  it("Dienst nicht erreichbar → null (wird protokolliert, Anmeldung bleibt möglich)", async () => {
    expect(await passwortGeleakt(pw, antwort("", 503))).toBeNull();
    expect(await passwortGeleakt(pw, (async () => { throw new Error("offline"); }) as typeof fetch)).toBeNull();
  });
});
