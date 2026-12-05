import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { firmendaten } from "@/lib/einstellungen";
import { LOESCHFRIST } from "@/lib/telematik";
import { Zurueck } from "@/components/ui";
import { DruckKnopf } from "./druck";

export const dynamic = "force-dynamic";

// Vorlage: Information der Mitarbeiter nach Art. 13 DSGVO über GPS-Ortung und Tankkarten-Auswertung
export default async function DatenschutzInfo() {
  await requireBenutzer(NUR_ADMIN);
  const f = await firmendaten();
  return (
    <div className="max-w-3xl">
      <div className="print:hidden"><Zurueck href="/fahrzeuge/fahrten" text="Fahrten & Tanken" /></div>
      <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 print:hidden">Vorlage – bitte vor der Nutzung prüfen (am besten mit deinem Steuerberater/Datenschutz-Ansprechpartner) und jedem Fahrer <b>vor dem Einbau</b> der Tracker aushändigen und unterschreiben lassen. Gibt es einen Betriebsrat, muss er zustimmen (§ 87 Abs. 1 Nr. 6 BetrVG). <DruckKnopf /></div>
      <article className="karte space-y-4 text-[15px] leading-relaxed print:border-0 print:shadow-none">
        <h1 className="text-xl font-semibold">Information zur Ortung der Firmenfahrzeuge und Auswertung der Tankkarten</h1>
        <p className="text-sm text-slate-500">nach Art. 13 Datenschutz-Grundverordnung (DSGVO)</p>
        <h2 className="font-semibold">1. Verantwortlich</h2>
        <p>{f.name}{f.strasse ? `, ${f.strasse}` : ""}{f.plzOrt ? `, ${f.plzOrt}` : ""}{f.geschaeftsfuehrer ? ` – vertreten durch ${f.geschaeftsfuehrer}` : ""}{f.email ? ` – ${f.email}` : ""}</p>
        <h2 className="font-semibold">2. Was wird erfasst?</h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>Firmenfahrzeuge: GPS-Position, Uhrzeit, Zündung an/aus, Geschwindigkeit und Kilometerstand, daraus Fahrten (Beginn, Ende, Start- und Zielort, Kilometer).</li>
          <li>Tankkarte (UTA): Datum, Uhrzeit, Tankstelle, Produkt, Menge, Betrag, Kilometerstand.</li>
        </ul>
        <h2 className="font-semibold">3. Wofür? (Zweck)</h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>Schutz des Firmeneigentums: Verhinderung privater Nutzung der Firmenfahrzeuge und Tankkarten, die nicht erlaubt ist.</li>
          <li>Prüfung von Fahrten außerhalb der Arbeitszeit ({"lt. betrieblicher Arbeitszeit"}) und von auffälligen Tankvorgängen.</li>
          <li>Einsatzplanung und Nachweis gegenüber Kunden, Diebstahlschutz.</li>
        </ul>
        <p>Es findet <b>keine</b> Leistungs- oder Verhaltenskontrolle (z. B. Fahrstil, Pausen) statt. Eine Live-Ortung von Personen wird nicht durchgeführt.</p>
        <h2 className="font-semibold">4. Rechtsgrundlage</h2>
        <p>Art. 6 Abs. 1 lit. b und f DSGVO i. V. m. § 26 BDSG (Durchführung des Arbeitsverhältnisses, berechtigtes Interesse am Schutz der Fahrzeuge und Tankkarten).</p>
        <h2 className="font-semibold">5. Wer sieht die Daten?</h2>
        <p>Ausschließlich die Geschäftsführung. Jeder Zugriff wird protokolliert. Die Daten liegen verschlüsselt gesichert auf einem Server in Deutschland (Hetzner Online GmbH, Auftragsverarbeitung nach Art. 28 DSGVO). Tankdaten stammen von UTA Edenred.</p>
        <h2 className="font-semibold">6. Wie lange?</h2>
        <p>GPS-Positionen werden nach {LOESCHFRIST.positionenTage} Tagen, Fahrten nach {Math.round(LOESCHFRIST.fahrtenTage / 30.4)} Monaten und Tankdaten nach {LOESCHFRIST.tankTage / 365} Jahren automatisch gelöscht. Ungeklärte Auffälligkeiten werden bis zur Klärung aufbewahrt.</p>
        <h2 className="font-semibold">7. Deine Rechte</h2>
        <p>Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung (Art. 18) und Widerspruch (Art. 21 DSGVO) sowie Beschwerde bei der zuständigen Datenschutz-Aufsichtsbehörde. Auffälligkeiten werden immer zuerst mit dir besprochen – du kannst jede Fahrt und jeden Tankvorgang erklären.</p>
        <div className="grid gap-8 pt-10 sm:grid-cols-2">
          <div className="border-t border-slate-400 pt-1 text-sm">Ort, Datum</div>
          <div className="border-t border-slate-400 pt-1 text-sm">Kenntnis genommen: Name, Unterschrift Mitarbeiter</div>
        </div>
      </article>
    </div>
  );
}
