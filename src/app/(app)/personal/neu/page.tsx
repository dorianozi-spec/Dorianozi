import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { MITARBEITER_GRUPPEN } from "@/lib/team";
import { mitarbeiterSpeichern } from "@/lib/aktionen/team";
import { StammFormular } from "@/components/stamm-formular";
import { Kopf, Zurueck } from "@/components/ui";
import { LoginAuswahl } from "../login-auswahl";

export default async function NeuerMitarbeiter() {
  await requireBenutzer(NUR_ADMIN);
  return (
    <>
      <Zurueck href="/personal" text="Personal" />
      <Kopf titel="Neuer Mitarbeiter" unter="Nur Vor- und Nachname sind Pflicht – den Rest können Sie später ergänzen." />
      <StammFormular gruppen={MITARBEITER_GRUPPEN} werte={{ aktiv: true, urlaubstage: "30" }} action={mitarbeiterSpeichern.bind(null, null)} knopf="Mitarbeiter anlegen">
        <LoginAuswahl />
      </StammFormular>
    </>
  );
}
