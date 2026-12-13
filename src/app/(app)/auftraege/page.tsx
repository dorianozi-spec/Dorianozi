import Link from "next/link";
import type { Prisma, ProjektStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { datum, kundenName } from "@/lib/format";
import { PROJEKT_STATUS_TEXT } from "@/lib/kalkulation";
import { zufriedenheit } from "@/lib/antwortzeit";
import { euro } from "@/lib/stamm";
import { adresse, Chip, Filter, Kopf, Leer, Seiten, SortKopf, Suche, seiteAus, type Parameter } from "@/components/ui";
import { AUFTRAG_TON } from "@/lib/auftraege";
import { Zeichen } from "@/components/symbole";

export const dynamic = "force-dynamic";

const SPALTEN = ["ANFRAGE", "ANGEBOT", "AUFTRAG", "IN_ARBEIT", "ERLEDIGT"] as const;
const FILTER: Record<string, ProjektStatus[]> = {
  offen: ["ANFRAGE", "ANGEBOT", "AUFTRAG", "IN_ARBEIT", "ERLEDIGT"],
  beauftragt: ["AUFTRAG", "IN_ARBEIT"],
  abgeschlossen: ["ABGERECHNET", "VERLOREN"],
};
const PRO_SEITE = 50;

export default async function Auftraege({ searchParams }: { searchParams: Promise<Parameter> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const roh = await searchParams;
  const status = roh.status && (roh.status in FILTER || roh.status === "alle" || (Object.keys(PROJEKT_STATUS_TEXT) as string[]).includes(roh.status)) ? roh.status : undefined;
  const darstellung = roh.darstellung === "tafel" ? "tafel" : undefined;
  const q = roh.q?.trim().slice(0, 100) || undefined;
  const sort = ["nr-auf", "nr-ab", "titel-auf", "titel-ab", "status-auf", "status-ab", "geaendert-auf", "geaendert-ab"].includes(roh.sort ?? "") ? roh.sort : undefined;
  const p: Parameter = { status, darstellung, q, sort, seite: roh.seite };

  const stati: ProjektStatus[] | undefined = status === "alle" ? undefined : status && FILTER[status] ? FILTER[status] : status ? [status as ProjektStatus] : FILTER.offen;
  const where: Prisma.ProjektWhereInput = {
    ...(stati ? { status: { in: stati } } : {}),
    ...(q ? { OR: [{ titel: { contains: q, mode: "insensitive" } }, { kunde: { OR: [{ firma: { contains: q, mode: "insensitive" } }, { nachname: { contains: q, mode: "insensitive" } }] } }, ...(/^\d+$/.test(q) ? [{ nummer: Number(q) }] : [])] } : {}),
  };
  const [feld, richtung] = (sort ?? "geaendert-ab").split("-");
  const orderBy: Prisma.ProjektOrderByWithRelationInput = { [feld === "nr" ? "nummer" : feld === "geaendert" ? "geaendertAm" : feld]: richtung === "ab" ? "desc" : "asc" };
  const [gesamt, zaehler, zufrieden] = await Promise.all([
    db.projekt.count({ where }),
    db.projekt.groupBy({ by: ["status"], _count: true }),
    zufriedenheit(),
  ]);
  const { seite, seiten, skip } = seiteAus(p, gesamt, darstellung ? 500 : PRO_SEITE);
  const jetzt = new Date();
  const liste = await db.projekt.findMany({
    where, orderBy, skip, take: darstellung ? 500 : PRO_SEITE,
    include: {
      kunde: true, standort: true,
      belege: { where: { status: { not: "STORNIERT" } }, select: { art: true, netto: true, status: true } },
      einsaetze: { where: { ende: { gte: jetzt } }, orderBy: { beginn: "asc" }, take: 1, select: { beginn: true } },
    },
  });
  const anzahl = (s: ProjektStatus[]) => zaehler.filter((z) => s.includes(z.status)).reduce((n, z) => n + z._count, 0);
  const wert = (x: (typeof liste)[number]) => {
    const r = x.belege.filter((b) => b.art !== "ANGEBOT" && b.art !== "ABSCHLAG" && b.status !== "ENTWURF");
    if (r.length) return r.reduce((s, b) => s + b.netto, 0);
    const a = x.belege.filter((b) => b.art === "ANGEBOT");
    return a.length ? Math.max(...a.map((b) => b.netto)) : null;
  };

  return (
    <>
      <Kopf titel="Aufträge" unter="Von der Anfrage bis zur Schlussrechnung, alles in einer Mappe.">
        <Link href="/auftraege/neu" className="btn-primaer"><Zeichen name="plus" className="h-4 w-4" />Neuer Auftrag</Link>
      </Kopf>
      {zufrieden.n > 0 && (
        <p className="mb-5 text-[15px] text-slate-600">Kundenzufriedenheit: <b className="text-slate-900">{zufrieden.schnitt!.toFixed(1).replace(".", ",")} von 5</b> ({zufrieden.n} Bewertungen, 90 Tage){zufrieden.kritisch.length > 0 && <span className="ml-2 font-semibold text-red-700">{zufrieden.kritisch.length} unzufrieden, bitte anrufen</span>}</p>
      )}
      <div className="mb-3">
        <Filter basis="/auftraege" p={p} schluessel="status" label="Status" optionen={[
          { text: "Laufend", anzahl: anzahl(FILTER.offen) },
          { wert: "beauftragt", text: "Beauftragt", anzahl: anzahl(FILTER.beauftragt) },
          ...SPALTEN.map((s) => ({ wert: s, text: PROJEKT_STATUS_TEXT[s], anzahl: anzahl([s]) })),
          { wert: "abgeschlossen", text: "Abgeschlossen", anzahl: anzahl(FILTER.abgeschlossen) },
          { wert: "alle", text: "Alle" },
        ]} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Suche basis="/auftraege" p={p} platzhalter="Auftrag, Kunde oder Nummer suchen" behalten={["status", "darstellung", "sort"]} />
        <nav aria-label="Darstellung" className="filter">
          <Link href={adresse("/auftraege", p, { darstellung: undefined, seite: undefined })} aria-current={!darstellung ? "true" : undefined}>Liste</Link>
          <Link href={adresse("/auftraege", p, { darstellung: "tafel", seite: undefined })} aria-current={darstellung ? "true" : undefined}>Tafel</Link>
        </nav>
      </div>

      {liste.length === 0 ? <Leer>{q || status ? "Keine Aufträge mit diesen Filtern." : <>Noch keine Aufträge. <Link href="/auftraege/neu" className="font-semibold text-oz-700 hover:underline">Ersten Auftrag anlegen</Link></>}</Leer> : darstellung ? (
        <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
          {SPALTEN.filter((s) => !stati || stati.includes(s)).map((s) => {
            const ps = liste.filter((x) => x.status === s);
            return (
              <section key={s} aria-label={PROJEKT_STATUS_TEXT[s]} className="w-72 shrink-0 rounded-[var(--radius-gross)] bg-slate-100 p-2.5 xl:w-auto xl:flex-1">
                <h2 className="mb-2 flex justify-between px-1 text-sm font-bold text-slate-700"><span>{PROJEKT_STATUS_TEXT[s]}</span><span className="text-slate-500">{ps.length}</span></h2>
                <ul className="space-y-2">
                  {ps.map((x) => { const w = wert(x); return (
                    <li key={x.id}><Link href={`/auftraege/${x.id}`} className="block rounded-md border border-slate-200 bg-flaeche p-3 hover:border-oz-600">
                      <span className="text-xs text-slate-500">#{x.nummer}</span>
                      <span className="block font-semibold leading-snug">{x.titel}</span>
                      <span className="mt-0.5 block truncate text-sm text-slate-600">{kundenName(x.kunde)}</span>
                      {w !== null && <span className="mt-1 block text-sm font-semibold tabular-nums">{euro(w)}</span>}
                    </Link></li>
                  ); })}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="flaeche-plan overflow-x-auto">
          <table className="tabelle">
            <thead><tr>
              <SortKopf basis="/auftraege" p={p} feld="nr">Nr.</SortKopf>
              <SortKopf basis="/auftraege" p={p} feld="titel">Auftrag</SortKopf>
              <th className="hidden md:table-cell">Einsatzort</th>
              <SortKopf basis="/auftraege" p={p} feld="status">Status</SortKopf>
              <th className="hidden lg:table-cell">Nächster Termin</th>
              <th className="hidden text-right sm:table-cell">Wert netto</th>
            </tr></thead>
            <tbody>
              {liste.map((x) => { const w = wert(x); return (
                <tr key={x.id}>
                  <td className="tabular-nums text-slate-600">#{x.nummer}</td>
                  <td className="min-w-0"><Link href={`/auftraege/${x.id}`} className="font-semibold text-oz-700 hover:underline">{x.titel}</Link><div className="truncate text-sm text-slate-600">{kundenName(x.kunde)}</div></td>
                  <td className="hidden md:table-cell">{x.standort ? (x.standort.ort ?? x.standort.bezeichnung) : "–"}</td>
                  <td><Chip ton={AUFTRAG_TON[x.status]}>{PROJEKT_STATUS_TEXT[x.status]}</Chip></td>
                  <td className="hidden tabular-nums lg:table-cell">{x.einsaetze[0] ? datum(x.einsaetze[0].beginn) : "–"}</td>
                  <td className="hidden text-right tabular-nums sm:table-cell">{w === null ? "–" : euro(w)}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
      {!darstellung && <Seiten basis="/auftraege" p={p} seite={seite} seiten={seiten} gesamt={gesamt} />}
    </>
  );
}
