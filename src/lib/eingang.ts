import "server-only";
// Posteingang: E-Mails (Outlook), WhatsApp-Nachrichten und Telefon-Notizen landen hier.
// Die KI fasst zusammen, erkennt den Kunden, markiert Dringendes und schlägt eine Antwort vor.
import type { Quelle } from "@prisma/client";
import { db } from "./db";
import { encrypt, decrypt } from "./crypto";
import { fehlerText } from "./log";
import { kiAktiv, nachrichtEinordnen, rechnungLesen, type Einordnung } from "./ki";
import { alsGelesen, anhaenge, ungeleseneMails, outlookAktiv } from "./graph";
import { dateiSpeichern, ERLAUBT, MAX_GROESSE } from "./dateien";
import { bildZuGross } from "./bild-bereinigen";
import { dateiTyp } from "./datei-pruefen";
import { AUSGABE_KATEGORIEN, rund } from "./kalkulation";

export const KATEGORIE_TEXT: Record<string, string> = {
  ANFRAGE: "Anfrage", AUFTRAG: "Auftrag", RECHNUNG: "Rechnung", TERMIN: "Termin", STOERUNG: "Störung", WERBUNG: "Werbung", SONSTIGES: "Sonstiges",
};
export const KATEGORIE_STIL: Record<string, string> = {
  STOERUNG: "bg-red-100 text-red-800", ANFRAGE: "bg-oz-50 text-oz-700", AUFTRAG: "bg-emerald-100 text-emerald-800",
  RECHNUNG: "bg-amber-100 text-amber-800", TERMIN: "bg-violet-100 text-violet-800", WERBUNG: "bg-slate-100 text-slate-500", SONSTIGES: "bg-slate-100 text-slate-600",
};
export const QUELLE_ICON: Record<Quelle, string> = { EMAIL: "✉", WHATSAPP: "💬", TELEFON: "📞", MANUELL: "✎", WEBSEITE: "🌐" };

/** Kontaktdaten aus dem Anfrageformular der Webseite. */
export type Lead = { art: "PRIVAT" | "GEWERBE"; firma?: string; vorname?: string; nachname?: string; email?: string; telefon?: string; strasse?: string; plz?: string; ort?: string; anliegen?: string; rueckrufZeit?: string; seite?: string };
export const leadLesen = (v: string | null): Lead | null => { try { return v ? (JSON.parse(decrypt(v) ?? "null") as Lead) : null; } catch { return null; } };

/** Kunde über E-Mail-Adresse oder Telefonnummer finden (Felder sind verschlüsselt → im Speicher vergleichen). */
export async function kundeFinden(kontakt: string): Promise<string | null> {
  const k = kontakt.trim().toLowerCase();
  const nur = (s: string | null) => (s ?? "").replace(/[^\d]/g, "").replace(/^(49|0049)/, "0");
  const tel = nur(k);
  const istMail = k.includes("@");
  if (!istMail && tel.length < 6) return null;
  const [kunden, ap] = await Promise.all([
    db.kunde.findMany({ select: { id: true, email: true, telefon: true, mobil: true } }),
    db.ansprechpartner.findMany({ select: { kundeId: true, email: true, telefon: true } }),
  ]);
  for (const x of kunden) {
    if (istMail && decrypt(x.email)?.toLowerCase() === k) return x.id;
    if (!istMail && [x.telefon, x.mobil].some((t) => nur(decrypt(t)).endsWith(tel.slice(-8)) && nur(decrypt(t)).length >= 6)) return x.id;
  }
  for (const a of ap) {
    if (istMail && decrypt(a.email)?.toLowerCase() === k) return a.kundeId;
    if (!istMail && nur(decrypt(a.telefon)).length >= 6 && nur(decrypt(a.telefon)).endsWith(tel.slice(-8))) return a.kundeId;
  }
  return null;
}

async function einordnen(von: string, betreff: string | null, text: string): Promise<Einordnung | null> {
  if (!kiAktiv()) return null;
  try {
    return await nachrichtEinordnen(von, betreff, text);
  } catch (e) {
    // Nur die Fehlermeldung protokollieren, keine Inhalte (keine personenbezogenen Daten im Log)
    console.error("KI-Einordnung fehlgeschlagen:", fehlerText(e));
    return null;
  }
}

