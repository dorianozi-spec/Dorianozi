// Änderungsprotokoll (Audit-Log): wer hat wann was getan.
// - Einträge werden fortlaufend nummeriert und per Hash-Kette verbunden (src/lib/protokoll-kette.ts).
// - Die Datenbank verbietet Ändern und Löschen per Trigger (Löschen nur nach 24 Monaten durch die Lösch-Automatik).
// - Details werden entschärft: keine E-Mail-Adressen, Telefonnummern, IBANs, keine langen Texte.
//   Bitte nie Passwörter, Codes, Schlüssel, Tokens oder ganze Kundendatensätze übergeben.
import type { Prisma, ProtokollKategorie } from "@prisma/client";
import { db } from "./db";
import { eintragHash, ipFingerabdruck, kettePruefen, sicherDetails, KETTEN_START, type Anker, type KettenGlied, type PruefErgebnis } from "./protokoll-kette";
import { kettenBasis } from "./protokoll-schluessel";

export type Kategorie = "daten" | "zugriff" | "export" | "sicherheit" | "datenschutz" | "system";
export type ProtokollOptionen = { kategorie?: Kategorie; ip?: string | null };

export const KATEGORIE_TEXT: Record<ProtokollKategorie, string> = {
  DATEN: "Daten geändert",
  ZUGRIFF: "Einsicht",
  EXPORT: "Export",
  SICHERHEIT: "Sicherheit",
  DATENSCHUTZ: "Datenschutz",
  SYSTEM: "System",
};

const SPERRE = 7461_2026; // fester Schlüssel für die Datenbank-Sperre beim Anhängen an die Kette
const ANKER_SCHLUESSEL = "protokoll-anker";
type Tx = Prisma.TransactionClient;

async function anker(tx: Tx | typeof db): Promise<Anker> {
  const e = await tx.einstellung.findUnique({ where: { schluessel: ANKER_SCHLUESSEL } });
  const w = e?.wert as { seq?: number; hash?: string } | null;
  return typeof w?.seq === "number" && typeof w?.hash === "string" ? { seq: w.seq, hash: w.hash } : { seq: 0, hash: KETTEN_START };
}

async function kopf(tx: Tx): Promise<Anker> {
  const letzter = await tx.protokoll.findFirst({ where: { seq: { not: null } }, orderBy: { seq: "desc" }, select: { seq: true, hash: true } });
  return letzter?.seq != null && letzter.hash ? { seq: letzter.seq, hash: letzter.hash } : anker(tx);
}

/** Versiegelt Einträge ohne Kettenglied (Altbestand vor dem Update), in zeitlicher Reihenfolge. */
async function offeneVersiegeln(tx: Tx, k: Anker, basis: Buffer): Promise<Anker> {
  for (;;) {
    const offen = await tx.protokoll.findMany({ where: { seq: null }, orderBy: [{ zeitpunkt: "asc" }, { id: "asc" }], take: 500 });
    if (offen.length === 0) return k;
    for (const e of offen) {
      const seq = k.seq + 1;
      const hash = eintragHash({ ...e, seq, vorherHash: k.hash }, basis);
      await tx.protokoll.update({ where: { id: e.id }, data: { seq, hash, vorherHash: k.hash } });
      k = { seq, hash };
    }
  }
}

function kategorieWert(k?: Kategorie): ProtokollKategorie {
  const w = (k ?? "daten").toUpperCase() as ProtokollKategorie;
  return w in KATEGORIE_TEXT ? w : "DATEN";
}

/**
 * Schreibt einen Protokoll-Eintrag.
 * protokoll(benutzerId, aktion, objekt, objektId?, details?, { kategorie?, ip? })
 */
export async function protokoll(benutzerId: string | null, aktion: string, objekt: string, objektId?: string, details?: string, optionen: ProtokollOptionen = {}) {
  const ip = optionen.ip ?? null;
  const daten = {
    benutzerId,
    akteurId: benutzerId,
    aktion: sicherDetails(aktion)?.slice(0, 200) ?? "?",
    objekt: objekt.slice(0, 60),
    objektId: objektId ?? null,
    details: sicherDetails(details),
    kategorie: kategorieWert(optionen.kategorie),
    zeitpunkt: new Date(),
  };
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SPERRE})`;
    const basis = await kettenBasis(tx);
    const eintrag = { ...daten, ipHash: ipFingerabdruck(ip, basis) };
    const k = await offeneVersiegeln(tx, await kopf(tx), basis);
    const seq = k.seq + 1;
    const hash = eintragHash({ ...eintrag, seq, vorherHash: k.hash }, basis);
    await tx.protokoll.create({ data: { ...eintrag, seq, hash, vorherHash: k.hash } });
  }, { timeout: 60_000 });
}

/** Versiegelt Altbestand ohne neuen Eintrag (z. B. vom nächtlichen Lauf). */
export async function protokollVersiegeln() {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SPERRE})`;
    await offeneVersiegeln(tx, await kopf(tx), await kettenBasis(tx));
  }, { timeout: 120_000 });
}

