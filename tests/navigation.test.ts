// CRM 2.0: Navigation, Rollen-Sichtbarkeit, sichere Rücksprungziele, Anfragen-Ablauf und Dublettenprüfung.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Rolle } from "@prisma/client";
import { BEREICHE, bereicheFuer, bereichVon, handyBereiche, reiterVon, sicheresZiel } from "@/lib/bereiche";
import { ANFRAGE_STATUS, UEBERGAENGE, altStatus, darfWechseln, istOffen } from "@/lib/anfragen";
import { AUFTRAG_SCHRITTE, WEITER } from "@/lib/auftraege";
import { dublettenBewerten, normTelefon } from "@/lib/dubletten-pruefen";

const ROLLEN: Rolle[] = ["ADMIN", "BUERO", "MONTEUR"];
const APP = path.resolve(import.meta.dirname, "../src/app/(app)");
const seite = (href: string) => path.join(APP, href === "/" ? "" : href, "page.tsx");

describe("Hauptnavigation", () => {
  it("hat genau die 9 Bereiche in der vorgegebenen Reihenfolge", () => {
    expect(BEREICHE.map((b) => b.text)).toEqual(["Übersicht", "Anfragen", "Kunden", "Aufträge", "Planung", "Anlagen", "Dokumente", "Einstellungen", "Sicherheit"]);
  });

  it("hat keine doppelten Ziele (jede Seite gehört zu genau einem Bereich)", () => {
    const ziele = BEREICHE.flatMap((b) => b.reiter.map((r) => r.href));
    expect(new Set(ziele).size).toBe(ziele.length);
    for (const z of ziele) expect(bereichVon(z)?.reiter.some((r) => r.href === z)).toBe(true);
  });

  it("jeder Reiter zeigt auf eine vorhandene Seite", () => {
    for (const b of BEREICHE) for (const r of b.reiter) expect(existsSync(seite(r.href)), r.href).toBe(true);
  });

  it("Sichtbarkeit je Rolle passt zur Zugriffsprüfung der Seite", () => {
    // requireBenutzer(NUR_ADMIN) → nur Chef, requireBenutzer(DARF_BEARBEITEN) → Chef + Büro, requireBenutzer() → alle
    for (const b of BEREICHE) for (const r of b.reiter) {
      const code = readFileSync(seite(r.href), "utf8");
      const aufruf = code.match(/requireBenutzer\(([^)]*)\)/)?.[1]?.trim();
      expect(aufruf, `${r.href} ohne requireBenutzer`).not.toBeUndefined();
      const seitenRollen = aufruf === "NUR_ADMIN" ? ["ADMIN"] : aufruf === "DARF_BEARBEITEN" ? ["ADMIN", "BUERO"] : aufruf === "" ? ROLLEN : null;
      expect(seitenRollen, `${r.href}: ${aufruf}`).not.toBeNull();
      expect([...(r.rollen ?? ROLLEN)].sort(), r.href).toEqual([...seitenRollen!].sort());
    }
  });

  it("Monteure sehen keine Büro- oder Chef-Seiten", () => {
    const m = bereicheFuer("MONTEUR");
    const ziele = m.flatMap((b) => b.reiter.map((r) => r.href));
    expect(m.map((b) => b.id)).not.toContain("auftraege");
    for (const verboten of ["/anfragen", "/belege", "/finanzen", "/finanzen/ausgaben", "/personal", "/benutzer", "/integrationen", "/kalkulation", "/sicherheit/protokoll"]) expect(ziele).not.toContain(verboten);
    expect(ziele).toEqual(expect.arrayContaining(["/", "/aufgaben", "/plantafel", "/anlagen", "/kunden", "/sicherheit"]));
  });

  it("Chef sieht alle Bereiche, Büro alles außer Chef-Seiten", () => {
    expect(bereicheFuer("ADMIN")).toHaveLength(9);
    const buero = bereicheFuer("BUERO").flatMap((b) => b.reiter.map((r) => r.href));
    expect(buero).toContain("/anfragen");
    expect(buero).not.toContain("/finanzen");
    expect(buero).not.toContain("/benutzer");
  });

  it("untere Handy-Leiste nutzt nur Bereiche, die die Rolle sieht", () => {
    for (const rolle of ROLLEN) {
      const ids = bereicheFuer(rolle).map((b) => b.id);
      for (const h of handyBereiche(rolle)) expect(ids).toContain(h);
    }
  });

  it("ordnet Detailseiten dem richtigen Bereich und Reiter zu", () => {
    expect(bereichVon("/kunden/abc")?.id).toBe("kunden");
    expect(bereichVon("/standorte/abc")?.id).toBe("kunden");
    expect(bereichVon("/auftraege/abc")?.id).toBe("auftraege");
    expect(bereichVon("/projekte/abc")?.id).toBe("auftraege");
    expect(bereichVon("/finanzen/ausgaben/abc")?.id).toBe("dokumente");
    expect(bereichVon("/personal/bewerbungen/abc")?.id).toBe("planung");
    expect(bereichVon("/sicherheit/protokoll")?.id).toBe("sicherheit");
    const planung = BEREICHE.find((b) => b.id === "planung")!;
    expect(reiterVon("/personal/bewerbungen/x", planung.reiter)?.text).toBe("Bewerbungen");
    expect(reiterVon("/personal/x", planung.reiter)?.text).toBe("Team");
  });
});

