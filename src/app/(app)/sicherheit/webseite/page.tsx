// Sicherheit › Webseiten-Annahme: nimmt das CRM Anfragen und Bewerbungen von oz-kaelte.de an? Mit Not-Aus. Nur für den Chef.
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { annahmeAusPerEnv, webseitenSchalter } from "@/lib/dienst";
import { MAX_ANFRAGEN_STUNDE } from "@/lib/lead";
import { webseitenAnnahmeSchalten } from "@/lib/aktionen/webseite";
import { Formular, Absenden } from "@/components/formular";
import { Abschnitt, Chip, Info, Kopf } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function WebseitenAnnahme() {
  await requireBenutzer(NUR_ADMIN);
  const schluessel = (process.env.LEAD_DIENST_TOKEN ?? "").length >= 32;
  const envAus = annahmeAusPerEnv();
  const schalter = await webseitenSchalter();
  const an = schluessel && !envAus && schalter.annahme !== false;
  const seit24 = new Date(Date.now() - 86400_000);
  const seit7 = new Date(Date.now() - 7 * 86400_000);
  const [anfragen24, anfragen7, bewerbungen7] = await Promise.all([
    db.posteingang.count({ where: { quelle: "WEBSEITE", empfangenAm: { gte: seit24 } } }),
    db.posteingang.count({ where: { quelle: "WEBSEITE", empfangenAm: { gte: seit7 } } }),
    db.bewerbung.count({ where: { eingangAm: { gte: seit7 } } }),
  ]);
  const webDomain = process.env.WEBSEITE_DOMAIN || "oz-kaelte.de";

  return (
    <div className="max-w-3xl space-y-6">
      <Kopf titel="Webseiten-Annahme" unter={`Formulare auf ${webDomain} legen Anfragen und Bewerbungen direkt im CRM an. Hier sehen Sie, ob das gerade läuft, und können es sofort stoppen.`} />
      <Abschnitt>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-slate-600">Stand</div>
            <div className="mt-1">{an ? <Chip ton="ok">Nimmt an</Chip> : <Chip ton="gefahr">Gestoppt</Chip>}</div>
          </div>
          {schluessel && !envAus && (
            <Formular action={webseitenAnnahmeSchalten} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="an" value={schalter.annahme === false ? "1" : "0"} />
              <Absenden className={schalter.annahme === false ? "btn-primaer" : "btn-gefahr"}>{schalter.annahme === false ? "Wieder einschalten" : "Not-Aus: Annahme stoppen"}</Absenden>
            </Formular>
          )}
        </div>
        <p className="mt-4 text-sm text-slate-600">
          {!schluessel
            ? "Der Dienst-Schlüssel LEAD_DIENST_TOKEN fehlt in der Datei .env auf dem Server. Bis er eingetragen ist, weist das CRM alle Formulare ab."
            : envAus
              ? "Der Not-Aus ist auf dem Server in der Datei .env gesetzt (WEBSEITEN_ANNAHME=\"aus\"). Er lässt sich nur dort wieder aufheben."
              : schalter.annahme === false
                ? "Not-Aus aktiv: Besucher sehen eine Meldung mit Telefonnummer und E-Mail. Es geht nichts verloren, was schon im CRM ist."
                : "Bei einer Flut von Spam-Anfragen genügt ein Klick auf „Not-Aus“. Besucher sehen dann eine Meldung mit Telefonnummer und E-Mail."}
        </p>
      </Abschnitt>
      <Abschnitt titel="Eingang von der Webseite">
        <div className="grid gap-4 sm:grid-cols-3">
          <Info label="Anfragen, 24 Stunden">{String(anfragen24)}</Info>
          <Info label="Anfragen, 7 Tage">{String(anfragen7)}</Info>
          <Info label="Bewerbungen, 7 Tage">{String(bewerbungen7)}</Info>
        </div>
        <p className="mt-4 text-sm text-slate-600">Obergrenze: höchstens {MAX_ANFRAGEN_STUNDE} Anfragen pro Stunde insgesamt, darüber wird automatisch abgewiesen. Doppelt abgeschickte Formulare werden nur einmal angelegt.</p>
      </Abschnitt>
    </div>
  );
}
