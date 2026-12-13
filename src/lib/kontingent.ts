import "server-only";
// Grenzen für hochgeladene Dateien je Benutzer (ASVS 5.2.4): Ein einzelnes Konto – oder jemand, der es
// übernommen hat – soll den Speicher nicht volllaufen lassen können. Gezählt wird über 24 Stunden.
// Werte über .env änderbar (UPLOAD_DATEIEN_JE_TAG, UPLOAD_MB_JE_TAG).
import { db } from "./db";
import { fehlversuchBremse } from "./bremse";

const zahl = (wert: string | undefined, standard: number) => {
  const n = Number(wert);
  return Number.isFinite(n) && n > 0 ? n : standard;
};
export const DATEIEN_JE_TAG = zahl(process.env.UPLOAD_DATEIEN_JE_TAG, 300);
export const BYTES_JE_TAG = zahl(process.env.UPLOAD_MB_JE_TAG, 3072) * 1024 * 1024;
const TAG = 24 * 3600_000;

/** Auftragsakte: Fehlertext, wenn dieser Benutzer in 24 h zu viele Dateien oder Bytes hochgeladen hat; sonst null. */
export async function uploadKontingent(benutzerId: string, neueBytes: number): Promise<string | null> {
  const r = await db.projektEintrag.aggregate({
    where: { benutzerId, pfad: { not: null }, erstelltAm: { gte: new Date(Date.now() - TAG) } },
    _count: { _all: true },
    _sum: { groesse: true },
  });
  if (r._count._all >= DATEIEN_JE_TAG) return `Tagesgrenze erreicht: höchstens ${DATEIEN_JE_TAG} Dateien in 24 Stunden. Bitte morgen weitermachen oder den Chef fragen.`;
  if ((r._sum.groesse ?? 0) + neueBytes > BYTES_JE_TAG) return `Tagesgrenze erreicht: höchstens ${Math.round(BYTES_JE_TAG / 1024 / 1024 / 1024)} GB in 24 Stunden.`;
  return null;
}

// Belege zum Auslesen (KI): kein eigener Benutzer am Datensatz, daher Zählung im Arbeitsspeicher.
const belege = fehlversuchBremse(zahl(process.env.UPLOAD_BELEGE_JE_TAG, 200), TAG);
/** true = Grenze erreicht (Upload ablehnen). Zählt den Upload mit, wenn er erlaubt ist. */
export function belegKontingentErreicht(benutzerId: string): boolean {
  if (belege.gesperrt(benutzerId)) return true;
  belege.fehlversuch(benutzerId);
  return false;
}
