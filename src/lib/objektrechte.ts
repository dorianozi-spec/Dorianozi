import "server-only";
import { notFound } from "next/navigation";
import type { Benutzer } from "@prisma/client";
import { db } from "./db";
import { FENSTER_TAGE, imBereich, type Bereich } from "./objektrechte-regeln";

// Rechte pro Datensatz (ASVS 8.2.2, IDOR/BOLA): Die Rolle allein reicht nicht. Monteure sehen Kunden,
// Standorte, Anlagen und Protokolle nur, wenn sie zu einem ihrer Einsätze gehören (± FENSTER_TAGE Tage),
// dazu immer ihre eigenen Protokolle und Einsätze. Chef und Büro sehen alles.
// Verweigert wird mit 404 statt 403: Wer eine fremde Kennung ausprobiert, erfährt nicht, ob es sie gibt.

export { FENSTER_TAGE, imBereich, type Bereich };

type Wer = Pick<Benutzer, "id" | "rolle">;
const TAG = 86_400_000;

/** Was ein Monteur gerade sehen darf. null = keine Einschränkung (Chef, Büro). */
export async function monteurBereich(b: Wer, jetzt = new Date()): Promise<Bereich> {
  if (b.rolle !== "MONTEUR") return null;
  const einsaetze = await db.einsatz.findMany({
    where: {
      mitarbeiter: { some: { benutzerId: b.id } },
      beginn: { gte: new Date(jetzt.getTime() - FENSTER_TAGE * TAG), lte: new Date(jetzt.getTime() + FENSTER_TAGE * TAG) },
    },
    select: { standortId: true, anlage: { select: { standortId: true } } },
  });
  const standortIds = [...new Set(einsaetze.map((e) => e.standortId ?? e.anlage?.standortId).filter((x): x is string => Boolean(x)))];
  const standorte = standortIds.length ? await db.standort.findMany({ where: { id: { in: standortIds } }, select: { kundeId: true } }) : [];
  return { standortIds, kundeIds: [...new Set(standorte.map((s) => s.kundeId))] };
}

// ---------- Filter für Listen ----------
export const kundenFilter = (r: Bereich) => (r ? { id: { in: r.kundeIds } } : {});
export const standortFilter = (r: Bereich) => (r ? { id: { in: r.standortIds } } : {});
export const anlagenFilter = (r: Bereich) => (r ? { standortId: { in: r.standortIds } } : {});
export const protokollFilter = (b: Wer, r: Bereich) => (r ? { OR: [{ monteurId: b.id }, { standortId: { in: r.standortIds } }] } : {});

// ---------- Prüfungen für einzelne Datensätze ----------
export async function darfKunde(b: Wer, kundeId: string) {
  return imBereich(await monteurBereich(b), "kunde", kundeId);
}
export async function darfStandort(b: Wer, standortId: string) {
  return imBereich(await monteurBereich(b), "standort", standortId);
}
export async function darfAnlage(b: Wer, anlageId: string) {
  if (b.rolle !== "MONTEUR") return true;
  const a = await db.anlage.findUnique({ where: { id: anlageId }, select: { standortId: true } });
  return Boolean(a) && imBereich(await monteurBereich(b), "standort", a!.standortId);
}
/** Einsätze: Monteure nur die, für die sie eingeteilt sind (auch ältere, es ist ihre eigene Arbeit). */
export async function darfEinsatz(b: Wer, einsatzId: string) {
  if (b.rolle !== "MONTEUR") return true;
  return (await db.einsatz.count({ where: { id: einsatzId, mitarbeiter: { some: { benutzerId: b.id } } } })) > 0;
}
export async function darfProtokoll(b: Wer, p: { monteurId: string | null; standortId: string; einsatzId: string | null }) {
  if (b.rolle !== "MONTEUR" || p.monteurId === b.id) return true;
  if (p.einsatzId && (await darfEinsatz(b, p.einsatzId))) return true;
  return imBereich(await monteurBereich(b), "standort", p.standortId);
}

/** Für Seiten: fremde Datensätze sehen aus wie nicht vorhandene. */
export function sonst404(erlaubt: boolean) {
  if (!erlaubt) notFound();
}
