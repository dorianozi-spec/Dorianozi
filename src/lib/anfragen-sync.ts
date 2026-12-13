import "server-only";
// Anfrage und Auftrag bleiben im Gleichschritt: Ändert sich der Auftrag, folgt der Status der Anfrage(n),
// aus denen er entstanden ist. Jeder automatische Wechsel steht im Änderungsprotokoll.
import type { AnfrageStatus, ProjektStatus } from "@prisma/client";
import { db } from "./db";
import { protokoll } from "./protokoll";
import { altStatus, STATUS_TEXT } from "./anfragen";

const ZIEL: Partial<Record<ProjektStatus, AnfrageStatus>> = {
  ANGEBOT: "ANGEBOT", AUFTRAG: "AUFTRAG", IN_ARBEIT: "AUFTRAG", ERLEDIGT: "ABGESCHLOSSEN", ABGERECHNET: "ABGESCHLOSSEN", VERLOREN: "ABGELEHNT",
};
// Rangfolge: ein automatischer Wechsel geht nur vorwärts (z. B. nie von "Auftrag erteilt" zurück auf "Angebot erstellt")
const RANG: Record<AnfrageStatus, number> = { NEU: 0, IN_BEARBEITUNG: 1, RUECKFRAGE: 1, ANGEBOT: 2, AUFTRAG: 3, ABGESCHLOSSEN: 4, ABGELEHNT: 4 };

export async function anfragenNachAuftrag(projektId: string, status: ProjektStatus, benutzerId: string | null) {
  const nach = ZIEL[status];
  if (!nach) return;
  const liste = await db.posteingang.findMany({ where: { projektId }, select: { id: true, bearbeitung: true } });
  for (const a of liste) {
    if (a.bearbeitung === nach || RANG[nach] <= RANG[a.bearbeitung]) continue;
    await db.posteingang.update({ where: { id: a.id }, data: { bearbeitung: nach, status: altStatus(nach) } });
    await db.posteingang.updateMany({ where: { id: a.id, beantwortetAm: null }, data: { beantwortetAm: new Date() } });
    await protokoll(benutzerId, "Status geändert (automatisch über Auftrag)", "Anfrage", a.id, `${STATUS_TEXT[a.bearbeitung]} → ${STATUS_TEXT[nach]}`);
  }
}
