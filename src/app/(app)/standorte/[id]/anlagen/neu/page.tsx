import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { kundenName } from "@/lib/format";
import { anlageAnlegen } from "@/lib/aktionen/anlagen";
import { AnlagenFormular } from "@/components/anlagen-formular";
import { Kopf, Zurueck } from "@/components/ui";

export default async function NeueAnlage({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { id } = await params;
  const s = await db.standort.findUnique({ where: { id }, include: { kunde: true } });
  if (!s) notFound();
  return (
    <div className="max-w-3xl">
      <Zurueck href={`/standorte/${id}`} text={s.bezeichnung} />
      <Kopf titel="Neue Anlage" unter={`${kundenName(s.kunde)} · ${s.bezeichnung}`} />
      <AnlagenFormular action={anlageAnlegen.bind(null, id)} knopf="Anlage anlegen" />
    </div>
  );
}
