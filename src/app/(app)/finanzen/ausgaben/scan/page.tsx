import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { kiAktiv } from "@/lib/ki";
import { rechnungScannen } from "@/lib/aktionen/ki";
import { BelegUpload } from "@/components/beleg-upload";
import { Kopf, Zurueck } from "@/components/ui";

export default async function Scannen() {
  await requireBenutzer(DARF_BEARBEITEN);
  const projekte = await db.projekt.findMany({ where: { status: { notIn: ["ABGERECHNET", "VERLOREN"] } }, orderBy: { nummer: "desc" }, select: { id: true, nummer: true, titel: true } });
  return (
    <>
      <Zurueck href="/finanzen/ausgaben" text="Eingangsrechnungen" />
      <Kopf titel="Rechnung scannen" unter="Einfach die Lieferantenrechnung fotografieren – auch direkt am Handy." />
      <BelegUpload action={rechnungScannen} ki={kiAktiv()} projekte={projekte.map((p) => ({ id: p.id, text: `#${p.nummer} ${p.titel}` }))} />
    </>
  );
}
