// Pflichtprotokolle eines Auftrags als Checkliste – auf Auftrags- und Einsatzseite.
import Link from "next/link";
import { db } from "@/lib/db";
import { pflichtStand } from "@/lib/pflicht";
import { DEFINITIONEN, nummerText } from "@/lib/protokolle";

export async function PflichtListe({ projektId, standortId, kompakt }: { projektId: string; standortId: string | null; kompakt?: boolean }) {
  const stand = await pflichtStand(projektId);
  if (!stand.length) return null;
  const anlagen = standortId ? await db.anlage.findMany({ where: { standortId }, select: { id: true, bezeichnung: true } }) : [];
  const offen = stand.filter((x) => !x.protokoll).length;
  return (
    <section className={`karte ${offen ? "border-amber-300" : "border-emerald-300"}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">Pflichtprotokolle F-Gase-VO</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${offen ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800"}`}>{offen ? `${offen} offen` : "✓ vollständig"}</span>
      </div>
      <ul className="space-y-2">
        {stand.map(({ typ, protokoll }) => {
          const def = DEFINITIONEN[typ];
          return (
            <li key={typ} className="flex flex-wrap items-center gap-2 text-sm">
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${protokoll ? "bg-emerald-600 text-white" : "border-2 border-amber-400"}`}>{protokoll ? "✓" : ""}</span>
              <span className="font-medium">{def.kurz}</span>
              {protokoll ? (
                <Link href={`/protokolle/${protokoll.id}`} className="text-slate-500 hover:underline">{nummerText(protokoll.nummer, protokoll.datum)} · {protokoll.monteurName} · {protokoll.datum.toLocaleDateString("de-DE")}</Link>
              ) : !standortId ? (
                <span className="text-xs text-slate-500">Zuerst einen Standort im Auftrag hinterlegen.</span>
              ) : def.braucheAnlage ? (
                anlagen.length ? anlagen.map((a) => <Link key={a.id} href={`/anlagen/${a.id}/protokoll?typ=${typ}&projekt=${projektId}`} className="rounded-md bg-oz-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-oz-700">ausfüllen{anlagen.length > 1 ? `: ${a.bezeichnung}` : ""}</Link>)
                  : <Link href={`/standorte/${standortId}/anlagen/neu`} className="text-xs text-oz-600 hover:underline">zuerst Anlage anlegen →</Link>
              ) : (
                <Link href={`/standorte/${standortId}/arbeitsbericht?projekt=${projektId}`} className="rounded-md bg-oz-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-oz-700">ausfüllen</Link>
              )}
            </li>
          );
        })}
      </ul>
      {!kompakt && offen > 0 && <p className="mt-3 text-xs text-slate-500">Der Auftrag kann erst auf „Erledigt“ gesetzt werden, wenn alle Pflichtprotokolle vorliegen.</p>}
    </section>
  );
}
