import { describe, expect, it } from "vitest";
import { nettoMinuten, pauseMinuten, pauseAbschliessen, tagesStand, minutenText, berlinTagesbeginn, luecken } from "@/lib/zeit";
import { feiertageNRW, feiertagAm } from "@/lib/feiertage";

const t = (hhmm: string, tag = "2026-12-14") => new Date(`${tag}T${hhmm}:00+01:00`); // Winterzeit Berlin

describe("Stempeluhr: Arbeitszeit und Pausen", () => {
  it("rechnet netto = Dauer minus verbuchte Pause", () => {
    expect(nettoMinuten({ beginn: t("07:30"), ende: t("16:00"), pauseMin: 30 })).toBe(480);
  });

  it("hält die Uhr an, solange eine Pause läuft", () => {
    const z = { beginn: t("07:30"), ende: null, pauseMin: 0, pauseSeit: t("12:00") };
    expect(nettoMinuten(z, t("12:20"))).toBe(270);
    expect(nettoMinuten(z, t("12:45"))).toBe(270);
    expect(pauseMinuten(z, t("12:20"))).toBe(20);
  });

  it("verbucht die laufende Pause beim Weiterarbeiten", () => {
    expect(pauseAbschliessen({ pauseMin: 10, pauseSeit: t("12:00") }, t("12:30"))).toBe(40);
    expect(pauseAbschliessen({ pauseMin: 10, pauseSeit: null }, t("12:30"))).toBe(10);
  });

  it("zählt kurze Lücken zwischen zwei Stempelungen als Pause, lange nicht", () => {
    const a = { beginn: t("07:00"), ende: t("12:00"), pauseMin: 0 };
    expect(luecken([a, { beginn: t("12:30"), ende: t("16:00"), pauseMin: 0 }])).toBe(30);
    expect(luecken([a, { beginn: t("17:00"), ende: t("19:00"), pauseMin: 0 }])).toBe(0);
  });

  it("warnt nach 6 Stunden ohne 30 Minuten Pause (ArbZG § 4)", () => {
    expect(tagesStand([{ beginn: t("07:00"), ende: t("13:30"), pauseMin: 0 }]).hinweis).toMatch(/30 Minuten/);
    expect(tagesStand([{ beginn: t("07:00"), ende: t("14:00"), pauseMin: 30 }]).hinweis).toBeNull();
    expect(tagesStand([{ beginn: t("07:00"), ende: t("12:00"), pauseMin: 0 }]).hinweis).toBeNull();
  });

  it("verlangt nach 9 Stunden 45 Minuten, Pausen unter 15 Minuten zählen nicht", () => {
    expect(tagesStand([{ beginn: t("06:00"), ende: t("16:00"), pauseMin: 30 }]).hinweis).toMatch(/45 Minuten/);
    expect(tagesStand([{ beginn: t("07:00"), ende: t("14:00"), pauseMin: 10 }]).hinweis).toMatch(/Bisher: 0 Minuten/);
  });

  it("zeigt Stunden lesbar", () => {
    expect(minutenText(425)).toBe("7:05 h");
    expect(minutenText(0)).toBe("0:00 h");
  });

  it("findet Mitternacht in Berlin, auch an den Tagen der Zeitumstellung", () => {
    expect(berlinTagesbeginn(new Date("2026-12-14T10:00:00Z")).toISOString()).toBe("2026-12-13T23:00:00.000Z");
    expect(berlinTagesbeginn(new Date("2026-07-01T10:00:00Z")).toISOString()).toBe("2026-06-30T22:00:00.000Z");
    expect(berlinTagesbeginn(new Date("2027-03-28T10:00:00Z")).toISOString()).toBe("2027-03-27T23:00:00.000Z");
    expect(berlinTagesbeginn(new Date("2026-10-25T10:00:00Z")).toISOString()).toBe("2026-10-24T22:00:00.000Z");
    expect(berlinTagesbeginn(new Date("2026-12-13T23:30:00Z")).toISOString()).toBe("2026-12-13T23:00:00.000Z");
  });
});

describe("Feiertage NRW", () => {
  it("kennt die beweglichen Feiertage 2026 und 2027", () => {
    expect(feiertagAm("2026-04-03")).toBe("Karfreitag");
    expect(feiertagAm("2026-06-04")).toBe("Fronleichnam");
    expect(feiertagAm("2027-03-29")).toBe("Ostermontag");
    expect(feiertagAm("2027-05-06")).toBe("Christi Himmelfahrt");
    expect(feiertagAm("2027-05-17")).toBe("Pfingstmontag");
  });
  it("hat 11 Feiertage inklusive Allerheiligen, kein Werktag ist Feiertag", () => {
    expect(feiertageNRW(2026).size).toBe(11);
    expect(feiertagAm("2026-11-01")).toBe("Allerheiligen");
    expect(feiertagAm("2026-12-14")).toBeNull();
  });
});
