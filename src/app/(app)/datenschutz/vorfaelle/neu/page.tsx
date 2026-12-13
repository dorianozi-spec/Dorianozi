// Datenpanne erfassen: so schnell wie möglich, Details können später ergänzt werden.
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { Abschnitt, Kopf, Zurueck } from "@/components/ui";
import { Absenden, Formular } from "@/components/formular";
import { vorfallAnlegen } from "@/lib/aktionen/datenschutz";
import { VorfallFelder } from "../formular";

export const dynamic = "force-dynamic";

export default async function NeuerVorfall() {
  await requireBenutzer(NUR_ADMIN);
  return (
    <>
      <Zurueck href="/datenschutz/vorfaelle" text="Datenpannen" />
      <Kopf titel="Datenpanne erfassen" unter="Erst das Wichtigste eintragen. Risiko, Maßnahmen und Meldung kommen auf der nächsten Seite." />
      <Abschnitt>
        <Formular action={vorfallAnlegen} className="grid gap-4 sm:grid-cols-2">
          <VorfallFelder />
          <div className="sm:col-span-2"><Absenden>Erfassen und 72-Stunden-Uhr starten</Absenden></div>
        </Formular>
      </Abschnitt>
    </>
  );
}
