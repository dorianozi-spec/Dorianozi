import "server-only";
// Anfragen von der Webseite ("Leads"): Kontaktformular → Posteingang.
// Zwei Wege: 1) Link/Knopf auf der Webseite zu https://crm.oz-kaelte.de/anfrage (fertiges Formular)
//            2) vorhandenes Formular der Webseite schickt an https://crm.oz-kaelte.de/api/lead
// Schutz gegen Spam: unsichtbares Honigtopf-Feld, Mindest-Ausfüllzeit, Begrenzung je IP.
import { nachrichtAblegen, type Lead } from "./eingang";

export const ANLIEGEN = ["Klimaanlage (Neuanlage)", "Wärmepumpe", "Kälteanlage / Kühlzelle", "Wartung / Dichtheitsprüfung", "Störung / Reparatur", "Sonstiges"];

const versuche = new Map<string, number[]>();
function zuViele(ip: string) {
  const jetzt = Date.now();
  const liste = (versuche.get(ip) ?? []).filter((t) => t > jetzt - 3600_000);
  liste.push(jetzt);
  versuche.set(ip, liste);
  if (versuche.size > 5000) versuche.clear();
  return liste.length > 5; // max. 5 Anfragen pro Stunde und IP
}

const feld = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Nimmt Formulardaten (beliebige gängige Feldnamen) an. Ergebnis: ok, oder Fehlermeldung. Spam wird still verworfen. */
export async function leadAnnehmen(roh: Record<string, unknown>, ip: string): Promise<{ ok: true } | { fehler: string }> {
  // Honigtopf: Feld "website" ist für Menschen unsichtbar – Bots füllen es aus
  if (feld(roh.website) || feld(roh.homepage)) return { ok: true };
  const start = Number(roh._t);
  if (Number.isFinite(start) && start > 0 && Date.now() - start < 3000) return { ok: true };
  if (zuViele(ip)) return { fehler: "Zu viele Anfragen. Bitte später erneut versuchen oder anrufen." };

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
  const nachricht = feld(roh.nachricht ?? roh.message ?? roh.text ?? roh.anfrage, 5000);
  if (!nachname && !firma) return { fehler: "Bitte Ihren Namen angeben." };
  if (!email && !telefon) return { fehler: "Bitte E-Mail oder Telefonnummer angeben, damit wir Sie erreichen." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { fehler: "Die E-Mail-Adresse sieht nicht richtig aus." };
  if (roh.datenschutz !== undefined && !roh.datenschutz) return { fehler: "Bitte der Datenschutzerklärung zustimmen." };

  const lead: Lead = {
    art: firma ? "GEWERBE" : "PRIVAT", firma, vorname, nachname, email, telefon,
    strasse: feld(roh.strasse ?? roh.street ?? roh.adresse, 160), plz: feld(roh.plz ?? roh.zip, 10), ort: feld(roh.ort ?? roh.city, 80),
    anliegen: feld(roh.anliegen ?? roh.betreff ?? roh.subject, 120), rueckrufZeit: feld(roh.rueckrufZeit ?? roh.erreichbar, 120), seite: feld(roh._seite ?? roh.page, 300),
  };
  const anzeige = firma ? `${firma}${nachname ? ` (${[vorname, nachname].filter(Boolean).join(" ")})` : ""}` : [vorname, nachname].filter(Boolean).join(" ");
  const text = [
    nachricht ?? "(keine Nachricht)",
    "",
    "— Kontaktdaten —",
    anzeige,
    [lead.strasse, [lead.plz, lead.ort].filter(Boolean).join(" ")].filter(Boolean).join(", "),
    email && `E-Mail: ${email}`,
    telefon && `Telefon: ${telefon}`,
    lead.rueckrufZeit && `Erreichbar: ${lead.rueckrufZeit}`,
  ].filter(Boolean).join("\n");
  await nachrichtAblegen({ quelle: "WEBSEITE", von: anzeige, kontakt: email ?? telefon, betreff: `Webseiten-Anfrage${lead.anliegen ? `: ${lead.anliegen}` : ""}`, text, lead });
  return { ok: true };
}
