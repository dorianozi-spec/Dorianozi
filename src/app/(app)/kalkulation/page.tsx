import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { kalkulationsBasis, firmendaten } from "@/lib/einstellungen";
import { FIRMA_STANDARD } from "@/lib/kalkulation";
import { stundensatzSpeichern, firmaSpeichern } from "@/lib/aktionen/belege";
import { StundensatzRechner } from "@/components/stundensatz-rechner";
import { Formular, Absenden } from "@/components/formular";
import { Kopf } from "@/components/ui";

export const dynamic = "force-dynamic";

const FIRMA_FELDER: [keyof typeof FIRMA_STANDARD, string, string?][] = [
  ["name", "Firmenname"], ["zusatz", "Zusatz (z. B. Meisterbetrieb)"], ["strasse", "Straße"], ["plzOrt", "PLZ Ort"],
  ["telefon", "Telefon"], ["email", "E-Mail"], ["web", "Internet"], ["geschaeftsfuehrer", "Geschäftsführer"],
  ["handelsregister", "Handelsregister", "z. B. Amtsgericht München HRB 123456"], ["steuernummer", "Steuernummer"], ["ustId", "USt-IdNr."],
  ["bank", "Bank"], ["iban", "IBAN"], ["bic", "BIC"], ["zahlungszielTage", "Zahlungsziel (Tage)"], ["angebotGueltigTage", "Angebot gültig (Tage)"],
];
const TEXTE: [keyof typeof FIRMA_STANDARD, string][] = [
  ["einleitungAngebot", "Einleitung Angebot"], ["schlussAngebot", "Schlusstext Angebot"], ["einleitungRechnung", "Einleitung Rechnung"], ["schlussRechnung", "Schlusstext Rechnung"],
];

export default async function Kalkulation() {
  await requireBenutzer(NUR_ADMIN);
  const [k, firma] = await Promise.all([kalkulationsBasis(), firmendaten()]);
  return (
    <>
      <Kopf titel="Kalkulation & Firmendaten" unter={`Aktuell in Angeboten: ${k.satz.toLocaleString("de-DE", { style: "currency", currency: "EUR" })} netto je Monteurstunde`} />
      <StundensatzRechner start={k.gespeichert} auto={k.auto} action={stundensatzSpeichern} />

      <h2 className="mb-1 mt-10 text-xl font-semibold">Firmendaten für Angebote & Rechnungen</h2>
      <p className="mb-4 text-sm text-slate-500">Pflichtangaben nach § 14 UStG: Name, Anschrift, Steuernummer oder USt-IdNr. Erscheinen im Briefkopf und in der Fußzeile.</p>
      <Formular action={firmaSpeichern} className="space-y-6">
        <section className="karte">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
            {FIRMA_FELDER.map(([k2, l, h]) => (
              <label key={k2} className="block"><span className="label">{l}</span><input name={k2} defaultValue={String(firma[k2] ?? "")} className="feld" />{h && <span className="mt-1 block text-xs text-slate-500">{h}</span>}</label>
            ))}
          </div>
        </section>
        <section className="karte">
          <h3 className="mb-3 font-semibold">Standardtexte</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {TEXTE.map(([k2, l]) => <label key={k2} className="block"><span className="label">{l}</span><textarea name={k2} rows={3} defaultValue={String(firma[k2] ?? "")} className="feld" /></label>)}
          </div>
        </section>
        <Absenden>Firmendaten speichern</Absenden>
      </Formular>
    </>
  );
}
