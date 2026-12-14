// Reine Regeln des Threema-Assistenten (ohne Datenbank, testbar).

// Erlaubte KI-Server: IONOS AI Model Hub (Berlin) und der eigene Server. Alles andere – insbesondere US-Dienste – wird abgelehnt.
export const KI_STANDARD_URL = "https://openai.inference.de-txl.ionos.com/v1";
const STANDARD_ERLAUBT = ["inference.de-txl.ionos.com", "localhost", "127.0.0.1"];

/** Ist die Adresse erlaubt? Nur Hosts aus der Liste (plus KI_ERLAUBTE_HOSTS) und deren Unteradressen; außer lokal nur https. */
export function kiAdresseErlaubt(url: string, zusatz = process.env.KI_ERLAUBTE_HOSTS ?? ""): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  const lokal = u.hostname === "localhost" || u.hostname === "127.0.0.1" || /^10\.8\.0\.\d+$/.test(u.hostname);
  if (u.protocol !== "https:" && !(lokal && u.protocol === "http:")) return false;
  const liste = [...STANDARD_ERLAUBT, ...zusatz.split(/[,; ]+/).map((s) => s.trim().toLowerCase()).filter(Boolean)];
  return lokal || liste.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
}


export const VERLAUF_MS = 30 * 60_000; // Gesprächsverlauf vergessen nach 30 Minuten Ruhe
export const VORHABEN_MS = 15 * 60_000; // Vorschlag verfällt nach 15 Minuten
export const BESTAETIGEN_HINWEIS = "Antworte *JA* zum Ausführen oder *NEIN* zum Abbrechen.";

/** "JA"/"NEIN" erkennen – nur wenn die ganze Nachricht eine Bestätigung ist, nicht "ja, aber …". */
export function antwortArt(text: string): "ja" | "nein" | "frage" {
  const t = text.trim().toLowerCase().replace(/[.!👍✅]+$/u, "").trim();
  if (/^(ja|jap|jo|ja bitte|ja mach|ja mach das|ja senden)$/.test(t)) return "ja";
  if (/^(nein|nee|ne|stopp|stop|abbrechen)$/.test(t)) return "nein";
  return "frage";
}

/** Langen Text in Threema-taugliche Stücke teilen (an Absätzen bzw. Zeilen). */
export function stuecke(text: string, max: number): string[] {
  const teile: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    let schnitt = rest.lastIndexOf("\n", max);
    if (schnitt < max / 2) schnitt = rest.lastIndexOf(" ", max);
    if (schnitt < max / 2) schnitt = max;
    teile.push(rest.slice(0, schnitt).trim());
    rest = rest.slice(schnitt).trim();
  }
  if (rest) teile.push(rest);
  return teile;
}
