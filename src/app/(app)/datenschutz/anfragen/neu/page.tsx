// Neue Datenschutz-Anfrage erfassen. Die Frist (1 Monat) berechnet das CRM selbst.
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { kundenName } from "@/lib/format";
import { Abschnitt, Kopf, Zurueck, type Parameter } from "@/components/ui";
import { Absenden, Formular } from "@/components/formular";
import { Feld, Textfeld } from "@/components/feld";
import { anfrageAnlegen } from "@/lib/aktionen/datenschutz";
import { ART_TEXT, KANAELE } from "@/lib/datenschutz/texte";
import type { DsArt } from "@prisma/client";

export const dynamic = "force-dynamic";

export default async function NeueAnfrage({ searchParams }: { searchParams: Promise<Parameter> }) {
  await requireBenutzer(NUR_ADMIN);
  const p = await searchParams;
  const kunde = p.kunde ? await db.kunde.findUnique({ where: { id: p.kunde }, select: { id: true, typ: true, firma: true, vorname: true, nachname: true, kundennummer: true } }) : null;
  const art = p.art && p.art in ART_TEXT ? (p.art as DsArt) : undefined;
  return (
    <>
      <Zurueck href="/datenschutz/anfragen" text="Anfragen" />
      <Kopf titel="Neue Anfrage erfassen" unter="Eintragen, sobald eine Person schreibt oder anruft, egal in welcher Form. Ab dem Eingangsdatum läuft die Frist." />
      <Abschnitt>
        <Formular action={anfrageAnlegen} className="grid gap-4 sm:grid-cols-2">
          {kunde && <input type="hidden" name="kundeId" value={kunde.id} />}
          {kunde && <p className="hinweis-info sm:col-span-2">Für Kunde {kunde.kundennummer} ({kundenName(kunde)})</p>}
          <label className="block sm:col-span-2">
            <span className="label">Was möchte die Person? <span className="text-red-600">*</span></span>
            <select name="art" defaultValue={art ?? ""} required className="feld">
              <option value="" disabled>Bitte wählen</option>
              {(Object.keys(ART_TEXT) as DsArt[]).map((a) => <option key={a} value={a}>{ART_TEXT[a].kurz} ({ART_TEXT[a].artikel}): {ART_TEXT[a].erklaerung}</option>)}
            </select>
          </label>
          <Feld name="name" label="Name der Person" wert={kunde ? kundenName(kunde) : ""} pflicht autoComplete="off" />
          <Feld name="kontakt" label="Wie erreichbar? (E-Mail, Telefon oder Anschrift)" hinweis="Antworten nur an eine Adresse schicken, die zu unseren gespeicherten Daten passt." />
          <label className="block">
            <span className="label">Eingegangen per <span className="text-red-600">*</span></span>
            <select name="kanal" required defaultValue="" className="feld">
              <option value="" disabled>Bitte wählen</option>
              {KANAELE.map((k) => <option key={k}>{k}</option>)}
            </select>
          </label>
          <Feld name="eingangAm" label="Eingangsdatum" typ="date" wert={new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })} hinweis="Ab hier läuft die Frist von einem Monat." />
          <div className="sm:col-span-2"><Textfeld name="angaben" label="Was genau wurde verlangt? (kurz)" hinweis="Keine Kopien von Ausweisen speichern." /></div>
          <div className="sm:col-span-2"><Absenden>Anfrage anlegen</Absenden></div>
        </Formular>
      </Abschnitt>
    </>
  );
}
