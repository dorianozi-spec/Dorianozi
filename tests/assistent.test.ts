import { describe, expect, it } from "vitest";
import { antwortArt, kiAdresseErlaubt, stuecke } from "../src/lib/assistent/regeln";

describe("KI-Assistent: nur Server in Deutschland bzw. eigener Server", () => {
  it("erlaubt IONOS (Berlin) und lokale Server", () => {
    expect(kiAdresseErlaubt("https://openai.inference.de-txl.ionos.com/v1", "")).toBe(true);
    expect(kiAdresseErlaubt("http://127.0.0.1:11434/v1", "")).toBe(true);
    expect(kiAdresseErlaubt("http://localhost:11434/v1", "")).toBe(true);
    expect(kiAdresseErlaubt("http://10.8.0.2:11434/v1", "")).toBe(true);
  });
  it("lehnt US-Dienste und unbekannte Server ab", () => {
    for (const u of ["https://api.openai.com/v1", "https://api.anthropic.com/v1", "https://generativelanguage.googleapis.com/v1beta/openai", "https://example.azure.com/openai", "https://inference.de-txl.ionos.com.evil.com/v1", "https://evilinference.de-txl.ionos.com/v1"]) {
      expect(kiAdresseErlaubt(u, "")).toBe(false);
    }
  });
  it("verlangt https für entfernte Server", () => {
    expect(kiAdresseErlaubt("http://openai.inference.de-txl.ionos.com/v1", "")).toBe(false);
    expect(kiAdresseErlaubt("ftp://127.0.0.1/", "")).toBe(false);
    expect(kiAdresseErlaubt("kein url", "")).toBe(false);
  });
  it("zusätzliche EU-Server nur über KI_ERLAUBTE_HOSTS", () => {
    expect(kiAdresseErlaubt("https://api.mistral.ai/v1", "")).toBe(false);
    expect(kiAdresseErlaubt("https://api.mistral.ai/v1", "api.mistral.ai")).toBe(true);
  });
});

describe("KI-Assistent: Bestätigung", () => {
  it("erkennt JA und NEIN nur als ganze Antwort", () => {
    for (const t of ["JA", "ja", "Ja!", " ja bitte ", "👍"]) expect(antwortArt(t === "👍" ? "ja 👍" : t)).toBe("ja");
    for (const t of ["Nein", "nee", "abbrechen", "stopp."]) expect(antwortArt(t)).toBe("nein");
    for (const t of ["ja, aber erst morgen", "ok", "Ja wer hat angerufen?", "jahresumsatz?", "neinhorn", ""]) expect(antwortArt(t)).toBe("frage");
  });
});

describe("KI-Assistent: lange Antworten aufteilen", () => {
  it("teilt an Zeilen und hält die Höchstlänge ein", () => {
    const text = Array.from({ length: 200 }, (_, i) => `Zeile ${i} mit etwas Text`).join("\n");
    const teile = stuecke(text, 500);
    expect(teile.length).toBeGreaterThan(1);
    for (const t of teile) expect(t.length).toBeLessThanOrEqual(500);
    expect(teile.join("\n")).toBe(text);
  });
  it("kurzer Text bleibt ein Stück", () => {
    expect(stuecke("Hallo", 3500)).toEqual(["Hallo"]);
  });
});
