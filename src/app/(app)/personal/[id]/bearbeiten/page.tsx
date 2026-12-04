import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { MITARBEITER_GRUPPEN } from "@/lib/team";
import { stammWerte } from "@/lib/stamm";
import { mitarbeiterSpeichern } from "@/lib/aktionen/team";
import { StammFormular } from "@/components/stamm-formular";
import { Kopf, Zurueck } from "@/components/ui";
import { LoginAuswahl } from "../../login-auswahl";

export default async function MitarbeiterBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(NUR_ADMIN);
  const { id } = await params;
  const m = await db.mitarbeiter.findUnique({ where: { id } });
  if (!m) notFound();
  return (
    <>
      <Zurueck href={`/personal/${id}`} text={`${m.vorname} ${m.nachname}`} />
      <Kopf titel="Personalakte bearbeiten" />
      <StammFormular gruppen={MITARBEITER_GRUPPEN} werte={stammWerte(MITARBEITER_GRUPPEN, m)} action={mitarbeiterSpeichern.bind(null, id)} knopf="Speichern">
        <LoginAuswahl wert={m.benutzerId} />
      </StammFormular>
    </>
  );
}
