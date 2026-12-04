import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decryptFields, VERSCHLUESSELT } from "@/lib/crypto";
import { standortSpeichern } from "@/lib/aktionen/standorte";
import { StandortFormular } from "@/components/standort-formular";
import { Kopf, Zurueck } from "@/components/ui";

export default async function StandortBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { id } = await params;
  const roh = await db.standort.findUnique({ where: { id } });
  if (!roh) notFound();
  const s = decryptFields(roh, VERSCHLUESSELT.standort);
  return (
    <div className="max-w-3xl">
      <Zurueck href={`/standorte/${id}`} text={s.bezeichnung} />
      <Kopf titel="Standort bearbeiten" />
      <StandortFormular action={standortSpeichern.bind(null, id)} s={s} knopf="Speichern" />
    </div>
  );
}
