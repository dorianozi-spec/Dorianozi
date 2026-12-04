import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { kundeAnlegen } from "@/lib/aktionen/kunden";
import { KundenFormular } from "@/components/kunden-formular";
import { Kopf, Zurueck } from "@/components/ui";

export default async function NeuerKunde() {
  await requireBenutzer(DARF_BEARBEITEN);
  return (
    <div className="max-w-3xl">
      <Zurueck href="/kunden" text="Kunden" />
      <Kopf titel="Neuer Kunde" unter="Die Kundennummer wird automatisch vergeben." />
      <KundenFormular action={kundeAnlegen} knopf="Kunde anlegen" />
    </div>
  );
}
