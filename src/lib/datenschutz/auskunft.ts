// Auskunft (Art. 15 DSGVO) und Datenübertragbarkeit (Art. 20 DSGVO): alle zu einer Person gespeicherten Daten
// als maschinenlesbare Datei, mit den Pflichtinformationen nach Art. 15 Abs. 1 lit. a–h und Abs. 2.
// Nur über eine Datenschutz-Anfrage mit bestätigter Identität abrufbar (siehe /api/datenschutz/anfragen/[id]/export).
import { db } from "../db";
import { decrypt } from "../crypto";
import { FIRMA_STANDARD, type Firmendaten } from "../kalkulation";
import { REGELN } from "./fristen";
import { DIENSTE, diensteLesen } from "./dienste";

type Obj = Record<string, unknown>;

/** Entschlüsselt die genannten Felder; Felder mit null bleiben weg (lesbarer). */
function klar<T extends Obj>(o: T, verschluesselt: string[] = [], weg: string[] = []): Obj {
  const out: Obj = {};
  for (const [k, v] of Object.entries(o)) {
    if (weg.includes(k) || v === null || v === undefined) continue;
    if (verschluesselt.includes(k) && typeof v === "string") {
      const t = decrypt(v);
      if (t === null) continue;
      try { out[k] = t.startsWith("{") || t.startsWith("[") ? JSON.parse(t) : t; } catch { out[k] = t; }
    } else if (v instanceof Date) out[k] = v.toISOString();
    else if (Buffer.isBuffer(v) || v instanceof Uint8Array) out[k] = `[Datei, ${v.length} Byte – Kopie auf Wunsch]`;
    else out[k] = v;
  }
  return out;
}

async function firma(): Promise<Firmendaten> {
  const e = await db.einstellung.findUnique({ where: { schluessel: "firma" } });
  return { ...FIRMA_STANDARD, ...((e?.wert as object | null) ?? {}) } as Firmendaten;
}

/** Pflichtinformationen nach Art. 15 Abs. 1 und 2 DSGVO (für Kunden). */
async function informationen(gruppe: "kunde" | "mitarbeiter" | "bewerber") {
  const f = await firma();
  const freigaben = await diensteLesen();
  const extern = DIENSTE.filter((d) => freigaben[d.id]?.freigegeben).map((d) => ({ empfaenger: d.anbieter, zweck: d.zweck, land: d.land, grundlage: d.transfer }));
  const zwecke = {
    kunde: ["Bearbeitung von Anfragen und Aufträgen (Art. 6 Abs. 1 lit. b DSGVO)", "Wartung, Dichtheitsprüfung und F-Gas-Aufzeichnungen (Art. 6 Abs. 1 lit. c DSGVO i. V. m. VO (EU) 2024/573)", "Rechnungsstellung und Aufbewahrung (Art. 6 Abs. 1 lit. c DSGVO i. V. m. § 147 AO, § 257 HGB)", "Erinnerung an fällige Wartungen bei Bestandskunden (Art. 6 Abs. 1 lit. f DSGVO; Widerspruch jederzeit möglich)"],
    mitarbeiter: ["Durchführung des Beschäftigungsverhältnisses (Art. 6 Abs. 1 lit. b, c DSGVO, § 26 BDSG)", "Arbeitszeiterfassung (§ 16 Abs. 2 ArbZG)", "Einsatzplanung und Fahrzeugnutzung"],
    bewerber: ["Durchführung des Bewerbungsverfahrens (Art. 6 Abs. 1 lit. b DSGVO, § 26 BDSG)"],
  }[gruppe];
  return {
    verantwortlicher: { name: f.name, anschrift: [f.strasse, f.plzOrt].filter(Boolean).join(", ") || "siehe Impressum", email: f.email || undefined, telefon: f.telefon || undefined },
    zwecke,
    kategorienDaten: gruppe === "kunde" ? ["Name, Anschrift, Kontaktdaten", "Einsatzadressen und Anlagendaten", "Protokolle, Unterschriften, Logbuch", "Aufträge, Angebote, Rechnungen", "Anfragen, E-Mails, Anrufnotizen"]
      : gruppe === "mitarbeiter" ? ["Stammdaten, Kontakt, Vertrag", "Arbeitszeiten, Abwesenheiten", "Einsätze, Fahrzeuge, Ausrüstung", "Anmeldedaten und Protokoll der eigenen Aktionen im CRM"]
      : ["Name, Kontakt, Angaben, Lebenslauf"],
    empfaenger: [
      { empfaenger: "Hetzner Online GmbH (Rechenzentrum und Backup, Deutschland)", grundlage: "Auftragsverarbeitung (Art. 28 DSGVO)" },
      ...(gruppe === "kunde" ? [{ empfaenger: "Steuerberatung / Finanzverwaltung (Rechnungen)", grundlage: "gesetzliche Pflicht" }] : []),
      ...extern,
    ],
    drittland: extern.some((e) => e.land !== "EU/EWR") ? "Einzelne Dienste (siehe Empfänger) können Daten außerhalb der EU verarbeiten; Grundlage jeweils angegeben." : "Keine Übermittlung in Länder außerhalb der EU/des EWR.",
    speicherdauer: REGELN.filter((r) => !r.standardAus).map((r) => `${r.titel}: ${r.frist}`).concat(["Rechnungen: 8 Jahre ab Jahresende", "F-Gas-Aufzeichnungen: 5 Jahre", "Geschäftsbriefe: 6 Jahre ab Jahresende"]),
    rechte: ["Berichtigung (Art. 16)", "Löschung (Art. 17)", "Einschränkung der Verarbeitung (Art. 18)", "Datenübertragbarkeit (Art. 20)", "Widerspruch (Art. 21)", "Widerruf einer Einwilligung mit Wirkung für die Zukunft (Art. 7 Abs. 3)"],
    beschwerde: "Landesbeauftragte für Datenschutz und Informationsfreiheit Nordrhein-Westfalen (LDI NRW), Kavalleriestraße 2–4, 40213 Düsseldorf, www.ldi.nrw.de",
    herkunft: gruppe === "kunde" ? "Direkt von Ihnen (Anfrage, Auftrag, Telefonat, E-Mail) oder aus unserer Arbeit an Ihren Anlagen." : "Direkt von Ihnen.",
    automatisierteEntscheidung: "Es findet keine automatisierte Entscheidungsfindung einschließlich Profiling nach Art. 22 DSGVO statt.",
  };
}

