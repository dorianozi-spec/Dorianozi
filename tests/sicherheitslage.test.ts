// Produktionsfreigabe 13.12.2026: Bewertungsregeln der Sicherheitslage, Notfall-Codes, erneute Bestätigung,
// Container-Konfiguration. Ziel: kein falsches Grün (fehlender Nachweis = NOT VERIFIED, nie VERIFIED).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  ankerBewerten, automatisiert, backupBewerten, backupSchluesselBewerten, freigabe, ipImNetz, ketteBewerten, serverBewerten,
  snapshotsBewerten, sortieren, wiederherstellungBewerten, type Pruefung,
} from "@/lib/sicherheitslage-regeln";
import { NOTFALL_ZEICHEN, notfallCodeAnzeige, notfallCodeHash, notfallCodeNeu, notfallCodeNormal } from "@/lib/notfallcode-regeln";
import { BESTAETIGUNG_MINUTEN, frischBestaetigt } from "@/lib/sitzung-regeln";
import { darfEinkauf } from "@/lib/rechte";

const jetzt = new Date("2026-12-14T03:00:00Z");
const vor = (stunden: number) => new Date(jetzt.getTime() - stunden * 3_600_000).toISOString();
const backupOk = { zeit: vor(1), ergebnis: "ok", storageBox: "gleich", datenbankBytes: 5_000_000, dateienAnzahl: 12, dauerSekunden: 40, verschluesselung: "passwort", snapshots: 3 };

describe("Backup-Nachweis", () => {
  it("ohne Datei: nicht geprüft (nicht grün, nicht rot)", () => {
    expect(backupBewerten(null, jetzt).status).toBe("NOT VERIFIED");
    expect(backupSchluesselBewerten(null).status).toBe("NOT VERIFIED");
    expect(snapshotsBewerten(null).status).toBe("NOT VERIFIED");
  });
  it("erfolgreich, frisch, Kopie gleich: geprüft", () => {
    const p = backupBewerten(backupOk, jetzt);
    expect(p.status).toBe("VERIFIED");
    expect(p.nachweis).toContain("gleicher SHA-256");
  });
  it("abgebrochen, zu alt oder Kopie abweichend: nicht in Ordnung", () => {
    expect(backupBewerten({ ...backupOk, ergebnis: "fehler", schritt: "Übertragung Storage Box" }, jetzt).status).toBe("FAILED");
    expect(backupBewerten({ ...backupOk, zeit: vor(27) }, jetzt).status).toBe("FAILED");
    expect(backupBewerten({ ...backupOk, storageBox: "abweichend" }, jetzt).status).toBe("FAILED");
    expect(backupBewerten({ ...backupOk, zeit: "kein Datum" }, jetzt).status).toBe("NOT VERIFIED");
  });
  it("Passwort-Verschlüsselung ist für den Server lesbar, öffentlicher Schlüssel nicht", () => {
    expect(backupSchluesselBewerten(backupOk).status).toBe("FAILED");
    expect(backupSchluesselBewerten({ ...backupOk, verschluesselung: "oeffentlicher-schluessel" }).status).toBe("VERIFIED");
  });
  it("Snapshots: 0 = nicht in Ordnung, >0 = geprüft", () => {
    expect(snapshotsBewerten({ ...backupOk, snapshots: 0 }).status).toBe("FAILED");
    expect(snapshotsBewerten(backupOk).status).toBe("VERIFIED");
  });
});

describe("Wiederherstellungstest", () => {
  const ok = { zeit: vor(24), ergebnis: "ok", backupDatei: "ozcrm_2026-12-13.dump.gpg", tabellen: 40, zeilen: 1234, schema: "gleich", pruefsumme: "gleich", kette: "passt", dateien: 3, wiederherstellungSekunden: 12 };
  it("nie gelaufen: nicht geprüft, und blockiert die Freigabe", () => {
    const p = wiederherstellungBewerten(null, jetzt);
    expect(p.status).toBe("NOT VERIFIED");
    expect(freigabe([p]).blockiert).toBe(true);
  });
  it("erfolgreich: geprüft mit Zahlen im Nachweis", () => {
    const p = wiederherstellungBewerten(ok, jetzt);
    expect(p.status).toBe("VERIFIED");
    expect(p.nachweis).toContain("40 Tabellen");
  });
  it("fehlgeschlagen oder älter als 35 Tage: nicht grün", () => {
    expect(wiederherstellungBewerten({ ...ok, ergebnis: "fehler", schritt: "Prüfsumme" }, jetzt).status).toBe("FAILED");
    expect(wiederherstellungBewerten({ ...ok, zeit: vor(36 * 24) }, jetzt).status).toBe("NOT VERIFIED");
  });
});

