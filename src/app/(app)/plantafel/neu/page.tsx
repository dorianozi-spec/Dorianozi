import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { Kopf, Zurueck } from "@/components/ui";
import { EinsatzFormular } from "../einsatz-formular";

export default async function NeuerEinsatz({ searchParams }: { searchParams: Promise<{ tag?: string; ma?: string; anlage?: string; standort?: string; art?: string; projekt?: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const s = await searchParams;
  return (
    <>
      <Zurueck href={`/plantafel${s.tag ? `?woche=${s.tag}` : ""}`} text="Plantafel" />
      <Kopf titel="Einsatz einplanen" />
      <EinsatzFormular vorgabe={{ tag: s.tag, mitarbeiter: s.ma ? [s.ma] : [], anlageId: s.anlage, standortId: s.standort, art: s.art, projektId: s.projekt }} />
    </>
  );
}
