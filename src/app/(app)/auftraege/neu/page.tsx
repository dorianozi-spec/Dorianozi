import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { Kopf, Zurueck } from "@/components/ui";
import { ProjektFormular } from "../projekt-formular";

export default async function NeuesProjekt({ searchParams }: { searchParams: Promise<{ kunde?: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { kunde } = await searchParams;
  return (<><Zurueck href="/auftraege" text="Aufträgen" kette={[{ href: "/auftraege", text: "Aufträge" }]} aktuell="Neuer Auftrag" /><Kopf titel="Neuer Auftrag" unter="Ein Auftrag bündelt Angebote, Rechnungen, Einsätze, Zeiten und Kosten." /><ProjektFormular kundeId={kunde} /></>);
}
