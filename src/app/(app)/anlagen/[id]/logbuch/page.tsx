import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { imBereich, monteurBereich, sonst404 } from "@/lib/objektrechte";
import { datum, datumInput, kundenName } from "@/lib/format";
import { LOGBUCH_TEXT } from "@/lib/pdf";
import { logbuchEintragen } from "@/lib/aktionen/protokolle";
import { Formular, Absenden } from "@/components/formular";
import { Auswahl, Feld } from "@/components/feld";
import { Kopf, Leer, Zurueck } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Logbuch({ params }: { params: Promise<{ id: string }> }) {
  const b = await requireBenutzer();
  const { id } = await params;
  const a = await db.anlage.findUnique({ where: { id }, include: { standort: { include: { kunde: true } }, logbuch: { orderBy: { datum: "desc" } } } });
  if (!a) notFound();
  sonst404(imBereich(await monteurBereich(b), "standort", a.standortId));
  const summe = (art: string) => a.logbuch.filter((e) => e.art === art).reduce((s, e) => s + (e.mengeKg ?? 0), 0);

  return (
    <>
      <Zurueck href={`/anlagen/${id}`} text={a.bezeichnung} />
      <Kopf titel="Anlagen-Logbuch" unter={`${kundenName(a.standort.kunde)} · ${a.bezeichnung} · ${a.kaeltemittel ?? "Kältemittel ?"} · ${a.fuellmengeKg?.toLocaleString("de-DE") ?? "?"} kg`}>
        <a href={`/api/anlagen/${id}/logbuch-pdf`} className="btn-primaer">Logbuch als PDF</a>
      </Kopf>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="karte"><div className="text-2xl font-semibold">{a.logbuch.length}</div><div className="text-sm text-slate-500">Einträge</div></div>
        <div className="karte"><div className="text-2xl font-semibold">{summe("NACHFUELLUNG").toLocaleString("de-DE")} kg</div><div className="text-sm text-slate-500">nachgefüllt</div></div>
        <div className="karte"><div className="text-2xl font-semibold">{summe("RUECKGEWINNUNG").toLocaleString("de-DE")} kg</div><div className="text-sm text-slate-500">zurückgewonnen</div></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="karte overflow-x-auto lg:col-span-2">
          {a.logbuch.length === 0 ? <Leer>Noch keine Einträge. Sie entstehen automatisch mit jedem Protokoll.</Leer> : (
            <table className="tabelle">
              <thead><tr><th>Datum</th><th>Art</th><th>Beschreibung</th><th>Menge</th><th>Von</th></tr></thead>
              <tbody>
                {a.logbuch.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{datum(e.datum)}</td>
                    <td>{LOGBUCH_TEXT[e.art]}</td>
                    <td>{e.text}{e.protokollNr && <span className="text-xs text-slate-500"> (Prot. {e.protokollNr})</span>}</td>
                    <td className="whitespace-nowrap">{e.mengeKg != null ? `${e.mengeKg.toLocaleString("de-DE")} kg` : ""}</td>
                    <td>{e.personName}{e.sachkundeNr && <div className="text-xs text-slate-500">SK {e.sachkundeNr}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="karte">
          <h2 className="mb-3 font-semibold">Eintrag von Hand</h2>
          <Formular action={logbuchEintragen.bind(null, id)}>
            <Feld name="datum" label="Datum" typ="date" wert={datumInput(new Date())} />
            <Auswahl name="art" label="Art" wert="SONSTIGES" optionen={Object.entries(LOGBUCH_TEXT) as [string, string][]} />
            <Feld name="mengeKg" label="Kältemittel-Menge (kg)" hinweis="nur bei Nachfüllung / Rückgewinnung" />
            <Feld name="text" label="Beschreibung" pflicht />
            <Absenden>Eintragen</Absenden>
          </Formular>
          <p className="mt-3 text-xs text-slate-500">Tipp: Protokolle erzeugen ihre Logbuch-Einträge automatisch. <Link href={`/anlagen/${id}`} className="text-oz-600">Zur Anlage</Link></p>
        </section>
      </div>
    </>
  );
}
