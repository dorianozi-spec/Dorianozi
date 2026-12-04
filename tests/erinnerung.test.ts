import { describe, expect, it } from "vitest";
import { anrede, erinnerungFaellig, erinnerungsText, mailtoLink } from "@/lib/erinnerung";

const basis = {
  was: "dichtheit" as const,
  kunde: { typ: "GEWERBE", firma: "Frischmarkt Schneider" },
  anlage: { bezeichnung: "Kühlzelle 1", art: "KAELTE" },
  standort: { bezeichnung: "Markt", strasse: "Hauptstr. 1", plz: "80331", ort: "München" },
  letzte: new Date("2025-12-20T12:00:00Z"),
  naechste: new Date("2099-06-20T12:00:00Z"),
  absender: "Dorian Ozimkiewicz",
};

describe("E-Mail-Erinnerung", () => {
  it("nennt letzte und nächste Prüfung", () => {
    const { betreff, text } = erinnerungsText(basis);
    expect(betreff).toContain("Dichtheitsprüfung");
    expect(text).toContain("20.12.2025");
    expect(text).toContain("ist die nächste Prüfung bis zum 20.06.2099 fällig.");
    expect(text).toContain("F-Gas-Verordnung");
    expect(text).toContain("Sehr geehrte Damen und Herren,");
    expect(text).toContain("Dorian Ozimkiewicz");
  });
  it("Wartungs-Variante", () => {
    expect(erinnerungsText({ ...basis, was: "wartung" }).betreff).toContain("Wartung");
  });
  it("persönliche Anrede", () => {
    expect(anrede({ typ: "PRIVAT", anrede: "Frau", nachname: "Meier" })).toBe("Sehr geehrte Frau Meier,");
    expect(anrede({ typ: "GEWERBE" }, "Herr Huber")).toBe("Guten Tag Herr Huber,");
  });
  it("fällig in 6 Wochen und nicht kürzlich erinnert", () => {
    const heute = new Date("2026-12-04");
    expect(erinnerungFaellig(new Date("2026-12-30"), null, heute)).toBe(true);
    expect(erinnerungFaellig(new Date("2027-03-01"), null, heute)).toBe(false);
    expect(erinnerungFaellig(new Date("2026-12-30"), new Date("2026-11-20"), heute)).toBe(false);
    expect(erinnerungFaellig(null, null, heute)).toBe(false);
  });
  it("mailto kodiert Umlaute und Zeilenumbrüche", () => {
    const l = mailtoLink("a@b.de", "Prüfung", "Zeile 1\nZeile 2");
    expect(l).toBe("mailto:a%40b.de?subject=Pr%C3%BCfung&body=Zeile%201%0AZeile%202");
  });
});
