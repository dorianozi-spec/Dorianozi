import { describe, it, expect } from "vitest";
import { stundensatz, belegSummen, auswertung, positionenAusProtokoll, STUNDENSATZ_STANDARD, type Position } from "../src/lib/kalkulation";

describe("Stundensatz", () => {
  it("rechnet Lohn + Gemeinkosten + Gewinn", () => {
    // 40 h × 52 = 2080 bezahlt; 0 Ausfall; 50 % produktiv → 1040 h; Jahreslohn 20 × 2080 = 41.600 + 25 % AG = 52.000
    const r = stundensatz({ ...STUNDENSATZ_STANDARD, lohnStunde: 20, wochenstunden: 40, urlaubstage: 0, feiertage: 0, krankheitstage: 0, produktivquote: 50, sonderzahlungenProzent: 0, svAgProzent: 20, bgProzent: 3, umlagenProzent: 2, monteure: 1, miete: 10400, fahrzeuge: 0, versicherungen: 0, buero: 0, werkzeug: 0, unternehmerlohn: 0, sonstiges: 0, wagnisGewinnProzent: 10 });
    expect(r.produktiveStunden).toBe(1040);
    expect(r.lohnkosten).toBe(50);
    expect(r.lohnnebenkostenProzent).toBe(150);
    expect(r.gemeinkosten).toBe(10);
    expect(r.selbstkosten).toBe(60);
    expect(r.verrechnungssatz).toBe(66);
  });
  it("Urlaub, Feiertage und Krankheit verringern die verkaufbaren Stunden", () => {
    const r = stundensatz({ ...STUNDENSATZ_STANDARD, wochenstunden: 40, urlaubstage: 30, feiertage: 10, krankheitstage: 10, produktivquote: 100 });
    expect(r.ausfallStunden).toBe(400);
    expect(r.produktiveStunden).toBe(1680);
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
