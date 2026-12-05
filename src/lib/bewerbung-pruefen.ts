// Prüfung der Bewerbungsdaten von der Webseite (ohne Datenbank – damit testbar).

export const MAX_LEBENSLAUF = 10 * 1024 * 1024;
export const LOESCHFRIST_MONATE = 6; // nach Absage: Frist für mögliche AGG-Ansprüche

export type BewerbungDaten = {
  stelle: string;
  vorname: string;
  nachname: string;
  telefon?: string;
  email?: string;
  erfahrung?: string;
  fuehrerschein?: string;
  start?: string;
  nachricht?: string;
  seite?: string;
};

// Einzeilige Felder: Zeilenumbrüche und Steuerzeichen werden entfernt. So kann niemand über das
// Formular zusätzliche Kopfzeilen einschleusen, falls ein Wert einmal in eine E-Mail gelangt.
const feld = (v: unknown, max = 200) => {
  if (typeof v !== "string") return undefined;
  const sauber = v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max);
  return sauber || undefined;
};
// Mehrzeiliger Text (Nachricht): Zeilenumbrüche bleiben, andere Steuerzeichen werden entfernt.
const mehrzeilig = (v: unknown, max = 5000) => {
  if (typeof v !== "string") return undefined;
  const sauber = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, "").trim().slice(0, max);
  return sauber || undefined;
};

/** Spam-Schutz: Honigtopf-Feld ausgefüllt oder Formular in unter 3 Sekunden abgeschickt → still verwerfen. */
export function istSpam(roh: Record<string, unknown>, jetzt = Date.now()): boolean {
  if (feld(roh.website) || feld(roh.homepage)) return true;
  const start = Number(roh._t);
  return Number.isFinite(start) && start > 0 && jetzt - start < 3000;
}

export function bewerbungPruefen(roh: Record<string, unknown>): { daten: BewerbungDaten } | { fehler: string } {
  let vorname = feld(roh.vorname, 80);
  let nachname = feld(roh.nachname, 80);
  const name = feld(roh.name, 160);
  if (!vorname && !nachname && name) {
    const teile = name.split(/\s+/);
    nachname = teile.pop();
    vorname = teile.join(" ") || undefined;
  }
  const telefon = feld(roh.telefon ?? roh.handy ?? roh.phone, 60);
  const email = feld(roh.email, 160);
  if (!nachname) return { fehler: "Bitte deinen Namen angeben." };
  if (!telefon && !email) return { fehler: "Bitte Handynummer oder E-Mail angeben, damit wir dich erreichen." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { fehler: "Die E-Mail-Adresse sieht nicht richtig aus." };
  if (telefon && telefon.replace(/\D/g, "").length < 6) return { fehler: "Die Telefonnummer sieht nicht richtig aus." };
  if (roh.datenschutz !== undefined && !roh.datenschutz) return { fehler: "Bitte die Datenschutzhinweise bestätigen." };
  return {
    daten: {
      stelle: feld(roh.stelle, 160) ?? "Initiativbewerbung",
      vorname: vorname ?? "",
      nachname,
      telefon,
      email,
      erfahrung: feld(roh.erfahrung, 80),
      fuehrerschein: feld(roh.fuehrerschein, 20),
      start: feld(roh.start, 60),
      nachricht: mehrzeilig(roh.nachricht, 3000),
      seite: feld(roh._seite, 300),
    },
  };
}

/** Dateityp am Inhalt erkennen (nicht am Dateinamen). Erlaubt: PDF, JPG, PNG, WebP. */
export function dateiTyp(b: Uint8Array): { typ: string; endung: string } | null {
  const ist = (sig: number[], ab = 0) => sig.every((x, i) => b[ab + i] === x);
  if (ist([0x25, 0x50, 0x44, 0x46])) return { typ: "application/pdf", endung: "pdf" }; // %PDF
  if (ist([0xff, 0xd8, 0xff])) return { typ: "image/jpeg", endung: "jpg" };
  if (ist([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { typ: "image/png", endung: "png" };
  if (ist([0x52, 0x49, 0x46, 0x46]) && ist([0x57, 0x45, 0x42, 0x50], 8)) return { typ: "image/webp", endung: "webp" };
  return null;
}

export function loeschDatum(ab = new Date()): Date {
  const d = new Date(ab);
  d.setMonth(d.getMonth() + LOESCHFRIST_MONATE);
  return d;
}

/** Sicherer Dateiname für den Download. */
export const dateiname = (vorname: string, nachname: string, endung: string) =>
  `Lebenslauf ${vorname} ${nachname}`.normalize("NFKD").replace(/[^\w\- ]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) + `.${endung}`;
