// Öffentliches Anfrageformular (ohne Login). Auf der Webseite einfach verlinken:
//   https://crm.oz-kaelte.de/anfrage
import type { Metadata } from "next";
import { ANLIEGEN } from "@/lib/lead";
import { Formular, Absenden } from "@/components/formular";
import { anfrageSenden } from "./aktion";

export const metadata: Metadata = { title: "Anfrage – OZ Kälte & Klimatechnik", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Anfrage({ searchParams }: { searchParams: Promise<{ fehler?: string; anliegen?: string }> }) {
  const sp = await searchParams;
  const firma = process.env.FIRMA_NAME || "OZ Kälte & Klimatechnik";
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 flex items-center gap-3">
          <img src="/logo-hell.png" alt={firma} className="h-12 w-auto" />
        </div>
        <div className="karte">
          <h1 className="text-2xl font-semibold tracking-tight">Anfrage senden</h1>
          <p className="mb-5 mt-1 text-slate-500">Schreiben Sie uns kurz, worum es geht – wir melden uns schnellstmöglich.</p>
          {sp.fehler && <div className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">{sp.fehler}</div>}
          <Formular action={anfrageSenden} className="grid grid-cols-2 gap-3">
            <input type="hidden" name="_t" value={Date.now()} />
            <label className="absolute -left-[9999px]" aria-hidden>Webseite<input name="website" tabIndex={-1} autoComplete="off" /></label>
            <fieldset className="col-span-2">
              <legend className="label">Sind Sie Privat- oder Gewerbekunde? *</legend>
              <div className="grid grid-cols-2 gap-2">
                {[["Privat", "Privatkunde"], ["Gewerbe", "Gewerbekunde"]].map(([wert, text]) => (
                  <label key={wert} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 has-[:checked]:border-blue-600 has-[:checked]:bg-blue-50">
                    <input type="radio" name="kundenart" value={wert} required className="h-4 w-4" />{text}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="col-span-2"><span className="label">Worum geht es?</span>
              <select name="anliegen" defaultValue={sp.anliegen ?? ""} className="feld"><option value="">Bitte wählen …</option>{ANLIEGEN.map((a) => <option key={a}>{a}</option>)}</select>
            </label>
            <label><span className="label">Vorname *</span><input name="vorname" required autoComplete="given-name" className="feld" /></label>
            <label><span className="label">Nachname *</span><input name="nachname" required autoComplete="family-name" className="feld" /></label>
            <label className="col-span-2"><span className="label">Firma (Pflicht bei Gewerbekunden)</span><input name="firma" autoComplete="organization" className="feld" /></label>
            <label><span className="label">Telefon</span><input name="telefon" type="tel" autoComplete="tel" className="feld" /></label>
            <label><span className="label">E-Mail</span><input name="email" type="email" autoComplete="email" className="feld" /></label>
            <label className="col-span-2"><span className="label">Straße & Hausnummer *</span><input name="strasse" required autoComplete="street-address" className="feld" /></label>
            <label><span className="label">PLZ *</span><input name="plz" required inputMode="numeric" pattern="[0-9]{5}" maxLength={5} autoComplete="postal-code" className="feld" /></label>
            <label><span className="label">Ort *</span><input name="ort" required autoComplete="address-level2" className="feld" /></label>
            <label className="col-span-2"><span className="label">Ihre Nachricht</span><textarea name="nachricht" rows={5} className="feld" placeholder="z. B. Klimaanlage für Schlafzimmer, ca. 20 m², Außengerät auf Balkon möglich" /></label>
            <label className="col-span-2"><span className="label">Wann sind Sie gut erreichbar?</span><input name="rueckrufZeit" className="feld" placeholder="z. B. werktags ab 16 Uhr" /></label>
            <label className="col-span-2 flex items-start gap-2 text-sm text-slate-600">
              <input type="checkbox" name="datenschutz" required className="mt-0.5 h-5 w-5 shrink-0" />
              <span>Ich bin einverstanden, dass meine Angaben zur Bearbeitung meiner Anfrage gespeichert werden. Die Einwilligung kann ich jederzeit widerrufen.</span>
            </label>
            <div className="col-span-2"><Absenden className="btn-primaer w-full">Anfrage absenden</Absenden></div>
          </Formular>
        </div>
        <p className="mt-4 text-center text-xs text-slate-400">{firma}</p>
      </div>
    </main>
  );
}
