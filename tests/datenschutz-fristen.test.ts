// Datenschutz-Modul: Fristen (Löschkonzept, Art. 12 Abs. 3, Art. 33 DSGVO), Zeitumrechnung, Meldetext, Verzeichnis.
import { describe, expect, it } from "vitest";
import {
  REGELN, antwortFrist, berlinMitternacht, fristEndeJahresende, meldefristEnde, naechsterWerktag,
  restStunden, restTage, stichtagJahresende, stichtage, vorMonaten,
} from "@/lib/datenschutz/fristen";
import { ausBerlinZeit, berlinEingabe, meldeEntwurf } from "@/lib/datenschutz/texte";
import { VERZEICHNIS } from "@/lib/datenschutz/verzeichnis";
import { DIENSTE } from "@/lib/datenschutz/dienste";
import { SPERR_OBJEKTE } from "@/lib/datenschutz/sperren";

const iso = (d: Date) => d.toISOString();

describe("Fristen ab Jahresende (§ 147 AO, § 257 HGB)", () => {
  it("Mitternacht deutscher Zeit, Winter und Sommer", () => {
    expect(iso(berlinMitternacht(2026, 1, 1))).toBe("2025-12-31T23:00:00.000Z");
    expect(iso(berlinMitternacht(2026, 7, 1))).toBe("2026-06-30T22:00:00.000Z");
  });

  it("Stichtag: 6 Jahre, heute 13.12.2026 → alles vor dem 01.01.2020 ist abgelaufen", () => {
    expect(iso(stichtagJahresende(new Date("2026-12-13T10:00:00Z"), 6))).toBe("2019-12-31T23:00:00.000Z");
  });

  it("Silvesternacht zählt nach deutscher Zeit (00:30 Uhr am 01.01.2027 ist schon 2027)", () => {
    expect(iso(stichtagJahresende(new Date("2026-12-31T23:30:00Z"), 6))).toBe("2020-12-31T23:00:00.000Z");
  });

  it("Fristende für einen Beleg vom 01.06.2019 bei 6 Jahren: 01.01.2026", () => {
    expect(iso(fristEndeJahresende(new Date("2019-06-01T10:00:00Z"), 6))).toBe("2025-12-31T23:00:00.000Z");
  });

  it("Stichtag und Fristende passen zusammen (abgelaufen genau dann, wenn Fristende erreicht)", () => {
    const heute = new Date("2026-12-13T10:00:00Z");
    for (const jahre of [1, 2, 3, 5, 6, 8]) {
      for (const tag of ["2016-03-01", "2018-12-31T22:30:00Z", "2019-01-01T00:30:00Z", "2020-06-15", "2021-12-31", "2024-02-29", "2026-01-01"]) {
        const d = new Date(tag);
        const abgelaufen = d < stichtagJahresende(heute, jahre);
        expect(abgelaufen, `${tag} / ${jahre} J.`).toBe(fristEndeJahresende(d, jahre) <= heute);
      }
    }
  });

  it("Änderungsprotokoll wird frühestens nach 24 Monaten gelöscht (Datenbank-Sperre)", () => {
    const heute = new Date("2026-12-13T10:00:00Z");
    expect(stichtage(heute).protokoll < vorMonaten(heute, 24)).toBe(true);
  });
});

describe("Antwortfrist für Betroffenenanfragen (Art. 12 Abs. 3 DSGVO)", () => {
  it("gleicher Tag im Folgemonat", () => {
    expect(iso(antwortFrist(new Date("2026-03-15T09:00:00Z")))).toBe("2026-04-15T09:00:00.000Z");
  });
  it("Monatsende: 31.01. → 28.02.", () => {
    expect(iso(antwortFrist(new Date("2026-01-31T09:00:00Z")))).toBe("2026-02-28T09:00:00.000Z");
  });
  it("Verlängerung um 2 Monate (insgesamt 3) über den Jahreswechsel", () => {
    expect(iso(antwortFrist(new Date("2026-11-30T09:00:00Z"), 3))).toBe("2027-02-28T09:00:00.000Z");
  });
  it("Wochenende und Feiertag verschieben auf den nächsten Werktag", () => {
    expect(iso(naechsterWerktag(new Date("2026-02-28T09:00:00Z")))).toBe("2026-03-02T09:00:00.000Z"); // Sa → Mo
    expect(iso(naechsterWerktag(new Date("2026-03-04T09:00:00Z")))).toBe("2026-03-04T09:00:00.000Z"); // Mi bleibt
    const ostermontag = (d: Date) => d.toISOString().startsWith("2026-04-06");
    expect(iso(naechsterWerktag(new Date("2026-04-04T09:00:00Z"), ostermontag))).toBe("2026-04-07T09:00:00.000Z");
  });
  it("Resttage werden aufgerundet", () => {
    expect(restTage(new Date("2026-12-20T12:00:00Z"), new Date("2026-12-13T10:00:00Z"))).toBe(8);
  });
});

