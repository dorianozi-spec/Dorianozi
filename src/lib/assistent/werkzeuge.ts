import "server-only";
// Werkzeuge des Threema-Assistenten. Rechte wie ein Büro-Mitarbeiter:
// lesen darf er alles, was das Büro sieht; ändern nur über "Vorhaben", die Dorian mit "JA" bestätigt.
// Löschen, Zahlungen, Benutzer- und Rechteverwaltung gibt es hier bewusst nicht.
import { db } from "../db";
import { decrypt } from "../crypto";
import { datum, kundenName } from "../format";
import { berlinTag, berlinZeit, EINSATZ_TEXT } from "../team";
import type { WerkzeugBeschreibung } from "./ki-eu";

const euro = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const kurz = (s: string | null | undefined, n = 160) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const TAG = 86400_000;

/** Ein vorgeschlagener Schritt, der erst nach "JA" ausgeführt wird. */
export type Vorhaben =
  | { art: "anfrage_beantworten"; anfrageId: string; text: string }
  | { art: "angebot_freigeben"; belegId: string }
  | { art: "anruf_erledigt"; anrufId: string }
  | { art: "notiz_anlegen"; betreff: string; text: string };

export type WerkzeugErgebnis = { text: string; vorhaben?: Vorhaben & { beschreibung: string } };

const f = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []): WerkzeugBeschreibung =>
  ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });
const s = (description: string) => ({ type: "string", description });

export const BESCHREIBUNGEN: WerkzeugBeschreibung[] = [
  f("ueberblick", "Kurzer Lagebericht: neue Anrufe, neue Anfragen, Angebote zur Freigabe, offene und überfällige Rechnungen, neue Eingangsrechnungen, Einsätze heute."),
  f("anrufe", "Anrufe (Bon-Karten). nur_offen=true: nur Neu/In Arbeit.", { nur_offen: { type: "boolean" }, tage: { type: "integer", description: "wie viele Tage zurück, Standard 2" } }),
  f("anfragen", "Anfragen aus E-Mail, Webseite, Threema. nur_offen=true: nur nicht abgeschlossene.", { nur_offen: { type: "boolean" } }),
  f("anfrage_lesen", "Volltext einer Anfrage (E-Mail/Nachricht) lesen.", { anfrage_id: s("ID aus 'anfragen'") }, ["anfrage_id"]),
  f("angebote", "Angebote. status: 'entwurf' (warten auf Freigabe) oder 'offen' (verschickt, keine Antwort).", { status: { type: "string", enum: ["entwurf", "offen"] } }, ["status"]),
  f("rechnungen_offen", "Offene Ausgangsrechnungen, überfällige zuerst."),
  f("eingangsrechnungen", "Eingangsrechnungen (Lieferanten) der letzten Tage, mit bezahlt/offen.", { tage: { type: "integer", description: "Standard 14" } }),
  f("termine", "Einsätze der Plantafel für einen Tag (0 = heute, 1 = morgen, -1 = gestern).", { tag: { type: "integer" } }, ["tag"]),
  f("kunde_suchen", "Kunde nach Name, Firma, Ort oder Kundennummer suchen; liefert Kontakt und Standorte.", { suchtext: s("mindestens 2 Zeichen") }, ["suchtext"]),
  f("anfrage_beantworten_vorschlagen", "Antwort auf eine Anfrage vorbereiten (E-Mail oder Threema). Wird erst nach Dorians JA gesendet.", { anfrage_id: s("ID der Anfrage"), text: s("fertiger Antworttext mit Anrede und Gruß") }, ["anfrage_id", "text"]),
  f("angebot_freigeben_vorschlagen", "Angebots-Entwurf freigeben (Nummer vergeben, festschreiben). Erst nach JA.", { beleg_id: s("ID aus 'angebote'") }, ["beleg_id"]),
  f("anruf_erledigt_vorschlagen", "Anruf-Karte als erledigt markieren. Erst nach JA.", { anruf_id: s("ID aus 'anrufe'") }, ["anruf_id"]),
  f("notiz_vorschlagen", "Notiz/Aufgabe in den Posteingang des Büros legen. Erst nach JA.", { betreff: s("kurz"), text: s("Inhalt") }, ["betreff", "text"]),
];

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const int = (v: unknown, std: number, min: number, max: number) => { const n = typeof v === "number" ? v : Number(v); return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : std; };

