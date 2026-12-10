// Prüft eine Anfrage (Webseite oder /anfrage) und bringt die Felder in eine feste Form.
// Bewusst ohne Datenbank, damit es sich testen lässt (tests/lead.test.ts).
// Pflicht (Wunsch Dorian, 06.12.2026): vollständiger Name (Vor- und Nachname), Anschrift
// (Straße, PLZ, Ort), Telefon oder E-Mail. Bei Gewerbekunden zusätzlich der Name der Firma.
import type { Lead } from "./eingang";

// Muss zu WAHL in der Webseite passen (Generator: src/leistungen.ts). Stand 06.12.2026.
export const ANLIEGEN = [
  "Klimaanlage für Zuhause", "Luft-Luft-Wärmepumpe",
  "CO₂-Kälteanlage (R744)", "Kühlzelle", "Klimatisierung Gewerbe", "Sonderanlage", "Fernüberwachung",
  "Wartung / Dichtheitsprüfung", "Störung / Reparatur", "Sonstiges",
];

// Einzeilige Felder: Zeilenumbrüche und Steuerzeichen werden entfernt. So kann niemand über das
// Formular zusätzliche Kopfzeilen einschleusen, falls ein Wert einmal in eine E-Mail gelangt.
export const feld = (v: unknown, max = 200) => {
  if (typeof v !== "string") return undefined;
  const sauber = v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max);
  return sauber || undefined;
};
// Mehrzeiliger Text (Nachricht): Zeilenumbrüche bleiben, andere Steuerzeichen werden entfernt.
export const mehrzeilig = (v: unknown, max = 5000) => {
  if (typeof v !== "string") return undefined;
  const sauber = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, "").trim().slice(0, max);
  return sauber || undefined;
};

export type GepruefteAnfrage = { lead: Lead; nachricht?: string; anzeige: string };

export function leadPruefen(roh: Record<string, unknown>): GepruefteAnfrage | { fehler: string } {
  let vorname = feld(roh.vorname ?? roh.firstname ?? roh.first_name, 80);
  let nachname = feld(roh.nachname ?? roh.lastname ?? roh.last_name, 80);
  const name = feld(roh.name, 160);
  if (!vorname && !nachname && name) {
    const teile = name.split(/\s+/);
    nachname = teile.pop();
    vorname = teile.join(" ") || undefined;
  }
  const firma = feld(roh.firma ?? roh.company ?? roh.unternehmen, 160);
  const email = feld(roh.email ?? roh["e-mail"] ?? roh.mail, 160);
  const telefon = feld(roh.telefon ?? roh.phone ?? roh.tel, 60);
  let nachricht = mehrzeilig(roh.nachricht ?? roh.message ?? roh.text ?? roh.anfrage, 5000);
  // Ältere Formulare schicken "PLZ oder Ort" in einem Feld
  const ortplz = feld(roh.ortplz, 120);
  const strasse = feld(roh.strasse ?? roh.street ?? roh.adresse, 160);
  const plz = feld(roh.plz ?? roh.zip, 10) ?? ortplz?.match(/\b\d{5}\b/)?.[0];
  const ort = feld(roh.ort ?? roh.city, 80) ?? (ortplz?.replace(/\b\d{5}\b/, "").trim() || undefined);
  // Privat- oder Gewerbekunde: erste Frage im Anfrageformular (Webseite und /anfrage)
  const kundenartRoh = feld(roh.kundenart ?? roh.kundentyp, 20)?.toLowerCase();
  const kundenart = kundenartRoh?.startsWith("gewerb") ? "Gewerbe" : kundenartRoh?.startsWith("privat") ? "Privat" : undefined;
  if (kundenart && !nachricht?.includes("Kundenart:")) nachricht = [nachricht, `Kundenart: ${kundenart}`].filter(Boolean).join("\n\n");
  // Zeitraum ("Wann soll es losgehen?"): hilft, heiße Anfragen zuerst zu beantworten
  const zeitraum = feld(roh.zeitraum, 60);
  if (zeitraum && !nachricht?.includes("Zeitraum:")) nachricht = [nachricht, `Zeitraum: ${zeitraum}`].filter(Boolean).join("\n\n");

  if (kundenart === "Gewerbe" && !firma) return { fehler: "Bitte den Namen Ihrer Firma angeben." };
  if (!vorname || !nachname) return { fehler: "Bitte Ihren vollständigen Namen angeben (Vor- und Nachname)." };
  if (!email && !telefon) return { fehler: "Bitte E-Mail oder Telefonnummer angeben, damit wir Sie erreichen." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { fehler: "Die E-Mail-Adresse sieht nicht richtig aus." };
  if (!strasse || !plz || !ort) return { fehler: "Bitte Ihre Anschrift angeben (Straße und Hausnummer, PLZ und Ort)." };
  if (!/^\d{5}$/.test(plz)) return { fehler: "Bitte eine gültige Postleitzahl angeben (5 Ziffern)." };
  if (roh.datenschutz !== undefined && !roh.datenschutz) return { fehler: "Bitte der Datenschutzerklärung zustimmen." };

  const lead: Lead = {
    art: firma || kundenart === "Gewerbe" ? "GEWERBE" : "PRIVAT", firma, vorname, nachname, email, telefon, strasse, plz, ort,
    anliegen: feld(roh.anliegen ?? roh.betreff ?? roh.subject, 120), rueckrufZeit: feld(roh.rueckrufZeit ?? roh.erreichbar, 120), seite: feld(roh._seite ?? roh.page, 300),
  };
  const person = `${vorname} ${nachname}`;
  const anzeige = firma ? `${firma} (${person})` : person;
  return { lead, nachricht, anzeige };
}