describe("Sichere Rücksprungziele (keine offenen Weiterleitungen)", () => {
  it("lässt interne Listen mit Filtern durch", () => {
    expect(sicheresZiel("/kunden?q=m%C3%BCller&typ=GEWERBE&seite=2")).toBe("/kunden?q=m%C3%BCller&typ=GEWERBE&seite=2");
    expect(sicheresZiel("/auftraege?status=beauftragt#oben")).toBe("/auftraege?status=beauftragt#oben");
    expect(sicheresZiel("/")).toBe("/");
  });
  it.each([
    "//boese.example", "/\\boese.example", "https://boese.example/kunden", "javascript:alert(1)", "kunden",
    " /kunden", "/kunden\n", "/kunden\\..\\x", "/api/lead", "/login", "/_next/static/x", "/unbekannt", "/%2F%2Fboese.example",
  ])("weist %j ab", (ziel) => {
    expect(sicheresZiel(ziel, "/kunden")).toBe("/kunden");
  });
  it("weist Nicht-Texte und zu lange Ziele ab", () => {
    expect(sicheresZiel(undefined)).toBe("/");
    expect(sicheresZiel(42)).toBe("/");
    expect(sicheresZiel("/kunden?" + "a".repeat(3000))).toBe("/");
  });
});

describe("Anfragen: Status und Übergänge", () => {
  it("hat genau die 7 vorgegebenen Status", () => {
    expect(ANFRAGE_STATUS.map((s) => s.text)).toEqual(["Neu", "In Bearbeitung", "Rückfrage erforderlich", "Angebot erstellt", "Auftrag erteilt", "Abgeschlossen", "Abgelehnt"]);
  });
  it("jeder Status ist erreichbar und hat einen Ausweg", () => {
    const ziele = new Set(Object.values(UEBERGAENGE).flat());
    for (const s of ANFRAGE_STATUS) {
      if (s.wert !== "NEU") expect(ziele.has(s.wert), s.wert).toBe(true);
      expect(UEBERGAENGE[s.wert].length, s.wert).toBeGreaterThan(0);
      expect(UEBERGAENGE[s.wert]).not.toContain(s.wert);
    }
  });
  it("erlaubt keine Sprünge zurück auf Neu und kein Abschließen ohne Bearbeitung", () => {
    for (const s of ANFRAGE_STATUS) expect(darfWechseln(s.wert, "NEU")).toBe(false);
    expect(darfWechseln("NEU", "ABGESCHLOSSEN")).toBe(false);
    expect(darfWechseln("AUFTRAG", "ABGELEHNT")).toBe(false);
    expect(darfWechseln("ABGESCHLOSSEN", "IN_BEARBEITUNG")).toBe(true);
  });
  it("hält das alte Feld für die 24-Stunden-Auswertung passend", () => {
    expect(altStatus("NEU")).toBe("NEU");
    expect(altStatus("RUECKFRAGE")).toBe("NEU");
    expect(altStatus("ANGEBOT")).toBe("ERLEDIGT");
    expect(istOffen("IN_BEARBEITUNG")).toBe(true);
    expect(istOffen("ABGELEHNT")).toBe(false);
  });
});

