// Aufbewahrungs-Sperren (Legal Hold): z. B. bei Rechtsstreit, Behördenanfrage oder Datenpanne.
// Solange eine Sperre aktiv ist, löscht weder die Lösch-Automatik noch eine Art.-17-Löschung die betroffenen Daten.
import { db } from "../db";

export const SPERR_OBJEKTE = ["Kunde", "Mitarbeiter", "Bewerbung", "Posteingang", "Anruf", "Telematik", "Protokoll", "Alles"] as const;
export type SperrObjekt = (typeof SPERR_OBJEKTE)[number];

export type Sperrstand = { alles: boolean; kategorien: Set<string>; ids: Map<string, Set<string>> };

export async function aktiveSperren(jetzt = new Date()): Promise<Sperrstand> {
  const liste = await db.sperre.findMany({ where: { aufgehobenAm: null, OR: [{ bis: null }, { bis: { gt: jetzt } }] }, select: { objekt: true, objektId: true } });
  const s: Sperrstand = { alles: false, kategorien: new Set(), ids: new Map() };
  for (const x of liste) {
    if (x.objekt === "Alles") s.alles = true;
    else if (!x.objektId) s.kategorien.add(x.objekt);
    else {
      if (!s.ids.has(x.objekt)) s.ids.set(x.objekt, new Set());
      s.ids.get(x.objekt)!.add(x.objektId);
    }
  }
  return s;
}

/** Ist diese ganze Kategorie gesperrt? */
export const kategorieGesperrt = (s: Sperrstand, objekt: string) => s.alles || s.kategorien.has(objekt);

/** Gesperrte IDs einer Art (für "notIn"-Filter). */
export const gesperrteIds = (s: Sperrstand, objekt: string) => [...(s.ids.get(objekt) ?? [])];

export const istGesperrt = (s: Sperrstand, objekt: string, id: string | null | undefined) =>
  kategorieGesperrt(s, objekt) || (!!id && !!s.ids.get(objekt)?.has(id));
