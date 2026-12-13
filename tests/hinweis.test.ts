import { describe, expect, it } from "vitest";
import { geraetAusAgent, hinweisText, hinweisTitel } from "@/lib/hinweis-text";

// Sicherheitshinweise an Benutzer: grobe Gerätebezeichnung, keine Links, keine Geheimnisse.
describe("Sicherheitshinweise", () => {
  it("erkennt Browser und System grob", () => {
    expect(geraetAusAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36")).toBe("Chrome · Windows");
    expect(geraetAusAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari · iPhone/iPad");
    expect(geraetAusAgent("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0")).toBe("Edge · Windows");
    expect(geraetAusAgent(null)).toBe("Unbekannter Browser · unbekanntes System");
  });

  it("E-Mail-Text: Zeit in Berlin, Gerät, keine Links", () => {
    const t = hinweisText("neues-geraet", { name: "Max", zeit: new Date("2026-12-13T09:05:00Z"), geraet: "Firefox · Linux", ip: "198.51.100.7" });
    expect(t).toContain("Hallo Max");
    expect(t).toContain(hinweisTitel("neues-geraet"));
    expect(t).toContain("10:05");
    expect(t).toContain("Firefox · Linux");
    expect(t).not.toMatch(/https?:\/\//);
    expect(t).toContain("keinen Link");
  });
});
