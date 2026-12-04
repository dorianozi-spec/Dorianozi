import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { datum, datumInput } from "@/lib/format";
import { euro } from "@/lib/stamm";
import { AUSGABE_KATEGORIEN } from "@/lib/kalkulation";
import { ausgabeSpeichern, ausgabeBezahlt, ausgabeLoeschen } from "@/lib/aktionen/projekte";
import { Formular, Absenden } from "@/components/formular";
import { Kopf, Zurueck, Leer } from "@/components/ui";

export const dynamic = "force-dynamic";


export default async function Ausgaben({ searchParams }: { searchParams: Promise<{ projekt?: string; monat?: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const sp = await searchParams;
  const m = sp.monat && /^\d{4}-\d{2}$/.test(sp.monat) ? sp.monat : null;
  const where = m ? { datum: { gte: new Date(`${m}-01T00:00:00Z`), lt: new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1)) } } : {};
  const [liste, projekte] = await Promise.all([
    db.ausgabe.findMany({ where, include: { projekt: true }, orderBy: { datum: "desc" }, take: 300 }),
    db.projekt.findMany({ where: { status: { notIn: ["VERLOREN"] } }, orderBy: { nummer: "desc" }, select: { id: true, nummer: true, titel: true } }),
  ]);
  const ki = Boolean(process.env.ANTHROPIC_API_KEY);
  return (
    <>
      <Zurueck href="/finanzen" text="Finanzen" />
      <Kopf titel="Ausgaben & Eingangsrechnungen" unter={`${liste.length} Belege · ${euro(liste.reduce((s, a) => s + a.netto, 0))} netto${m ? ` im ${m}` : ""}`}>
        <Link href="/finanzen/ausgaben/scan" className="btn-primaer">{ki ? "📷 Rechnung scannen (KI)" : "📷 Beleg hochladen"}</Link>
        <a href={`/api/export/lexware${m ? `?monat=${m}` : ""}`} className="btn-zweit">Export für Lexware</a>
      </Kopf>
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="karte lg:order-2">
          <h2 className="mb-3 font-semibold">Neue Ausgabe</h2>
          <Formular action={ausgabeSpeichern.bind(null, null)} className="grid grid-cols-2 gap-3">
            <label className="col-span-2"><span className="label">Lieferant *</span><input name="lieferant" required list="lieferanten" className="feld" /></label>
            <datalist id="lieferanten">{[...new Set(liste.map((a) => a.lieferant))].map((l) => <option key={l} value={l} />)}</datalist>
            <label><span className="label">Datum</span><input type="date" name="datum" defaultValue={datumInput(new Date())} className="feld" /></label>
            <label><span className="label">Rechnungs-Nr.</span><input name="rechnungsNr" className="feld" /></label>
            <label><span className="label">Netto €</span><input name="netto" inputMode="decimal" className="feld text-right" /></label>
            <label><span className="label">oder Brutto €</span><input name="brutto" inputMode="decimal" className="feld text-right" /></label>
            <label><span className="label">MwSt.</span><select name="mwstSatz" className="feld"><option value="19">19 %</option><option value="7">7 %</option><option value="0">0 %</option></select></label>
            <label><span className="label">Kategorie</span><select name="kategorie" className="feld">{AUSGABE_KATEGORIEN.map((k) => <option key={k}>{k}</option>)}</select></label>
            <label className="col-span-2"><span className="label">Projekt</span>
              <select name="projektId" defaultValue={sp.projekt ?? ""} className="feld"><option value="">–</option>{projekte.map((p) => <option key={p.id} value={p.id}>#{p.nummer} {p.titel}</option>)}</select>
            </label>
            <label className="col-span-2 flex items-center gap-2"><input type="checkbox" name="bezahlt" className="h-5 w-5" /> schon bezahlt</label>
            <div className="col-span-2"><Absenden className="btn-primaer w-full">Speichern</Absenden></div>
          </Formular>
        </section>
        <section className="karte overflow-x-auto p-0 lg:order-1 lg:col-span-2">
          {liste.length === 0 ? <div className="p-6"><Leer>Noch keine Ausgaben erfasst.</Leer></div> : (
            <table className="tabelle">
              <thead><tr><th>Datum</th><th>Lieferant</th><th>Kategorie</th><th className="text-right">Netto</th><th className="text-right">Brutto</th><th></th></tr></thead>
              <tbody>
                {liste.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap">{datum(a.datum)}</td>
                    <td><Link href={`/finanzen/ausgaben/${a.id}`} className="font-medium text-oz-700 hover:underline">{a.datei ? "📎 " : ""}{a.lieferant}</Link><div className="text-xs text-slate-500">{[a.rechnungsNr, a.projekt && `#${a.projekt.nummer} ${a.projekt.titel}`].filter(Boolean).join(" · ")}</div></td>
                    <td>{a.kategorie}</td>
                    <td className="text-right tabular-nums">{euro(a.netto)}</td>
                    <td className="text-right tabular-nums">{euro(a.brutto)}</td>
                    <td className="whitespace-nowrap text-right">
                      {a.bezahlt ? <span className="text-xs text-emerald-700">✓ bezahlt</span> : <form action={ausgabeBezahlt.bind(null, a.id)} className="inline"><button className="text-xs text-oz-600 hover:underline">bezahlt?</button></form>}
                      {a.exportiertAm && <span className="ml-2 text-xs text-slate-400" title={`exportiert ${datum(a.exportiertAm)}`}>⇪</span>}
                      <form action={ausgabeLoeschen.bind(null, a.id)} className="ml-2 inline"><button className="text-slate-300 hover:text-red-600" aria-label="löschen">✕</button></form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
