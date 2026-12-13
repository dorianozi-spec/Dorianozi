// Sicherheit › Datenschutz › Externe Dienste: ohne Freigabe schickt das CRM keine Daten an den Dienst.
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { Abschnitt, Chip, Kopf } from "@/components/ui";
import { Absenden, Formular } from "@/components/formular";
import { Feld } from "@/components/feld";
import { dienstFreigabeSetzen } from "@/lib/aktionen/datenschutz";
import { DIENSTE, diensteLesen } from "@/lib/datenschutz/dienste";
import { tagText } from "@/lib/datenschutz/texte";

export const dynamic = "force-dynamic";

export default async function Dienste() {
  await requireBenutzer(NUR_ADMIN);
  const f = await diensteLesen();
  return (
    <>
      <Kopf titel="Externe Dienste" unter="Ein Dienst bekommt nur Daten, wenn er hier freigegeben ist: Vertrag zur Auftragsverarbeitung geprüft, bei Ländern außerhalb der EU die Transfergrundlage. Ohne Freigabe ist die Funktion aus, auch wenn ein Zugangsschlüssel eingetragen ist." />
      <p className="hinweis-info mb-4 text-sm">Immer genutzt und schon geregelt: Hetzner (Server und Backup in Deutschland, Vertrag abgeschlossen). Nicht genutzt: Analyse- und Tracking-Dienste, Fehler-Tracking, externe Schriften. Neu bei Passwortänderung: Abgleich mit „Have I Been Pwned“, dabei gehen nur 5 Zeichen eines Hash-Werts heraus (kein Passwort, kein Name).</p>
      <div className="space-y-4">
        {DIENSTE.map((d) => {
          const x = f[d.id];
          return (
            <Abschnitt key={d.id} titel={d.name} aktion={x.freigegeben ? <Chip ton="ok">freigegeben</Chip> : d.eingerichtet() ? <Chip ton="warnung">eingerichtet, aber gesperrt</Chip> : <Chip>nicht eingerichtet</Chip>}>
              <dl className="mb-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
                <dt className="text-slate-500">Anbieter</dt><dd>{d.anbieter}</dd>
                <dt className="text-slate-500">Wofür</dt><dd>{d.zweck}</dd>
                <dt className="text-slate-500">Welche Daten</dt><dd>{d.daten}</dd>
                <dt className="text-slate-500">Wo</dt><dd>{d.land}</dd>
                <dt className="text-slate-500">Transfergrundlage</dt><dd>{d.transfer}</dd>
                <dt className="text-slate-500">Vertrag</dt><dd>{d.vertrag}</dd>
                {x.am && <><dt className="text-slate-500">Zuletzt geändert</dt><dd>{x.von}, {tagText(new Date(x.am))}{x.vertragGeprueftAm ? `, Vertrag geprüft am ${tagText(new Date(x.vertragGeprueftAm))}` : ""}</dd></>}
              </dl>
              <Formular action={dienstFreigabeSetzen.bind(null, d.id)} className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="vertrag" defaultChecked={x.freigegeben} className="mt-0.5 h-5 w-5" /> Vertrag zur Auftragsverarbeitung (Art. 28) liegt vor und ist abgelegt</label>
                {d.land.includes("USA") ? <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="transfer" defaultChecked={x.freigegeben} className="mt-0.5 h-5 w-5" /> Transfergrundlage geprüft (Data Privacy Framework bzw. Standardvertragsklauseln)</label> : <span />}
                <Feld name="vertragGeprueftAm" label="Vertrag geprüft am" typ="date" wert={x.vertragGeprueftAm ?? ""} />
                <Feld name="notiz" label="Notiz (z. B. wo der Vertrag liegt)" wert={x.notiz ?? ""} />
                <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="freigegeben" defaultChecked={x.freigegeben} className="h-5 w-5" /> Dienst freigeben</label>
                <div><Absenden className="btn-zweit">Speichern</Absenden></div>
              </Formular>
            </Abschnitt>
          );
        })}
      </div>
    </>
  );
}
