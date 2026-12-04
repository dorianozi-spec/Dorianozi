import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { VERSICHERUNG_GRUPPEN } from "@/lib/team";
import { versicherungSpeichern } from "@/lib/aktionen/team";
import { StammFormular } from "@/components/stamm-formular";
import { Kopf, Zurueck } from "@/components/ui";
import { FahrzeugZuordnung } from "../fahrzeug-auswahl";

export default async function NeueVersicherung() {
  await requireBenutzer(NUR_ADMIN);
  return (
    <>
      <Zurueck href="/versicherungen" text="Versicherungen" />
      <Kopf titel="Neue Versicherung" />
      <StammFormular gruppen={VERSICHERUNG_GRUPPEN} werte={{ aktiv: true, zahlweise: "jährlich", kuendigungsfristMonate: "3" }} action={versicherungSpeichern.bind(null, null)} knopf="Versicherung anlegen">
        <FahrzeugZuordnung />
      </StammFormular>
    </>
  );
}
