import { describe, expect, it } from "vitest";
import { fehlversuchBremse, ipAusKopf } from "@/lib/bremse";

describe("Login-Bremse pro Anschluss", () => {
  it("sperrt erst nach der erlaubten Zahl an Fehlversuchen", () => {
    let t = 0;
    const b = fehlversuchBremse(3, 60_000, () => t);
    for (let i = 0; i < 2; i++) b.fehlversuch("1.2.3.4");
    expect(b.gesperrt("1.2.3.4")).toBe(false);
    b.fehlversuch("1.2.3.4");
    expect(b.gesperrt("1.2.3.4")).toBe(true);
  });
  it("betrifft nur den einen Anschluss", () => {
    const b = fehlversuchBremse(2, 60_000, () => 0);
    b.fehlversuch("1.2.3.4");
    b.fehlversuch("1.2.3.4");
    expect(b.gesperrt("1.2.3.4")).toBe(true);
    expect(b.gesperrt("5.6.7.8")).toBe(false);
  });
  it("gibt den Anschluss nach Ablauf der Zeit wieder frei", () => {
    let t = 0;
    const b = fehlversuchBremse(2, 60_000, () => t);
    b.fehlversuch("1.2.3.4");
    t = 30_000;
    b.fehlversuch("1.2.3.4");
    expect(b.gesperrt("1.2.3.4")).toBe(true);
    t = 60_001; // der erste Versuch ist abgelaufen
    expect(b.gesperrt("1.2.3.4")).toBe(false);
    t = 90_001;
    expect(b.gesperrt("1.2.3.4")).toBe(false);
  });
  it("liest den Absender aus X-Forwarded-For", () => {
    expect(ipAusKopf("203.0.113.7")).toBe("203.0.113.7");
    expect(ipAusKopf("203.0.113.7, 10.0.0.1")).toBe("203.0.113.7");
    expect(ipAusKopf(null)).toBe("unbekannt");
  });
});
