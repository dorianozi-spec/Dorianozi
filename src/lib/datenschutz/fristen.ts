// Löschfristen des CRM (Fristenkatalog). Reine Daten und Datumsrechnung, ohne Datenbank, damit testbar.
// Grundlage: Löschkonzept (DATA_RETENTION_POLICY.md im Projektordner). Gesetzliche Mindestfristen werden
// nie unterschritten; wo es keine Pflicht gibt, ist die Frist ein begründeter Vorschlag und abschaltbar.
// Die Lösch-Automatik (aufbewahrung.ts) löscht nur, wenn der Chef sie auf "automatisch" gestellt hat.

export type RegelId =
  | "sitzungen"
  | "posteingang-werbung"
  | "posteingang-ohne-bezug"
  | "posteingang-kunde"
  | "anruf-transkript"
  | "anruf-verpasst"
  | "anruf-ohne-auftrag"
  | "bewerbung-entschieden"
  | "bewerbung-offen"
  | "telematik-positionen"
  | "telematik-fahrten"
  | "telematik-tank"
  | "krankheitstage"
  | "arbeitszeiten"
  | "protokoll"
  | "loeschjournal"
  | "ds-anfragen"
  | "vorfaelle"
  | "einwilligungen-widerrufen"
  | "dateien-verwaist";

export type Regel = {
  id: RegelId;
  titel: string;
  daten: string; // Kürzel aus dem Dateninventar
  frist: string; // lesbar
  grundlage: string;
  danach: "löschen" | "Inhalt leeren";
  /** Standardmäßig aus, weil vorher eine Entscheidung nötig ist (z. B. Absprache mit dem Lohnbüro) */
  standardAus?: boolean;
  hinweis?: string;
};

export const REGELN: Regel[] = [
  { id: "sitzungen", titel: "Abgelaufene Anmeldungen", daten: "D22", frist: "sofort nach Ablauf (12 Stunden)", grundlage: "Datenminimierung (Art. 5 Abs. 1 lit. c, e DSGVO)", danach: "löschen" },
  { id: "posteingang-werbung", titel: "E-Mails: Werbung und Spam", daten: "D12", frist: "30 Tage", grundlage: "Zweck entfällt", danach: "löschen" },
  { id: "posteingang-ohne-bezug", titel: "Anfragen und E-Mails ohne Kunde und ohne Auftrag", daten: "D11, D12, D13", frist: "6 Monate nach Eingang", grundlage: "Zweck erfüllt (Art. 17 Abs. 1 lit. a DSGVO)", danach: "löschen" },
  { id: "posteingang-kunde", titel: "E-Mails eines Kunden ohne Auftrag", daten: "D12", frist: "6 Jahre ab Jahresende", grundlage: "Handelsbriefe § 257 Abs. 1 Nr. 2, 3, Abs. 4 HGB", danach: "löschen" },
  { id: "anruf-transkript", titel: "Wortlaut von Telefonaten (KI-Telefon)", daten: "D14", frist: "30 Tage (Zusammenfassung bleibt)", grundlage: "Datenminimierung", danach: "Inhalt leeren" },
  { id: "anruf-verpasst", titel: "Verpasste Anrufe ohne Inhalt", daten: "D14", frist: "90 Tage", grundlage: "Zweck entfällt", danach: "löschen" },
  { id: "anruf-ohne-auftrag", titel: "Anrufnotizen ohne Auftrag", daten: "D14", frist: "12 Monate", grundlage: "Zweck entfällt", danach: "löschen" },
  { id: "bewerbung-entschieden", titel: "Bewerbungen nach Absage oder Einstellung", daten: "D15", frist: "6 Monate nach Entscheidung", grundlage: "§ 15 Abs. 4 AGG (2 Monate) + § 61b ArbGG (3 Monate) + Puffer", danach: "löschen" },
  { id: "bewerbung-offen", titel: "Bewerbungen ohne Entscheidung", daten: "D15", frist: "12 Monate nach Eingang", grundlage: "Zweck entfällt; länger nur mit Einwilligung (Talentpool)", danach: "löschen" },
  { id: "telematik-positionen", titel: "GPS-Rohpositionen", daten: "D19", frist: "30 Tage", grundlage: "Datenminimierung, § 26 BDSG", danach: "löschen" },
  { id: "telematik-fahrten", titel: "Fahrten (geprüft)", daten: "D19", frist: "12 Monate", grundlage: "Datenminimierung", danach: "löschen" },
  { id: "telematik-tank", titel: "Tankvorgänge (unauffällig)", daten: "D20", frist: "24 Monate", grundlage: "Datenminimierung", danach: "löschen" },
  { id: "krankheitstage", titel: "Krankheitstage", daten: "D17", frist: "bis Ende des Folgejahres", grundlage: "Art. 9 DSGVO, Erforderlichkeit (Entgeltfortzahlung)", danach: "löschen", standardAus: true, hinweis: "Erst einschalten, wenn geklärt ist, dass sie nicht für Entgeltfortzahlung oder BEM länger gebraucht werden." },
  { id: "arbeitszeiten", titel: "Arbeitszeiten", daten: "D18", frist: "2 Jahre ab Jahresende", grundlage: "§ 16 Abs. 2 ArbZG", danach: "löschen", standardAus: true, hinweis: "Erst einschalten, wenn das Lohnbüro bestätigt, dass die Zeiten nicht als Lohnunterlage (6 bzw. 8 Jahre) gebraucht werden." },
  { id: "protokoll", titel: "Änderungsprotokoll", daten: "D23", frist: "24 Monate", grundlage: "Art. 5 Abs. 2, Art. 32 DSGVO (Nachweis), danach Datenminimierung", danach: "löschen" },
  { id: "loeschjournal", titel: "Lösch-Journal", daten: "–", frist: "12 Monate", grundlage: "länger als jedes Backup aufbewahrt wird (30 Tage)", danach: "löschen" },
  { id: "ds-anfragen", titel: "Erledigte Datenschutz-Anfragen", daten: "D27", frist: "3 Jahre ab Jahresende", grundlage: "Nachweis (Art. 5 Abs. 2 DSGVO), Verjährung § 195 BGB", danach: "löschen" },
  { id: "vorfaelle", titel: "Abgeschlossene Datenpannen", daten: "D28", frist: "5 Jahre ab Jahresende (Vorschlag)", grundlage: "Dokumentationspflicht Art. 33 Abs. 5 DSGVO", danach: "löschen" },
  { id: "einwilligungen-widerrufen", titel: "Widerrufene Einwilligungen", daten: "D27", frist: "3 Jahre ab Jahresende", grundlage: "Nachweis (Art. 7 Abs. 1 DSGVO), Verjährung", danach: "löschen" },
  { id: "dateien-verwaist", titel: "Dateien ohne zugehörigen Datensatz", daten: "D08, D10, D12", frist: "7 Tage", grundlage: "Datensatz wurde gelöscht, Datei hat keinen Zweck mehr", danach: "löschen" },
];

