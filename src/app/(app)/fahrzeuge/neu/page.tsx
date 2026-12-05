import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { FAHRZEUG_GRUPPEN } from "@/lib/team";
import { fahrzeugSpeichern } from "@/lib/aktionen/team";
import { StammFormular } from "@/components/stamm-formular";
import { Kopf, Zurueck } from "@/components/ui";
import { FahrerAuswahl } from "../fahrer-auswahl";

export default async function NeuesFahrzeug() {
  await requireBenutzer(DARF_BEARBEITEN);
  return (
    <>
      <Zurueck href="/fahrzeuge" text="Fahrzeuge" />
      <Kopf titel="Neues Fahrzeug" />
      <StammFormular gruppen={FAHRZEUG_GRUPPEN} werte={{ aktiv: true, besitzart: "KAUF" }} action={fahrzeugSpeichern.bind(null, null)} knopf="Fahrzeug anlegen">
        <FahrerAuswahl />
      </StammFormular>
    </>
  );
}
