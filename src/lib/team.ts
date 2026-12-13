// Etappe 3: Definitionen und Rechenhilfen für Personal, Fahrzeuge, Versicherungen und Plantafel.
import type { StammGruppe } from "./stamm";

export const MITARBEITER_GRUPPEN: StammGruppe[] = [
  {
    titel: "Person",
    felder: [
      { name: "vorname", label: "Vorname", pflicht: true },
      { name: "nachname", label: "Nachname", pflicht: true },
      { name: "position", label: "Position", hinweis: "z. B. Monteur, Obermonteur, Azubi, Büro" },
      { name: "geburtstag", label: "Geburtstag", typ: "datum" },
      { name: "telefon", label: "Telefon", geheim: true },
      { name: "email", label: "E-Mail privat", geheim: true },
      { name: "adresse", label: "Adresse", geheim: true, breit: true },
      { name: "notfallkontakt", label: "Notfallkontakt", geheim: true },
      { name: "familie", label: "Familie / Kinder", geheim: true, hinweis: "z. B. verheiratet, 2 Kinder (2015, 2018)", breit: true },
      { name: "farbe", label: "Farbe in der Plantafel", typ: "farbe" },
    ],
  },
  {
    titel: "Vertrag & Lohn",
    felder: [
      { name: "eintritt", label: "Eintritt", typ: "datum" },
      { name: "probezeitBis", label: "Probezeit bis", typ: "datum" },
      { name: "austritt", label: "Austritt", typ: "datum" },
      { name: "wochenstunden", label: "Wochenstunden", typ: "zahl" },
      { name: "urlaubstage", label: "Urlaubstage / Jahr", typ: "ganzzahl" },
      { name: "lohn", label: "Aktueller Lohn / Gehalt", geheim: true, hinweis: "z. B. 21,50 €/Std. oder 3.400 € brutto" },
      { name: "steuerSv", label: "Steuer-ID / SV-Nr. / Krankenkasse", geheim: true, breit: true },
      { name: "bank", label: "Bankverbindung (IBAN)", geheim: true },
      { name: "aktiv", label: "Aktiv beschäftigt", typ: "haken" },
    ],
  },
  {
    titel: "Qualifikation & Ausstattung",
    felder: [
      { name: "sachkunde", label: "Sachkunde / Scheine", hinweis: "z. B. Kat. I, EFK, Staplerschein", breit: true },
      { name: "fuehrerschein", label: "Führerscheinklassen" },
      { name: "kleidergroesse", label: "Kleidergröße" },
      { name: "schuhgroesse", label: "Schuhgröße" },
      { name: "notizen", label: "Notizen", typ: "lang", geheim: true },
    ],
  },
];

export const BESITZ_TEXT: Record<string, string> = { KAUF: "Kauf", LEASING: "Leasing", FINANZIERUNG: "Finanzierung", MIETE: "Miete" };

export const FAHRZEUG_GRUPPEN: StammGruppe[] = [
  {
    titel: "Fahrzeug",
    felder: [
      { name: "kennzeichen", label: "Kennzeichen", pflicht: true },
      { name: "marke", label: "Marke" },
      { name: "modell", label: "Modell" },
      { name: "typ", label: "Typ", hinweis: "z. B. Transporter, PKW, Anhänger" },
      { name: "erstzulassung", label: "Erstzulassung", typ: "datum" },
      { name: "fin", label: "Fahrgestellnummer (FIN)" },
      { name: "aktiv", label: "Im Einsatz", typ: "haken" },
    ],
  },
  {
    titel: "Termine",
    hinweis: "Das CRM erinnert auf der Übersicht 30 Tage vorher.",
    felder: [
      { name: "tuevBis", label: "TÜV / HU fällig", typ: "datum" },
      { name: "uvvBis", label: "UVV-Prüfung fällig", typ: "datum" },
      { name: "serviceFaellig", label: "Service fällig am", typ: "datum" },
      { name: "serviceKm", label: "Service fällig bei km", typ: "ganzzahl" },
      { name: "kmStand", label: "Aktueller km-Stand", typ: "ganzzahl" },
      { name: "reifen", label: "Reifen", hinweis: "z. B. Winter 235/65 R16C, eingelagert bei …" },
    ],
  },
  {
    titel: "Kauf / Leasing",
    felder: [
      { name: "besitzart", label: "Art", typ: "auswahl", pflicht: true, optionen: Object.entries(BESITZ_TEXT) },
      { name: "rateMonat", label: "Rate pro Monat (€)", typ: "euro" },
      { name: "vertragEnde", label: "Vertrag endet", typ: "datum" },
      { name: "geber", label: "Leasinggeber / Bank" },
      { name: "notizen", label: "Notizen", typ: "lang", geheim: true },
    ],
  },
  {
    titel: "GPS-Tracker & Tankkarte",
    hinweis: "Für Fahrtenerfassung und Tankkarten-Prüfung (siehe Fahrzeuge → Fahrten & Tanken). Nur der Chef sieht diese Daten.",
    felder: [
      { name: "gpsGeraet", label: "GPS-Tracker Geräte-ID", hinweis: "IMEI bzw. Kennung aus dem Tracker-Portal" },
      { name: "tankkarte", label: "UTA-Kartennummer", hinweis: "ganz oder die letzten 4–6 Ziffern" },
      { name: "kraftstoff", label: "Kraftstoff", typ: "auswahl", optionen: [["DIESEL", "Diesel"], ["BENZIN", "Benzin"], ["ELEKTRO", "Elektro"], ["HYBRID", "Hybrid (Benzin)"]] },
      { name: "tankLiter", label: "Tankinhalt (Liter)", typ: "ganzzahl" },
    ],
  },
];