/** Neue Nachricht ablegen (aus allen Kanälen). */
export async function nachrichtAblegen(n: { quelle: Quelle; externeId?: string; von: string; kontakt?: string; betreff?: string | null; text: string; empfangenAm?: Date; anhaenge?: { name: string; pfad: string; typ: string }[]; lead?: Lead; ki?: boolean; dringend?: boolean }) {
  if (n.externeId && (await db.posteingang.findUnique({ where: { externeId: n.externeId } }))) return null;
  const e = n.ki === false ? null : await einordnen(n.von, n.betreff ?? null, n.text);
  const kundeId = n.kontakt ? await kundeFinden(n.kontakt) : null;
  try {
    return await db.posteingang.create({
      data: {
        quelle: n.quelle, externeId: n.externeId, von: n.von, betreff: n.betreff ?? null, text: encrypt(n.text.slice(0, 50000)),
        kategorie: e?.kategorie ?? (n.lead ? "ANFRAGE" : null), zusammenfassung: encrypt(e?.zusammenfassung), vorschlag: encrypt(e?.antwortVorschlag), dringend: (e?.dringend ?? false) || !!n.dringend,
        kundeId, anhaenge: n.anhaenge?.length ? n.anhaenge : undefined, lead: n.lead ? encrypt(JSON.stringify(n.lead)) : null, empfangenAm: n.empfangenAm ?? new Date(),
      },
    });
  } catch (err) {
    // Gleiche externeId gleichzeitig zweimal (Doppelklick): die Datenbank lässt nur eine zu
    if (n.externeId && (err as { code?: string }).code === "P2002") return null;
    throw err;
  }
}

/** Ungelesene Mails aus dem Firmenpostfach holen. Rechnungen im Anhang werden automatisch als Ausgabe erfasst. */
export async function mailsAbrufen(): Promise<{ neu: number; ausgaben: number }> {
  if (!outlookAktiv()) throw new Error("Outlook ist noch nicht eingerichtet.");
  let neu = 0, ausgaben = 0;
  for (const m of await ungeleseneMails()) {
    const absender = m.from?.emailAddress;
    const von = absender ? (absender.name && absender.name !== absender.address ? `${absender.name} <${absender.address}>` : absender.address) : "Unbekannt";
    const gespeichert: { name: string; pfad: string; typ: string }[] = [];
    if (m.hasAttachments) {
      for (const a of await anhaenge(m.id)) {
        if (!a.contentBytes || a.size > MAX_GROESSE) continue;
        const bytes = Buffer.from(a.contentBytes, "base64");
        const echt = dateiTyp(bytes); // am Inhalt erkennen, nicht an der Angabe im Anhang
        if (!echt || !ERLAUBT[echt.typ]) continue;
        if (bildZuGross(bytes)) { console.warn("Posteingang: Bildanhang mit zu vielen Pixeln übersprungen."); continue; }
        const pfad = await dateiSpeichern(bytes, `eingang/${new Date().toISOString().slice(0, 7)}`, `${a.name.replace(/\.[a-z0-9]{1,5}$/i, "")}.${echt.endung}`);
        gespeichert.push({ name: a.name, pfad, typ: echt.typ });
      }
    }
    const p = await nachrichtAblegen({ quelle: "EMAIL", externeId: `mail:${m.id}`, von, kontakt: absender?.address, betreff: m.subject, text: m.body.content, empfangenAm: new Date(m.receivedDateTime), anhaenge: gespeichert });
    if (p) {
      neu++;
      if (p.kategorie === "RECHNUNG" && gespeichert[0]) ausgaben += (await anhangAlsAusgabe(p.id, 0)) ? 1 : 0;
    }
    await alsGelesen(m.id);
  }
  return { neu, ausgaben };
}

