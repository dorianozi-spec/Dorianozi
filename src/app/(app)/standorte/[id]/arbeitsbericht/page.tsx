import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { darfStandort, sonst404 } from "@/lib/objektrechte";
import { kundenName, datumInput } from "@/lib/format";
import { DEFINITIONEN } from "@/lib/protokolle";
import { protokollSpeichern } from "@/lib/aktionen/protokolle";
import { ProtokollFormular } from "@/components/protokoll-formular";
import { Kopf, Zurueck } from "@/components/ui";

export default async function ArbeitsberichtStandort({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ projekt?: string; einsatz?: string }> }) {
  const { projekt, einsatz } = await searchParams;
  const b = await requireBenutzer();
  const { id } = await params;
  const s = await db.standort.findUnique({ where: { id }, include: { kunde: true } });
  const katalog = await db.material.findMany({ where: { aktiv: true }, orderBy: [{ kategorie: "asc" }, { bezeichnung: "asc" }], select: { bezeichnung: true, einheit: true, kategorie: true } });
  if (!s) notFound();
  sonst404(await darfStandort(b, id)); // Monteure: nur Standorte ihrer Einsätze
  return (
    <div className="max-w-3xl">
      <Zurueck href={einsatz ? `/plantafel/${einsatz}` : `/standorte/${id}`} text={einsatz ? "Auftragsmappe" : s.bezeichnung} />
      <Kopf titel="Arbeitsbericht" unter={`${kundenName(s.kunde)} · ${s.bezeichnung}`} />
      <ProtokollFormular def={DEFINITIONEN.ARBEITSBERICHT} action={protokollSpeichern.bind(null, id, null, "ARBEITSBERICHT", projekt ?? null, einsatz ?? null)} heute={datumInput(new Date())} monteurName={b.name} sachkundeNr={b.sachkundeNr} katalog={katalog} sammel={!!einsatz} />
    </div>
  );
}
