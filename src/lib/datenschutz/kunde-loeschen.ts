// Löschen von Kundendaten nach Art. 17 DSGVO unter Beachtung der Aufbewahrungspflichten (Art. 17 Abs. 3 lit. b, e).
// Grundsatz: Was keiner Aufbewahrungspflicht unterliegt, wird sofort gelöscht. Was aufbewahrt werden muss
// (Rechnungen, F-Gas-Aufzeichnungen, Geschäftsbriefe), wird gesperrt (Einschränkung, § 35 BDSG / Art. 18)
// und nach Ablauf der letzten Frist endgültig gelöscht.
// Bewusst ohne "server-only": wird auch von Skripten (Lösch-Journal) genutzt.
import { db } from "../db";
import { encrypt } from "../crypto";
import { protokoll } from "../protokoll";
import { dateienLoeschen, journal, type Grund } from "./journal";
import { aktiveSperren, istGesperrt } from "./sperren";
import { fristEndeJahresende, PFLICHT } from "./fristen";

export type Pflicht = { was: string; anzahl: number; bis: Date; grundlage: string };
export type LoeschPruefung = {
  gefunden: boolean;
  kundennummer: number | null;
  gesperrt: boolean; // Aufbewahrungs-Sperre (Legal Hold)
  eingeschraenkt: Date | null;
  pflichten: Pflicht[];
  sofort: { was: string; anzahl: number }[];
  /** Ab wann alles endgültig gelöscht werden darf (null = schon jetzt) */
  allesAb: Date | null;
};

function spaetestens(daten: Date[], jahre: number): Date | null {
  if (daten.length === 0) return null;
  return fristEndeJahresende(new Date(Math.max(...daten.map((d) => d.getTime()))), jahre);
}

/** Was darf von diesem Kunden jetzt gelöscht werden, was muss bis wann aufbewahrt werden? */
export async function kundeLoeschPruefung(kundeId: string, jetzt = new Date()): Promise<LoeschPruefung> {
  const k = await db.kunde.findUnique({ where: { id: kundeId }, select: { kundennummer: true, einschraenkungAm: true } });
  const leer: LoeschPruefung = { gefunden: false, kundennummer: null, gesperrt: false, eingeschraenkt: null, pflichten: [], sofort: [], allesAb: null };
  if (!k) return leer;
  const [belege, protokolle, logbuch, projekte, post, anrufe, ansprech] = await Promise.all([
    db.beleg.findMany({ where: { kundeId }, select: { art: true, status: true, nummer: true, datum: true } }),
    db.protokolleintrag.findMany({ where: { standort: { kundeId } }, select: { datum: true } }),
    db.logbuchEintrag.findMany({ where: { anlage: { standort: { kundeId } } }, select: { datum: true } }),
    db.projekt.findMany({ where: { kundeId }, select: { id: true, geaendertAm: true, eintraege: { select: { erstelltAm: true }, orderBy: { erstelltAm: "desc" }, take: 1 } } }),
    db.posteingang.findMany({ where: { kundeId }, select: { projektId: true, empfangenAm: true } }),
    db.anruf.count({ where: { kundeId } }),
    db.ansprechpartner.count({ where: { kundeId } }),
  ]);
  const pflichten: Pflicht[] = [];
  const add = (was: string, liste: Date[], p: { jahre: number; grundlage: string }) => {
    const bis = spaetestens(liste, p.jahre);
    if (bis && bis > jetzt) pflichten.push({ was, anzahl: liste.length, bis, grundlage: p.grundlage });
  };
  const rechnungen = belege.filter((b) => b.art !== "ANGEBOT" && b.nummer);
  add("Rechnungen", rechnungen.map((b) => b.datum), PFLICHT.rechnung);
  add("Angenommene Angebote", belege.filter((b) => b.art === "ANGEBOT" && b.status === "ANGENOMMEN").map((b) => b.datum), PFLICHT.angebotAngenommen);
  add("Prüf- und Wartungsprotokolle (F-Gase)", protokolle.map((p) => p.datum), PFLICHT.fgas);
  add("F-Gas-Logbuch", logbuch.map((l) => l.datum), PFLICHT.fgas);
  add("Auftragsakten mit Schriftverkehr", projekte.map((p) => p.eintraege[0]?.erstelltAm ?? p.geaendertAm), PFLICHT.schriftverkehr);
  const sofort = [
    { was: "Ansprechpartner", anzahl: ansprech },
    { was: "Telefonnummern, E-Mail-Adressen und Notizen", anzahl: 1 },
    { was: "Anrufe", anzahl: anrufe },
    { was: "Anfragen und E-Mails ohne Auftrag", anzahl: post.filter((p) => !p.projektId).length },
    { was: "Zugangsinfos und Kontakte vor Ort an den Einsatzadressen", anzahl: 1 },
  ].filter((x) => x.anzahl > 0);
  const sperren = await aktiveSperren(jetzt);
  const allesAb = pflichten.length ? new Date(Math.max(...pflichten.map((p) => p.bis.getTime()))) : null;
  return { gefunden: true, kundennummer: k.kundennummer, gesperrt: istGesperrt(sperren, "Kunde", kundeId), eingeschraenkt: k.einschraenkungAm, pflichten, sofort, allesAb };
}

