import "server-only";
// Anrufe als Bon-Karten (wie in der Restaurantküche): Neu → In Arbeit → Erledigt.
import { db } from "./db";
import { encrypt, decrypt } from "./crypto";
import { kiAktiv } from "./ki";
import { nachrichtEinordnen } from "./ki";
import { kundeFinden, type Lead } from "./eingang";
import { fehlerText } from "./log";

export const kontaktLesen = (v: string | null): Partial<Lead> | null => { try { return v ? JSON.parse(decrypt(v) ?? "null") : null; } catch { return null; } };

/** KI fasst den Anruf zusammen: Kurztitel, Kategorie, dringend, Kunde. Läuft nach dem Webhook im Hintergrund. */
export async function anrufEinordnen(id: string) {
  if (!kiAktiv()) return;
  const a = await db.anruf.findUnique({ where: { id } });
  if (!a) return;
  const text = [decrypt(a.zusammenfassung), decrypt(a.notiz), decrypt(a.transkript)].filter(Boolean).join("\n\n");
  if (!text.trim()) return;
  try {
    const e = await nachrichtEinordnen([a.name, a.nummer].filter(Boolean).join(" ") || "Anrufer", "Telefonanruf", text);
    // Kunde über die Rufnummer erkennen (im CRM, nicht durch die KI)
    const kunde = !a.kundeId && a.nummer ? { id: await kundeFinden(a.nummer) } : null;
    await db.anruf.update({
      where: { id },
      data: {
        kategorie: a.kategorie ?? e.kategorie, dringend: a.dringend || e.dringend,
        anliegen: a.anliegen ?? encrypt(e.zusammenfassung.split(/(?<=[.!?])\s/)[0].slice(0, 120)),
        zusammenfassung: a.zusammenfassung ?? encrypt(e.zusammenfassung), kundeId: a.kundeId ?? kunde?.id ?? null,
      },
    });
  } catch (err) {
    console.error("Anruf einordnen:", fehlerText(err));
  }
}
