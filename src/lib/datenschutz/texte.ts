// Texte und kleine Helfer für die Datenschutz-Seiten (ohne Datenbank, testbar).
import type { DsArt, DsStatus, EinwilligungZweck, IdentStatus, MeldeStatus, VorfallRisiko } from "@prisma/client";

export const ART_TEXT: Record<DsArt, { kurz: string; artikel: string; erklaerung: string }> = {
  AUSKUNFT: { kurz: "Auskunft", artikel: "Art. 15", erklaerung: "Die Person möchte wissen, welche Daten wir über sie haben, und eine Kopie." },
  BERICHTIGUNG: { kurz: "Berichtigung", artikel: "Art. 16", erklaerung: "Falsche oder unvollständige Daten korrigieren." },
  LOESCHUNG: { kurz: "Löschung", artikel: "Art. 17", erklaerung: "Daten löschen, soweit keine Aufbewahrungspflicht besteht; den Rest sperren." },
  EINSCHRAENKUNG: { kurz: "Einschränkung", artikel: "Art. 18", erklaerung: "Daten nicht mehr nutzen, nur noch aufbewahren (z. B. während einer Klärung)." },
  UEBERTRAGBARKEIT: { kurz: "Datenübertragbarkeit", artikel: "Art. 20", erklaerung: "Die selbst angegebenen Daten als maschinenlesbare Datei herausgeben." },
  WIDERSPRUCH: { kurz: "Widerspruch", artikel: "Art. 21", erklaerung: "Keine Wartungserinnerungen oder Werbung mehr; Verarbeitung aus berechtigtem Interesse beenden." },
  WIDERRUF: { kurz: "Widerruf einer Einwilligung", artikel: "Art. 7 Abs. 3", erklaerung: "Eine erteilte Einwilligung gilt ab sofort nicht mehr." },
};

export const STATUS_TEXT: Record<DsStatus, string> = { OFFEN: "Offen", IN_BEARBEITUNG: "In Bearbeitung", ERLEDIGT: "Erledigt", ABGELEHNT: "Abgelehnt" };
export const IDENT_TEXT: Record<IdentStatus, string> = { OFFEN: "Noch nicht geprüft", BESTAETIGT: "Bestätigt", ABGELEHNT: "Nicht bestätigt" };

/** Wege der Identitätsprüfung: abgleichen mit dem, was wir schon haben. Keine Ausweiskopien anfordern oder speichern. */
export const IDENT_METHODEN = [
  "Anfrage kam von der im CRM hinterlegten E-Mail-Adresse",
  "Rückruf unter der im CRM hinterlegten Telefonnummer",
  "Persönlich bekannt bzw. persönlich vorgesprochen",
  "Kundennummer und Rechnungs- oder Auftragsnummer richtig genannt",
  "Antwort per Brief an die im CRM hinterlegte Anschrift",
] as const;

export const KANAELE = ["E-Mail", "Brief", "Telefon", "Persönlich", "Threema", "WhatsApp", "Webseite"] as const;

export const RISIKO_TEXT: Record<VorfallRisiko, string> = { UNKLAR: "Noch unklar", KEIN_RISIKO: "Voraussichtlich kein Risiko", RISIKO: "Risiko", HOHES_RISIKO: "Hohes Risiko" };
export const MELDE_TEXT: Record<MeldeStatus, string> = { OFFEN: "Offen", NICHT_ERFORDERLICH: "Nicht erforderlich (begründet)", ERLEDIGT: "Erledigt" };

export const ZWECK_TEXT: Record<EinwilligungZweck, string> = {
  TALENTPOOL: "Bewerbung länger aufbewahren (Talentpool)",
  WARTUNGSERINNERUNG: "Wartungserinnerungen per E-Mail",
  WHATSAPP: "Kontakt per WhatsApp",
  THREEMA: "Kontakt per Threema",
  FOTO_WEBSEITE: "Foto auf der Webseite (Mitarbeiter)",
  SONSTIGES: "Anderer Zweck (genau beschreiben)",
};

export const GRUPPEN = ["Kunden", "Interessenten", "Mitarbeiter", "Bewerber", "Ansprechpartner"] as const;