export const VERSICHERUNG_ARTEN = ["Betriebshaftpflicht", "KFZ-Versicherung", "Inhalts-/Geschäftsversicherung", "Elektronik/Werkzeug", "Rechtsschutz", "Cyber", "Berufsunfähigkeit", "Krankenversicherung", "Sonstige"];

export const VERSICHERUNG_GRUPPEN: StammGruppe[] = [
  {
    titel: "Vertrag",
    felder: [
      { name: "bezeichnung", label: "Bezeichnung", pflicht: true, hinweis: "z. B. Betriebshaftpflicht OZ" },
      { name: "art", label: "Art", typ: "auswahl", optionen: VERSICHERUNG_ARTEN.map((a) => [a, a]) },
      { name: "gesellschaft", label: "Versicherer" },
      { name: "policeNr", label: "Versicherungsschein-Nr.", geheim: true },
      { name: "deckung", label: "Deckung / Selbstbeteiligung", breit: true },
      { name: "aktiv", label: "Vertrag läuft", typ: "haken" },
    ],
  },
  {
    titel: "Beitrag & Laufzeit",
    felder: [
      { name: "beitrag", label: "Beitrag (€)", typ: "euro" },
      { name: "zahlweise", label: "Zahlweise", typ: "auswahl", pflicht: true, optionen: [["monatlich", "monatlich"], ["vierteljährlich", "vierteljährlich"], ["halbjährlich", "halbjährlich"], ["jährlich", "jährlich"]] },
      { name: "beginn", label: "Beginn", typ: "datum" },
      { name: "ablauf", label: "Hauptfälligkeit / Ablauf", typ: "datum", hinweis: "Davon wird die Kündigungsfrist berechnet." },
      { name: "kuendigungsfristMonate", label: "Kündigungsfrist (Monate)", typ: "ganzzahl" },
    ],
  },
  {
    titel: "Ansprechpartner",
    felder: [
      { name: "ansprechpartner", label: "Name / Makler" },
      { name: "telefon", label: "Telefon", geheim: true },
      { name: "email", label: "E-Mail", geheim: true },
      { name: "notizen", label: "Notizen", typ: "lang", geheim: true },
    ],
  },
];

const FAKTOR: Record<string, number> = { monatlich: 12, vierteljährlich: 4, halbjährlich: 2, jährlich: 1 };
export const jahresbeitrag = (beitrag: number | null, zahlweise: string) => (beitrag ?? 0) * (FAKTOR[zahlweise] ?? 1);

const TAG = 86400_000;
const tagesbeginn = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
export const tageBis = (d: Date, heute = new Date()) => Math.round((tagesbeginn(d).getTime() - tagesbeginn(heute).getTime()) / TAG);

function plusMonate(d: Date, m: number) {
  const r = new Date(d);
  r.setUTCMonth(r.getUTCMonth() + m);
  return r;
}

/** Nächste Hauptfälligkeit (jährlich verlängernd) und der letzte Tag zum Kündigen. */
export function kuendigung(ablauf: Date | null, fristMonate: number, heute = new Date()) {
  if (!ablauf) return null;
  let f = new Date(ablauf);
  // Verträge verlängern sich jährlich: nächste Fälligkeit suchen, deren Kündigungstermin noch nicht vorbei ist
  while (plusMonate(f, -fristMonate) < tagesbeginn(heute)) f = plusMonate(f, 12);
  return { faelligkeit: f, kuendigenBis: plusMonate(f, -fristMonate) };
}

/** Nächster Geburtstag ab heute und das Alter an diesem Tag. */
export function naechsterGeburtstag(geb: Date, heute = new Date()) {
  const h = tagesbeginn(heute);
  let n = new Date(Date.UTC(h.getUTCFullYear(), geb.getUTCMonth(), geb.getUTCDate()));
  if (n < h) n = new Date(Date.UTC(h.getUTCFullYear() + 1, geb.getUTCMonth(), geb.getUTCDate()));
  return { am: n, alter: n.getUTCFullYear() - geb.getUTCFullYear(), inTagen: tageBis(n, heute) };
}

