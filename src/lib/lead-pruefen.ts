// Prüft eine Anfrage (Webseite oder /anfrage) und bringt die Felder in eine feste Form.
// Bewusst ohne Datenbank, damit es sich testen lässt (tests/lead.test.ts).
// Pflicht (Wunsch Dorian, 12.12.2026): vollständiger Name (Vor- und Nachname), PLZ und Ort,
// Telefon oder E-Mail (eins genügt). Straße optional. Bei Gewerbekunden zusätzlich die Firma.
// Alle Eingaben sind "untrusted": feste Feldliste, Längen, Zeichenprüfung, Unicode bereinigt.
// Ausgabe im CRM nur als Text (React kodiert automatisch), nie als HTML.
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
  const sauber = unicodeSauber(v).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max);
  return sauber || undefined;
};
// Mehrzeiliger Text (Nachricht): Zeilenumbrüche bleiben, andere Steuerzeichen werden entfernt.
export const mehrzeilig = (v: unknown, max = 5000) => {
  if (typeof v !== "string") return undefined;
  const sauber = unicodeSauber(v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, "").trim().slice(0, max);
  return sauber || undefined;
};

// Unicode bereinigen: kaputte Zeichen (einzelne Surrogate) ersetzen, einheitliche Schreibweise (NFC),
// unsichtbare Steuerzeichen entfernen (Textrichtungs-Umschalter, Nullbreite-Zeichen), mit denen man
// Namen oder Links im CRM optisch verfälschen könnte.
export const unicodeSauber = (v: string) =>
  v.toWellFormed().normalize("NFC").replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, "");

// Felder, die das Formular schicken darf (inkl. üblicher englischer Namen). Alles andere wird
// ignoriert; wer sehr viele fremde Felder schickt, wird abgewiesen (Schutz vor "Mass Assignment").
export const ERLAUBTE_FELDER = new Set([
  "vorname", "firstname", "first_name", "nachname", "lastname", "last_name", "name", "firma", "company", "unternehmen",
  "email", "e-mail", "mail", "telefon", "phone", "tel", "nachricht", "message", "text", "anfrage", "ortplz", "strasse", "street",
  "adresse", "plz", "zip", "ort", "city", "kundenart", "kundentyp", "zeitraum", "anliegen", "betreff", "subject", "rueckrufZeit",
  "erreichbar", "_seite", "page", "_t", "_weiter", "website", "homepage", "datenschutz", "idempotenz",
]);
export const MAX_FREMDE_FELDER = 5;

// Zeichen, die in Namen/Orten nichts zu suchen haben (HTML, Skript, Formeln, Pfade)
const VERBOTEN_NAME = /[<>{}\[\]\\/"=;:@|^`$%*#~_+!?&]/;
const VERBOTEN_FIRMA = /[<>{}\[\]\\"=;|^`$~]/;
const TELEFON_ZEICHEN = /^[0-9+()\/.\- ]{6,40}$/;

export type GepruefteAnfrage = { lead: Lead; nachricht?: string; anzeige: string };

export function leadPruefen(roh: Record<string, unknown>): GepruefteAnfrage | { fehler: string } {
  if (!roh || typeof roh !== "object" || Array.isArray(roh)) return { fehler: "Ungültige Daten." };
  const fremde = Object.keys(roh).filter((k) => !ERLAUBTE_FELDER.has(k));
  if (fremde.length > MAX_FREMDE_FELDER) return { fehler: "Ungültige Daten." };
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
  if (VERBOTEN_NAME.test(vorname) || VERBOTEN_NAME.test(nachname)) return { fehler: "Der Name enthält ungültige Zeichen." };
  if (firma && VERBOTEN_FIRMA.test(firma)) return { fehler: "Der Firmenname enthält ungültige Zeichen." };
  if (!email && !telefon) return { fehler: "Bitte E-Mail oder Telefonnummer angeben, damit wir Sie erreichen." };
  if (email && (email.length > 160 || !/^[^\s@<>"'(),;:\\]+@[^\s@<>"'(),;:\\]+\.[^\s@<>"'(),;:\\]{2,}$/.test(email))) return { fehler: "Die E-Mail-Adresse sieht nicht richtig aus." };
  if (telefon && (!TELEFON_ZEICHEN.test(telefon) || telefon.replace(/\D/g, "").length < 6)) return { fehler: "Die Telefonnummer sieht nicht richtig aus." };
  if (!plz || !ort) return { fehler: "Bitte Postleitzahl und Ort angeben." };
  if (!/^\d{5}$/.test(plz)) return { fehler: "Bitte eine gültige Postleitzahl angeben (5 Ziffern)." };
  if (VERBOTEN_NAME.test(ort.replace(/[/()]/g, ""))) return { fehler: "Der Ort enthält ungültige Zeichen." };
  if (strasse && VERBOTEN_FIRMA.test(strasse)) return { fehler: "Die Straße enthält ungültige Zeichen." };
  if (roh.datenschutz !== undefined && roh.datenschutz !== "" && !roh.datenschutz) return { fehler: "Bitte der Datenschutzerklärung zustimmen." };

  // Anliegen nur aus der festen Liste (sonst leer lassen, die Anfrage kommt trotzdem an)
  const anliegenRoh = feld(roh.anliegen ?? roh.betreff ?? roh.subject, 120);
  const anliegen = anliegenRoh && ANLIEGEN.includes(anliegenRoh) ? anliegenRoh : undefined;
  if (anliegenRoh && !anliegen) nachricht = [nachricht, `Anliegen: ${anliegenRoh}`].filter(Boolean).join("\n\n");
  // Seite, von der die Anfrage kam: nur ein Pfad wie /klimaanlage-dortmund (keine fremden Adressen)
  const seiteRoh = feld(roh._seite ?? roh.page, 300);
  const seite = seiteRoh && /^\/[a-z0-9\-/]*$/i.test(seiteRoh) ? seiteRoh : undefined;

  const lead: Lead = {
    art: firma || kundenart === "Gewerbe" ? "GEWERBE" : "PRIVAT", firma, vorname, nachname, email, telefon, strasse, plz, ort,
    anliegen, rueckrufZeit: feld(roh.rueckrufZeit ?? roh.erreichbar, 120), seite,
  };
  const person = `${vorname} ${nachname}`;
  const anzeige = firma ? `${firma} (${person})` : person;
  return { lead, nachricht, anzeige };
}
