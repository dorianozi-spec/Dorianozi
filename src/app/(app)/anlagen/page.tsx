// Anlagen: alle Anlagen aller Kunden, sortiert nach dem nächsten Prüf- oder Wartungstermin.
// Filter und Suche stehen in der Adresse und bleiben beim Zurückgehen erhalten.
import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { anlagenFilter, monteurBereich } from "@/lib/objektrechte";
import { datum, kundenName, ART_TEXT } from "@/lib/format";
import { anlageTermine } from "@/lib/termine";
import { Filter, Kopf, Leer, Seiten, seiteAus, StatusPunkt, Suche, type Parameter } from "@/components/ui";

export const dynamic = "force-dynamic";
const PRO_SEITE = 50;

export default async function AnlagenListe({ searchParams }: { searchParams: Promise<Parameter> }) {
  const b = await requireBenutzer();
  const roh = await searchParams;
  const filter = roh.filter === "faellig" || roh.filter === "ueberfaellig" ? roh.filter : undefined;
  const art = roh.art === "KLIMA" || roh.art === "KAELTE" || roh.art === "WAERMEPUMPE" ? roh.art : undefined;
  const q = roh.q?.trim().slice(0, 100) || undefined;
  const p: Parameter = { filter, art, q, seite: roh.seite };
  const i = q ? { contains: q, mode: "insensitive" as const } : undefined;

  const anlagen = await db.anlage.findMany({
    where: {
      ...anlagenFilter(await monteurBereich(b)), // Monteure: nur Anlagen an Standorten ihrer Einsätze
      ...(art ? { art } : {}),
      ...(i ? { OR: [{ bezeichnung: i }, { hersteller: i }, { modell: i }, { kaeltemittel: i }, { seriennummer: i }, { standort: { OR: [{ bezeichnung: i }, { ort: i }, { kunde: { OR: [{ firma: i }, { nachname: i }] } }] } }] } : {}),
    },
    include: { standort: { include: { kunde: true } } },
  });
  const alle = anlagen.map((a) => ({ a, t: anlageTermine(a) }));
  const faellig = alle.filter((x) => x.t.status === "ueberfaellig" || x.t.status === "bald");
  const ueberfaellig = alle.filter((x) => x.t.status === "ueberfaellig");
  const liste = filter === "faellig" ? faellig : filter === "ueberfaellig" ? ueberfaellig : alle;
  const naechstes = (x: (typeof liste)[number]) => Math.min(x.t.naechsteDichtheit?.getTime() ?? Infinity, x.t.naechsteWartung?.getTime() ?? Infinity);
  liste.sort((x, y) => naechstes(x) - naechstes(y));
  const { seite, seiten, skip } = seiteAus(p, liste.length, PRO_SEITE);
  const sichtbar = liste.slice(skip, skip + PRO_SEITE);

  return (
    <>
      <Kopf titel="Anlagen" unter="Sortiert nach dem nächsten Termin. Neue Anlagen legen Sie beim Kunden unter der Einsatzadresse an." />
      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Suche basis="/anlagen" p={p} platzhalter="Anlage, Kunde, Ort, Kältemittel oder Seriennummer" behalten={["filter", "art"]} />
          <Filter basis="/anlagen" p={p} schluessel="filter" label="Termine" optionen={[{ text: "Alle", anzahl: alle.length }, { wert: "faellig", text: "Fällig in 30 Tagen", anzahl: faellig.length }, { wert: "ueberfaellig", text: "Überfällig", anzahl: ueberfaellig.length }]} />
        </div>
        <Filter basis="/anlagen" p={p} schluessel="art" label="Anlagenart" optionen={[{ text: "Alle Arten" }, ...Object.entries(ART_TEXT).map(([k, v]) => ({ wert: k, text: v }))]} />
      </div>
      {sichtbar.length === 0 ? (
        <Leer>{q || filter || art ? "Keine Anlagen mit diesen Filtern." : "Noch keine Anlagen. Anlagen legen Sie beim Kunden unter einer Einsatzadresse an."}</Leer>
      ) : (
        <div className="flaeche-plan overflow-x-auto">
          <table className="tabelle">
            <thead><tr><th>Anlage</th><th>Kunde / Einsatzadresse</th><th className="hidden md:table-cell">Kältemittel</th><th>Dichtheitsprüfung</th><th>Wartung</th></tr></thead>
            <tbody>
              {sichtbar.map(({ a, t }) => (
                <tr key={a.id}>
                  <td><Link href={`/anlagen/${a.id}`} className="font-semibold text-oz-700 hover:underline">{a.bezeichnung}</Link><div className="text-sm text-slate-500">{ART_TEXT[a.art]}</div></td>
                  <td>{kundenName(a.standort.kunde)}<div className="text-sm text-slate-500">{a.standort.bezeichnung}{a.standort.ort ? `, ${a.standort.ort}` : ""}</div></td>
                  <td className="hidden md:table-cell">{a.kaeltemittel ?? "–"}{t.pruef.co2eTonnen != null ? <div className="text-sm text-slate-500">{t.pruef.co2eTonnen.toLocaleString("de-DE")} t CO₂e</div> : null}</td>
                  <td>{t.naechsteDichtheit ? <><StatusPunkt status={t.statusDichtheit} /><div className="mt-0.5 text-sm">{datum(t.naechsteDichtheit)}</div></> : <span className="text-sm text-slate-500">keine Pflicht</span>}</td>
                  <td>{t.naechsteWartung ? <><StatusPunkt status={t.statusWartung} /><div className="mt-0.5 text-sm">{datum(t.naechsteWartung)}</div></> : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Seiten basis="/anlagen" p={p} seite={seite} seiten={seiten} gesamt={liste.length} />
    </>
  );
}
