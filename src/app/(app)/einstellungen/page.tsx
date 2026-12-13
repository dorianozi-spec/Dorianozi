// Einstellungen › Mein Konto: persönliche Angaben für Protokolle, Darstellung und App. Passwort/Zwei-Faktor: Sicherheit › Mein Zugang.
import Link from "next/link";
import { requireBenutzer } from "@/lib/auth";
import { ROLLE_TEXT } from "@/lib/format";
import { sachkundeSpeichern } from "@/lib/aktionen/protokolle";
import { abmeldenAktion } from "../../login/actions";
import { Formular, Absenden } from "@/components/formular";
import { Feld } from "@/components/feld";
import { ThemaUmschalter } from "@/components/thema";
import { Abschnitt, Info, Kopf } from "@/components/ui";

export default async function Einstellungen() {
  const b = await requireBenutzer();
  return (
    <div className="max-w-3xl space-y-6">
      <Kopf titel="Mein Konto" unter="Ihre Angaben im CRM. Passwort und Zwei-Faktor-Schutz finden Sie unter Sicherheit." />
      <Abschnitt>
        <div className="grid gap-4 sm:grid-cols-3">
          <Info label="Name">{b.name}</Info>
          <Info label="Rolle">{ROLLE_TEXT[b.rolle]}</Info>
          <Info label="E-Mail">{b.email}</Info>
        </div>
        <Link href="/sicherheit" className="btn-zweit mt-4">Passwort und Zwei-Faktor-Schutz</Link>
      </Abschnitt>
      <Abschnitt titel="Sachkundenachweis">
        <p className="mb-3 text-sm text-slate-600">Ihre Zertifikatsnummer (Kat. I nach F-Gase-Verordnung). Sie wird auf Protokollen und im Logbuch eingetragen.</p>
        <Formular action={sachkundeSpeichern} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1"><Feld name="sachkundeNr" label="Sachkunde-Nr." wert={b.sachkundeNr} /></div>
          <Absenden>Speichern</Absenden>
        </Formular>
      </Abschnitt>
      <Abschnitt titel="Darstellung">
        <p className="mb-3 text-sm text-slate-600">Hell, dunkel oder automatisch wie Ihr Gerät. Gilt nur für dieses Gerät.</p>
        <ThemaUmschalter />
      </Abschnitt>
      <Abschnitt titel="Als App aufs Handy">
        <p className="text-slate-700">iPhone: in Safari auf „Teilen“ und dann „Zum Home-Bildschirm“. Android: in Chrome Menü ⋮ und dann „App installieren“.</p>
      </Abschnitt>
      <form action={abmeldenAktion} className="lg:hidden"><button className="btn-zweit w-full">Abmelden</button></form>
    </div>
  );
}
