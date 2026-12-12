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
  it("verlangt PLZ und Ort, Straße ist freiwillig", () => {
    expect("fehler" in leadPruefen({ ...gut, strasse: "" })).toBe(false);
    expect(fehler(leadPruefen({ ...gut, ort: "" }))).toMatch(/Postleitzahl und Ort/);
    expect(fehler(leadPruefen({ ...gut, plz: "" }))).toMatch(/Postleitzahl und Ort/);
    expect(fehler(leadPruefen({ ...gut, plz: "4457" }))).toMatch(/Postleitzahl/);
    expect(fehler(leadPruefen({ ...gut, plz: "44575<script>" }))).toMatch(/Postleitzahl/);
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

  it("weist Skript- und Formelzeichen in Namen ab", () => {
    expect(fehler(leadPruefen({ ...gut, nachname: "<img src=x onerror=alert(1)>" }))).toMatch(/ungültige Zeichen/);
    expect(fehler(leadPruefen({ ...gut, vorname: "=HYPERLINK(\"http://x\")" }))).toMatch(/ungültige Zeichen/);
    expect(fehler(leadPruefen({ ...gut, firma: "<b>Firma</b>", kundenart: "Gewerbe" }))).toMatch(/Firmenname/);
    expect(fehler(leadPruefen({ ...gut, ort: "Dortmund\"><svg>" }))).toMatch(/Ort/);
    // Echte Namen mit Bindestrich, Apostroph, Punkt und Umlauten gehen durch
    expect("fehler" in leadPruefen({ ...gut, vorname: "Anna-Lena", nachname: "O'Brien-Müller" })).toBe(false);
    expect("fehler" in leadPruefen({ ...gut, kundenart: "Gewerbe", firma: "Müller & Söhne GmbH & Co. KG" })).toBe(false);
    expect("fehler" in leadPruefen({ ...gut, ort: "Castrop-Rauxel (Habinghorst)" })).toBe(false);
  });
  it("prüft die Telefonnummer", () => {
    expect(fehler(leadPruefen({ ...gut, telefon: "abc" }))).toMatch(/Telefonnummer/);
    expect(fehler(leadPruefen({ ...gut, telefon: "12" }))).toMatch(/Telefonnummer/);
    expect("fehler" in leadPruefen({ ...gut, telefon: "+49 (0) 2305/123-456" })).toBe(false);
  });
  it("bereinigt unsichtbare Unicode-Steuerzeichen", () => {
    const r = leadPruefen({ ...gut, nachname: "Mus\u202eter\u200b", nachricht: "Hallo\u2066 Welt\ufeff" });
    if ("fehler" in r) throw new Error(r.fehler);
    expect(r.lead.nachname).toBe("Muster");
    expect(r.nachricht).toContain("Hallo Welt");
    // Gleiche Schreibweise (NFC): "u" + Trema wird zu "ü"
    expect(feld("Mu\u0308ller")).toBe("Müller");
    // Kaputte Zeichen (einzelne Surrogate) werfen keinen Fehler
    expect(feld("A\ud800B")).toBe("A\ufffdB");
  });
  it("ignoriert fremde Felder und weist viele davon ab", () => {
    const r = leadPruefen({ ...gut, rolle: "ADMIN", kundeId: "x" });
    expect("fehler" in r).toBe(false);
    if (!("fehler" in r)) expect(JSON.stringify(r.lead)).not.toMatch(/ADMIN|kundeId/);
    const viele = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`x${i}`, "1"]));
    expect(fehler(leadPruefen({ ...gut, ...viele }))).toMatch(/Ungültige Daten/);
    expect(fehler(leadPruefen([] as unknown as Record<string, unknown>))).toMatch(/Ungültige Daten/);
  });
  it("nimmt Anliegen nur aus der Liste und Seite nur als Pfad", () => {
    const r = leadPruefen({ ...gut, anliegen: "Etwas anderes", _seite: "https://boese.example/x" });
    if ("fehler" in r) throw new Error(r.fehler);
    expect(r.lead.anliegen).toBeUndefined();
    expect(r.nachricht).toContain("Anliegen: Etwas anderes");
    expect(r.lead.seite).toBeUndefined();
    const r2 = leadPruefen({ ...gut, _seite: "/klimaanlage-dortmund" });
    if (!("fehler" in r2)) expect(r2.lead.seite).toBe("/klimaanlage-dortmund");
  });
});