/** Arbeitstage Mo–Fr zwischen zwei Daten (inklusive). Feiertage zieht man bei Bedarf von Hand ab. */
export function arbeitstage(von: Date, bis: Date) {
  let n = 0;
  for (let d = tagesbeginn(von); d <= tagesbeginn(bis); d = new Date(d.getTime() + TAG)) {
    const wt = d.getUTCDay();
    if (wt !== 0 && wt !== 6) n++;
  }
  return n;
}

/** Montag der Woche (UTC, 00:00). */
export function wochenstart(d: Date) {
  const t = tagesbeginn(d);
  const wt = (t.getUTCDay() + 6) % 7;
  return new Date(t.getTime() - wt * TAG);
}

export function kalenderwoche(d: Date) {
  const t = tagesbeginn(d);
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const jahr = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - jahr.getTime()) / TAG + 1) / 7);
}

export const ABWESENHEIT_TEXT: Record<string, string> = { URLAUB: "Urlaub", KRANK: "Krank", SCHULUNG: "Schulung", BERUFSSCHULE: "Berufsschule", SONSTIGES: "Abwesend" };
export const ABWESENHEIT_STIL: Record<string, string> = {
  URLAUB: "bg-emerald-50 text-emerald-800 border-emerald-200",
  KRANK: "bg-red-50 text-red-800 border-red-200",
  SCHULUNG: "bg-violet-50 text-violet-800 border-violet-200",
  BERUFSSCHULE: "bg-violet-50 text-violet-800 border-violet-200",
  SONSTIGES: "bg-slate-50 text-slate-700 border-slate-200",
};
export const EREIGNIS_TEXT: Record<string, string> = { VERTRAG: "Vertrag", LOHN: "Lohnerhöhung", SCHULUNG: "Schulung", GESPRAECH: "Mitarbeitergespräch", ABMAHNUNG: "Abmahnung", SONSTIGES: "Sonstiges" };
export const EINSATZ_TEXT: Record<string, string> = { WARTUNG: "Wartung", DICHTHEIT: "Dichtheitsprüfung", REPARATUR: "Reparatur / Störung", MONTAGE: "Montage", NOTDIENST: "Notdienst", BESICHTIGUNG: "Besichtigung / Aufmaß", SONSTIGES: "Sonstiges" };

export type Frist = { was: string; am: Date; tage: number; status: "ueberfaellig" | "bald" | "ok" };
const fristStatus = (tage: number, vorlauf = 30): Frist["status"] => (tage < 0 ? "ueberfaellig" : tage <= vorlauf ? "bald" : "ok");

export function fahrzeugFristen(f: { tuevBis: Date | null; uvvBis: Date | null; serviceFaellig: Date | null; vertragEnde: Date | null; besitzart: string }, heute = new Date()): Frist[] {
  const r: Frist[] = [];
  const add = (was: string, am: Date | null, vorlauf = 30) => { if (am) { const t = tageBis(am, heute); r.push({ was, am, tage: t, status: fristStatus(t, vorlauf) }); } };
  add("TÜV / HU", f.tuevBis);
  add("UVV-Prüfung", f.uvvBis);
  add("Service", f.serviceFaellig);
  if (f.besitzart !== "KAUF") add(`${BESITZ_TEXT[f.besitzart]} endet`, f.vertragEnde, 90);
  return r.sort((a, b) => a.tage - b.tage);
}

export function versicherungFrist(v: { ablauf: Date | null; kuendigungsfristMonate: number }, heute = new Date()): (Frist & { faelligkeit: Date }) | null {
  const k = kuendigung(v.ablauf, v.kuendigungsfristMonate, heute);
  if (!k) return null;
  const t = tageBis(k.kuendigenBis, heute);
  return { was: "Kündigen bis", am: k.kuendigenBis, tage: t, status: fristStatus(t, 60), faelligkeit: k.faelligkeit };
}

/** Kalendertag in deutscher Zeit als yyyy-mm-dd. */
export const berlinTag = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(d);
export const berlinZeit = (d: Date) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(d);

/** Netto-Arbeitsstunden eines Zeiteintrags (laufende Einträge bis jetzt). */
/** Netto-Stunden eines Zeiteintrags. Läuft gerade eine Pause (pauseSeit), steht die Uhr. */
export const stundenVon = (z: { beginn: Date; ende: Date | null; pauseMin: number; pauseSeit?: Date | null }, jetzt = new Date()) =>
  Math.max(0, ((z.ende ?? z.pauseSeit ?? jetzt).getTime() - z.beginn.getTime()) / 3600_000 - z.pauseMin / 60);
export const stundenText = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, "0")} h`;
