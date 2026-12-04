import { db } from "./db";
import { decrypt, decryptFields, VERSCHLUESSELT } from "./crypto";
import type { Daten, ProtokollTyp } from "./protokolle";

export async function ladeProtokoll(id: string) {
  const p = await db.protokolleintrag.findUnique({ where: { id }, include: { standort: { include: { kunde: true } }, anlage: true } });
  if (!p) return null;
  return entschluesseln(p);
}

type Roh = NonNullable<Awaited<ReturnType<typeof db.protokolleintrag.findUnique<{ where: { id: string }; include: { standort: { include: { kunde: true } }; anlage: true } }>>>>;

export function entschluesseln(p: Roh) {
  return {
    ...p,
    typ: p.typ as ProtokollTyp,
    werte: JSON.parse(decrypt(p.daten) ?? "{}") as Daten,
    sigKunde: decrypt(p.unterschriftKunde),
    sigMonteur: decrypt(p.unterschriftMonteur),
    kunde: decryptFields(p.standort.kunde, VERSCHLUESSELT.kunde),
  };
}

export type GeladenesProtokoll = ReturnType<typeof entschluesseln>;
