import "server-only";
// Anrufe als Bon-Karten (wie in der Restaurantküche): Neu → In Arbeit → Erledigt.
import { db } from "./db";
import { encrypt, decrypt } from "./crypto";
import { kiAktiv } from "./ki";
import { nachrichtEinordnen } from "./ki";
import { kundenName } from "./format";
import type { Lead } from "./eingang";

export const kontaktLesen = (v: string | null): Partial<Lead> | null => { try { return v ? JSON.parse(decrypt(v) ?? "null") : null; } catch { return null; } };

/** KI fasst den Anruf zusammen: Kurztitel, Kategorie, dringend, Kunde. Läuft nach dem Webhook im Hintergrund. */
export async function anrufEinordnen(id: string) {
  if (!kiAktiv()) return;
  const a = await db.anruf.findUnique({ where: { id } });
  if (!a) return;
  const text = [decrypt(a.zusammenfassung), decrypt(a.notiz), decrypt(a.transkript)].filter(Boolean).join("\n\n");
  if (!text.trim()) return;
  const kunden = await db.kunde.findMany({ select: { kundennummer: true, typ: true, firma: true, vorname: true, nachname: true, ort: true } });
  try {
    const e = await nachrichtEinordnen([a.name, a.nummer].filter(Boolean).join(" ") || "Anrufer", "Telefonanruf", text, kunden.map((k) => ({ nr: k.kundennummer, name: kundenName(k), ort: k.ort })));
    const kunde = !a.kundeId && e.kundennummer ? await db.kunde.findUnique({ where: { kundennummer: e.kundennummer }, select: { id: true } }) : null;
    await db.anruf.update({
      where: { id },
      data: {
        kategorie: a.kategorie ?? e.kategorie, dringend: a.dringend || e.dringend,
        anliegen: a.anliegen ?? encrypt(e.zusammenfassung.split(/(?<=[.!?])\s/)[0].slice(0, 120)),
        zusammenfassung: a.zusammenfassung ?? encrypt(e.zusammenfassung), kundeId: a.kundeId ?? kunde?.id ?? null,
      },
    });
  } catch (err) {
    console.error("Anruf einordnen:", err);
  }
}
