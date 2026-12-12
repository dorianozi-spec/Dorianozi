import { beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { bewerbungPruefen, dateiTyp, dateiname, istSpam, loeschDatum } from "@/lib/bewerbung-pruefen";
import { decryptBytes, encryptBytes } from "@/lib/crypto";
import { erlaubtesZiel } from "@/lib/webseite";
import { dienstPruefen } from "@/lib/dienst-pruefen";

beforeAll(() => {
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

describe("Bewerbung prüfen", () => {
  const gut = { vorname: "Max", nachname: "Muster", telefon: "0176 1234567", stelle: "Monteur (m/w/d)", datenschutz: "on" };
  it("nimmt eine vollständige Bewerbung an", () => {
    const r = bewerbungPruefen(gut);
    expect("daten" in r && r.daten.nachname).toBe("Muster");
  });
  it("braucht Namen und Telefon oder E-Mail", () => {
    expect(bewerbungPruefen({ ...gut, nachname: "", vorname: "" })).toHaveProperty("fehler");
    expect(bewerbungPruefen({ ...gut, telefon: "" })).toHaveProperty("fehler");
    expect(bewerbungPruefen({ ...gut, telefon: "", email: "max@example.de" })).toHaveProperty("daten");
  });
  it("lehnt kaputte E-Mail und fehlende Zustimmung ab", () => {
    expect(bewerbungPruefen({ ...gut, email: "kein-at" })).toHaveProperty("fehler");
    expect(bewerbungPruefen({ ...gut, datenschutz: "" })).toHaveProperty("fehler");
  });
  it("teilt einen ganzen Namen auf", () => {
    const r = bewerbungPruefen({ name: "Anna Maria Beispiel", email: "a@b.de" });
    expect("daten" in r && [r.daten.vorname, r.daten.nachname]).toEqual(["Anna Maria", "Beispiel"]);
  });
  it("entfernt Zeilenumbrüche und Steuerzeichen aus einzeiligen Feldern", () => {
    const r = bewerbungPruefen({ ...gut, nachname: "Muster\r\nBcc: spam@example.com", stelle: "Monteur\u0000", nachricht: "Zeile 1\r\nZeile 2\u0007" });
    expect("daten" in r && r.daten.nachname).toBe("Muster Bcc: spam@example.com");
    expect("daten" in r && r.daten.stelle).toBe("Monteur");
    expect("daten" in r && r.daten.nachricht).toBe("Zeile 1\nZeile 2");
  });
  it("erkennt Spam (Honigtopf, zu schnell)", () => {
    expect(istSpam({ website: "http://spam" })).toBe(true);
    expect(istSpam({ _t: String(Date.now() - 1000) })).toBe(true);
    expect(istSpam({ _t: String(Date.now() - 20000) })).toBe(false);
  });
});

describe("Lebenslauf", () => {
  it("erkennt Dateitypen am Inhalt", () => {
    expect(dateiTyp(Buffer.from("%PDF-1.7 ..."))?.typ).toBe("application/pdf");
    expect(dateiTyp(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.typ).toBe("image/jpeg");
    expect(dateiTyp(Buffer.from("<html>"))).toBeNull();
    expect(dateiTyp(Buffer.from("MZ\x90\x00"))).toBeNull(); // .exe
  });
  it("verschlüsselt Dateien und erkennt Manipulation", () => {
    const original = Buffer.from("%PDF-1.7 Lebenslauf");
    const v = encryptBytes(original);
    expect(v.includes(original)).toBe(false);
    expect(decryptBytes(v).equals(original)).toBe(true);
    v[v.length - 1] ^= 0xff;
    expect(() => decryptBytes(v)).toThrow();
  });
  it("baut einen sicheren Dateinamen", () => {
    expect(dateiname("Max", "Müller/../x", "pdf")).toBe("Lebenslauf Max Mullerx.pdf");
  });
  it("Löschfrist: 6 Monate", () => {
    const d = loeschDatum(new Date("2027-04-01T10:00:00Z"));
    expect(d.getUTCMonth()).toBe(9); // Oktober
  });
});

describe("Webseite: Dienst-Schlüssel und Weiterleitung", () => {
  it("lässt nur mit dem richtigen Dienst-Schlüssel herein", () => {
    const soll = "a".repeat(64);
    expect(dienstPruefen(soll, soll)).toBe(true);
    expect(dienstPruefen("a".repeat(63), soll)).toBe(false);
    expect(dienstPruefen(null, soll)).toBe(false);
    expect(dienstPruefen("", soll)).toBe(false);
    // Kein oder zu kurzer Schlüssel in der .env: alles abweisen, auch wenn der Kopf "passt"
    expect(dienstPruefen("", "")).toBe(false);
    expect(dienstPruefen("kurz", "kurz")).toBe(false);
  });
  it("leitet nur auf die eigene Webseite weiter", () => {
    expect(erlaubtesZiel("https://oz-kaelte.de/danke/")).toBe("https://oz-kaelte.de/danke/");
    expect(erlaubtesZiel("https://oz-kaelte.de.boese.example/danke/")).toBeNull();
    expect(erlaubtesZiel("https://boese.example/")).toBeNull();
  });
});