/** Aktueller Kopf der Kette (für den nächtlichen Export als externer Anker). */
export async function protokollKopf() {
  const letzter = await db.protokoll.findFirst({ where: { seq: { not: null } }, orderBy: { seq: "desc" }, select: { seq: true, hash: true, zeitpunkt: true } });
  return letzter ? { seq: letzter.seq!, hash: letzter.hash!, zeitpunkt: letzter.zeitpunkt.toISOString() } : null;
}

/** Prüft die ganze Kette (in Blöcken). */
export async function protokollPruefen(): Promise<PruefErgebnis & { unversiegelt: number }> {
  const a = await anker(db);
  const basis = await kettenBasis(db);
  const unversiegelt = await db.protokoll.count({ where: { seq: null } });
  const alle: PruefErgebnis = { ok: true, geprueft: 0, ersteSeq: null, letzteSeq: null, fehler: [] };
  let vorher: Anker = a;
  let ab = -1;
  for (;;) {
    const block = await db.protokoll.findMany({ where: { seq: { gt: ab } }, orderBy: { seq: "asc" }, take: 2000 });
    if (block.length === 0) break;
    const glieder = block.map((b) => ({ ...b, seq: b.seq!, hash: b.hash ?? "", vorherHash: b.vorherHash ?? "" })) as KettenGlied[];
    const e = kettePruefen(glieder, a, basis, vorher);
    alle.geprueft += e.geprueft;
    alle.ersteSeq ??= e.ersteSeq;
    alle.letzteSeq = e.letzteSeq;
    alle.fehler.push(...e.fehler);
    if (!e.ok) alle.ok = false;
    if (alle.fehler.length >= 20) break;
    const letzte = glieder.at(-1)!;
    vorher = { seq: letzte.seq, hash: letzte.hash };
    ab = letzte.seq;
  }
  return { ...alle, unversiegelt };
}

/** Ergebnis der letzten Echtheitsprüfung (für die Sicherheitslage). Nur Zahlen, keine Inhalte. */
export type GemerktePruefung = { zeit: string; ok: boolean; geprueft: number; letzteSeq: number | null; fehler: number; unversiegelt: number; von: "nacht" | "chef" };
const PRUEFUNG_SCHLUESSEL = "protokoll-pruefung";

/** Prüft die Kette und merkt sich das Ergebnis (nachts im Backup-Lauf und auf Knopfdruck des Chefs). */
export async function protokollPruefenUndMerken(von: GemerktePruefung["von"]) {
  const e = await protokollPruefen();
  const wert: GemerktePruefung = { zeit: new Date().toISOString(), ok: e.ok, geprueft: e.geprueft, letzteSeq: e.letzteSeq, fehler: e.fehler.length, unversiegelt: e.unversiegelt, von };
  await db.einstellung.upsert({ where: { schluessel: PRUEFUNG_SCHLUESSEL }, create: { schluessel: PRUEFUNG_SCHLUESSEL, wert }, update: { wert } });
  return e;
}

export async function letzteProtokollPruefung(): Promise<GemerktePruefung | null> {
  const e = await db.einstellung.findUnique({ where: { schluessel: PRUEFUNG_SCHLUESSEL } });
  const w = e?.wert as Partial<GemerktePruefung> | null;
  return w && typeof w.zeit === "string" && typeof w.ok === "boolean" ? (w as GemerktePruefung) : null;
}

/**
 * Löscht Protokoll-Einträge, die älter als die Aufbewahrungsfrist sind, nur als zusammenhängenden Anfang
 * der Kette, und merkt sich den letzten gelöschten Hash als neuen Anker (damit die Prüfung weiter klappt).
 */
export async function protokollAufraeumen(vor: Date, ausfuehren: boolean): Promise<number> {
  const ersterJunger = await db.protokoll.findFirst({ where: { seq: { not: null }, zeitpunkt: { gte: vor } }, orderBy: { seq: "asc" }, select: { seq: true } });
  const bisSeq = ersterJunger ? ersterJunger.seq! - 1 : (await db.protokoll.aggregate({ _max: { seq: true } }))._max.seq ?? 0;
  const anzahl = await db.protokoll.count({ where: { seq: { lte: bisSeq }, zeitpunkt: { lt: vor } } });
  if (!ausfuehren || anzahl === 0) return anzahl;
  const letzter = await db.protokoll.findFirst({ where: { seq: bisSeq }, select: { seq: true, hash: true } });
  if (!letzter?.hash) return 0;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SPERRE})`;
    await tx.einstellung.upsert({ where: { schluessel: ANKER_SCHLUESSEL }, create: { schluessel: ANKER_SCHLUESSEL, wert: { seq: letzter.seq, hash: letzter.hash } }, update: { wert: { seq: letzter.seq, hash: letzter.hash } } });
    await tx.protokoll.deleteMany({ where: { seq: { lte: bisSeq } } });
  }, { timeout: 120_000 });
  return anzahl;
}
