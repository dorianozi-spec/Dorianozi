import type { Kunde } from "@prisma/client";
import { Formular, Absenden, type FormZustand } from "./formular";
import { Auswahl, Feld, Textfeld } from "./feld";

export function KundenFormular({ action, k, knopf }: { action: (p: FormZustand, fd: FormData) => Promise<FormZustand>; k?: Partial<Kunde>; knopf: string }) {
  return (
    <Formular action={action}>
      <div className="karte space-y-4">
        <h2 className="font-semibold">Kunde</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Auswahl name="typ" label="Kundenart" wert={k?.typ ?? "GEWERBE"} optionen={[["GEWERBE", "Gewerbekunde"], ["PRIVAT", "Privatkunde"]]} />
          <Feld name="firma" label="Firma (bei Gewerbe)" wert={k?.firma} />
          <Auswahl name="anrede" label="Anrede" wert={k?.anrede ?? ""} optionen={[["", "–"], ["Herr", "Herr"], ["Frau", "Frau"], ["Divers", "Divers"]]} />
          <div />
          <Feld name="vorname" label="Vorname" wert={k?.vorname} />
          <Feld name="nachname" label="Nachname" wert={k?.nachname} />
        </div>
      </div>
      <div className="karte space-y-4">
        <h2 className="font-semibold">Rechnungsadresse</h2>
        <Feld name="strasse" label="Straße und Hausnummer" wert={k?.strasse} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Feld name="plz" label="PLZ" wert={k?.plz} />
          <div className="sm:col-span-2"><Feld name="ort" label="Ort" wert={k?.ort} /></div>
        </div>
      </div>
      <div className="karte space-y-4">
        <h2 className="font-semibold">Kontakt <span className="text-sm font-normal text-slate-500">🔒 wird verschlüsselt gespeichert</span></h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Feld name="telefon" label="Telefon" typ="tel" wert={k?.telefon} />
          <Feld name="mobil" label="Mobil" typ="tel" wert={k?.mobil} />
          <Feld name="email" label="E-Mail" typ="email" wert={k?.email} />
        </div>
        <Textfeld name="notizen" label="Notizen" wert={k?.notizen} />
      </div>
      <Absenden>{knopf}</Absenden>
    </Formular>
  );
}
