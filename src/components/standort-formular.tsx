import type { Standort } from "@prisma/client";
import { Formular, Absenden, type FormZustand } from "./formular";
import { Feld, Textfeld } from "./feld";

export function StandortFormular({ action, s, vorschlag, knopf }: {
  action: (p: FormZustand, fd: FormData) => Promise<FormZustand>;
  s?: Partial<Standort>;
  vorschlag?: { strasse?: string | null; plz?: string | null; ort?: string | null };
  knopf: string;
}) {
  const adr = s ?? vorschlag;
  return (
    <Formular action={action}>
      <div className="karte space-y-4">
        <Feld name="bezeichnung" label="Bezeichnung" wert={s?.bezeichnung ?? (vorschlag ? "Hauptstandort" : "")} pflicht hinweis="z. B. Hauptsitz, Filiale Nord, Wohnhaus" />
        <Feld name="strasse" label="Straße und Hausnummer" wert={adr?.strasse} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Feld name="plz" label="PLZ" wert={adr?.plz} />
          <div className="sm:col-span-2"><Feld name="ort" label="Ort" wert={adr?.ort} /></div>
        </div>
      </div>
      <div className="karte space-y-4">
        <h2 className="font-semibold">Vor Ort <span className="text-sm font-normal text-slate-500">🔒 Telefon, Zugang und Notizen werden verschlüsselt</span></h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Feld name="kontaktVorOrt" label="Ansprechpartner vor Ort" wert={s?.kontaktVorOrt} />
          <Feld name="telefonVorOrt" label="Telefon vor Ort" typ="tel" wert={s?.telefonVorOrt} />
        </div>
        <Textfeld name="zugangsinfo" label="Zugang" wert={s?.zugangsinfo} hinweis="Schlüssel, Tor-Code, Parken, Anmeldung beim Pförtner …" />
        <Textfeld name="notizen" label="Notizen" wert={s?.notizen} />
      </div>
      <Absenden>{knopf}</Absenden>
    </Formular>
  );
}
