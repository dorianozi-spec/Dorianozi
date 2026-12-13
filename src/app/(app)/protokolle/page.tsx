import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { monteurBereich, protokollFilter } from "@/lib/objektrechte";
import { DEFINITIONEN, TYP_REIHENFOLGE, nummerText, type ProtokollTyp } from "@/lib/protokolle";
import { datum, kundenName } from "@/lib/format";
import { Kopf, Leer } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ProtokollListe({ searchParams }: { searchParams: Promise<{ typ?: string }> }) {
  const b = await requireBenutzer();
  const typ = (await searchParams).typ as ProtokollTyp | undefined;
  const liste = await db.protokolleintrag.findMany({
    // Monteure: eigene Protokolle und die an Standorten ihrer Einsätze
    where: { AND: [typ && DEFINITIONEN[typ] ? { typ } : {}, protokollFilter(b, await monteurBereich(b))] },
    orderBy: { datum: "desc" },
    take: 200,
    include: { standort: { include: { kunde: true } }, anlage: true },
  });
  const chip = (aktiv: boolean) => `rounded-full px-3 py-1 text-sm ${aktiv ? "bg-oz-600 text-white" : "bg-flaeche border border-slate-300"}`;
  return (
    <>
      <Kopf titel="Protokolle" unter="Neue Protokolle legst du bei der Anlage an (oder beim Standort für Arbeitsberichte)." />
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="/protokolle" className={chip(!typ)}>Alle</Link>
        {TYP_REIHENFOLGE.map((t) => <Link key={t} href={`/protokolle?typ=${t}`} className={chip(typ === t)}>{DEFINITIONEN[t].kurz}</Link>)}
      </div>
      {liste.length === 0 ? <Leer>Noch keine Protokolle.</Leer> : (
        <div className="karte overflow-x-auto p-0">
          <table className="tabelle">
            <thead><tr><th>Nr.</th><th>Datum</th><th>Art</th><th>Kunde / Anlage</th><th className="hidden sm:table-cell">Ergebnis</th><th className="hidden sm:table-cell">Monteur</th></tr></thead>
            <tbody>
              {liste.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td><Link href={`/protokolle/${p.id}`} className="font-medium text-oz-700 hover:underline">{nummerText(p.nummer, p.datum)}</Link></td>
                  <td>{datum(p.datum)}</td>
                  <td>{DEFINITIONEN[p.typ as ProtokollTyp].kurz}</td>
                  <td>{kundenName(p.standort.kunde)}<div className="text-xs text-slate-500">{p.anlage?.bezeichnung ?? p.standort.bezeichnung}</div></td>
                  <td className={`hidden sm:table-cell ${p.ergebnis && /undicht|Mängel|Folge/.test(p.ergebnis) ? "text-red-700" : ""}`}>{p.ergebnis ?? "–"}</td>
                  <td className="hidden sm:table-cell">{p.monteurName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
