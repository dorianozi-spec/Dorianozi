// Datenschutz-Modul: Hash-Kette des Änderungsprotokolls, Entschärfung von Protokoll-Details.
import { beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { eintragHash, ipFingerabdruck, kettePruefen, sicherDetails, KETTEN_START, type KettenGlied } from "@/lib/protokoll-kette";

beforeAll(() => {
  process.env.DATA_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
});

function kette(n: number): KettenGlied[] {
  const out: KettenGlied[] = [];
  let vorher = KETTEN_START;
  for (let i = 1; i <= n; i++) {
    const inhalt = { zeitpunkt: new Date(Date.UTC(2026, 11, 13, 8, i)), akteurId: "b1", kategorie: "DATEN", aktion: "geändert", objekt: "Kunde", objektId: `k${i}`, details: null, ipHash: null };
    const hash = eintragHash({ ...inhalt, seq: i, vorherHash: vorher });
    out.push({ ...inhalt, seq: i, vorherHash: vorher, hash });
    vorher = hash;
  }
  return out;
}

describe("Änderungsprotokoll: Hash-Kette", () => {
  it("erkennt eine unveränderte Kette als in Ordnung", () => {
    const r = kettePruefen(kette(5), { seq: 0, hash: KETTEN_START });
    expect(r.ok).toBe(true);
    expect(r.geprueft).toBe(5);
  });
  it("erkennt einen nachträglich geänderten Inhalt", () => {
    const k = kette(5);
    k[2] = { ...k[2], aktion: "gelöscht" };
    const r = kettePruefen(k, { seq: 0, hash: KETTEN_START });
    expect(r.ok).toBe(false);
    expect(r.fehler[0]).toMatchObject({ seq: 3, grund: "Inhalt wurde verändert" });
  });
  it("erkennt einen entfernten Eintrag (Lücke)", () => {
    const k = kette(5);
    k.splice(1, 1);
    const r = kettePruefen(k, { seq: 0, hash: KETTEN_START });
    expect(r.ok).toBe(false);
    expect(r.fehler.some((f) => f.grund.startsWith("Lücke"))).toBe(true);
  });
  it("erkennt eine neu berechnete Fälschung ohne Schlüssel (anderer Schlüssel = andere Hashes)", () => {
    const echt = kette(3);
    const alt = process.env.DATA_ENCRYPTION_KEY;
    process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    const gefaelscht = kette(3);
    process.env.DATA_ENCRYPTION_KEY = alt;
    expect(gefaelscht[0].hash).not.toBe(echt[0].hash);
    expect(kettePruefen(gefaelscht, { seq: 0, hash: KETTEN_START }).ok).toBe(false);
  });
  it("prüft nach dem Löschen alter Einträge ab dem gespeicherten Anker weiter", () => {
    const k = kette(6);
    const anker = { seq: k[2].seq, hash: k[2].hash };
    expect(kettePruefen(k.slice(3), anker).ok).toBe(true);
    expect(kettePruefen(k.slice(4), anker).ok).toBe(false);
  });
});

describe("Änderungsprotokoll: keine Kundendaten in Details", () => {
  it("entfernt E-Mail-Adressen, Telefonnummern und IBANs", () => {
    const t = sicherDetails("Mail an max.muster@example.de, Tel. 0151 2345 6789, +49 2305 12345, IBAN DE89 3704 0044 0532 0130 00");
    expect(t).not.toMatch(/example\.de|2345|12345|3704/);
    expect(t).toContain("[E-Mail]");
    expect(t).toContain("[Nummer]");
    expect(t).toContain("[IBAN]");
  });
  it("lässt Beleg- und Kundennummern stehen", () => {
    expect(sicherDetails("Kd-Nr. 10001, R-2026-0001, 3 Protokolle")).toBe("Kd-Nr. 10001, R-2026-0001, 3 Protokolle");
  });
  it("kürzt lange Texte und entfernt Zeilenumbrüche", () => {
    const t = sicherDetails("a\n".repeat(400))!;
    expect(t.length).toBeLessThanOrEqual(300);
    expect(t).not.toContain("\n");
  });
  it("speichert IPs nur als kurzen Fingerabdruck", () => {
    const f = ipFingerabdruck("203.0.113.7")!;
    expect(f).toMatch(/^[0-9a-f]{16}$/);
    expect(ipFingerabdruck("::ffff:203.0.113.7")).toBe(f);
    expect(ipFingerabdruck("203.0.113.7, 10.0.0.1")).toBe(f);
    expect(ipFingerabdruck("203.0.113.8")).not.toBe(f);
    expect(ipFingerabdruck(null)).toBeNull();
  });
});