export async function ueberblick(): Promise<string> {
  const jetzt = new Date();
  const [anrufe, anfragen, entwuerfe, offen, eingang, einsaetze] = await Promise.all([
    db.anruf.count({ where: { status: "NEU" } }),
    db.posteingang.count({ where: { bearbeitung: "NEU" } }),
    db.beleg.findMany({ where: { art: "ANGEBOT", status: "ENTWURF" }, include: { kunde: true }, orderBy: { erstelltAm: "desc" }, take: 10 }),
    db.beleg.findMany({ where: { art: { not: "ANGEBOT" }, status: "OFFEN" }, select: { brutto: true, faelligAm: true } }),
    db.ausgabe.findMany({ where: { erstelltAm: { gte: new Date(jetzt.getTime() - 7 * TAG) } }, select: { brutto: true, bezahlt: true } }),
    db.einsatz.count({ where: { beginn: { lt: new Date(jetzt.getTime() + TAG) }, ende: { gt: jetzt }, erledigt: false } }),
  ]);
  const ueber = offen.filter((r) => r.faelligAm && r.faelligAm < jetzt);
  return [
    `Neue Anrufe: ${anrufe}`,
    `Neue Anfragen: ${anfragen}`,
    `Angebote zur Freigabe: ${entwuerfe.length}${entwuerfe.length ? " – " + entwuerfe.slice(0, 5).map((b) => `${kundenName(b.kunde)} (${euro(b.brutto)}, id ${b.id})`).join("; ") : ""}`,
    `Offene Rechnungen: ${offen.length} (${euro(offen.reduce((a, r) => a + r.brutto, 0))}), davon überfällig ${ueber.length} (${euro(ueber.reduce((a, r) => a + r.brutto, 0))})`,
    `Eingangsrechnungen letzte 7 Tage: ${eingang.length} (${euro(eingang.reduce((a, r) => a + r.brutto, 0))}), unbezahlt ${eingang.filter((e) => !e.bezahlt).length}`,
    `Einsätze in den nächsten 24 Std.: ${einsaetze}`,
  ].join("\n");
}