/** Anhang einer Nachricht als Eingangsrechnung übernehmen (mit KI ausgelesen, sonst leer zum Ausfüllen). */
export async function anhangAlsAusgabe(eingangId: string, index: number): Promise<string | null> {
  const p = await db.posteingang.findUnique({ where: { id: eingangId } });
  const a = (p?.anhaenge as { name: string; pfad: string; typ: string }[] | null)?.[index];
  if (!p || !a) return null;
  const vorhanden = await db.ausgabe.findFirst({ where: { datei: a.pfad } });
  if (vorhanden) return vorhanden.id;
  const { dateiLesen } = await import("./dateien");
  const inhalt = await dateiLesen(a.pfad);
  if (!inhalt) return null;
  let daten = { datum: p.empfangenAm, lieferant: p.von.replace(/<.*>/, "").trim() || p.von, rechnungsNr: null as string | null, kategorie: "Sonstiges", netto: 0, mwstSatz: 19, brutto: 0, notiz: `Aus E-Mail: ${p.betreff ?? ""}` };
  if (kiAktiv()) {
    try {
      const r = await rechnungLesen(inhalt, a.typ, AUSGABE_KATEGORIEN);
      const mwst = r.mwstSatz ?? 19;
      const netto = r.netto ?? (r.brutto !== null ? rund(r.brutto / (1 + mwst / 100)) : 0);
      daten = {
        datum: r.datum && /^\d{4}-\d{2}-\d{2}$/.test(r.datum) ? new Date(`${r.datum}T12:00:00Z`) : p.empfangenAm,
        lieferant: r.lieferant || daten.lieferant, rechnungsNr: r.rechnungsNr, kategorie: AUSGABE_KATEGORIEN.includes(r.kategorie) ? r.kategorie : "Sonstiges",
        netto, mwstSatz: mwst, brutto: r.brutto ?? rund(netto * (1 + mwst / 100)), notiz: `Aus E-Mail · KI: ${r.beschreibung}`,
      };
    } catch (e) {
      console.error("Rechnung lesen fehlgeschlagen:", fehlerText(e));
    }
  }
  const aus = await db.ausgabe.create({ data: { ...daten, datei: a.pfad } });
  return aus.id;
}

/** Neuen Kunden (und Standort, falls Adresse bekannt) aus Kontaktdaten anlegen.
 *  nurEinsatzort: Adresse aus einer Webseiten-Anfrage ist der Einsatzort. Sie wird als Standort
 *  "Einsatzort laut Anfrage" gespeichert, aber nicht automatisch als Rechnungsadresse des Kunden. */
export async function kundeAusKontakt(k: Partial<Lead> & { notiz?: string }, nurEinsatzort = false) {
  const adresse = nurEinsatzort ? { strasse: null, plz: null, ort: null } : { strasse: k.strasse ?? null, plz: k.plz ?? null, ort: k.ort ?? null };
  const notiz = nurEinsatzort && (k.strasse || k.ort) ? [k.notiz, "Rechnungsadresse noch nicht bestätigt (Adresse aus der Anfrage = Einsatzort)."].filter(Boolean).join("\n") : k.notiz;
  const kunde = await db.kunde.create({
    data: {
      typ: k.art === "GEWERBE" || k.firma ? "GEWERBE" : "PRIVAT", firma: k.firma ?? null, vorname: k.vorname ?? null, nachname: k.nachname ?? (k.firma ? null : "Unbekannt"),
      ...adresse,
      email: encrypt(k.email), telefon: encrypt(k.telefon && !/^(\+?49|0)1[5-7]/.test(k.telefon.replace(/[\s/-]/g, "")) ? k.telefon : null),
      mobil: encrypt(k.telefon && /^(\+?49|0)1[5-7]/.test(k.telefon.replace(/[\s/-]/g, "")) ? k.telefon : null), notizen: encrypt(notiz),
    },
  });
  if (k.strasse || k.ort) await db.standort.create({ data: { kundeId: kunde.id, bezeichnung: nurEinsatzort ? "Einsatzort laut Anfrage" : "Hauptadresse", strasse: k.strasse ?? null, plz: k.plz ?? null, ort: k.ort ?? null } });
  return kunde;
}
