// CSP-Verstoßberichte lesen und bereinigen (ASVS 3.4.7)
import { describe, expect, it } from "vitest";
import { cspBerichtLesen } from "../src/lib/csp-bericht";

describe("CSP-Berichte", () => {
  it("liest das alte Format (report-uri) und kürzt Adressen auf Herkunft + Pfad", () => {
    const r = cspBerichtLesen({ "csp-report": { "document-uri": "https://crm.example.invalid/kunden/abc?suche=Meier#x", "violated-directive": "script-src-elem", "effective-directive": "script-src-elem", "blocked-uri": "https://boese.example.invalid/x.js?token=geheim", "line-number": 12, disposition: "enforce" } });
    expect(r).toEqual([{ richtlinie: "script-src-elem", blockiert: "https://boese.example.invalid/x.js", seite: "https://crm.example.invalid/kunden/abc", quelle: undefined, zeile: 12, art: "enforce" }]);
  });

  it("liest das neue Format (Reporting-API), ignoriert andere Berichtsarten", () => {
    const r = cspBerichtLesen([
      { type: "csp-violation", body: { documentURL: "https://crm.example.invalid/", effectiveDirective: "script-src-elem", blockedURL: "inline", disposition: "enforce" } },
      { type: "deprecation", body: { id: "x" } },
    ]);
    expect(r).toEqual([{ richtlinie: "script-src-elem", blockiert: "inline", seite: "https://crm.example.invalid/", quelle: undefined, zeile: undefined, art: "enforce" }]);
  });

  it("entfernt Steuerzeichen (keine gefälschten Log-Zeilen) und begrenzt Länge und Anzahl", () => {
    const r = cspBerichtLesen({ "csp-report": { "effective-directive": "script-src\n{\"ereignis\":\"anmeldung\"}", "blocked-uri": "eval" } });
    expect(r[0].richtlinie).not.toMatch(/\n/);
    expect(r[0].richtlinie!.length).toBeLessThanOrEqual(60);
    const viele = Array.from({ length: 100 }, () => ({ type: "csp-violation", body: { effectiveDirective: "img-src", blockedURL: "data:" } }));
    expect(cspBerichtLesen(viele)).toHaveLength(20);
    expect(cspBerichtLesen(viele)[0].blockiert).toBe("data:");
  });

  it("Unsinn ergibt keine Einträge", () => {
    for (const x of [null, 1, "x", {}, { "csp-report": "x" }, [{ type: "csp-violation" }], [{ type: "csp-violation", body: {} }]]) expect(cspBerichtLesen(x)).toEqual([]);
  });
});
