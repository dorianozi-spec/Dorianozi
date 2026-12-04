import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { kundenName } from "@/lib/format";
import { standortAnlegen } from "@/lib/aktionen/standorte";
import { StandortFormular } from "@/components/standort-formular";
import { Kopf, Zurueck } from "@/components/ui";

export default async function NeuerStandort({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { id } = await params;
  const k = await db.kunde.findUnique({ where: { id } });
  if (!k) notFound();
  return (
    <div className="max-w-3xl">
      <Zurueck href={`/kunden/${id}`} text={kundenName(k)} />
      <Kopf titel="Neuer Standort" unter={kundenName(k)} />
      <StandortFormular action={standortAnlegen.bind(null, id)} vorschlag={{ strasse: k.strasse, plz: k.plz, ort: k.ort }} knopf="Standort anlegen" />
    </div>
  );
}
