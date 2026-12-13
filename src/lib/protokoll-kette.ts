// Hash-Kette für das Änderungsprotokoll (reine Funktionen, ohne Datenbank, damit testbar).
// Jeder Eintrag enthält den Hash seines Vorgängers. Wird ein alter Eintrag nachträglich geändert,
// gelöscht oder eingeschoben, passt die Kette ab dieser Stelle nicht mehr: Das fällt bei der Prüfung auf.
// HMAC statt einfachem SHA-256: Wer nur Zugriff auf die Datenbank hat (nicht auf den Server-Schlüssel),
// kann die Kette nach einer Fälschung nicht neu berechnen.
// "basis" = eigener Schlüssel der Kette (protokoll-schluessel.ts), aus dem je Zweck ein Unterschlüssel abgeleitet wird.
import { createHmac, hkdfSync } from "node:crypto";

export const KETTEN_START = "0".repeat(64);

export type KettenInhalt = {
  zeitpunkt: Date;
  akteurId: string | null;
  kategorie: string;
  aktion: string;
  objekt: string;
  objektId: string | null;
  details: string | null;
  ipHash: string | null;
};
export type KettenGlied = KettenInhalt & { seq: number; vorherHash: string; hash: string };
export type Anker = { seq: number; hash: string };

const abgeleitet = new WeakMap<Buffer, Map<string, Buffer>>();

function schluessel(basis: Buffer, zweck: string): Buffer {
  if (basis.length !== 32) throw new Error("Schlüssel der Protokoll-Kette muss 32 Byte lang sein");
  // Eigener Unterschlüssel je Zweck (HKDF): der Basisschlüssel selbst wird nie direkt verwendet
  let m = abgeleitet.get(basis);
  if (!m) abgeleitet.set(basis, (m = new Map()));
  let k = m.get(zweck);
  if (!k) m.set(zweck, (k = Buffer.from(hkdfSync("sha256", basis, Buffer.alloc(0), zweck, 32))));
  return k;
}

/** Hash eines Protokoll-Eintrags inkl. Position (seq) und Vorgänger-Hash. */
export function eintragHash(e: KettenInhalt & { seq: number; vorherHash: string }, basis: Buffer): string {
  const inhalt = JSON.stringify([e.seq, e.vorherHash, e.zeitpunkt.toISOString(), e.akteurId, e.kategorie, e.aktion, e.objekt, e.objektId, e.details, e.ipHash]);
  return createHmac("sha256", schluessel(basis, "oz-protokoll-kette-v1")).update(inhalt).digest("hex");
}

/** IP-Adresse → kurzer, nicht umkehrbarer Fingerabdruck (gleiche IP = gleicher Wert, ohne die IP zu speichern). */
export function ipFingerabdruck(ip: string | null | undefined, basis: Buffer): string | null {
  if (!ip) return null;
  let s = ip.split(",")[0].trim().toLowerCase();
  if (s.startsWith("::ffff:")) s = s.slice(7);
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(s)) s = s.replace(/:\d+$/, "");
  if (!s) return null;
  return createHmac("sha256", schluessel(basis, "oz-protokoll-ip-v1")).update(s).digest("hex").slice(0, 16);
}

const MAX_DETAILS = 300;

/**
 * Details für das Protokoll entschärfen: keine E-Mail-Adressen, Telefonnummern oder IBANs,
 * keine Zeilenumbrüche, höchstens 300 Zeichen. Das Protokoll soll festhalten, DASS etwas passiert ist,
 * nicht WAS drinstand (Datenminimierung, keine kompletten Kundendaten im Protokoll).
 */
export function sicherDetails(s: string | null | undefined): string | null {
  if (s === null || s === undefined) return null;
  let t = String(s).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[E-Mail]");
  t = t.replace(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/g, "[IBAN]");
  t = t.replace(/(?:\+|\b0)\d[\d\s/()-]{6,}\d/g, "[Nummer]");
  if (t.length > MAX_DETAILS) t = t.slice(0, MAX_DETAILS - 1) + "…";
  return t || null;
}

export type PruefErgebnis = { ok: boolean; geprueft: number; ersteSeq: number | null; letzteSeq: number | null; fehler: { seq: number; grund: string }[] };

/** Prüft eine lückenlose, nach seq sortierte Folge von Einträgen gegen den Anker (Stand vor dem ersten Eintrag). */
export function kettePruefen(glieder: KettenGlied[], anker: Anker, basis: Buffer, start?: { seq: number; hash: string }): PruefErgebnis {
  const fehler: PruefErgebnis["fehler"] = [];
  let vorher = start ?? anker;
  for (const g of glieder) {
    if (g.seq !== vorher.seq + 1) fehler.push({ seq: g.seq, grund: `Lücke: erwartet Nr. ${vorher.seq + 1}` });
    if (g.vorherHash !== vorher.hash) fehler.push({ seq: g.seq, grund: "Vorgänger passt nicht" });
    if (eintragHash(g, basis) !== g.hash) fehler.push({ seq: g.seq, grund: "Inhalt wurde verändert" });
    vorher = { seq: g.seq, hash: g.hash };
    if (fehler.length >= 20) break;
  }
  return { ok: fehler.length === 0, geprueft: glieder.length, ersteSeq: glieder[0]?.seq ?? null, letzteSeq: glieder.at(-1)?.seq ?? null, fehler };
}
