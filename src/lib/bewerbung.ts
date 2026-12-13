import "server-only";
// Bewerbungen von der Firmen-Webseite. Nur der Chef (ADMIN) sieht sie.
// Name, Kontakt, Angaben, Notizen und Lebenslauf sind verschlüsselt gespeichert.
// Nach Absage oder Einstellung wird die Bewerbung nach 6 Monaten automatisch gelöscht.
import type { Bewerbung, BewerbungStatus } from "@prisma/client";
import { db } from "./db";
import { decrypt, encrypt, encryptBytes } from "./crypto";
import { begrenzer } from "./webseite";
import { annahmeAktiv, ANNAHME_AUS_TEXT } from "./dienst";
import { bewerbungPruefen, dateiTyp, dateiname, istSpam, MAX_LEBENSLAUF, type BewerbungDaten } from "./bewerbung-pruefen";
import { bildZuGross, metadatenEntfernen } from "./bild-bereinigen";

export const STATUS_TEXT: Record<BewerbungStatus, string> = { NEU: "Neu", KONTAKTIERT: "Kontaktiert", GESPRAECH: "Gespräch", ZUSAGE: "Zusage", ABSAGE: "Absage" };
export const STATUS_STIL: Record<BewerbungStatus, string> = {
  NEU: "bg-oz-50 text-oz-700",
  KONTAKTIERT: "bg-violet-100 text-violet-800",
  GESPRAECH: "bg-amber-100 text-amber-800",
  ZUSAGE: "bg-emerald-100 text-emerald-800",
  ABSAGE: "bg-slate-100 text-slate-600",
};

const zuViele = begrenzer(5);

export async function bewerbungAnnehmen(roh: Record<string, unknown>, datei: File | null, ip: string): Promise<{ ok: true } | { fehler: string; gesperrt?: true; aus?: true }> {
  if (!(await annahmeAktiv())) return { fehler: ANNAHME_AUS_TEXT, aus: true };
  if (istSpam(roh)) return { ok: true }; // Bots bekommen "ok", es wird aber nichts gespeichert
  if (zuViele(ip)) return { fehler: "Zu viele Versuche. Bitte später erneut versuchen oder anrufen.", gesperrt: true };
  const p = bewerbungPruefen(roh);
  if ("fehler" in p) return p;
  const d = p.daten;

  let inhalt: Buffer | null = null;
  let typ: { typ: string; endung: string } | null = null;
  if (datei && datei.size > 0) {
    if (datei.size > MAX_LEBENSLAUF) return { fehler: "Der Lebenslauf ist zu groß (höchstens 10 MB)." };
    inhalt = Buffer.from(await datei.arrayBuffer());
    typ = dateiTyp(inhalt);
    if (!typ) return { fehler: "Bitte den Lebenslauf als PDF oder Foto (JPG, PNG) hochladen." };
    if (typ.typ.startsWith("image/")) {
      // Pixel-Flut abweisen, GPS-Ort/Gerät aus dem Foto entfernen
      const zuGross = bildZuGross(inhalt);
      if (zuGross) return { fehler: zuGross };
      inhalt = metadatenEntfernen(inhalt).inhalt;
    }
  }

  await db.bewerbung.create({
    data: {
      stelle: d.stelle,
      name: encrypt(`${d.vorname} ${d.nachname}`.trim())!,
      kontakt: encrypt(JSON.stringify({ telefon: d.telefon, email: d.email }))!,
      angaben: encrypt(JSON.stringify({ erfahrung: d.erfahrung, fuehrerschein: d.fuehrerschein, start: d.start, nachricht: d.nachricht, seite: d.seite, vorname: d.vorname, nachname: d.nachname })),
      datei: inhalt ? new Uint8Array(encryptBytes(inhalt)) : null,
      dateiName: inhalt && typ ? dateiname(d.vorname, d.nachname, typ.endung) : null,
      dateiTyp: typ?.typ ?? null,
    },
  });
  return { ok: true };
}

export type BewerbungLesbar = Omit<Bewerbung, "datei" | "name" | "kontakt" | "angaben" | "notiz"> & {
  name: string;
  telefon?: string;
  email?: string;
  angaben: Partial<BewerbungDaten>;
  notiz: string | null;
  hatDatei: boolean;
};

export function bewerbungLesen(b: Omit<Bewerbung, "datei"> & { datei?: unknown }, hatDatei: boolean): BewerbungLesbar {
  const kontakt = (() => { try { return JSON.parse(decrypt(b.kontakt) ?? "{}"); } catch { return {}; } })();
  const angaben = (() => { try { return JSON.parse(decrypt(b.angaben) ?? "{}"); } catch { return {}; } })();
  const { datei: _d, ...rest } = b;
  return { ...rest, name: decrypt(b.name) ?? "?", telefon: kontakt.telefon, email: kontakt.email, angaben, notiz: decrypt(b.notiz), hatDatei };
}

/** Spalten ohne die (große) Datei – für Listen. */
export const OHNE_DATEI = {
  id: true, stelle: true, name: true, kontakt: true, angaben: true, dateiName: true, dateiTyp: true, status: true, notiz: true,
  beantwortetAm: true, loeschenAm: true, mitarbeiterId: true, eingangAm: true, geaendertAm: true,
} as const;

/** Abgelaufene Bewerbungen endgültig löschen (wird beim Öffnen der Bewerbungen und des Dashboards aufgerufen). */
export async function bewerbungenAufraeumen(jetzt = new Date()) {
  const r = await db.bewerbung.deleteMany({ where: { loeschenAm: { lte: jetzt } } });
  return r.count;
}
