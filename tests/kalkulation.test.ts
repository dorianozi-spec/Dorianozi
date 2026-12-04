import { describe, it, expect } from "vitest";
import { stundensatz, belegSummen, auswertung, positionenAusProtokoll, STUNDENSATZ_STANDARD, type Position } from "../src/lib/kalkulation";

describe("Stundensatz", () => {
  it("rechnet Lohn + Gemeinkosten + Gewinn", () => {
    const r = stundensatz({ ...STUNDENSATZ_STANDARD, lohnStunde: 20, lohnnebenkostenProzent: 100, monteure: 1, produktiveStundenJahr: 1000, miete: 10000, fahrzeuge: 0, versicherungen: 0, buero: 0, werkzeug: 0, unternehmerlohn: 0, sonstiges: 0, wagnisGewinnProzent: 10 });
    expect(r.lohnkosten).toBe(40);
    expect(r.gemeinkosten).toBe(10);
    expect(r.selbstkosten).toBe(50);
    expect(r.verrechnungssatz).toBe(55);
  });
});

const pos: Position[] = [
  { art: "MATERIAL", bezeichnung: "Klimagerät", menge: 1, einheit: "Stk.", ekPreis: 800, einzelpreis: 1000 },
  { art: "LOHN", bezeichnung: "Montage", menge: 6, einheit: "Std.", einzelpreis: 70 },
  { art: "TEXT", bezeichnung: "Hinweis", menge: 0, einheit: "", einzelpreis: 0 },
  { art: "MATERIAL", bezeichnung: "Alternativ: Großes Gerät", menge: 1, einheit: "Stk.", einzelpreis: 1500, alternativ: true },
];

describe("Belegsummen", () => {
  it("summiert ohne Text/Alternativ, mit MwSt und § 35a-Anteil", () => {
    const s = belegSummen(pos, 19);
    expect(s.netto).toBe(1420);
    expect(s.mwst).toBe(269.8);
    expect(s.brutto).toBe(1689.8);
    expect(s.lohnBrutto).toBe(499.8);
  });
  it("Rabatt und Abzug bereits gestellter Abschläge", () => {
    const s = belegSummen(pos, 19, 10, 500);
    expect(s.gesamtNetto).toBe(1278);
    expect(s.netto).toBe(778);
  });
  it("Auswertung: Deckungsbeitrag mit Selbstkosten", () => {
    const a = auswertung(pos, 0, 50);
    expect(a.materialEk).toBe(800);
    expect(a.stunden).toBe(6);
    expect(a.deckungsbeitrag).toBe(1420 - 800 - 300);
  });
});

describe("Rechnung aus Arbeitsbericht", () => {
  it("übernimmt Zeit (Viertelstunden), Fahrt und Material mit Katalogpreis", () => {
    const p = positionenAusProtokoll(
      { titel: "Arbeitsbericht", nummer: "P-2026-1001", werte: { von: "08:00", bis: "10:10", pause: 0, fahrzeit: 20, taetigkeit: "Motor getauscht", material: [{ bez: "Ventilatormotor", menge: "1", einheit: "Stk." }, { bez: "Unbekannt", menge: "2", einheit: "m" }] } },
      [{ id: "m1", bezeichnung: "Ventilatormotor", einheit: "Stk.", kategorie: "Bauteile", ekPreis: 100, vkPreis: null }],
      70, 25,
    );
    expect(p[0]).toMatchObject({ art: "LOHN", menge: 2.25, einzelpreis: 70, beschreibung: "Motor getauscht" });
    expect(p[1]).toMatchObject({ bezeichnung: "Fahrzeit", menge: 0.5 });
    expect(p[2]).toMatchObject({ bezeichnung: "Ventilatormotor", ekPreis: 100, einzelpreis: 125, materialId: "m1" });
    expect(p[3]).toMatchObject({ bezeichnung: "Unbekannt", menge: 2, einzelpreis: 0 });
  });
});
