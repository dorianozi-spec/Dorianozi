// Sicherheit › Datenschutz › Datenverzeichnis: welche Daten das CRM speichert, wofür, wie lange und wer sie sieht.
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { Kopf } from "@/components/ui";
import { VERZEICHNIS } from "@/lib/datenschutz/verzeichnis";

export const dynamic = "force-dynamic";

export default async function Datenverzeichnis() {
  await requireBenutzer(NUR_ADMIN);
  return (
    <>
      <Kopf titel="Datenverzeichnis" unter="Alle Arten von personenbezogenen Daten im CRM mit Zweck, Rechtsgrundlage, Speicherort, Zugriff, Frist und Empfängern. Grundlage für das Verzeichnis der Verarbeitungstätigkeiten (Art. 30 DSGVO)." />
      <div className="flaeche-plan overflow-x-auto">
        <table className="tabelle text-sm">
          <thead><tr><th>Nr.</th><th>Daten</th><th>Zweck und Rechtsgrundlage</th><th>Wo gespeichert</th><th>Wer sieht es</th><th>Frist und Löschung</th><th>Empfänger, Drittland</th></tr></thead>
          <tbody>
            {VERZEICHNIS.map((d) => (
              <tr key={d.nr} className="align-top">
                <td className="font-semibold">{d.nr}</td>
                <td className="min-w-[10rem]"><span className="font-semibold">{d.kategorie}</span><span className="block text-slate-600">{d.betroffene}</span></td>
                <td className="min-w-[14rem]">{d.zweck}<span className="block text-slate-600">{d.rechtsgrundlage}</span></td>
                <td className="min-w-[12rem]">{d.speicherort}</td>
                <td className="min-w-[10rem]">{d.zugriff}</td>
                <td className="min-w-[12rem]">{d.frist}<span className="block text-slate-600">{d.loeschung}</span></td>
                <td className="min-w-[12rem]">{d.empfaenger}<span className="block text-slate-600">Drittland: {d.drittland}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
