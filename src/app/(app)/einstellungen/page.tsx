import { requireBenutzer } from "@/lib/auth";
import { ROLLE_TEXT } from "@/lib/format";
import { passwortAendern } from "@/lib/aktionen/benutzer";
import { sachkundeSpeichern } from "@/lib/aktionen/protokolle";
import { abmeldenAktion } from "../../login/actions";
import { Formular, Absenden } from "@/components/formular";
import { Feld } from "@/components/feld";
import { Info, Kopf } from "@/components/ui";

export default async function Einstellungen() {
  const b = await requireBenutzer();
  return (
    <div className="max-w-2xl space-y-6">
      <Kopf titel="Mein Konto" />
      <section className="karte grid grid-cols-2 gap-4">
        <Info label="Name">{b.name}</Info>
        <Info label="Rolle">{ROLLE_TEXT[b.rolle]}</Info>
        <Info label="E-Mail">{b.email}</Info>
        <Info label="Zwei-Faktor-Schutz">{b.totpAktiv ? "✓ aktiv" : "nicht aktiv"}</Info>
      </section>
      <section className="karte">
        <h2 className="mb-1 text-lg font-semibold">Sachkundenachweis</h2>
        <p className="mb-3 text-sm text-slate-500">Deine Zertifikatsnummer (Kat. I nach F-Gas-Verordnung). Sie wird auf Protokollen und im Logbuch eingetragen.</p>
        <Formular action={sachkundeSpeichern} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1"><Feld name="sachkundeNr" label="Sachkunde-Nr." wert={b.sachkundeNr} /></div>
          <Absenden>Speichern</Absenden>
        </Formular>
      </section>
      <section className="karte">
        <h2 className="mb-3 text-lg font-semibold">Passwort ändern</h2>
        <Formular action={passwortAendern}>
          <Feld name="alt" label="Bisheriges Passwort" typ="password" pflicht autoComplete="current-password" />
          <Feld name="neu" label="Neues Passwort" typ="password" pflicht hinweis="Mindestens 12 Zeichen" autoComplete="new-password" />
          <Feld name="neu2" label="Neues Passwort wiederholen" typ="password" pflicht autoComplete="new-password" />
          <Absenden>Passwort ändern</Absenden>
        </Formular>
      </section>
      <section className="karte">
        <h2 className="mb-2 text-lg font-semibold">Als App aufs Handy</h2>
        <p className="text-slate-600">iPhone: in Safari auf „Teilen“ → „Zum Home-Bildschirm“. Android: in Chrome Menü ⋮ → „App installieren“.</p>
      </section>
      <form action={abmeldenAktion} className="md:hidden"><button className="btn-zweit w-full">Abmelden</button></form>
    </div>
  );
}
