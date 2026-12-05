import { describe, expect, it } from "vitest";
import { co2eTonnen, naechsterTermin, pruefIntervall, terminStatus } from "@/lib/fgas";

describe("F-Gas Prüfintervalle", () => {
  it("berechnet CO2-Äquivalent", () => {
    expect(co2eTonnen("R410A", 2.4)).toBe(5.01);
    expect(co2eTonnen("R32", 1)).toBe(0.68);
  });
  it("unter 5 t keine Pflicht", () => {
    expect(pruefIntervall({ kaeltemittel: "R32", fuellmengeKg: 1.5 }).intervallMonate).toBeNull();
  });
  it("5–50 t: 12 Monate, mit Leckage-Erkennung 24", () => {
    expect(pruefIntervall({ kaeltemittel: "R410A", fuellmengeKg: 10 }).intervallMonate).toBe(12);
    expect(pruefIntervall({ kaeltemittel: "R410A", fuellmengeKg: 10, leckageerkennung: true }).intervallMonate).toBe(24);
  });
  it("50–500 t: 6 Monate", () => {
    expect(pruefIntervall({ kaeltemittel: "R404A", fuellmengeKg: 20 }).intervallMonate).toBe(6);
  });
  it("ab 500 t: 3 Monate", () => {
    expect(pruefIntervall({ kaeltemittel: "R404A", fuellmengeKg: 150 }).intervallMonate).toBe(3);
  });
  it("hermetisch erst ab 10 t", () => {
    expect(pruefIntervall({ kaeltemittel: "R410A", fuellmengeKg: 3, hermetisch: true }).intervallMonate).toBeNull();
    expect(pruefIntervall({ kaeltemittel: "R410A", fuellmengeKg: 3 }).intervallMonate).toBe(12);
  });
  it("natürliche Kältemittel ohne Pflicht", () => {
    expect(pruefIntervall({ kaeltemittel: "R744", fuellmengeKg: 50 }).intervallMonate).toBeNull();
  });
  it("nächster Termin und Status", () => {
    const t = naechsterTermin(new Date("2026-01-15"), null, 12)!;
    expect(t.toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(terminStatus(t, new Date("2027-01-01"))).toBe("bald");
    expect(terminStatus(t, new Date("2027-02-01"))).toBe("ueberfaellig");
    expect(terminStatus(t, new Date("2026-06-01"))).toBe("ok");
  });
});

describe("F-Gas Anhang II (HFO)", () => {
  it("R1234yf ab 1 kg prüfpflichtig, obwohl CO2e winzig", () => {
    expect(pruefIntervall({ kaeltemittel: "R1234yf", fuellmengeKg: 0.8 }).intervallMonate).toBeNull();
    expect(pruefIntervall({ kaeltemittel: "R1234yf", fuellmengeKg: 1.5 }).intervallMonate).toBe(12);
    expect(pruefIntervall({ kaeltemittel: "R1234ze", fuellmengeKg: 40 }).intervallMonate).toBe(6);
    expect(pruefIntervall({ kaeltemittel: "R1234ze", fuellmengeKg: 120 }).intervallMonate).toBe(3);
  });
  it("hermetisch HFO erst ab 2 kg", () => {
    expect(pruefIntervall({ kaeltemittel: "R1234yf", fuellmengeKg: 1.5, hermetisch: true }).intervallMonate).toBeNull();
  });
});
