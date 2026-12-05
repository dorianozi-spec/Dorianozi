import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { FAHRZEUG_GRUPPEN } from "@/lib/team";
import { stammWerte } from "@/lib/stamm";
import { fahrzeugSpeichern } from "@/lib/aktionen/team";
import { StammFormular } from "@/components/stamm-formular";
import { Kopf, Zurueck } from "@/components/ui";
import { FahrerAuswahl } from "../../fahrer-auswahl";

export default async function FahrzeugBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { id } = await params;
  const f = await db.fahrzeug.findUnique({ where: { id } });
  if (!f) notFound();
  return (
    <>
      <Zurueck href={`/fahrzeuge/${id}`} text={f.kennzeichen} />
      <Kopf titel="Fahrzeug bearbeiten" />
      <StammFormular gruppen={FAHRZEUG_GRUPPEN} werte={stammWerte(FAHRZEUG_GRUPPEN, f)} action={fahrzeugSpeichern.bind(null, id)} knopf="Speichern">
        <FahrerAuswahl wert={f.mitarbeiterId} />
      </StammFormular>
    </>
  );
}