export const REGEL = Object.fromEntries(REGELN.map((r) => [r.id, r])) as Record<RegelId, Regel>;

const TAG = 86400_000;

export const vorTagen = (jetzt: Date, tage: number) => new Date(jetzt.getTime() - tage * TAG);

export function vorMonaten(jetzt: Date, monate: number): Date {
  const d = new Date(jetzt);
  d.setUTCMonth(d.getUTCMonth() - monate);
  return d;
}

/**
 * Frist "N Jahre ab Ende des Kalenderjahres" (§ 147 Abs. 4 AO, § 257 Abs. 5 HGB):
 * Ein Datum ist abgelaufen, wenn es VOR dem zurückgegebenen Stichtag liegt.
 * Beispiel: 6 Jahre, heute 13.12.2026 → Stichtag 01.01.2020 (alles aus 2019 und früher ist abgelaufen).
 * Gerechnet in deutscher Zeit, damit Silvesterabend-Einträge im richtigen Jahr landen.
 */
export function stichtagJahresende(jetzt: Date, jahre: number): Date {
  const jahr = Number(jetzt.toLocaleString("en-US", { timeZone: "Europe/Berlin", year: "numeric" }));
  return berlinMitternacht(jahr - jahre, 1, 1);
}

/** Mitternacht deutscher Zeit am angegebenen Tag als UTC-Zeitpunkt. */
export function berlinMitternacht(jahr: number, monat: number, tag: number): Date {
  const utc = Date.UTC(jahr, monat - 1, tag);
  const versatz = new Date(utc).toLocaleString("en-US", { timeZone: "Europe/Berlin", hour: "2-digit", hour12: false });
  return new Date(utc - Number(versatz) * 3600_000);
}