export type LoeschErgebnis = { art: "geloescht" | "eingeschraenkt" | "gesperrt" | "nicht-gefunden"; pruefung: LoeschPruefung };

/**
 * Art. 17: löscht alles, was keiner Pflicht unterliegt. Bleibt etwas aufbewahrungspflichtig, wird der Kunde
 * eingeschränkt (gesperrt) statt gelöscht. Ohne Pflichten wird der Kunde mit allem vollständig gelöscht.
 */
export async function kundeDatenschutzLoeschen(kundeId: string, benutzerId: string | null, grund: Grund, anfrageId?: string, jetzt = new Date()): Promise<LoeschErgebnis> {
  const pruefung = await kundeLoeschPruefung(kundeId, jetzt);
  if (!pruefung.gefunden) return { art: "nicht-gefunden", pruefung };
  if (pruefung.gesperrt) return { art: "gesperrt", pruefung };
  const extra = { anfrageId };

  // 1. Was nie aufbewahrt werden muss: sofort weg
  const [ansprech, anrufe, post] = await Promise.all([
    db.ansprechpartner.findMany({ where: { kundeId }, select: { id: true } }),
    db.anruf.findMany({ where: { kundeId }, select: { id: true } }),
    db.posteingang.findMany({ where: { kundeId, projektId: null }, select: { id: true, anhaenge: true } }),
  ]);
  const anhangPfade = post.flatMap((p) => ((p.anhaenge as { pfad?: string }[] | null) ?? []).map((a) => a.pfad));

  if (pruefung.pflichten.length === 0) {
    await kundeVollstaendigLoeschen(kundeId, grund, anfrageId);
    await protokoll(benutzerId, "vollständig gelöscht (Art. 17 DSGVO)", "Kunde", kundeId, `Kd-Nr. ${pruefung.kundennummer}`, { kategorie: "datenschutz" });
    return { art: "geloescht", pruefung };
  }

  const standorte = await db.standort.findMany({ where: { kundeId }, select: { id: true } });
  const einsaetze = await db.einsatz.findMany({ where: { standort: { kundeId }, bewertungText: { not: null } }, select: { id: true } });
  const grundText = `Aufbewahrungspflicht bis ${pruefung.allesAb!.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}: ${pruefung.pflichten.map((p) => p.was).join(", ")}`;
  await db.$transaction(async (tx) => {
    await tx.ansprechpartner.deleteMany({ where: { kundeId } });
    await tx.anruf.deleteMany({ where: { kundeId } });
    await tx.posteingang.deleteMany({ where: { id: { in: post.map((p) => p.id) } } });
    await tx.kunde.update({ where: { id: kundeId }, data: { email: null, telefon: null, mobil: null, notizen: null, einschraenkungAm: jetzt, einschraenkungGrund: encrypt(grundText) } });
    await tx.standort.updateMany({ where: { kundeId }, data: { kontaktVorOrt: null, telefonVorOrt: null, zugangsinfo: null, notizen: null } });
    await tx.einsatz.updateMany({ where: { id: { in: einsaetze.map((e) => e.id) } }, data: { bewertungText: null } });
    await journal(tx, "Ansprechpartner", ansprech.map((a) => a.id), "GELOESCHT", grund, extra);
    await journal(tx, "Anruf", anrufe.map((a) => a.id), "GELOESCHT", grund, extra);
    await journal(tx, "Posteingang", post.map((p) => p.id), "GELOESCHT", grund, extra);
    await journal(tx, "Kunde", [kundeId], "FELDER_GELEERT", grund, { ...extra, felder: ["email", "telefon", "mobil", "notizen"] });
    await journal(tx, "Standort", standorte.map((s) => s.id), "FELDER_GELEERT", grund, { ...extra, felder: ["kontaktVorOrt", "telefonVorOrt", "zugangsinfo", "notizen"] });
    await journal(tx, "Einsatz", einsaetze.map((e) => e.id), "FELDER_GELEERT", grund, { ...extra, felder: ["bewertungText"] });
  });
  await dateienLoeschen(anhangPfade, grund, extra);
  await protokoll(benutzerId, "teilweise gelöscht und gesperrt (Art. 17/18 DSGVO)", "Kunde", kundeId, `Kd-Nr. ${pruefung.kundennummer}, gesperrt bis ${pruefung.allesAb!.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}`, { kategorie: "datenschutz" });
  return { art: "eingeschraenkt", pruefung };
}

