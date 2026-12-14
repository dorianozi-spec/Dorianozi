import "server-only";
import { db } from "./db";
import { rund, BELEG_KUERZEL } from "./kalkulation";
import { firmendaten } from "./einstellungen";

/** Bereits gestellte Abschläge (netto), die eine Schlussrechnung abzieht. */
export async function abzugNetto(b: { art: string; vorlageId: string | null; id: string }) {
  if (b.art !== "SCHLUSS" || !b.vorlageId) return 0;
  const ab = await db.beleg.findMany({ where: { art: "ABSCHLAG", vorlageId: b.vorlageId, status: { in: ["OFFEN", "BEZAHLT"] }, NOT: { id: b.id } } });
  return rund(ab.reduce((s, a) => s + a.netto, 0));
}

const TAG_MS = 86400_000;

/** Nummer vergeben und festschreiben (danach unveränderbar). Gibt true zurück, wenn es ein Entwurf war. */
export async function festschreiben(id: string): Promise<boolean> {
  const firma = await firmendaten();
  return db.$transaction(async (tx) => {
    const beleg = await tx.beleg.findUniqueOrThrow({ where: { id } });
    if (beleg.status !== "ENTWURF") return false;
    const jahr = new Date().getFullYear();
    const prefix = `${BELEG_KUERZEL[beleg.art]}-${jahr}-`;
    const letzte = await tx.beleg.findFirst({ where: { nummer: { startsWith: prefix } }, orderBy: { nummer: "desc" } });
    const nr = (letzte ? parseInt(letzte.nummer!.slice(prefix.length), 10) : 0) + 1;
    const heute = new Date();
    await tx.beleg.update({
      where: { id },
      data: {
        nummer: `${prefix}${String(nr).padStart(4, "0")}`,
        status: "OFFEN",
        datum: heute,
        faelligAm: beleg.art === "ANGEBOT" ? null : new Date(heute.getTime() + firma.zahlungszielTage * TAG_MS),
      },
    });
    return true;
  });
}