describe("Server-Prüfung", () => {
  it("ohne Datei: jeder Punkt nicht geprüft", () => {
    const p = serverBewerten(null, jetzt);
    expect(p.length).toBeGreaterThan(5);
    expect(p.every((x) => x.status === "NOT VERIFIED")).toBe(true);
  });
  it("übernimmt ok/false/null je Punkt; fehlendes VPN/Egress = nicht umgesetzt", () => {
    const d = { zeit: vor(2), ergebnis: "ok", punkte: [
      { id: "ssh-passwort", ok: false, wert: "PasswordAuthentication yes" },
      { id: "ssh-root", ok: true, wert: "PermitRootLogin prohibit-password" },
      { id: "vpn", ok: false, wert: "WireGuard (wg0) läuft nicht" },
      { id: "ports", ok: null, wert: "ss nicht vorhanden" },
    ] };
    const p = Object.fromEntries(serverBewerten(d, jetzt).map((x) => [x.id, x]));
    expect(p["server-ssh-passwort"].status).toBe("FAILED");
    expect(p["server-ssh-root"].status).toBe("VERIFIED");
    expect(p["server-vpn"].status).toBe("NOT IMPLEMENTED");
    expect(p["server-ports"].status).toBe("NOT VERIFIED");
    expect(p["server-speicher"].status).toBe("NOT VERIFIED"); // Punkt fehlt in der Datei
  });
  it("älter als 8 Tage: nicht geprüft, auch wenn damals ok", () => {
    const p = serverBewerten({ zeit: vor(9 * 24), ergebnis: "ok", punkte: [{ id: "ssh-root", ok: true, wert: "x" }] }, jetzt);
    expect(p.find((x) => x.id === "server-ssh-root")!.status).toBe("NOT VERIFIED");
  });
});

describe("Protokoll-Kette und Anker", () => {
  it("Kette: gespeichertes Ergebnis wird bewertet, nicht angenommen", () => {
    expect(ketteBewerten(null, jetzt).status).toBe("NOT VERIFIED");
    expect(ketteBewerten({ zeit: vor(3), ok: true, geprueft: 500, letzteSeq: 500, fehler: 0, von: "nacht" }, jetzt).status).toBe("VERIFIED");
    expect(ketteBewerten({ zeit: vor(3), ok: false, geprueft: 500, letzteSeq: 500, fehler: 2, von: "nacht" }, jetzt).status).toBe("FAILED");
    expect(ketteBewerten({ zeit: vor(9 * 24), ok: true, geprueft: 5, letzteSeq: 5, fehler: 0, von: "chef" }, jetzt).status).toBe("NOT VERIFIED");
  });
  it("Anker: passend, abweichend, mitten in der Kette fehlend, planmäßig gelöscht", () => {
    expect(ankerBewerten([], jetzt).status).toBe("NOT VERIFIED");
    expect(ankerBewerten([{ datei: "a", seq: 0, hash: null, inDb: undefined }], jetzt).status).toBe("NOT VERIFIED");
    expect(ankerBewerten([{ datei: "a", seq: 5, hash: "h5", inDb: "h5" }], jetzt).status).toBe("VERIFIED");
    expect(ankerBewerten([{ datei: "a", seq: 5, hash: "h5", inDb: "anders" }], jetzt).status).toBe("FAILED");
    expect(ankerBewerten([{ datei: "a", seq: 5, hash: "h5", inDb: "" }], jetzt).status).toBe("FAILED");
    const geloescht = ankerBewerten([{ datei: "a", seq: 5, hash: "h5", inDb: null }, { datei: "b", seq: 9, hash: "h9", inDb: "h9" }], jetzt);
    expect(geloescht.status).toBe("VERIFIED");
    expect(geloescht.nachweis).toContain("planmäßig gelöscht");
  });
});

describe("Freigabe und Reihenfolge", () => {
  const p = (id: string, status: Pruefung["status"], risiko: Pruefung["risiko"]): Pruefung =>
    ({ id, bereich: "X", titel: id, status, risiko, zeitpunkt: null, nachweis: "", empfehlung: "", quelle: "Code" });
  it("blockiert bei HIGH/CRITICAL, das nicht geprüft ist; MEDIUM blockiert nicht", () => {
    expect(freigabe([p("a", "NOT VERIFIED", "HIGH")]).blockiert).toBe(true);
    expect(freigabe([p("a", "NOT IMPLEMENTED", "CRITICAL")]).blockiert).toBe(true);
    expect(freigabe([p("a", "FAILED", "MEDIUM")]).blockiert).toBe(false);
    expect(freigabe([p("a", "VERIFIED", "HIGH"), p("wiederherstellung", "VERIFIED", "HIGH")]).blockiert).toBe(false);
    expect(freigabe([p("a", "NOT APPLICABLE", "HIGH")]).blockiert).toBe(false);
  });
  it("sortiert: nicht in Ordnung zuerst, dann nach Schwere", () => {
    const s = sortieren([p("ok", "VERIFIED", "HIGH"), p("mittel", "FAILED", "MEDIUM"), p("hoch", "FAILED", "HIGH"), p("offen", "NOT VERIFIED", "HIGH")]);
    expect(s.map((x) => x.id)).toEqual(["hoch", "mittel", "offen", "ok"]);
  });
});

