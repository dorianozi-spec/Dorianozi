// Schutz vor vorzeitigem Löschen: Einsatzadressen, Anlagen und Mitarbeiter dürfen nicht gelöscht werden,
// solange daran Unterlagen mit gesetzlicher Aufbewahrungspflicht hängen (die Datenbank würde sie sonst
// per Kaskade mitlöschen). Gibt das Ende der Pflicht zurück oder null, wenn gelöscht werden darf.
import { db } from "../db";
import { fristEndeJahresende, stichtagJahresende, PFLICHT } from "./fristen";

async function spaetestes(daten: Date[], jahre: number): Promise<Date | null> {
  if (daten.length === 0) return null;
  return fristEndeJahresende(new Date(Math.max(...daten.map((d) => d.getTime()))), jahre);
}

/** F-Gas-Aufzeichnungen (Protokolle, Logbuch) an einer Einsatzadresse bzw. Anlage, die noch aufbewahrt werden müssen. */
export async function fgasPflichtBis(wo: { standortId?: string; anlageId?: string }, jetzt = new Date()): Promise<Date | null> {
  const ab = stichtagJahresende(jetzt, PFLICHT.fgas.jahre);
  const [protokolle, logbuch] = await Promise.all([
    db.protokolleintrag.findMany({ where: { datum: { gte: ab }, ...(wo.anlageId ? { anlageId: wo.anlageId } : { standortId: wo.standortId }) }, select: { datum: true } }),
    db.logbuchEintrag.findMany({ where: { datum: { gte: ab }, ...(wo.anlageId ? { anlageId: wo.anlageId } : { anlage: { standortId: wo.standortId } }) }, select: { datum: true } }),
  ]);
  return spaetestes([...protokolle, ...logbuch].map((x) => x.datum), PFLICHT.fgas.jahre);
}

/** Arbeitszeiten eines Mitarbeiters, die nach § 16 Abs. 2 ArbZG noch aufbewahrt werden müssen (2 Jahre). */
export async function arbeitszeitPflichtBis(mitarbeiterId: string, jetzt = new Date()): Promise<Date | null> {
  const zeiten = await db.zeiteintrag.findMany({ where: { mitarbeiterId, beginn: { gte: stichtagJahresende(jetzt, 2) } }, select: { beginn: true } });
  return spaetestes(zeiten.map((z) => z.beginn), 2);
}
