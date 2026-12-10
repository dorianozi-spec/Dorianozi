import { describe, expect, it } from "vitest";
import { ANLIEGEN, feld, leadPruefen } from "@/lib/lead-pruefen";

const gut = { kundenart: "Privat", vorname: "Erika", nachname: "Muster", telefon: "0176 1234567", strasse: "Hauptstr. 1", plz: "44575", ort: "Castrop-Rauxel", anliegen: "Klimaanlage für Zuhause", datenschutz: true };
const fehler = (r: ReturnType<typeof leadPruefen>) => ("fehler" in r ? r.fehler : "");

describe("Anfrage prüfen", () => {
  it("nimmt eine vollständige Privat-Anfrage an", () => {
    const r = leadPruefen(gut);
    expect("fehler" in r).toBe(false);
    if ("fehler" in r) return;
    expect(r.lead.art).toBe("PRIVAT");
    expect(r.anzeige).toBe("Erika Muster");
    expect(r.nachricht).toContain("Kundenart: Privat");
  });
  it("verlangt Vor- und Nachnamen", () => {
    expect(fehler(leadPruefen({ ...gut, vorname: "" }))).toMatch(/vollständigen Namen/);
    expect(fehler(leadPruefen({ ...gut, vorname: undefined, nachname: undefined, name: "Muster" }))).toMatch(/vollständigen Namen/);
    expect("fehler" in leadPruefen({ ...gut, vorname: undefined, nachname: undefined, name: "Erika Muster" })).toBe(false);
  });
  it("verlangt Telefon oder E-Mail", () => {
    expect(fehler(leadPruefen({ ...gut, telefon: "" }))).toMatch(/E-Mail oder Telefon/);
    expect("fehler" in leadPruefen({ ...gut, telefon: "", email: "erika@example.de" })).toBe(false);
    expect(fehler(leadPruefen({ ...gut, email: "kaputt" }))).toMatch(/E-Mail-Adresse/);
  });
  it("verlangt die vollständige Anschrift", () => {
    expect(fehler(leadPruefen({ ...gut, strasse: "" }))).toMatch(/Anschrift/);
    expect(fehler(leadPruefen({ ...gut, ort: "" }))).toMatch(/Anschrift/);
    expect(fehler(leadPruefen({ ...gut, plz: "4457" }))).toMatch(/Postleitzahl/);
  });
  it("verlangt bei Gewerbe den Firmennamen", () => {
    expect(fehler(leadPruefen({ ...gut, kundenart: "Gewerbe" }))).toMatch(/Firma/);
    const r = leadPruefen({ ...gut, kundenart: "Gewerbe", firma: "Markt GmbH" });
    expect("fehler" in r).toBe(false);
    if (!("fehler" in r)) { expect(r.lead.art).toBe("GEWERBE"); expect(r.anzeige).toBe("Markt GmbH (Erika Muster)"); }
  });
  it("entfernt Zeilenumbrüche aus einzeiligen Feldern", () => {
    expect(feld("Erika\r\nBcc: x@y.de")).toBe("Erika Bcc: x@y.de");
    const r = leadPruefen({ ...gut, nachname: "Muster\nBcc: x@y.de" });
    if (!("fehler" in r)) expect(r.lead.nachname).not.toContain("\n");
  });
  it("kennt die neuen Anliegen der Webseite", () => {
    expect(ANLIEGEN).toContain("CO₂-Kälteanlage (R744)");
    expect(ANLIEGEN).toContain("Luft-Luft-Wärmepumpe");
    expect(ANLIEGEN).not.toContain("Wärmepumpe");
  });
  it("nimmt genau das an, was das Webseiten-Formular schickt (Gewerbe)", () => {
    const vonWebseite = { _t: "1796551008655", _seite: "/", _weiter: "https://oz-kaelte.de/danke", kundenart: "Gewerbe", anliegen: "Kühlzelle", firma: "Bäckerei Test", strasse: "Teststraße 1", plz: "45731", ort: "Waltrop", vorname: "Max", nachname: "Test", telefon: "0170 1234567", datenschutz: true, nachricht: "Kundenart: Gewerbe" };
    const r = leadPruefen(vonWebseite);
    expect("fehler" in r).toBe(false);
    if ("fehler" in r) return;
    expect(r.lead.art).toBe("GEWERBE");
    expect(r.anzeige).toBe("Bäckerei Test (Max Test)");
    expect(r.nachricht?.match(/Kundenart:/g)?.length).toBe(1);
    expect(ANLIEGEN).toContain(r.lead.anliegen);
  });
  it("übernimmt den Zeitraum in die Nachricht, nur einmal", () => {
    const r = leadPruefen({ ...gut, zeitraum: "So schnell wie möglich" });
    if ("fehler" in r) throw new Error(r.fehler);
    expect(r.nachricht).toContain("Zeitraum: So schnell wie möglich");
    const r2 = leadPruefen({ ...gut, zeitraum: "So schnell wie möglich", nachricht: "Zeitraum: So schnell wie möglich" });
    if ("fehler" in r2) throw new Error(r2.fehler);
    expect(r2.nachricht?.match(/Zeitraum:/g)?.length).toBe(1);
  });
});