/** Datenarten für Datenpannen (Kurzform des Dateninventars) */
export const DATENARTEN = [
  { id: "kontakt", text: "Namen und Kontaktdaten" },
  { id: "adresse", text: "Anschriften, Zugangsinfos zu Einsatzorten" },
  { id: "auftrag", text: "Aufträge, Angebote, Rechnungen" },
  { id: "protokoll", text: "Protokolle, Unterschriften" },
  { id: "kommunikation", text: "E-Mails, Nachrichten, Anrufnotizen" },
  { id: "personal", text: "Personalakten (Bank, Steuer, Lohn)" },
  { id: "gesundheit", text: "Krankheitstage (besondere Kategorie, Art. 9)" },
  { id: "ortung", text: "Fahrzeug-Ortung" },
  { id: "zugang", text: "Zugangsdaten, Passwörter, Schlüssel" },
  { id: "bewerbung", text: "Bewerbungen, Lebensläufe" },
] as const;

/** "JJJJ-MM-TTTHH:MM" in deutscher Ortszeit → Zeitpunkt (berücksichtigt Sommer-/Winterzeit). */
export function ausBerlinZeit(s: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(s ?? "");
  if (!m) return null;
  const [j, mo, t, h = "12", mi = "00"] = m.slice(1);
  const schaetzung = Date.UTC(+j, +mo - 1, +t, +h, +mi);
  const teile = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(schaetzung)).map((p) => [p.type, p.value]));
  const alsBerlin = Date.UTC(+teile.year, +teile.month - 1, +teile.day, +teile.hour % 24, +teile.minute);
  const d = new Date(schaetzung - (alsBerlin - schaetzung));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Zeitpunkt → Wert für <input type="datetime-local"> in deutscher Zeit */
export function berlinEingabe(d: Date | null | undefined): string {
  if (!d) return "";
  const teile = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d).map((p) => [p.type, p.value]));
  return `${teile.year}-${teile.month}-${teile.day}T${String(+teile.hour % 24).padStart(2, "0")}:${teile.minute}`;
}

export const zeitText = (d: Date | null | undefined) => d ? d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " Uhr" : "–";
export const tagText = (d: Date | null | undefined) => d ? d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" }) : "–";

/** Meldetext für die Aufsichtsbehörde (Art. 33 Abs. 3 lit. a–d DSGVO) als Entwurf zum Kopieren. */
export function meldeEntwurf(v: { nummer: number; titel: string; bekanntAm: Date; geschehenAm: Date | null; beschreibung: string | null; datenarten: string[]; betroffeneGruppen: string[]; betroffeneAnzahl: number | null; folgen: string | null; massnahmen: string | null; verspaetungGrund: string | null }, verantwortlich: { name: string; kontakt: string }, jetzt = new Date()): string {
  const arten = v.datenarten.map((id) => DATENARTEN.find((d) => d.id === id)?.text ?? id).join(", ") || "noch zu ergänzen";
  const spaet = jetzt.getTime() - v.bekanntAm.getTime() > 72 * 3600_000;
  return [
    `Meldung einer Verletzung des Schutzes personenbezogener Daten nach Art. 33 DSGVO (interne Nr. ${v.nummer})`,
    ``,
    `Verantwortlicher: ${verantwortlich.name}`,
    `Ansprechpartner: ${verantwortlich.kontakt || "noch zu ergänzen"}`,
    ``,
    `a) Art der Verletzung: ${v.titel}${v.beschreibung ? `\n   ${v.beschreibung}` : ""}`,
    `   Zeitpunkt der Verletzung: ${v.geschehenAm ? zeitText(v.geschehenAm) : "unbekannt"}; bekannt geworden: ${zeitText(v.bekanntAm)}`,
    `   Kategorien betroffener Personen: ${v.betroffeneGruppen.join(", ") || "noch zu ergänzen"}; ungefähre Zahl: ${v.betroffeneAnzahl ?? "noch unbekannt"}`,
    `   Kategorien personenbezogener Daten: ${arten}`,
    `b) Kontakt für weitere Informationen: siehe Ansprechpartner`,
    `c) Wahrscheinliche Folgen: ${v.folgen || "noch zu ergänzen"}`,
    `d) Ergriffene oder vorgeschlagene Maßnahmen: ${v.massnahmen || "noch zu ergänzen"}`,
    ...(spaet ? [``, `Begründung der Verzögerung (Art. 33 Abs. 1 Satz 2): ${v.verspaetungGrund || "noch zu ergänzen"}`] : []),
    ``,
    `Hinweis: Informationen, die noch fehlen, werden nachgereicht (Art. 33 Abs. 4 DSGVO).`,
  ].join("\n");
}
