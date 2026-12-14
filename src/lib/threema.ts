import "server-only";
// Threema Work / Threema Gateway (Threema GmbH, Schweiz) im Ende-zu-Ende-Modus.
//  • Optional: Nachrichten von Mitarbeitern mit Threema (IDs in THREEMA_TEAM_IDS) → Notiz im Posteingang.
//    Mitarbeiter brauchen kein Threema; ohne Eintrag ist das ausgeschaltet.
//  • Nachrichten von allen anderen (Kunden) → landen unter Anfragen, optional mit kurzer automatischer Antwort.
//  • Antworten aus dem CRM gehen verschlüsselt an die Threema-ID des Absenders.
// Die Nachrichten sind Ende-zu-Ende verschlüsselt: Threema sieht den Inhalt nicht, nur das CRM kann ihn lesen.
import { freigabePruefen } from "./datenschutz/dienste";
import { externAbruf } from "./abruf";
import { fehlerText } from "./log";
import { nachrichtAblegen } from "./eingang";
import { assistentAntworten } from "./assistent/assistent";
import { anChef, chefId } from "./assistent/melden";
import { entschluesseln, privatSchluessel, textVerschluesseln, THREEMA_ID, type Rueckruf } from "./threema-krypto";

const API = "https://msgapi.threema.ch";

export const threemaAktiv = () =>
  Boolean(process.env.THREEMA_ID && THREEMA_ID.test(process.env.THREEMA_ID) && process.env.THREEMA_SECRET && privatSchluessel(process.env.THREEMA_PRIVATE_KEY));

export const teamIds = () => (process.env.THREEMA_TEAM_IDS ?? "").split(/[,; ]+/).map((s) => s.trim().toUpperCase()).filter((s) => THREEMA_ID.test(s));

/** Threema-ID aus dem Absender-Feld einer Anfrage, z. B. "Max (Threema ABCD1234)". */
export const idAusAbsender = (von: string) => von.match(/\(Threema ([A-Z0-9*]{8})\)/)?.[1] ?? null;

function zugang() {
  return { from: process.env.THREEMA_ID!, secret: process.env.THREEMA_SECRET! };
}

// Öffentliche Schlüssel im Arbeitsspeicher merken (von Threema ausdrücklich empfohlen). Schlüssel ändern sich praktisch nie.
const schluessel = new Map<string, string>();
async function oeffentlich(id: string): Promise<string> {
  const gemerkt = schluessel.get(id);
  if (gemerkt) return gemerkt;
  const { from, secret } = zugang();
  const r = await externAbruf(`${API}/pubkeys/${encodeURIComponent(id)}?from=${encodeURIComponent(from)}&secret=${encodeURIComponent(secret)}`);
  if (!r.ok) throw new Error(`Threema: Schlüssel für ${id} nicht abrufbar (${r.status})`);
  const k = (await r.text()).trim();
  if (!/^[0-9a-f]{64}$/i.test(k)) throw new Error("Threema: ungültiger Schlüssel");
  if (schluessel.size > 2000) schluessel.clear();
  schluessel.set(id, k);
  return k;
}

/** Textnachricht Ende-zu-Ende verschlüsselt senden. Wirft bei Fehlern (z. B. kein Guthaben = 402). */
export async function threemaSenden(an: string, text: string): Promise<void> {
  if (!threemaAktiv()) throw new Error("Threema ist noch nicht eingerichtet.");
  if (!THREEMA_ID.test(an)) throw new Error("Ungültige Threema-ID.");
  await freigabePruefen("threema"); // Datenschutz: nur mit Freigabe
  const { nonce, box } = textVerschluesseln(text, await oeffentlich(an), privatSchluessel(process.env.THREEMA_PRIVATE_KEY)!);
  const { from, secret } = zugang();
  const r = await externAbruf(`${API}/send_e2e`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ from, to: an, nonce, box, secret }).toString(),
  });
  if (!r.ok) {
    const grund = r.status === 402 ? "kein Guthaben mehr (Credits aufladen)" : r.status === 401 ? "Zugangsdaten falsch" : `Fehler ${r.status}`;
    throw new Error(`Threema: Senden fehlgeschlagen – ${grund}`);
  }
}

// Bereits verarbeitete Nachrichten des Chefs (Threema wiederholt Rückrufe, der Assistent soll nicht doppelt handeln)
const erledigt = new Set<string>();

/** Verarbeitet einen (bereits per MAC geprüften) Rückruf von Threema.
 *  Rückgabe: Arbeit, die nach der Antwort an Threema im Hintergrund laufen soll (Assistent), sonst nichts. */
export async function rueckrufVerarbeiten(r: Rueckruf): Promise<(() => Promise<void>) | void> {
  if (r.to !== process.env.THREEMA_ID) return;
  const inhalt = entschluesseln(r.box, r.nonce, await oeffentlich(r.from), privatSchluessel(process.env.THREEMA_PRIVATE_KEY)!);
  if (!inhalt) { console.error("Threema: Nachricht ließ sich nicht entschlüsseln."); return; }
  if (inhalt.typ === "quittung") return; // Zustellbestätigungen brauchen wir nicht
  const text = inhalt.typ === "text" ? inhalt.text : "[Bild, Datei oder anderer Inhalt – bitte in der Threema-App ansehen]";
  // Nachrichten des Chefs gehen an den KI-Assistenten, nicht in die Anfragen
  if (r.from === chefId()) {
    if (erledigt.has(r.messageId)) return;
    if (erledigt.size > 500) erledigt.clear();
    erledigt.add(r.messageId);
    return async () => {
      const antwort = inhalt.typ === "text" ? await assistentAntworten(text) : "Bilder und Dateien kann ich noch nicht lesen. Bitte als Text schreiben.";
      await anChef(antwort);
    };
  }
  const name = (r.nickname ?? "").replace(/[\r\n<>]/g, " ").trim().slice(0, 60);
  const empfangenAm = new Date(Number(r.date) * 1000);
  const externeId = `threema:${r.messageId}`;
  // Ablegen ohne try/catch: schlägt das fehl, antwortet die Route mit 500 und Threema versucht es später erneut.
  const team = teamIds().includes(r.from);
  const p = await nachrichtAblegen({
    quelle: "THREEMA", externeId, empfangenAm, text,
    von: team ? `Team ${name} (Threema ${r.from})`.replace(/\s+/g, " ") : `${name || "Threema"} (Threema ${r.from})`,
    betreff: team ? "Notiz vom Team" : undefined,
    stumm: team,
  });
  // Bestätigung bzw. automatische Antwort: ein Fehler hier darf die Nachricht nicht verlieren
  const antwort = team ? "Notiz ist im Posteingang des Büros." : process.env.THREEMA_AUTOANTWORT;
  if (p && antwort) await threemaSenden(r.from, antwort).catch((e) => console.error("Threema-Antwort:", fehlerText(e)));
}
