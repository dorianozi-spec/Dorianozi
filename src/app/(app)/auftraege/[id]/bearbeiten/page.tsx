import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { Kopf, Zurueck } from "@/components/ui";
import { ProjektFormular } from "../../projekt-formular";

export default async function ProjektBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const p = await db.projekt.findUnique({ where: { id: (await params).id } });
  if (!p) notFound();
  return (<><Zurueck href={`/auftraege/${p.id}`} text={p.titel} /><Kopf titel="Auftrag bearbeiten" /><ProjektFormular projekt={p} /></>);
}
