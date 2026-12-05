import "server-only";
import { db } from "./db";
import { rund } from "./kalkulation";

/** Bereits gestellte Abschläge (netto), die eine Schlussrechnung abzieht. */
export async function abzugNetto(b: { art: string; vorlageId: string | null; id: string }) {
  if (b.art !== "SCHLUSS" || !b.vorlageId) return 0;
  const ab = await db.beleg.findMany({ where: { art: "ABSCHLAG", vorlageId: b.vorlageId, status: { in: ["OFFEN", "BEZAHLT"] }, NOT: { id: b.id } } });
  return rund(ab.reduce((s, a) => s + a.netto, 0));
}