describe("Datenpannen (Art. 33 DSGVO)", () => {
  const bekannt = new Date("2026-12-13T08:00:00Z");
  it("72-Stunden-Frist", () => {
    expect(iso(meldefristEnde(bekannt))).toBe("2026-12-16T08:00:00.000Z");
    expect(restStunden(bekannt, new Date("2026-12-14T08:00:00Z"))).toBe(48);
    expect(restStunden(bekannt, new Date("2026-12-16T09:00:00Z"))).toBeLessThan(0);
  });

  const vorfall = {
    nummer: 3, titel: "Laptop verloren", bekanntAm: bekannt, geschehenAm: null, beschreibung: null,
    datenarten: ["kontakt", "unbekannt-id"], betroffeneGruppen: ["Kunden"], betroffeneAnzahl: 40,
    folgen: null, massnahmen: "Fernlöschung", verspaetungGrund: null,
  };
  it("Meldetext enthält die Pflichtangaben a) bis d)", () => {
    const t = meldeEntwurf(vorfall, { name: "Muster", kontakt: "" }, new Date("2026-12-14T08:00:00Z"));
    for (const teil of ["a) Art der Verletzung: Laptop verloren", "b) Kontakt", "c) Wahrscheinliche Folgen", "d) Ergriffene oder vorgeschlagene Maßnahmen: Fernlöschung", "ungefähre Zahl: 40", "Art. 33 Abs. 4"]) {
      expect(t).toContain(teil);
    }
    expect(t).not.toContain("Begründung der Verzögerung");
  });
  it("nach 72 Stunden wird eine Begründung der Verzögerung verlangt", () => {
    const t = meldeEntwurf(vorfall, { name: "Muster", kontakt: "x" }, new Date("2026-12-17T08:00:00Z"));
    expect(t).toContain("Begründung der Verzögerung (Art. 33 Abs. 1 Satz 2): noch zu ergänzen");
  });
});

describe("Zeiteingabe in deutscher Zeit", () => {
  it("Sommer- und Winterzeit", () => {
    expect(iso(ausBerlinZeit("2026-07-01T10:00")!)).toBe("2026-07-01T08:00:00.000Z");
    expect(iso(ausBerlinZeit("2026-01-15T10:00")!)).toBe("2026-01-15T09:00:00.000Z");
  });
  it("nur Datum → 12 Uhr; Unsinn → leer", () => {
    expect(iso(ausBerlinZeit("2026-01-15")!)).toBe("2026-01-15T11:00:00.000Z");
    expect(ausBerlinZeit("15.01.2026")).toBeNull();
    expect(ausBerlinZeit(undefined)).toBeNull();
  });
  it("Hin- und Rückweg ergeben dieselbe Eingabe", () => {
    for (const s of ["2026-03-29T03:30", "2026-10-25T12:00", "2026-12-31T23:59", "2027-01-01T00:00"]) {
      expect(berlinEingabe(ausBerlinZeit(s))).toBe(s);
    }
  });
});

describe("Datenverzeichnis und Fristenkatalog sind vollständig", () => {
  it("jede Datenkategorie hat alle Pflichtangaben (Zweck, Rechtsgrundlage, Speicherort, Zugriff, Frist, Löschung, Empfänger, Drittland)", () => {
    for (const k of VERZEICHNIS) {
      for (const [feld, wert] of Object.entries(k)) expect(String(wert).trim(), `${k.nr} ${feld}`).not.toBe("");
    }
  });
  it("Nummern sind eindeutig und lückenlos D01 bis D29", () => {
    const nr = VERZEICHNIS.map((k) => k.nr);
    expect(new Set(nr).size).toBe(nr.length);
    expect(nr).toEqual(Array.from({ length: 29 }, (_, i) => `D${String(i + 1).padStart(2, "0")}`));
  });
  it("jede Löschregel verweist nur auf vorhandene Datenkategorien und nennt Frist und Grundlage", () => {
    const vorhanden = new Set(VERZEICHNIS.map((k) => k.nr));
    const ids = REGELN.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of REGELN) {
      expect(r.frist.trim(), r.id).not.toBe("");
      expect(r.grundlage.trim(), r.id).not.toBe("");
      for (const d of r.daten.match(/D\d\d/g) ?? []) expect(vorhanden.has(d), `${r.id} → ${d}`).toBe(true);
    }
  });
  it("Regeln ohne gesetzliche Klarheit sind standardmäßig aus und begründet", () => {
    for (const r of REGELN.filter((x) => x.standardAus)) expect(r.hinweis, r.id).toBeTruthy();
  });
  it("externe Dienste sind eindeutig und nennen Land und Zweck", () => {
    const ids = DIENSTE.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of DIENSTE) {
      expect(d.land.trim(), d.id).not.toBe("");
      expect(d.zweck.trim(), d.id).not.toBe("");
    }
  });
  it("Löschsperren decken alle Bereiche der Lösch-Automatik ab", () => {
    expect(SPERR_OBJEKTE).toEqual(expect.arrayContaining(["Kunde", "Mitarbeiter", "Bewerbung", "Posteingang", "Anruf", "Telematik", "Protokoll", "Alles"]));
  });
});
