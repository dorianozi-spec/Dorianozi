import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { imBereich, monteurBereich, sonst404 } from "@/lib/objektrechte";
import { kundenName, datumInput } from "@/lib/format";
import { DEFINITIONEN, type ProtokollTyp } from "@/lib/protokolle";
import { protokollSpeichern } from "@/lib/aktionen/protokolle";
import { ProtokollFormular } from "@/components/protokoll-formular";
import { Kopf, Zurueck } from "@/components/ui";

export default async function NeuesProtokoll({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ typ?: string; projekt?: string; einsatz?: string }> }) {
  const b = await requireBenutzer();
  const { id } = await params;
  const { typ: t, projekt, einsatz } = await searchParams;
  const typ = t as ProtokollTyp;
  const def = DEFINITIONEN[typ];
  if (!def) notFound();
  const a = await db.anlage.findUnique({ where: { id }, include: { standort: { include: { kunde: true } } } });
  if (!a) notFound();
  sonst404(imBereich(await monteurBereich(b), "standort", a.standortId));
  const katalog = typ === "ARBEITSBERICHT" ? await db.material.findMany({ where: { aktiv: true }, orderBy: [{ kategorie: "asc" }, { bezeichnung: "asc" }], select: { bezeichnung: true, einheit: true, kategorie: true } }) : [];
  return (
    <div className="max-w-3xl">
      <Zurueck href={einsatz ? `/plantafel/${einsatz}` : `/anlagen/${id}`} text={einsatz ? "Auftragsmappe" : a.bezeichnung} />
      <Kopf titel={def.titel} unter={`${kundenName(a.standort.kunde)} · ${a.standort.bezeichnung} · ${a.bezeichnung}${a.kaeltemittel ? ` · ${a.kaeltemittel}` : ""}`} />
      <ProtokollFormular def={def} action={protokollSpeichern.bind(null, a.standortId, a.id, typ, projekt ?? null, einsatz ?? null)} heute={datumInput(new Date())} monteurName={b.name} sachkundeNr={b.sachkundeNr} katalog={katalog} sammel={!!einsatz} />
    </div>
  );
}