const K_FELDER = ["email", "telefon", "mobil", "notizen", "einschraenkungGrund"];
const MA_FELDER = ["adresse", "telefon", "email", "notfallkontakt", "familie", "steuerSv", "bank", "lohn", "notizen"];

export type Auskunft = { art: "Art. 15" | "Art. 20"; erstelltAm: string; anfrageNr: number | null; hinweis: string; informationen?: unknown; daten: Obj };

/** Alle Daten eines Kunden. nurBereitgestellt=true: nur die von der Person selbst bereitgestellten Daten (Art. 20). */
export async function kundenAuskunft(kundeId: string, anfrageNr: number | null, nurBereitgestellt = false): Promise<Auskunft | null> {
  const k = await db.kunde.findUnique({ where: { id: kundeId }, include: { ansprechpartner: true, standorte: { include: { anlagen: true } } } });
  if (!k) return null;
  const kunde = klar(k as unknown as Obj, K_FELDER, ["ansprechpartner", "standorte", "lexwareId"]);
  const ansprechpartner = k.ansprechpartner.map((a) => klar(a as unknown as Obj, ["telefon", "email"], ["kundeId"]));
  const standorte = k.standorte.map((s) => ({ ...klar(s as unknown as Obj, ["telefonVorOrt", "zugangsinfo", "notizen"], ["kundeId", "anlagen"]), anlagen: s.anlagen.map((a) => klar(a as unknown as Obj, ["notizen"], ["standortId"])) }));
  const post = await db.posteingang.findMany({ where: { kundeId }, orderBy: { empfangenAm: "asc" } });
  const posteingang = post.map((p) => klar(p as unknown as Obj, ["text", "zusammenfassung", "vorschlag", "lead"], ["kundeId", "bearbeiterId", "externeId"]));
  if (nurBereitgestellt) {
    return {
      art: "Art. 20", erstelltAm: new Date().toISOString(), anfrageNr,
      hinweis: "Daten, die Sie uns selbst bereitgestellt haben, in einem strukturierten, gängigen und maschinenlesbaren Format (JSON) nach Art. 20 DSGVO.",
      daten: { kunde, ansprechpartner, einsatzadressen: standorte, nachrichtenVonIhnen: posteingang.map((p) => ({ empfangenAm: p.empfangenAm, quelle: p.quelle, betreff: p.betreff, text: p.text, angaben: p.lead })) },
    };
  }
  const standortIds = k.standorte.map((s) => s.id);
  const anlageIds = k.standorte.flatMap((s) => s.anlagen.map((a) => a.id));
  const [protokolle, logbuch, projekte, belege, anrufe, einsaetze, einwilligungen, anfragen, verlauf] = await Promise.all([
    db.protokolleintrag.findMany({ where: { standortId: { in: standortIds } }, orderBy: { datum: "asc" } }),
    db.logbuchEintrag.findMany({ where: { anlageId: { in: anlageIds } }, orderBy: { datum: "asc" } }),
    db.projekt.findMany({ where: { kundeId }, include: { eintraege: true } }),
    db.beleg.findMany({ where: { kundeId }, include: { positionen: true }, orderBy: { datum: "asc" } }),
    db.anruf.findMany({ where: { kundeId }, orderBy: { zeit: "asc" } }),
    db.einsatz.findMany({ where: { OR: [{ standortId: { in: standortIds } }, { projekt: { kundeId } }] }, orderBy: { beginn: "asc" } }),
    db.einwilligung.findMany({ where: { kundeId } }),
    db.datenschutzAnfrage.findMany({ where: { kundeId }, select: { nummer: true, art: true, eingangAm: true, status: true, erledigtAm: true } }),
    db.protokoll.findMany({ where: { objekt: "Kunde", objektId: kundeId }, orderBy: { zeitpunkt: "asc" }, select: { zeitpunkt: true, aktion: true } }),
  ]);
  return {
    art: "Art. 15", erstelltAm: new Date().toISOString(), anfrageNr,
    hinweis: "Auskunft nach Art. 15 DSGVO über alle zu Ihrer Person gespeicherten Daten. Kopien von Dateien (z. B. E-Mail-Anhänge, Protokoll-PDFs) erhalten Sie auf Wunsch zusätzlich.",
    informationen: await informationen("kunde"),
    daten: {
      kunde, ansprechpartner, einsatzadressen: standorte,
      protokolle: protokolle.map((p) => klar(p as unknown as Obj, ["daten", "unterschriftKunde", "unterschriftMonteur"], ["standortId", "monteurId"])).map((p) => ({ ...p, unterschriftKunde: p.unterschriftKunde ? "[Unterschrift liegt vor]" : undefined, unterschriftMonteur: p.unterschriftMonteur ? "[Unterschrift liegt vor]" : undefined })),
      logbuch: logbuch.map((l) => klar(l as unknown as Obj, [], ["benutzerId"])),
      auftraege: projekte.map((p) => ({ ...klar(p as unknown as Obj, ["beschreibung"], ["kundeId", "eintraege"]), akte: p.eintraege.map((e) => klar(e as unknown as Obj, ["text"], ["projektId", "benutzerId", "pfad"])) })),
      belege: belege.map((b) => ({ ...klar(b as unknown as Obj, [], ["kundeId", "positionen", "lexwareFileId"]), positionen: b.positionen.map((x) => klar(x as unknown as Obj, [], ["belegId", "id"])) })),
      anfragenUndNachrichten: posteingang,
      anrufe: anrufe.map((a) => klar(a as unknown as Obj, ["notiz", "zusammenfassung", "transkript", "anliegen", "kontakt"], ["kundeId", "bearbeiterId", "benutzerId", "externeId"])),
      einsaetze: einsaetze.map((e) => klar(e as unknown as Obj, ["notiz", "unterschriftKunde", "bewertungText", "rueckmeldung"], ["fahrzeugId"])).map((e) => ({ ...e, unterschriftKunde: e.unterschriftKunde ? "[Unterschrift liegt vor]" : undefined })),
      einwilligungen: einwilligungen.map((e) => klar(e as unknown as Obj, ["nachweis"], ["erfasstVonId"])),
      datenschutzAnfragen: anfragen.map((a) => klar(a as unknown as Obj)),
      verlauf: verlauf.map((v) => klar(v as unknown as Obj)),
    },
  };
}

