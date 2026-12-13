// Formularfelder einer Datenpanne (für Neu und Bearbeiten).
import { Feld, Textfeld } from "@/components/feld";
import { DATENARTEN, GRUPPEN, MELDE_TEXT, RISIKO_TEXT, berlinEingabe } from "@/lib/datenschutz/texte";
import type { MeldeStatus, VorfallRisiko } from "@prisma/client";

export type VorfallWerte = {
  titel?: string; bekanntAm?: Date | null; geschehenAm?: Date | null; beschreibung?: string | null; datenarten?: string[]; betroffeneGruppen?: string[]; betroffeneAnzahl?: number | null;
  risiko?: VorfallRisiko; risikoBegruendung?: string | null; folgen?: string | null; massnahmen?: string | null; meldungBehoerde?: MeldeStatus; gemeldetAm?: Date | null; aktenzeichen?: string | null;
  verspaetungGrund?: string | null; benachrichtigung?: MeldeStatus; benachrichtigtAm?: Date | null;
};

export function VorfallFelder({ w = {}, voll }: { w?: VorfallWerte; voll?: boolean }) {
  return (
    <>
      <div className="sm:col-span-2"><Feld name="titel" label="Was ist passiert? (kurz, ohne Namen von Betroffenen)" wert={w.titel} pflicht hinweis="z. B. „Firmenhandy verloren“, „E-Mail an falschen Empfänger“, „Verdacht auf fremden Zugriff“" /></div>
      <Feld name="bekanntAm" label="Bekannt geworden am (Datum und Uhrzeit)" typ="datetime-local" wert={berlinEingabe(w.bekanntAm ?? new Date())} pflicht hinweis="Ab hier laufen die 72 Stunden." />
      <Feld name="geschehenAm" label="Passiert am (falls bekannt)" typ="datetime-local" wert={berlinEingabe(w.geschehenAm)} />
      <div className="sm:col-span-2"><Textfeld name="beschreibung" label="Beschreibung" wert={w.beschreibung} /></div>
      <fieldset className="sm:col-span-2">
        <legend className="label">Welche Daten sind betroffen?</legend>
        <div className="grid gap-1 sm:grid-cols-2">{DATENARTEN.map((d) => <label key={d.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="datenarten" value={d.id} defaultChecked={w.datenarten?.includes(d.id)} className="h-5 w-5" />{d.text}</label>)}</div>
      </fieldset>
      <fieldset>
        <legend className="label">Wer ist betroffen?</legend>
        <div className="flex flex-wrap gap-3">{GRUPPEN.map((g) => <label key={g} className="flex items-center gap-2 text-sm"><input type="checkbox" name="gruppen" value={g} defaultChecked={w.betroffeneGruppen?.includes(g)} className="h-5 w-5" />{g}</label>)}</div>
      </fieldset>
      <Feld name="anzahl" label="Wie viele Personen ungefähr?" typ="number" wert={w.betroffeneAnzahl} />
      {voll && (
        <>
          <label className="block"><span className="label">Risiko für die Betroffenen</span>
            <select name="risiko" defaultValue={w.risiko ?? "UNKLAR"} className="feld">{(Object.keys(RISIKO_TEXT) as VorfallRisiko[]).map((r) => <option key={r} value={r}>{RISIKO_TEXT[r]}</option>)}</select>
          </label>
          <div className="text-sm text-slate-600 sm:pt-6">Hohes Risiko z. B. bei Bank- oder Gesundheitsdaten, Zugangsdaten, vielen Betroffenen oder wenn Daten öffentlich wurden. Kein Risiko z. B. wenn ein verlorenes Gerät verschlüsselt und gesperrt war.</div>
          <div className="sm:col-span-2"><Textfeld name="risikoBegruendung" label="Begründung der Risiko-Einschätzung" wert={w.risikoBegruendung} /></div>
          <div className="sm:col-span-2"><Textfeld name="folgen" label="Mögliche Folgen für die Betroffenen" wert={w.folgen} /></div>
          <div className="sm:col-span-2"><Textfeld name="massnahmen" label="Ergriffene Maßnahmen (z. B. Passwörter geändert, Gerät gesperrt, Empfänger um Löschung gebeten)" wert={w.massnahmen} /></div>
          <label className="block"><span className="label">Meldung an die LDI NRW (Art. 33)</span>
            <select name="meldungBehoerde" defaultValue={w.meldungBehoerde ?? "OFFEN"} className="feld">{(Object.keys(MELDE_TEXT) as MeldeStatus[]).map((m) => <option key={m} value={m}>{MELDE_TEXT[m]}</option>)}</select>
          </label>
          <Feld name="gemeldetAm" label="Gemeldet am" typ="datetime-local" wert={berlinEingabe(w.gemeldetAm)} />
          <Feld name="aktenzeichen" label="Aktenzeichen der Behörde" wert={w.aktenzeichen} />
          <div><Textfeld name="verspaetungGrund" label="Falls später als 72 Stunden: Begründung" wert={w.verspaetungGrund} /></div>
          <label className="block"><span className="label">Benachrichtigung der Betroffenen (Art. 34)</span>
            <select name="benachrichtigung" defaultValue={w.benachrichtigung ?? "OFFEN"} className="feld">{(Object.keys(MELDE_TEXT) as MeldeStatus[]).map((m) => <option key={m} value={m}>{MELDE_TEXT[m]}</option>)}</select>
          </label>
          <Feld name="benachrichtigtAm" label="Benachrichtigt am" typ="datetime-local" wert={berlinEingabe(w.benachrichtigtAm)} />
        </>
      )}
    </>
  );
}
