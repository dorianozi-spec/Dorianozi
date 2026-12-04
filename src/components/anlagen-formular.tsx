import type { Anlage } from "@prisma/client";
import { KAELTEMITTEL } from "@/lib/fgas";
import { datumInput } from "@/lib/format";
import { Formular, Absenden, type FormZustand } from "./formular";
import { Auswahl, Feld, Haken, Textfeld } from "./feld";

export function AnlagenFormular({ action, a, knopf }: { action: (p: FormZustand, fd: FormData) => Promise<FormZustand>; a?: Partial<Anlage>; knopf: string }) {
  return (
    <Formular action={action}>
      <div className="karte space-y-4">
        <h2 className="font-semibold">Anlage</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Feld name="bezeichnung" label="Bezeichnung" wert={a?.bezeichnung} pflicht hinweis="z. B. Kühlzelle 1, Split Büro EG" />
          <Auswahl name="art" label="Art" wert={a?.art ?? "KLIMA"} optionen={[["KLIMA", "Klimaanlage"], ["KAELTE", "Kälteanlage"], ["WAERMEPUMPE", "Wärmepumpe"]]} />
          <Feld name="hersteller" label="Hersteller" wert={a?.hersteller} />
          <Feld name="modell" label="Modell / Typ" wert={a?.modell} />
          <Feld name="seriennummer" label="Seriennummer" wert={a?.seriennummer} />
          <Feld name="baujahr" label="Baujahr" typ="number" wert={a?.baujahr} />
          <Feld name="inbetriebnahme" label="Inbetriebnahme" typ="date" wert={datumInput(a?.inbetriebnahme)} />
        </div>
      </div>
      <div className="karte space-y-4">
        <h2 className="font-semibold">Kältemittel & F-Gas</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Feld name="kaeltemittel" label="Kältemittel" wert={a?.kaeltemittel} liste="kaeltemittel-liste" hinweis="z. B. R32, R410A, R134a" />
          <datalist id="kaeltemittel-liste">
            {Object.keys(KAELTEMITTEL).map((k) => <option key={k} value={k} />)}
          </datalist>
          <Feld name="fuellmengeKg" label="Füllmenge (kg)" typ="text" wert={a?.fuellmengeKg?.toString().replace(".", ",")} hinweis="Komma erlaubt, z. B. 2,4" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Haken name="hermetisch" label="Hermetisch geschlossen" wert={a?.hermetisch} hinweis="Als hermetisch gekennzeichnet – Prüfpflicht erst ab 10 t CO₂e" />
          <Haken name="leckageerkennung" label="Leckage-Erkennungssystem vorhanden" wert={a?.leckageerkennung} hinweis="Verdoppelt das Prüfintervall" />
        </div>
      </div>
      <div className="karte space-y-4">
        <h2 className="font-semibold">Prüfungen & Wartung</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Feld name="letzteDichtheitspruefung" label="Letzte Dichtheitsprüfung" typ="date" wert={datumInput(a?.letzteDichtheitspruefung)} />
          <Feld name="letzteWartung" label="Letzte Wartung" typ="date" wert={datumInput(a?.letzteWartung)} />
          <Feld name="wartungsintervallMonate" label="Wartung alle … Monate" typ="number" wert={a?.wartungsintervallMonate ?? 12} />
        </div>
        <Textfeld name="notizen" label="Notizen 🔒" wert={a?.notizen} />
      </div>
      <Absenden>{knopf}</Absenden>
    </Formular>
  );
}
