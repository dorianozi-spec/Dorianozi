import "server-only";
// Anrufe als Bon-Karten (wie in der Restaurantküche): Neu → In Arbeit → Erledigt.
import { db } from "./db";
import { encrypt, decrypt } from "./crypto";
import { kundeFinden, type Lead } from "./eingang";
import { fehlerText } from "./log";

export const kontaktLesen = (v: string | null): Partial<Lead> | null => { try { return v ? JSON.parse(decrypt(v) ?? "null") : null; } catch { return null; } };

/** Anruf nach dem Webhook dem Kunden zuordnen (über die Rufnummer, im CRM). Keine KI. */
export async function anrufEinordnen(id: string) {
  const a = await db.anruf.findUnique({ where: { id } });
  if (!a || a.kundeId || !a.nummer) return;
  try {
    const kundeId = await kundeFinden(a.nummer);
    if (kundeId) await db.anruf.update({ where: { id }, data: { kundeId } });
  } catch (err) {
    console.error("Anruf zuordnen:", fehlerText(err));
  }
}