/** Wann eine Aufbewahrungsfrist "N Jahre ab Jahresende" für ein Datum endet (letzter Tag der Pflicht + 1). */
export function fristEndeJahresende(datum: Date, jahre: number): Date {
  const jahr = Number(datum.toLocaleString("en-US", { timeZone: "Europe/Berlin", year: "numeric" }));
  return berlinMitternacht(jahr + jahre + 1, 1, 1);
}

/** Stichtage aller Regeln (alles, was vor dem Stichtag liegt, ist abgelaufen). */
export function stichtage(jetzt: Date) {
  return {
    werbung: vorTagen(jetzt, 30),
    ohneBezug: vorMonaten(jetzt, 6),
    kundenPost: stichtagJahresende(jetzt, 6),
    transkript: vorTagen(jetzt, 30),
    verpasst: vorTagen(jetzt, 90),
    anrufOhneAuftrag: vorMonaten(jetzt, 12),
    bewerbungOffen: vorMonaten(jetzt, 12),
    positionen: vorTagen(jetzt, 30),
    fahrten: vorTagen(jetzt, 365),
    tank: vorTagen(jetzt, 730),
    krank: stichtagJahresende(jetzt, 1),
    zeiten: stichtagJahresende(jetzt, 2),
    // 24 Monate + 1 Tag Puffer: die Datenbank lässt Löschen erst ab 24 Monaten zu
    protokoll: vorTagen(vorMonaten(jetzt, 24), 1),
    journal: vorMonaten(jetzt, 12),
    dsAnfragen: stichtagJahresende(jetzt, 3),
    vorfaelle: stichtagJahresende(jetzt, 5),
    einwilligungen: stichtagJahresende(jetzt, 3),
    dateien: vorTagen(jetzt, 7),
  };
}

// ─── Aufbewahrungspflichten, die eine Löschung (Art. 17) verhindern ───

/** Pflicht-Fristen für die Prüfung "Darf dieser Kunde jetzt gelöscht werden?" */
export const PFLICHT = {
  rechnung: { jahre: 8, grundlage: "§ 147 Abs. 1 Nr. 4, Abs. 3 AO, § 14b UStG, § 257 Abs. 4 HGB" },
  angebotAngenommen: { jahre: 6, grundlage: "Handelsbrief § 257 Abs. 1 Nr. 2, 3 HGB" },
  fgas: { jahre: 5, grundlage: "Art. 7 Abs. 2 VO (EU) 2024/573 (F-Gase)" },
  schriftverkehr: { jahre: 6, grundlage: "§ 257 Abs. 1 Nr. 2, 3 HGB" },
} as const;

// ─── Fristen für Betroffenenanfragen (Art. 12 Abs. 3 DSGVO) ───

/** Ein Monat ab Eingang (Fristberechnung nach VO (EWG) 1182/71: gleicher Tag im Folgemonat, sonst Monatsletzter). */
export function antwortFrist(eingang: Date, monate = 1): Date {
  const y = eingang.getUTCFullYear(), m = eingang.getUTCMonth() + monate, d = eingang.getUTCDate();
  const letzter = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const ziel = new Date(eingang);
  ziel.setUTCFullYear(y, m, Math.min(d, letzter));
  return ziel;
}

/** Fällt das Fristende auf Samstag, Sonntag oder einen Feiertag, endet sie am nächsten Werktag (Art. 3 Abs. 4 VO 1182/71). */
export function naechsterWerktag(d: Date, feiertag: (d: Date) => boolean = () => false): Date {
  const x = new Date(d);
  for (let i = 0; i < 10; i++) {
    const wt = new Date(x.toLocaleString("en-US", { timeZone: "Europe/Berlin" })).getDay();
    if (wt !== 0 && wt !== 6 && !feiertag(x)) return x;
    x.setTime(x.getTime() + TAG);
  }
  return x;
}

export function restTage(bis: Date, jetzt: Date): number {
  return Math.ceil((bis.getTime() - jetzt.getTime()) / TAG);
}

// ─── Datenpannen (Art. 33 DSGVO) ───

export const MELDEFRIST_STUNDEN = 72;

export function meldefristEnde(bekanntAm: Date): Date {
  return new Date(bekanntAm.getTime() + MELDEFRIST_STUNDEN * 3600_000);
}

/** Verbleibende Stunden bis zum Ende der 72-Stunden-Frist (negativ = überschritten). */
export function restStunden(bekanntAm: Date, jetzt: Date): number {
  return Math.floor((meldefristEnde(bekanntAm).getTime() - jetzt.getTime()) / 3600_000);
}