/** Löscht einen Kunden mit allem, was dazugehört, inklusive Dateien. Nur aufrufen, wenn keine Pflicht mehr besteht. */
export async function kundeVollstaendigLoeschen(kundeId: string, grund: Grund, anfrageId?: string) {
  const projekte = await db.projekt.findMany({ where: { kundeId }, select: { id: true, eintraege: { select: { id: true, pfad: true } } } });
  const post = await db.posteingang.findMany({ where: { OR: [{ kundeId }, { projektId: { in: projekte.map((p) => p.id) } }] }, select: { id: true, anhaenge: true } });
  const ausgaben = await db.ausgabe.findMany({ where: { projektId: { in: projekte.map((p) => p.id) } }, select: { id: true } });
  const pfade = [
    ...projekte.flatMap((p) => p.eintraege.map((e) => e.pfad)),
    ...post.flatMap((p) => ((p.anhaenge as { pfad?: string }[] | null) ?? []).map((a) => a.pfad)),
  ];
  const extra = { anfrageId };
  await db.$transaction(async (tx) => {
    await tx.anruf.deleteMany({ where: { OR: [{ kundeId }, { projektId: { in: projekte.map((p) => p.id) } }] } });
    await tx.posteingang.deleteMany({ where: { id: { in: post.map((p) => p.id) } } });
    // Eingangsrechnungen sind Belege des Unternehmens (nicht des Kunden): nur die Verknüpfung lösen
    if (ausgaben.length) await tx.ausgabe.updateMany({ where: { id: { in: ausgaben.map((a) => a.id) } }, data: { projektId: null } });
    await tx.beleg.deleteMany({ where: { kundeId } });
    await tx.projekt.deleteMany({ where: { kundeId } });
    await tx.kunde.delete({ where: { id: kundeId } }); // Standorte, Anlagen, Protokolle, Logbuch, Ansprechpartner per Kaskade
    await journal(tx, "Kunde", [kundeId], "GELOESCHT", grund, extra);
  });
  await dateienLoeschen(pfade, grund, extra);
}

/** Kunden, deren Sperre abgelaufen ist (alle Pflichten vorbei): jetzt endgültig löschbar. */
export async function abgelaufeneSperren(jetzt = new Date()) {
  const liste = await db.kunde.findMany({ where: { einschraenkungAm: { not: null } }, select: { id: true, kundennummer: true } });
  const out: { id: string; kundennummer: number }[] = [];
  for (const k of liste) {
    const p = await kundeLoeschPruefung(k.id, jetzt);
    if (p.pflichten.length === 0 && !p.gesperrt) out.push(k);
  }
  return out;
}
