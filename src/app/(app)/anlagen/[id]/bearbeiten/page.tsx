import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decryptFields, VERSCHLUESSELT } from "@/lib/crypto";
import { anlageSpeichern } from "@/lib/aktionen/anlagen";
import { AnlagenFormular } from "@/components/anlagen-formular";
import { Kopf, Zurueck } from "@/components/ui";

export default async function AnlageBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { id } = await params;
  const roh = await db.anlage.findUnique({ where: { id } });
  if (!roh) notFound();
  const a = decryptFields(roh, VERSCHLUESSELT.anlage);
  return (
    <div className="max-w-3xl">
      <Zurueck href={`/anlagen/${id}`} text={a.bezeichnung} />
      <Kopf titel="Anlage bearbeiten" />
      <AnlagenFormular action={anlageSpeichern.bind(null, id)} a={a} knopf="Speichern" />
    </div>
  );
}
