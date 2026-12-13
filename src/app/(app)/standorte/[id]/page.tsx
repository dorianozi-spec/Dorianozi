import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { darfStandort, sonst404 } from "@/lib/objektrechte";
import { decryptFields, VERSCHLUESSELT } from "@/lib/crypto";
import { datum, kundenName, ART_TEXT } from "@/lib/format";
import { anlageTermine } from "@/lib/termine";
import { standortLoeschen } from "@/lib/aktionen/standorte";
import { LoeschenKnopf } from "@/components/formular";
import { Info, Kopf, Leer, StatusPunkt, Zurueck } from "@/components/ui";
import { DEFINITIONEN, nummerText, type ProtokollTyp } from "@/lib/protokolle";
import { LoeschSperreHinweis } from "@/components/loeschsperre-hinweis";

export const dynamic = "force-dynamic";

export default async function StandortDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ loeschen?: string; bis?: string }> }) {
  const hinweis = await searchParams;
  const b = await requireBenutzer();
  const { id } = await params;
  const roh = await db.standort.findUnique({ where: { id }, include: { kunde: true, anlagen: { orderBy: { bezeichnung: "asc" } }, protokolle: { orderBy: { datum: "desc" }, take: 8, include: { anlage: true } } } });
  if (!roh) notFound();
  sonst404(await darfStandort(b, id)); // Monteure: nur Standorte ihrer Einsätze
  const s = decryptFields(roh, VERSCHLUESSELT.standort);
  const bearbeiten = b.rolle !== "MONTEUR";
  const adresse = [s.strasse, [s.plz, s.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  return (
    <>
      <Zurueck href={`/kunden/${s.kundeId}?tab=einsatzadressen`} text={kundenName(roh.kunde)} kette={[{ href: "/kunden", text: "Kunden" }, { href: `/kunden/${s.kundeId}?tab=einsatzadressen`, text: kundenName(roh.kunde) }]} aktuell={s.bezeichnung} />
      <LoeschSperreHinweis p={hinweis} was="fgas" />
      <Kopf titel={s.bezeichnung} unter={<><span className="font-semibold text-slate-700">Einsatzadresse</span> · {adresse || "Keine Adresse"}</>}>
        {adresse && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adresse)}`} target="_blank" rel="noreferrer" className="btn-zweit">Navigation</a>}
        <Link href={`/standorte/${id}/arbeitsbericht`} className="btn-zweit">+ Arbeitsbericht</Link>
        {bearbeiten && <Link href={`/standorte/${id}/bearbeiten`} className="btn-zweit">Bearbeiten</Link>}
        {bearbeiten && <Link href={`/standorte/${id}/anlagen/neu`} className="btn-primaer">+ Anlage</Link>}
      </Kopf>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="karte lg:col-span-2">
          <h2 className="mb-3 text-lg font-semibold">Anlagen ({roh.anlagen.length})</h2>
          {roh.anlagen.length === 0 ? (
            <Leer>Noch keine Anlage erfasst.</Leer>
          ) : (
            <div className="overflow-x-auto">
              <table className="tabelle">
                <thead><tr><th>Anlage</th><th>Kältemittel</th><th>Nächste Dichtheitsprüfung</th><th>Nächste Wartung</th></tr></thead>
                <tbody>
                  {roh.anlagen.map((a) => {
                    const t = anlageTermine(a);
                    return (
                      <tr key={a.id}>
                        <td><Link href={`/anlagen/${a.id}`} className="font-medium text-oz-700 hover:underline">{a.bezeichnung}</Link><div className="text-xs text-slate-500">{ART_TEXT[a.art]}</div></td>
                        <td>{a.kaeltemittel ?? "–"}{a.fuellmengeKg != null ? ` · ${a.fuellmengeKg.toLocaleString("de-DE")} kg` : ""}</td>
                        <td>{t.naechsteDichtheit ? <><StatusPunkt status={t.statusDichtheit} /> {datum(t.naechsteDichtheit)}</> : <span className="text-slate-500">keine Pflicht</span>}</td>
                        <td>{t.naechsteWartung ? <><StatusPunkt status={t.statusWartung} /> {datum(t.naechsteWartung)}</> : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        {roh.protokolle.length > 0 && (
          <section className="karte lg:col-span-2">
            <h2 className="mb-3 text-lg font-semibold">Letzte Protokolle</h2>
            <ul className="divide-y divide-slate-100">
              {roh.protokolle.map((p) => (
                <li key={p.id}>
                  <Link href={`/protokolle/${p.id}`} className="flex justify-between gap-3 py-2.5 hover:bg-slate-50">
                    <span>{DEFINITIONEN[p.typ as ProtokollTyp].kurz}{p.anlage ? ` · ${p.anlage.bezeichnung}` : ""}</span>
                    <span className="text-sm text-slate-500">{datum(p.datum)} · {nummerText(p.nummer, p.datum)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <aside className="space-y-6 lg:col-start-3 lg:row-start-1">
          <section className="karte space-y-3">
            <h2 className="text-lg font-semibold">Vor Ort</h2>
            <Info label="Ansprechpartner">{s.kontaktVorOrt}</Info>
            <Info label="Telefon">{s.telefonVorOrt && <a href={`tel:${s.telefonVorOrt}`} className="text-oz-700 hover:underline">{s.telefonVorOrt}</a>}</Info>
            <Info label="Zugang">{s.zugangsinfo}</Info>
            <Info label="Notizen">{s.notizen}</Info>
          </section>
          {bearbeiten && (
            <LoeschenKnopf action={standortLoeschen.bind(null, id)} frage={`Standort „${s.bezeichnung}“ mit allen Anlagen löschen?`}>Standort löschen</LoeschenKnopf>
          )}
        </aside>
      </div>
    </>
  );
}