describe("VPN-Netz und automatisierte Fehlversuche", () => {
  it("ipImNetz", () => {
    expect(ipImNetz("10.8.0.7", "10.8.0.0/24")).toBe(true);
    expect(ipImNetz("::ffff:10.8.0.7", "10.8.0.0/24")).toBe(true);
    expect(ipImNetz("10.8.1.7", "10.8.0.0/24")).toBe(false);
    expect(ipImNetz("8.8.8.8", "0.0.0.0/0")).toBe(true);
    expect(ipImNetz("2001:db8::1", "10.8.0.0/24")).toBe(false);
    expect(ipImNetz("10.8.0.7", "kaputt")).toBe(false);
    expect(ipImNetz("10.8.0.7", "10.8.0.0/33")).toBe(false);
  });
  it("Häufung: ab 10 Fehlversuchen oder 3 Konten von einem Anschluss", () => {
    expect(automatisiert({ ipHash: "a", anzahl: 3, konten: 1 })).toBe(false);
    expect(automatisiert({ ipHash: "a", anzahl: 10, konten: 1 })).toBe(true);
    expect(automatisiert({ ipHash: "a", anzahl: 3, konten: 3 })).toBe(true);
  });
});

describe("Notfall-Codes", () => {
  it("10 Zeichen aus dem lesbaren Zeichensatz, Eingabe tolerant", () => {
    const c = notfallCodeNeu();
    expect(c).toMatch(new RegExp(`^[${NOTFALL_ZEICHEN}]{10}$`));
    expect(notfallCodeNormal(notfallCodeAnzeige(c).toLowerCase())).toBe(c);
    expect(notfallCodeNormal(` ${c.slice(0, 5)} - ${c.slice(5)} `)).toBe(c);
  });
  it("keine Verwechslung mit 2FA-Codes oder Unsinn", () => {
    expect(notfallCodeNormal("123456")).toBeNull();
    expect(notfallCodeNormal("ABCDE-FGHI0")).toBeNull(); // 0 und I kommen nicht vor
    expect(notfallCodeNormal("x".repeat(100))).toBeNull();
    expect(notfallCodeNormal(undefined)).toBeNull();
  });
  it("Hash ist an das Konto gebunden", () => {
    const c = notfallCodeNeu();
    expect(notfallCodeHash("a", c)).not.toBe(notfallCodeHash("b", c));
    expect(notfallCodeHash("a", c)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("Zufall: 1000 Codes ohne Doppelte", () => {
    expect(new Set(Array.from({ length: 1000 }, notfallCodeNeu)).size).toBe(1000);
  });
});

describe("Erneute Bestätigung (Step-up)", () => {
  it(`gilt ${BESTAETIGUNG_MINUTEN} Minuten`, () => {
    const t = new Date("2026-12-14T10:00:00Z");
    expect(frischBestaetigt({ bestaetigtAm: null }, t)).toBe(false);
    expect(frischBestaetigt({ bestaetigtAm: new Date(t.getTime() - 9 * 60_000) }, t)).toBe(true);
    expect(frischBestaetigt({ bestaetigtAm: new Date(t.getTime() - 11 * 60_000) }, t)).toBe(false);
    expect(frischBestaetigt({ bestaetigtAm: new Date(t.getTime() + 5 * 60_000) }, t)).toBe(false); // Zeitstempel aus der Zukunft
  });
});

describe("Einkaufspreise", () => {
  it("Chef immer, Büro nur mit Recht, Monteur nie", () => {
    expect(darfEinkauf({ rolle: "ADMIN", darfEinkaufspreise: false })).toBe(true);
    expect(darfEinkauf({ rolle: "BUERO", darfEinkaufspreise: false })).toBe(false);
    expect(darfEinkauf({ rolle: "BUERO", darfEinkaufspreise: true })).toBe(true);
    expect(darfEinkauf({ rolle: "MONTEUR", darfEinkaufspreise: true })).toBe(false);
  });
});

describe("Container-Konfiguration (docker-compose.yml)", () => {
  const compose = readFileSync("docker-compose.yml", "utf8");
  const app = compose.slice(compose.indexOf("\n  app:"), compose.indexOf("\n  webseite:"));
  it("App kennt Backup-Passwort, DB-Hauptpasswort und Migrations-Zugang nicht", () => {
    for (const n of ["BACKUP_PASSPHRASE", "BACKUP_PASSPHRASE_TEST", "POSTGRES_PASSWORD", "MIGRATIONS_DATABASE_URL"]) expect(app).toMatch(new RegExp(`\\n\\s+${n}: ""`));
  });
  it("Nachweis-Dateien nur lesbar, Gesundheitsprüfung vorhanden", () => {
    expect(app).toContain("./backups/status:/backups/status:ro");
    expect(app).toContain("/api/gesund");
  });
  it("Caddy und App bekommen dieselbe Netz-Einstellung, Standard offen", () => {
    expect(compose.match(/CRM_ERLAUBTE_NETZE: \$\{CRM_ERLAUBTE_NETZE:-0\.0\.0\.0\/0\}/g)?.length).toBe(2);
  });
});
