import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { Kopf, Zurueck } from "@/components/ui";
import { EinsatzFormular } from "../../einsatz-formular";

export default async function EinsatzBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { id } = await params;
  const e = await db.einsatz.findUnique({ where: { id }, include: { mitarbeiter: { select: { id: true } } } });
  if (!e) notFound();
  return (
    <>
      <Zurueck href={`/plantafel/${id}`} text={e.titel} />
      <Kopf titel="Einsatz bearbeiten" />
      <EinsatzFormular einsatz={e} />
    </>
  );
}
