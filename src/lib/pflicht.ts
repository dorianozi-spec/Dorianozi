// Pflichtprotokolle eines Auftrags (F-Gase-VO): welche liegen vor, welche fehlen noch?
import { db } from "./db";
import type { ProtokollTyp } from "./protokolle";

export async function pflichtStand(projektId: string) {
  const p = await db.projekt.findUnique({ where: { id: projektId }, select: { pflichtProtokolle: true } });
  if (!p) return [];
  const vorhanden = await db.protokolleintrag.findMany({ where: { projektId }, select: { id: true, typ: true, nummer: true, datum: true, monteurName: true, ergebnis: true }, orderBy: { datum: "desc" } });
  return p.pflichtProtokolle.map((typ) => ({ typ: typ as ProtokollTyp, protokoll: vorhanden.find((v) => v.typ === typ) ?? null }));
}

export async function offenePflichtprotokolle(projektId: string) {
  return (await pflichtStand(projektId)).filter((x) => !x.protokoll).map((x) => x.typ);
}
