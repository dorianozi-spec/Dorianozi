// Kunden: zentrale Liste. Suche, Filter, Sortierung und Seite stehen in der Adresse (bleiben beim Zurückgehen erhalten).
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { kundenFilter, monteurBereich } from "@/lib/objektrechte";
import { kundenName } from "@/lib/format";
import { Chip, Filter, Kopf, Leer, Seiten, seiteAus, SortKopf, Suche, type Parameter } from "@/components/ui";
import { Zeichen } from "@/components/symbole";

export const dynamic = "force-dynamic";
const PRO_SEITE = 50;
const SORTIERUNG: Record<string, Prisma.KundeOrderByWithRelationInput[]> = {
  "nr-auf": [{ kundennummer: "asc" }], "nr-ab": [{ kundennummer: "desc" }],
  "name-auf": [{ firma: "asc" }, { nachname: "asc" }], "name-ab": [{ firma: "desc" }, { nachname: "desc" }],
  "ort-auf": [{ ort: "asc" }], "ort-ab": [{ ort: "desc" }],
};

export default async function KundenListe({ searchParams }: { searchParams: Promise<Parameter> }) {
  const b = await requireBenutzer();
  const roh = await searchParams;
  const q = roh.q?.trim().slice(0, 100) || undefined;
  const typ = roh.typ === "PRIVAT" || roh.typ === "GEWERBE" ? roh.typ : undefined;
  const sort = roh.sort && SORTIERUNG[roh.sort] ? roh.sort : undefined;
  const p: Parameter = { q, typ, sort, seite: roh.seite };

  const suche: Prisma.KundeWhereInput = {};
  if (q) {
    const i = { contains: q, mode: "insensitive" as const };
    suche.OR = [{ firma: i }, { nachname: i }, { vorname: i }, { ort: i }, { plz: { startsWith: q } }, { standorte: { some: { OR: [{ ort: i }, { bezeichnung: i }, { strasse: i }] } } }];
    if (/^\d{1,9}$/.test(q)) suche.OR.push({ kundennummer: Number(q) });
  }
  // Monteure: nur Kunden ihrer eigenen Einsätze (Rechte pro Datensatz)
  const bereich = kundenFilter(await monteurBereich(b));
  const where: Prisma.KundeWhereInput = { AND: [suche, bereich], ...(typ ? { typ } : {}) };
  const [gesamt, zaehler] = await Promise.all([db.kunde.count({ where }), db.kunde.groupBy({ by: ["typ"], where: { AND: [suche, bereich] }, _count: true })]);
  const { seite, seiten, skip } = seiteAus(p, gesamt, PRO_SEITE);
  const kunden = await db.kunde.findMany({
    where, orderBy: SORTIERUNG[sort ?? "nr-ab"], skip, take: PRO_SEITE,
    include: { _count: { select: { standorte: true } }, projekte: { where: { status: { in: ["AUFTRAG", "IN_ARBEIT"] } }, select: { id: true } }, standorte: { select: { _count: { select: { anlagen: true } } } } },
  });
  const anzahl = (t: string) => zaehler.find((z) => z.typ === t)?._count ?? 0;

  return (
    <>
      <Kopf titel="Kunden" unter={`${gesamt} ${gesamt === 1 ? "Kunde" : "Kunden"}${q ? ` für „${q}“` : ""}`}>
        {b.rolle !== "MONTEUR" && <Link href="/kunden/neu" className="btn-primaer"><Zeichen name="plus" className="h-4 w-4" />Neuer Kunde</Link>}
      </Kopf>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Suche basis="/kunden" p={p} platzhalter="Name, Firma, Ort, PLZ oder Kundennummer" behalten={["typ", "sort"]} />
        <Filter basis="/kunden" p={p} schluessel="typ" label="Kundenart" optionen={[{ text: "Alle", anzahl: anzahl("GEWERBE") + anzahl("PRIVAT") }, { wert: "GEWERBE", text: "Gewerbe", anzahl: anzahl("GEWERBE") }, { wert: "PRIVAT", text: "Privat", anzahl: anzahl("PRIVAT") }]} />
      </div>
      {kunden.length === 0 ? (
        <Leer>{q || typ ? "Keine Kunden mit diesen Filtern gefunden." : "Noch keine Kunden angelegt."}</Leer>
      ) : (
        <div className="flaeche-plan overflow-x-auto">
          <table className="tabelle">
            <thead>
              <tr>
                <SortKopf basis="/kunden" p={p} feld="nr" className="w-24">Kd-Nr.</SortKopf>
                <SortKopf basis="/kunden" p={p} feld="name">Name</SortKopf>
                <th className="hidden md:table-cell">Art</th>
                <SortKopf basis="/kunden" p={p} feld="ort">Ort</SortKopf>
                <th className="hidden text-right sm:table-cell">Einsatzadressen</th>
                <th className="hidden text-right lg:table-cell">Anlagen</th>
                <th className="hidden text-right lg:table-cell">Offene Aufträge</th>
              </tr>
            </thead>
            <tbody>
              {kunden.map((k) => (
                <tr key={k.id}>
                  <td className="tabular-nums text-slate-600">{k.kundennummer}</td>
                  <td><Link href={`/kunden/${k.id}`} className="font-semibold text-oz-700 hover:underline">{kundenName(k)}</Link></td>
                  <td className="hidden md:table-cell"><Chip>{k.typ === "GEWERBE" ? "Gewerbe" : "Privat"}</Chip></td>
                  <td>{[k.plz, k.ort].filter(Boolean).join(" ") || "–"}</td>
                  <td className="hidden text-right tabular-nums sm:table-cell">{k._count.standorte}</td>
                  <td className="hidden text-right tabular-nums lg:table-cell">{k.standorte.reduce((n, s) => n + s._count.anlagen, 0)}</td>
                  <td className="hidden text-right tabular-nums lg:table-cell">{k.projekte.length || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Seiten basis="/kunden" p={p} seite={seite} seiten={seiten} gesamt={gesamt} />
    </>
  );
}