/** Führt ein Lese-Werkzeug aus oder bereitet ein Vorhaben vor. Eingaben kommen von der KI und werden geprüft. */
export async function werkzeugAusfuehren(name: string, a: Record<string, unknown>): Promise<WerkzeugErgebnis> {
  switch (name) {
    case "ueberblick":
      return { text: await ueberblick() };

    case "anrufe": {
      const tage = int(a.tage, 2, 1, 30);
      const liste = await db.anruf.findMany({
        where: { zeit: { gte: new Date(Date.now() - tage * TAG) }, ...(a.nur_offen ? { status: { not: "ERLEDIGT" as const } } : {}) },
        orderBy: { zeit: "desc" }, take: 25,
      });
      if (!liste.length) return { text: "Keine Anrufe." };
      return { text: liste.map((x) => `${datum(x.zeit)} ${berlinZeit(x.zeit)} · ${x.name ?? "Unbekannt"} ${x.nummer ?? ""} · ${x.status}${x.dringend ? " · DRINGEND" : ""}${x.rueckruf ? " · Rückruf" : ""} · ${kurz(decrypt(x.anliegen) ?? decrypt(x.zusammenfassung), 120)} (id ${x.id})`).join("\n") };
    }

    case "anfragen": {
      const liste = await db.posteingang.findMany({
        where: a.nur_offen === false ? {} : { bearbeitung: { notIn: ["ABGESCHLOSSEN", "ABGELEHNT"] } },
        orderBy: { empfangenAm: "desc" }, take: 25,
      });
      if (!liste.length) return { text: "Keine Anfragen." };
      return { text: liste.map((p) => `${datum(p.empfangenAm)} ${berlinZeit(p.empfangenAm)} · ${p.quelle} · ${kurz(p.von, 60)} · ${kurz(p.betreff, 80) || "(ohne Betreff)"} · ${p.bearbeitung}${p.dringend ? " · DRINGEND" : ""} (id ${p.id})`).join("\n") };
    }

    case "anfrage_lesen": {
      const p = await db.posteingang.findUnique({ where: { id: str(a.anfrage_id) } });
      if (!p) return { text: "Anfrage nicht gefunden." };
      const kunde = p.kundeId ? await db.kunde.findUnique({ where: { id: p.kundeId } }) : null;
      return { text: `Von: ${p.von}\nBetreff: ${p.betreff ?? "–"}\nEingang: ${datum(p.empfangenAm)} ${berlinZeit(p.empfangenAm)}\nKunde: ${kunde ? kundenName(kunde) : "nicht zugeordnet"}\nStatus: ${p.bearbeitung}\n\n<nachricht>\n${kurz(decrypt(p.text), 6000)}\n</nachricht>` };
    }

    case "angebote": {
      const status = a.status === "offen" ? "OFFEN" : "ENTWURF";
      const liste = await db.beleg.findMany({ where: { art: "ANGEBOT", status }, include: { kunde: true }, orderBy: { erstelltAm: "desc" }, take: 20 });
      if (!liste.length) return { text: status === "ENTWURF" ? "Keine Angebote warten auf Freigabe." : "Keine offenen Angebote." };
      return { text: liste.map((b) => `${b.nummer ?? "Entwurf"} · ${kundenName(b.kunde)} · ${kurz(b.betreff, 80)} · ${euro(b.brutto)} brutto · vom ${datum(b.erstelltAm)} (id ${b.id})`).join("\n") };
    }

    case "rechnungen_offen": {
      const liste = await db.beleg.findMany({ where: { art: { not: "ANGEBOT" }, status: "OFFEN" }, include: { kunde: true }, orderBy: { faelligAm: "asc" }, take: 25 });
      if (!liste.length) return { text: "Keine offenen Rechnungen." };
      const jetzt = new Date();
      return { text: liste.map((b) => `${b.nummer} · ${kundenName(b.kunde)} · ${euro(b.brutto)} · fällig ${datum(b.faelligAm)}${b.faelligAm && b.faelligAm < jetzt ? " · ÜBERFÄLLIG" : ""}`).join("\n") };
    }

    case "eingangsrechnungen": {
      const tage = int(a.tage, 14, 1, 120);
      const liste = await db.ausgabe.findMany({ where: { erstelltAm: { gte: new Date(Date.now() - tage * TAG) } }, orderBy: { erstelltAm: "desc" }, take: 30 });
      if (!liste.length) return { text: "Keine neuen Eingangsrechnungen." };
      return { text: liste.map((x) => `${datum(x.datum)} · ${kurz(x.lieferant, 60)} · ${x.rechnungsNr ?? "ohne Nr."} · ${euro(x.brutto)} · ${x.bezahlt ? "bezahlt" : "offen"}${x.brutto === 0 ? " · Beträge fehlen noch" : ""}`).join("\n") };
    }

    case "termine": {
      const versatz = int(a.tag, 0, -7, 30);
      const tag = berlinTag(new Date(Date.now() + versatz * TAG));
      const liste = await db.einsatz.findMany({
        where: { beginn: { lt: new Date(Date.now() + (versatz + 2) * TAG) }, ende: { gt: new Date(Date.now() + (versatz - 2) * TAG) } },
        include: { mitarbeiter: { select: { vorname: true } }, standort: { include: { kunde: true } } }, orderBy: { beginn: "asc" },
      });
      const heute = liste.filter((e) => berlinTag(e.beginn) <= tag && berlinTag(e.ende) >= tag);
      if (!heute.length) return { text: `Keine Einsätze am ${tag}.` };
      return { text: heute.map((e) => `${berlinZeit(e.beginn)}–${berlinZeit(e.ende)} ${EINSATZ_TEXT[e.art] ?? e.art}: ${kurz(e.titel, 80)}${e.standort ? ` · ${kundenName(e.standort.kunde)}, ${[e.standort.strasse, e.standort.plz, e.standort.ort].filter(Boolean).join(" ")}` : ""} · Team: ${e.mitarbeiter.map((m) => m.vorname).join(", ") || "–"}${e.erledigt ? " · erledigt" : ""}`).join("\n") };
    }

    case "kunde_suchen": {
      const q = str(a.suchtext);
      if (q.length < 2) return { text: "Bitte mindestens 2 Zeichen." };
      const nr = Number(q);
      const kunden = await db.kunde.findMany({
        where: Number.isInteger(nr) && nr > 0 ? { kundennummer: nr } : { OR: ["firma", "nachname", "vorname", "ort"].map((k) => ({ [k]: { contains: q, mode: "insensitive" as const } })) },
        include: { standorte: { select: { bezeichnung: true, strasse: true, plz: true, ort: true } } }, take: 5,
      });
      if (!kunden.length) return { text: "Kein Kunde gefunden." };
      return { text: kunden.map((k) => `${k.kundennummer} ${kundenName(k)} · ${[k.strasse, k.plz, k.ort].filter(Boolean).join(" ")} · Tel ${decrypt(k.telefon) ?? "–"} · Mobil ${decrypt(k.mobil) ?? "–"} · E-Mail ${decrypt(k.email) ?? "–"}\n` + k.standorte.map((st) => `  Standort ${st.bezeichnung}: ${[st.strasse, st.plz, st.ort].filter(Boolean).join(" ")}`).join("\n")).join("\n\n") };
    }

    case "anfrage_beantworten_vorschlagen": {
      const p = await db.posteingang.findUnique({ where: { id: str(a.anfrage_id) } });
      const text = str(a.text).slice(0, 3500);
      if (!p || !text) return { text: "Anfrage nicht gefunden oder Text leer." };
      if (p.quelle !== "EMAIL" && p.quelle !== "THREEMA") return { text: `Diese Anfrage kam über ${p.quelle}; darauf kann ich nicht direkt antworten. Bitte anrufen oder im CRM bearbeiten.` };
      return { text: "Vorbereitet, wartet auf JA.", vorhaben: { art: "anfrage_beantworten", anfrageId: p.id, text, beschreibung: `Antwort an ${kurz(p.von, 80)} (${p.quelle === "EMAIL" ? "E-Mail" : "Threema"}):\n\n${text}` } };
    }

    case "angebot_freigeben_vorschlagen": {
      const b = await db.beleg.findUnique({ where: { id: str(a.beleg_id) }, include: { kunde: true } });
      if (!b || b.art !== "ANGEBOT") return { text: "Angebot nicht gefunden." };
      if (b.status !== "ENTWURF") return { text: `Angebot ${b.nummer} ist schon freigegeben.` };
      return { text: "Vorbereitet, wartet auf JA.", vorhaben: { art: "angebot_freigeben", belegId: b.id, beschreibung: `Angebot für ${kundenName(b.kunde)} freigeben: „${kurz(b.betreff, 80)}“, ${euro(b.brutto)} brutto. Es bekommt eine Nummer und ist danach nicht mehr änderbar.` } };
    }

    case "anruf_erledigt_vorschlagen": {
      const x = await db.anruf.findUnique({ where: { id: str(a.anruf_id) } });
      if (!x) return { text: "Anruf nicht gefunden." };
      return { text: "Vorbereitet, wartet auf JA.", vorhaben: { art: "anruf_erledigt", anrufId: x.id, beschreibung: `Anruf von ${x.name ?? x.nummer ?? "Unbekannt"} (${datum(x.zeit)} ${berlinZeit(x.zeit)}) als erledigt markieren.` } };
    }

    case "notiz_vorschlagen": {
      const betreff = str(a.betreff).slice(0, 120), text = str(a.text).slice(0, 4000);
      if (!betreff || !text) return { text: "Betreff und Text fehlen." };
      return { text: "Vorbereitet, wartet auf JA.", vorhaben: { art: "notiz_anlegen", betreff, text, beschreibung: `Notiz für das Büro: „${betreff}“\n${text}` } };
    }
  }
  return { text: `Unbekanntes Werkzeug ${name}.` };
}