/** Alle Daten eines Mitarbeiters (Personalakte, Zeiten, Abwesenheiten, Einsätze, Login, eigene Aktionen). */
export async function mitarbeiterAuskunft(mitarbeiterId: string, anfrageNr: number | null): Promise<Auskunft | null> {
  const m = await db.mitarbeiter.findUnique({ where: { id: mitarbeiterId }, include: { ereignisse: true, abwesenheiten: true, ausruestung: true, zeiten: true, fahrzeuge: { select: { id: true, kennzeichen: true } }, einsaetze: { select: { titel: true, beginn: true, ende: true, art: true } } } });
  if (!m) return null;
  const benutzer = m.benutzerId ? await db.benutzer.findUnique({ where: { id: m.benutzerId }, select: { email: true, name: true, rolle: true, erstelltAm: true, aktiv: true, sachkundeNr: true } }) : null;
  const eigeneAktionen = m.benutzerId ? await db.protokoll.findMany({ where: { akteurId: m.benutzerId }, orderBy: { zeitpunkt: "asc" }, select: { zeitpunkt: true, aktion: true, objekt: true } }) : [];
  const fahrzeugIds = m.fahrzeuge.map((f) => f.id);
  const [fahrten, tank] = await Promise.all([
    db.fahrt.findMany({ where: { fahrzeugId: { in: fahrzeugIds } }, orderBy: { beginn: "asc" } }),
    db.tankvorgang.findMany({ where: { fahrzeugId: { in: fahrzeugIds } }, orderBy: { zeit: "asc" } }),
  ]);
  return {
    art: "Art. 15", erstelltAm: new Date().toISOString(), anfrageNr,
    hinweis: "Auskunft nach Art. 15 DSGVO über alle zu Ihrer Person im CRM gespeicherten Daten. Lohnabrechnungen liegen beim Lohnbüro und sind nicht enthalten.",
    informationen: await informationen("mitarbeiter"),
    daten: {
      personalakte: klar(m as unknown as Obj, MA_FELDER, ["ereignisse", "abwesenheiten", "ausruestung", "zeiten", "fahrzeuge", "einsaetze", "benutzerId"]),
      eintraegePersonalakte: m.ereignisse.map((e) => klar(e as unknown as Obj, ["text"], ["mitarbeiterId"])),
      abwesenheiten: m.abwesenheiten.map((a) => klar(a as unknown as Obj, ["notiz"], ["mitarbeiterId"])),
      ausruestung: m.ausruestung.map((a) => klar(a as unknown as Obj, [], ["mitarbeiterId"])),
      arbeitszeiten: m.zeiten.map((z) => klar(z as unknown as Obj, [], ["mitarbeiterId"])),
      einsaetze: m.einsaetze.map((e) => klar(e as unknown as Obj)),
      fahrzeuge: m.fahrzeuge.map((f) => f.kennzeichen),
      fahrten: fahrten.map((f) => klar(f as unknown as Obj, ["grund"], [])),
      tankvorgaenge: tank.map((t) => klar(t as unknown as Obj, ["notiz"], [])),
      zugang: benutzer ? klar(benutzer as unknown as Obj) : null,
      eigeneAktionenImCrm: eigeneAktionen.map((a) => klar(a as unknown as Obj)),
    },
  };
}

/** Alle Daten einer Bewerbung. */
export async function bewerbungAuskunft(bewerbungId: string, anfrageNr: number | null): Promise<Auskunft | null> {
  const b = await db.bewerbung.findUnique({ where: { id: bewerbungId } });
  if (!b) return null;
  const einwilligungen = await db.einwilligung.findMany({ where: { bewerbungId } });
  return {
    art: "Art. 15", erstelltAm: new Date().toISOString(), anfrageNr,
    hinweis: "Auskunft nach Art. 15 DSGVO zu Ihrer Bewerbung. Ihren Lebenslauf erhalten Sie auf Wunsch als Kopie.",
    informationen: await informationen("bewerber"),
    daten: { bewerbung: klar(b as unknown as Obj, ["name", "kontakt", "angaben", "notiz"], ["mitarbeiterId"]), einwilligungen: einwilligungen.map((e) => klar(e as unknown as Obj, ["nachweis"], ["erfasstVonId"])) },
  };
}
