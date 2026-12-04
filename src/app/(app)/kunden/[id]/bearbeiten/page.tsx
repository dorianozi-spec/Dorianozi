import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decryptFields, VERSCHLUESSELT } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { kundeSpeichern } from "@/lib/aktionen/kunden";
import { KundenFormular } from "@/components/kunden-formular";
import { Kopf, Zurueck } from "@/components/ui";

export default async function KundeBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { id } = await params;
  const roh = await db.kunde.findUnique({ where: { id } });
  if (!roh) notFound();
  const k = decryptFields(roh, VERSCHLUESSELT.kunde);
  return (
    <div className="max-w-3xl">
      <Zurueck href={`/kunden/${id}`} text={kundenName(k)} />
      <Kopf titel="Kunde bearbeiten" unter={`Kd-Nr. ${k.kundennummer}`} />
      <KundenFormular action={kundeSpeichern.bind(null, id)} k={k} knopf="Speichern" />
    </div>
  );
}
