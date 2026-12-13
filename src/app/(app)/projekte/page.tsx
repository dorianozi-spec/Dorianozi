import { redirect } from "next/navigation";
// Alte Adresse (vor CRM 2.0): Projekte heißen jetzt Aufträge. Einmalige, direkte Weiterleitung.
export default async function AlteProjektListe({ searchParams }: { searchParams: Promise<{ archiv?: string }> }) {
  const { archiv } = await searchParams;
  redirect(archiv ? "/auftraege?status=abgeschlossen" : "/auftraege");
}
