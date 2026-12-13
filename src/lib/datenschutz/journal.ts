// Lösch-Journal: merkt sich, WAS gelöscht wurde (Tabelle + ID), nie den Inhalt.
// Zweck: Wird die Datenbank aus einem älteren Backup wiederhergestellt, wären gelöschte Daten wieder da.
// Deshalb wird das Journal jede Nacht als eigene Datei exportiert (scripts/loeschjournal-export.ts) und nach
// einer Wiederherstellung erneut angewendet (scripts/loeschjournal-anwenden.ts).
// Bewusst ohne "server-only" (wird auch von den Skripten genutzt).
import type { LoeschArt, Prisma } from "@prisma/client";
import { db } from "../db";
import { dateiEntfernen, dateiKennung, alleDateien } from "./ablage";
import { encrypt } from "../crypto";

type Tx = Prisma.TransactionClient | typeof db;
export type Grund = "FRIST" | "ANFRAGE" | "MANUELL";

export async function journal(tx: Tx, objekt: string, ids: string[], art: LoeschArt, grund: Grund, extra: { regel?: string; anfrageId?: string; felder?: string[] } = {}) {
  if (ids.length === 0) return;
  await tx.loeschung.createMany({
    data: ids.map((objektId) => ({ objekt, objektId, art, grund, regel: extra.regel ?? null, anfrageId: extra.anfrageId ?? null, felder: extra.felder ?? [] })),
  });
}

/** Löscht Dateien und trägt sie (nur als Hash des Pfads) ins Journal ein. */
export async function dateienLoeschen(pfade: (string | null | undefined)[], grund: Grund, extra: { regel?: string; anfrageId?: string } = {}) {
  const echte = [...new Set(pfade.filter((p): p is string => !!p))];
  const weg: string[] = [];
  for (const p of echte) if (await dateiEntfernen(p)) weg.push(dateiKennung(p));
  await journal(db, "Datei", weg, "DATEI_GELOESCHT", grund, extra);
  return weg.length;
}

// ─── Export und Wiederanwendung ───

export type JournalDatei = {
  version: 1;
  erstellt: string;
  hinweis: string;
  protokollKopf: { seq: number; hash: string; zeitpunkt: string } | null;
  eintraege: { zeitpunkt: string; objekt: string; objektId: string; art: LoeschArt; felder: string[]; grund: string; regel: string | null }[];
};

export async function journalAlsDatei(kopf: JournalDatei["protokollKopf"]): Promise<JournalDatei> {
  const e = await db.loeschung.findMany({ orderBy: { zeitpunkt: "asc" } });
  return {
    version: 1,
    erstellt: new Date().toISOString(),
    hinweis: "Nach einer Wiederherstellung aus dem Backup anwenden: scripts/loeschjournal-anwenden.ts. Enthält nur Verweise, keine Inhalte.",
    protokollKopf: kopf,
    eintraege: e.map((x) => ({ zeitpunkt: x.zeitpunkt.toISOString(), objekt: x.objekt, objektId: x.objektId, art: x.art, felder: x.felder, grund: x.grund, regel: x.regel })),
  };
}

/** Erlaubte Felder, die nach einer Wiederherstellung erneut geleert werden (Whitelist: eine manipulierte Datei kann nichts Beliebiges ändern). */
const LEERBAR = {
  Anruf: ["transkript"],
  Kunde: ["email", "telefon", "mobil", "notizen"],
  Standort: ["kontaktVorOrt", "telefonVorOrt", "zugangsinfo", "notizen"],
  Einsatz: ["bewertungText"],
} as const;

type Ergebnis = { geprueft: number; angewendet: number; schonWeg: number; unbekannt: number };

/**
 * Wendet ein exportiertes Journal auf die (wiederhergestellte) Datenbank an.
 * probe = true: nur zählen, nichts ändern.
 */
export async function journalAnwenden(datei: JournalDatei, probe: boolean): Promise<Ergebnis> {
  const r: Ergebnis = { geprueft: 0, angewendet: 0, schonWeg: 0, unbekannt: 0 };
  const dateien = new Map((await alleDateien()).map((d) => [dateiKennung(d.rel), d.rel]));
  for (const e of datei.eintraege) {
    r.geprueft++;
    const id = e.objektId;
    if (e.art === "DATEI_GELOESCHT") {
      const rel = dateien.get(id);
      if (!rel) { r.schonWeg++; continue; }
      if (!probe) await dateiEntfernen(rel);
      r.angewendet++;
      continue;
    }
    const treffer = await anwenden(e.objekt, id, e.art, e.felder, probe, new Date(e.zeitpunkt));
    if (treffer === null) r.unbekannt++;
    else if (treffer) r.angewendet++;
    else r.schonWeg++;
  }
  if (!probe) {
    // Das Journal selbst wieder vervollständigen (Einträge, die nach dem Backup entstanden sind)
    const vorhanden = new Set((await db.loeschung.findMany({ select: { objekt: true, objektId: true, art: true } })).map((x) => `${x.objekt}|${x.objektId}|${x.art}`));
    const fehlt = datei.eintraege.filter((e) => !vorhanden.has(`${e.objekt}|${e.objektId}|${e.art}`));
    if (fehlt.length) await db.loeschung.createMany({ data: fehlt.map((e) => ({ zeitpunkt: new Date(e.zeitpunkt), objekt: e.objekt, objektId: e.objektId, art: e.art, felder: e.felder, grund: e.grund, regel: e.regel })) });
  }
  return r;
}

