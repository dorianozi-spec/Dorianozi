// Auftragsmappe eines Einsatzes: welche Protokolle sind vorgegeben, welche schon ausgefüllt?
import "server-only";
import type { ProtokollTyp } from "@prisma/client";
import { db } from "./db";
import { DEFINITIONEN, TYP_REIHENFOLGE } from "./protokolle";

export type MappenPunkt = { typ: ProtokollTyp; erledigt: { id: string; nummer: number; datum: Date; ergebnis: string | null; anlage: string | null }[] };

/** Vorschlag, welche Protokolle zu einem Einsatz gehören. */
export function standardProtokolle(art: string, anlageArt?: string | null, pflicht: ProtokollTyp[] = []): ProtokollTyp[] {
  const s = new Set<ProtokollTyp>(pflicht);
  if (art === "WARTUNG" && anlageArt) { s.add(anlageArt === "KAELTE" ? "WARTUNG_KAELTE" : "WARTUNG_KLIMA"); s.add("DICHTHEIT"); }
  else if (art === "DICHTHEIT") s.add("DICHTHEIT");
  else s.add("ARBEITSBERICHT");
  return TYP_REIHENFOLGE.filter((t) => s.has(t));
}

export async function mappenStand(einsatzId: string, vorgabe: ProtokollTyp[]) {
  const protokolle = await db.protokolleintrag.findMany({
    where: { einsatzId },
    orderBy: { nummer: "asc" },
    select: { id: true, nummer: true, typ: true, datum: true, ergebnis: true, unterschriftKunde: true, anlage: { select: { bezeichnung: true } } },
  });
  const typen = TYP_REIHENFOLGE.filter((t) => vorgabe.includes(t) || protokolle.some((p) => p.typ === t));
  const punkte: (MappenPunkt & { pflicht: boolean })[] = typen.map((typ) => ({
    typ,
    pflicht: vorgabe.includes(typ),
    erledigt: protokolle.filter((p) => p.typ === typ).map((p) => ({ id: p.id, nummer: p.nummer, datum: p.datum, ergebnis: p.ergebnis, anlage: p.anlage?.bezeichnung ?? null })),
  }));
  const offen = punkte.filter((p) => p.pflicht && p.erledigt.length === 0);
  return { punkte, offen, protokolle, alleTexte: punkte.map((p) => DEFINITIONEN[p.typ].kurz) };
}
