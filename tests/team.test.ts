import { describe, it, expect } from "vitest";
import { arbeitstage, kuendigung, naechsterGeburtstag, wochenstart, kalenderwoche, jahresbeitrag, fahrzeugFristen } from "../src/lib/team";

const d = (s: string) => new Date(`${s}T12:00:00Z`);

describe("Team-Hilfen", () => {
  it("zählt Arbeitstage Mo–Fr", () => {
    expect(arbeitstage(d("2026-12-07"), d("2026-12-11"))).toBe(5);
    expect(arbeitstage(d("2026-12-07"), d("2026-12-14"))).toBe(6);
    expect(arbeitstage(d("2026-12-12"), d("2026-12-13"))).toBe(0);
  });
  it("berechnet Kündigungstermin mit jährlicher Verlängerung", () => {
    const k = kuendigung(d("2025-01-01"), 3, d("2026-09-01"))!;
    expect(k.faelligkeit.toISOString().slice(0, 10)).toBe("2027-01-01");
    expect(k.kuendigenBis.toISOString().slice(0, 10)).toBe("2026-10-01");
  });
  it("springt ins Folgejahr, wenn die Frist schon vorbei ist", () => {
    const k = kuendigung(d("2027-01-01"), 3, d("2026-12-04"))!;
    expect(k.faelligkeit.toISOString().slice(0, 10)).toBe("2028-01-01");
  });
  it("findet den nächsten Geburtstag", () => {
    const g = naechsterGeburtstag(d("1990-12-10"), d("2026-12-04"));
    expect(g.inTagen).toBe(6);
    expect(g.alter).toBe(36);
    expect(naechsterGeburtstag(d("1990-01-02"), d("2026-12-04")).am.getUTCFullYear()).toBe(2027);
  });
  it("Woche und KW", () => {
    expect(wochenstart(d("2026-12-04")).toISOString().slice(0, 10)).toBe("2026-11-30");
    expect(kalenderwoche(d("2026-12-04"))).toBe(49);
    expect(kalenderwoche(d("2027-01-01"))).toBe(53);
  });
  it("Jahresbeitrag und Fahrzeugfristen", () => {
    expect(jahresbeitrag(50, "monatlich")).toBe(600);
    const f = fahrzeugFristen({ tuevBis: d("2026-12-20"), uvvBis: d("2026-11-01"), serviceFaellig: d("2027-06-01"), vertragEnde: null, besitzart: "KAUF" }, d("2026-12-04"));
    expect(f.map((x) => x.status)).toEqual(["ueberfaellig", "bald", "ok"]);
  });
});
