import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { datum } from "@/lib/format";
import { stammWerte, euro } from "@/lib/stamm";
import { VERSICHERUNG_GRUPPEN, versicherungFrist, jahresbeitrag } from "@/lib/team";
import { versicherungSpeichern, versicherungLoeschen } from "@/lib/aktionen/team";
import { StammFormular } from "@/components/stamm-formular";
import { LoeschenKnopf } from "@/components/formular";
import { Kopf, Zurueck } from "@/components/ui";
import { FristChip } from "@/components/frist";
import { FahrzeugZuordnung } from "../fahrzeug-auswahl";

export default async function VersicherungSeite({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(NUR_ADMIN);
  const { id } = await params;
  const v = await db.versicherung.findUnique({ where: { id } });
  if (!v) notFound();
  const k = versicherungFrist(v);
  return (
    <>
      <Zurueck href="/versicherungen" text="Versicherungen" />
      <Kopf titel={v.bezeichnung} unter={<span className="flex flex-wrap items-center gap-2">{euro(jahresbeitrag(v.beitrag, v.zahlweise))} / Jahr{k && <> · nächste Fälligkeit {datum(k.faelligkeit)} <FristChip f={k} /></>}</span>}>
        <LoeschenKnopf action={versicherungLoeschen.bind(null, id)} frage="Versicherung endgültig löschen?">Löschen</LoeschenKnopf>
      </Kopf>
      <StammFormular gruppen={VERSICHERUNG_GRUPPEN} werte={stammWerte(VERSICHERUNG_GRUPPEN, v)} action={versicherungSpeichern.bind(null, id)} knopf="Speichern">
        <FahrzeugZuordnung wert={v.fahrzeugId} />
      </StammFormular>
    </>
  );
}
