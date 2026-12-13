import Link from "next/link";
import { notFound } from "next/navigation";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { darfProtokoll, sonst404 } from "@/lib/objektrechte";
import { belegNeu } from "@/lib/aktionen/belege";
import { ladeProtokoll } from "@/lib/protokoll-laden";
import { DEFINITIONEN, nummerText, wertText, type MaterialZeile } from "@/lib/protokolle";
import { datum, kundenName } from "@/lib/format";
import { Kopf, Zurueck } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ProtokollAnsicht({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ neu?: string }> }) {
  const benutzer = await requireBenutzer();
  const { id } = await params;
  const { neu } = await searchParams;
  const p = await ladeProtokoll(id);
  if (!p) notFound();
  sonst404(await darfProtokoll(benutzer, p)); // Monteure: eigene und die ihrer Einsätze
  const def = DEFINITIONEN[p.typ];
  const zurueck = p.anlage ? { href: `/anlagen/${p.anlage.id}`, text: p.anlage.bezeichnung } : { href: `/standorte/${p.standortId}`, text: p.standort.bezeichnung };
  const rot = (v: unknown) => v === "mangel" || v === "undicht";

  return (
    <div className="max-w-3xl">
      <Zurueck {...zurueck} />
      {neu && <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-800">✓ Protokoll gespeichert{p.anlage ? ", Logbuch und Termine sind aktualisiert" : ""}.</div>}
      <Kopf titel={def.titel} unter={`${nummerText(p.nummer, p.datum)} · ${datum(p.datum)} · ${kundenName(p.kunde)} · ${p.standort.bezeichnung}${p.anlage ? ` · ${p.anlage.bezeichnung}` : ""}`}>
        <a href={`/api/protokolle/${p.id}/pdf`} className="btn-primaer">PDF herunterladen</a>
        {DARF_BEARBEITEN.includes(benutzer.rolle) && (
          <form action={belegNeu}><input type="hidden" name="art" value="RECHNUNG" /><input type="hidden" name="protokollId" value={p.id} /><button className="btn-zweit" title="Arbeitszeit, Fahrzeit und Material werden übernommen">→ Rechnung daraus erstellen</button></form>
        )}
      </Kopf>

      {p.ergebnis && (
        <div className={`mb-4 rounded-lg p-3 font-medium ${/undicht|Mängel|Folge/.test(p.ergebnis) ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>
          Ergebnis: {p.ergebnis}
          {p.ergebnis === "undicht" && <div className="text-sm font-normal">Nach der Reparatur ist innerhalb eines Monats eine Nachprüfung nötig.</div>}
        </div>
      )}

      <div className="space-y-4">
        {def.abschnitte.map((ab) => (
          <section key={ab.titel} className="karte">
            <h2 className="mb-2 font-semibold">{ab.titel}</h2>
            <dl className="divide-y divide-slate-100">
              {ab.felder.map((f) =>
                f.typ === "material" ? (
                  ((p.werte[f.key] as MaterialZeile[]) ?? []).map((m, i) => (
                    <div key={i} className="flex justify-between py-1.5"><dt>{m.bez}</dt><dd>{m.menge} {m.einheit}</dd></div>
                  ))
                ) : (
                  <div key={f.key} className="flex justify-between gap-4 py-1.5">
                    <dt className="text-slate-600">{f.label}</dt>
                    <dd className={`whitespace-pre-line text-right ${rot(p.werte[f.key]) ? "font-medium text-red-700" : ""}`}>{wertText(f, p.werte[f.key])}</dd>
                  </div>
                ),
              )}
            </dl>
          </section>
        ))}
        <section className="karte grid gap-4 sm:grid-cols-2">
          <div>
            <div className="label">Unterschrift Kunde{p.unterzeichner ? `: ${p.unterzeichner}` : ""}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.sigKunde ? <img src={p.sigKunde} alt="Unterschrift Kunde" className="h-20 rounded border" /> : p.einsatzId ? <a href={`/plantafel/${p.einsatzId}`} className="text-amber-700 hover:underline">folgt beim Abschluss des Einsatzes →</a> : <span className="text-slate-500">nicht unterschrieben</span>}
          </div>
          <div>
            <div className="label">Unterschrift Monteur: {p.monteurName}{p.sachkundeNr ? ` (SK-Nr. ${p.sachkundeNr})` : ""}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.sigMonteur && <img src={p.sigMonteur} alt="Unterschrift Monteur" className="h-20 rounded border" />}
          </div>
        </section>
        {p.anlage && <Link href={`/anlagen/${p.anlage.id}/logbuch`} className="btn-zweit">Zum Anlagen-Logbuch</Link>}
      </div>
    </div>
  );
}