describe("Aufträge: Schritte", () => {
  it("jeder offene Schritt hat genau einen nächsten Schritt in der Reihenfolge", () => {
    for (let i = 0; i < AUFTRAG_SCHRITTE.length - 1; i++) expect(WEITER[AUFTRAG_SCHRITTE[i]]?.[0]).toBe(AUFTRAG_SCHRITTE[i + 1]);
  });
});

describe("Dublettenprüfung", () => {
  const alle = [
    { id: "a", firma: "Kälte Müller GmbH", plz: "44575", ort: "Castrop-Rauxel", emails: ["info@mueller.example"], telefone: ["+49 2305 123456"] },
    { id: "b", vorname: "Petra", nachname: "Schmidt", plz: "45731", ort: "Waltrop", emails: [], telefone: ["0176 / 98765432"] },
  ];
  it("findet gleiche E-Mail unabhängig von Groß-/Kleinschreibung", () => {
    expect(dublettenBewerten({ emails: ["INFO@Mueller.example "] }, alle)[0]).toMatchObject({ id: "a", gruende: ["gleiche E-Mail"] });
  });
  it("findet gleiche Telefonnummer in anderer Schreibweise", () => {
    expect(normTelefon("+49 176 98765432")).toBe("017698765432");
    expect(dublettenBewerten({ telefone: ["0049 176-98765432"] }, alle).map((t) => t.id)).toEqual(["b"]);
  });
  it("findet gleichen Firmennamen ohne Rechtsform", () => {
    expect(dublettenBewerten({ firma: "Kälte Müller" }, alle).map((t) => t.id)).toEqual(["a"]);
  });
  it("findet gleichen Namen mit gleicher PLZ, aber nicht bei anderer PLZ und anderem Ort", () => {
    expect(dublettenBewerten({ vorname: "Petra", nachname: "Schmidt", plz: "45731" }, alle).map((t) => t.id)).toEqual(["b"]);
    expect(dublettenBewerten({ vorname: "Petra", nachname: "Schmidt", plz: "10115", ort: "Berlin" }, alle)).toEqual([]);
  });
  it("meldet nichts bei einem neuen Kunden", () => {
    expect(dublettenBewerten({ firma: "Neue Firma", emails: ["neu@example.invalid"], telefone: ["0231 555555"] }, alle)).toEqual([]);
  });
});

describe("Lesbare Schrift auf Mitarbeiterfarben", () => {
  it("wählt weiß auf dunklen und Schwarz auf hellen Farben", async () => {
    const { schriftAuf } = await import("@/lib/format");
    expect(schriftAuf("#0067c7")).toBe("#ffffff");
    expect(schriftAuf("#16a34a")).toBe("#000000");
    expect(schriftAuf("#f59e0b")).toBe("#000000");
    expect(schriftAuf("kaputt")).toBe("#ffffff");
    // jede Farbe erreicht mindestens 4,5:1
    const L = (h: string) => { const k = (i: number) => { const c = parseInt(h.slice(1 + i, 3 + i), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * k(0) + 0.7152 * k(2) + 0.0722 * k(4); };
    for (let r = 0; r < 256; r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) {
      const hex = "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
      const [a, z] = [L(hex), L(schriftAuf(hex))].sort((x, y) => y - x);
      expect((a + 0.05) / (z + 0.05), hex).toBeGreaterThanOrEqual(4.5);
    }
  });
});
