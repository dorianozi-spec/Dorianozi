import "server-only";
// Laufende Meldungen an den Chef über Threema (neue Anrufe, Anfragen, Eingangsrechnungen, Morgenüberblick).
// Ende-zu-Ende verschlüsselt; nur wenn THREEMA_CHEF_ID gesetzt und Threema im Datenschutz freigegeben ist.
// Fehler werden nur protokolliert: eine Meldung darf nie den eigentlichen Vorgang (Anruf, Mail …) stören.
import { dienstFreigegeben } from "../datenschutz/dienste";
import { fehlerText } from "../log";
import { MAX_TEXT, THREEMA_ID } from "../threema-krypto";
import { stuecke } from "./regeln";

export const chefId = () => {
  const id = process.env.THREEMA_CHEF_ID?.trim().toUpperCase() ?? "";
  return THREEMA_ID.test(id) ? id : null;
};

/** Text an den Chef senden (lange Texte in mehreren Nachrichten). Wirft nie. */
export async function anChef(text: string): Promise<boolean> {
  const an = chefId();
  if (!an || !text.trim()) return false;
  try {
    const { threemaAktiv, threemaSenden } = await import("../threema");
    if (!threemaAktiv() || !(await dienstFreigegeben("threema"))) return false;
    for (const teil of stuecke(text, MAX_TEXT)) await threemaSenden(an, teil);
    return true;
  } catch (e) {
    console.error("Threema-Meldung:", fehlerText(e));
    return false;
  }
}

const kurz = (s: string | null | undefined, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export const melden = {
  anruf: (a: { name?: string | null; nummer?: string | null; anliegen?: string | null; verpasst?: boolean; dringend?: boolean }) =>
    anChef(`${a.dringend ? "‼️ " : ""}📞 ${a.verpasst ? "Verpasster Anruf" : "Neuer Anruf"}: ${kurz(a.name, 60) || kurz(a.nummer, 30) || "Unbekannt"}${a.name && a.nummer ? ` (${kurz(a.nummer, 30)})` : ""}${a.anliegen ? `\n${kurz(a.anliegen, 300)}` : ""}`),
  anfrage: (p: { quelle: string; von: string; betreff?: string | null; text: string; dringend?: boolean }) =>
    anChef(`${p.dringend ? "‼️ " : ""}📥 Neue Anfrage (${p.quelle === "EMAIL" ? "E-Mail" : p.quelle === "WEBSEITE" ? "Webseite" : p.quelle === "THREEMA" ? "Threema" : p.quelle}) von ${kurz(p.von, 80)}${p.betreff ? `\n*${kurz(p.betreff, 120)}*` : ""}\n${kurz(p.text, 300)}`),
  eingangsrechnung: (e: { lieferant: string; herkunft: string }) =>
    anChef(`🧾 Neue Eingangsrechnung von ${kurz(e.lieferant, 80)} (${e.herkunft}). Beträge bitte im CRM prüfen.`),
};
