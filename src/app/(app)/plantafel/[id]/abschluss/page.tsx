import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { darfEinsatz, sonst404 } from "@/lib/objektrechte";
import { kundenName } from "@/lib/format";
import { mappenStand } from "@/lib/mappe";
import { DEFINITIONEN, nummerText } from "@/lib/protokolle";
import { einsatzAbschliessen } from "@/lib/aktionen/team";
import { Formular, Absenden } from "@/components/formular";
import { Unterschrift } from "@/components/unterschrift";
import { Kopf, Zurueck } from "@/components/ui";

export const dynamic = "force-dynamic";

const SMILEYS = [["1", "😞", "schlecht"], ["2", "🙁", "mäßig"], ["3", "😐", "okay"], ["4", "🙂", "gut"], ["5", "😀", "super"]] as const;

export default async function Abschluss({ params }: { params: Promise<{ id: string }> }) {
  const b = await requireBenutzer();
  const { id } = await params;
  const e = await db.einsatz.findUnique({ where: { id }, include: { standort: { include: { kunde: true } } } });
  if (!e) notFound();
  sonst404(await darfEinsatz(b, id));
  if (e.abgeschlossenAm) redirect(`/plantafel/${id}`);
  const mappe = await mappenStand(id, e.protokolle);
  if (mappe.offen.length || !mappe.protokolle.length) redirect(`/plantafel/${id}`);
  return (
    <div className="max-w-2xl">
      <Zurueck href={`/plantafel/${id}`} text="Auftragsmappe" />
      <Kopf titel="Abschluss & Unterschrift" unter={e.standort ? `${kundenName(e.standort.kunde)} · ${e.standort.bezeichnung}` : e.titel} />
      <Formular action={einsatzAbschliessen.bind(null, id)} className="space-y-4">
        <section className="karte">
          <h2 className="mb-2 text-lg font-semibold">Mit Ihrer Unterschrift bestätigen Sie:</h2>
          <ul className="divide-y divide-slate-100">
            {mappe.protokolle.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <span><span className="mr-2 text-emerald-600">✓</span>{DEFINITIONEN[p.typ].kurz}{p.anlage ? ` · ${p.anlage.bezeichnung}` : ""}</span>
                <Link href={`/protokolle/${p.id}`} target="_blank" className="shrink-0 text-sm text-oz-700 hover:underline">{nummerText(p.nummer, p.datum)}{p.ergebnis ? ` · ${p.ergebnis}` : ""}</Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="karte">
          <h2 className="mb-1 text-lg font-semibold">Wie zufrieden sind Sie mit uns?</h2>
          <p className="mb-3 text-sm text-slate-500">Freiwillig – hilft uns, besser zu werden.</p>
          <div className="grid grid-cols-5 gap-2">
            {SMILEYS.map(([v, s, t]) => (
              <label key={v} className="cursor-pointer">
                <input type="radio" name="bewertung" value={v} className="peer sr-only" />
                <span className="flex flex-col items-center rounded-xl border-2 border-slate-200 py-2 text-3xl peer-checked:border-oz-600 peer-checked:bg-oz-50">{s}<span className="mt-1 text-xs text-slate-600">{t}</span></span>
              </label>
            ))}
          </div>
          <input name="bewertungText" placeholder="Möchten Sie uns noch etwas sagen? (optional)" className="feld mt-3" />
        </section>
        <section className="karte space-y-4">
          <label className="block"><span className="label">Name des Kunden *</span><input name="unterzeichner" required className="feld" autoComplete="off" /></label>
          <Unterschrift name="unterschriftKunde" label="Unterschrift Kunde" />
          <Unterschrift name="unterschriftMonteur" label={`Unterschrift Monteur (${b.name})`} />
        </section>
        <Absenden className="btn-primaer w-full py-3 text-lg">Unterschreiben & abschließen</Absenden>
      </Formular>
    </div>
  );
}
