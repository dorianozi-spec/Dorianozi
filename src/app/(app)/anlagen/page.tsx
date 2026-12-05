import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { datum, kundenName, ART_TEXT } from "@/lib/format";
import { anlageTermine } from "@/lib/termine";
import { Kopf, Leer, StatusPunkt } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function AnlagenListe({ searchParams }: { searchParams: Promise<{ filter?: string; art?: string }> }) {
  await requireBenutzer();
  const { filter, art } = await searchParams;
  const roh = await db.anlage.findMany({
    where: art === "KLIMA" || art === "KAELTE" || art === "WAERMEPUMPE" ? { art } : undefined,
    include: { standort: { include: { kunde: true } } },
  });
  let liste = roh.map((a) => ({ a, t: anlageTermine(a) }));
  if (filter === "faellig") liste = liste.filter((x) => x.t.status === "ueberfaellig" || x.t.status === "bald");
  const naechstes = (x: (typeof liste)[number]) =>
    Math.min(x.t.naechsteDichtheit?.getTime() ?? Infinity, x.t.naechsteWartung?.getTime() ?? Infinity);
  liste.sort((x, y) => naechstes(x) - naechstes(y));

  const link = (f?: string, a?: string) => {
    const p = new URLSearchParams();
    if (f) p.set("filter", f);
    if (a) p.set("art", a);
    return `/anlagen${p.size ? `?${p}` : ""}`;
  };
  const chip = (aktiv: boolean) => `rounded-full px-3 py-1 text-sm ${aktiv ? "bg-oz-600 text-white" : "bg-flaeche border border-slate-300"}`;

  return (
    <>
      <Kopf titel="Anlagen" unter="Sortiert nach dem nächsten Termin" />
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href={link(undefined, art)} className={chip(!filter)}>Alle</Link>
        <Link href={link("faellig", art)} className={chip(filter === "faellig")}>Nur fällige</Link>
        <span className="mx-2" />
        <Link href={link(filter)} className={chip(!art)}>Alle Arten</Link>
        {Object.entries(ART_TEXT).map(([k, v]) => <Link key={k} href={link(filter, k)} className={chip(art === k)}>{v}</Link>)}
      </div>
      {liste.length === 0 ? (
        <Leer>Keine Anlagen gefunden. Anlagen legen Sie beim Kunden unter einem Standort an.</Leer>
      ) : (
        <div className="karte overflow-x-auto p-0">
          <table className="tabelle">
            <thead><tr><th>Anlage</th><th>Kunde / Standort</th><th>Kältemittel</th><th>Dichtheitsprüfung</th><th>Wartung</th></tr></thead>
            <tbody>
              {liste.map(({ a, t }) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td><Link href={`/anlagen/${a.id}`} className="font-medium text-oz-700 hover:underline">{a.bezeichnung}</Link><div className="text-xs text-slate-500">{ART_TEXT[a.art]}</div></td>
                  <td>{kundenName(a.standort.kunde)}<div className="text-xs text-slate-500">{a.standort.bezeichnung}{a.standort.ort ? `, ${a.standort.ort}` : ""}</div></td>
                  <td>{a.kaeltemittel ?? "–"}{t.pruef.co2eTonnen != null ? <div className="text-xs text-slate-500">{t.pruef.co2eTonnen.toLocaleString("de-DE")} t CO₂e</div> : null}</td>
                  <td>{t.naechsteDichtheit ? <><StatusPunkt status={t.statusDichtheit} /><div className="text-xs">{datum(t.naechsteDichtheit)}</div></> : <span className="text-xs text-slate-400">keine Pflicht</span>}</td>
                  <td>{t.naechsteWartung ? <><StatusPunkt status={t.statusWartung} /><div className="text-xs">{datum(t.naechsteWartung)}</div></> : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
