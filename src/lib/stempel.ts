// Stand der Stempeluhr für den angemeldeten Benutzer (heute, Berliner Zeit).
import "server-only";
import { db } from "./db";
import { berlinTagesbeginn, tagesStand } from "./zeit";

export async function stempelStand(benutzerId: string, jetzt = new Date()) {
  const m = await db.mitarbeiter.findUnique({ where: { benutzerId }, select: { id: true, wochenstunden: true } });
  if (!m) return null;
  const heute = await db.zeiteintrag.findMany({
    where: { mitarbeiterId: m.id, OR: [{ beginn: { gte: berlinTagesbeginn(jetzt) } }, { ende: null }] },
    orderBy: { beginn: "asc" },
  });
  const laeuft = heute.find((z) => !z.ende) ?? null;
  const einsatz = laeuft?.einsatzId ? await db.einsatz.findUnique({ where: { id: laeuft.einsatzId }, select: { id: true, titel: true } }) : null;
  return { mitarbeiterId: m.id, laeuft, einsatz, heute, stand: tagesStand(heute, jetzt) };
}

export type StempelStand = NonNullable<Awaited<ReturnType<typeof stempelStand>>>;