/** true = angewendet, false = war schon gelöscht, null = unbekannte Tabelle */
async function anwenden(objekt: string, id: string, art: LoeschArt, felder: string[], probe: boolean, zeitpunkt: Date): Promise<boolean | null> {
  const loesch = async (zaehlen: () => Promise<number>, loeschen: () => Promise<unknown>) => {
    const n = await zaehlen();
    if (n && !probe) await loeschen();
    return n > 0;
  };
  if (art === "GELOESCHT") {
    const w = { where: { id } };
    switch (objekt) {
      case "Posteingang": return loesch(() => db.posteingang.count(w), () => db.posteingang.deleteMany(w));
      case "Anruf": return loesch(() => db.anruf.count(w), () => db.anruf.deleteMany(w));
      case "Bewerbung": return loesch(() => db.bewerbung.count(w), () => db.bewerbung.deleteMany(w));
      case "Sitzung": return loesch(() => db.sitzung.count(w), () => db.sitzung.deleteMany(w));
      case "FahrzeugPosition": return loesch(() => db.fahrzeugPosition.count(w), () => db.fahrzeugPosition.deleteMany(w));
      case "Fahrt": return loesch(() => db.fahrt.count(w), () => db.fahrt.deleteMany(w));
      case "Tankvorgang": return loesch(() => db.tankvorgang.count(w), () => db.tankvorgang.deleteMany(w));
      case "Abwesenheit": return loesch(() => db.abwesenheit.count(w), () => db.abwesenheit.deleteMany(w));
      case "Zeiteintrag": return loesch(() => db.zeiteintrag.count(w), () => db.zeiteintrag.deleteMany(w));
      case "DatenschutzAnfrage": return loesch(() => db.datenschutzAnfrage.count(w), () => db.datenschutzAnfrage.deleteMany(w));
      case "Vorfall": return loesch(() => db.vorfall.count(w), () => db.vorfall.deleteMany(w));
      case "Einwilligung": return loesch(() => db.einwilligung.count(w), () => db.einwilligung.deleteMany(w));
      case "Ansprechpartner": return loesch(() => db.ansprechpartner.count(w), () => db.ansprechpartner.deleteMany(w));
      case "ProjektEintrag": return loesch(() => db.projektEintrag.count(w), () => db.projektEintrag.deleteMany(w));
      case "Kunde": return loesch(() => db.kunde.count(w), () => db.kunde.deleteMany(w));
      case "Mitarbeiter": return loesch(() => db.mitarbeiter.count(w), () => db.mitarbeiter.deleteMany(w));
      case "PersonalEreignis": return loesch(() => db.personalEreignis.count(w), () => db.personalEreignis.deleteMany(w));
      case "Protokoll": return false; // Protokoll-Einträge werden über den Anker behandelt, nicht einzeln
      default: return null;
    }
  }
  if (art === "FELDER_GELEERT" && objekt in LEERBAR) {
    const erlaubt = (LEERBAR[objekt as keyof typeof LEERBAR] as readonly string[]).filter((f) => felder.includes(f));
    if (erlaubt.length === 0) return null;
    const leer = Object.fromEntries(erlaubt.map((f) => [f, null]));
    const nochDa = { id, OR: erlaubt.map((f) => ({ [f]: { not: null } })) };
    let n = 0;
    if (objekt === "Anruf") { n = await db.anruf.count({ where: nochDa }); if (n && !probe) await db.anruf.updateMany({ where: { id }, data: leer }); }
    if (objekt === "Kunde") {
      // Sperre (Einschränkung) gehört dazu: sie entstand im selben Schritt wie das Leeren
      n = await db.kunde.count({ where: { id, OR: [...nochDa.OR, { einschraenkungAm: null }] } });
      if (n && !probe) {
        await db.kunde.updateMany({ where: { id }, data: leer });
        await db.kunde.updateMany({ where: { id, einschraenkungAm: null }, data: { einschraenkungAm: zeitpunkt, einschraenkungGrund: encrypt("Gesperrt nach Art. 17 DSGVO (nach Wiederherstellung aus dem Lösch-Journal erneut gesetzt)") } });
      }
    }
    if (objekt === "Standort") { n = await db.standort.count({ where: nochDa }); if (n && !probe) await db.standort.updateMany({ where: { id }, data: leer }); }
    if (objekt === "Einsatz") { n = await db.einsatz.count({ where: nochDa }); if (n && !probe) await db.einsatz.updateMany({ where: { id }, data: leer }); }
    return n > 0;
  }
  return null;
}
