import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { kundenName } from "@/lib/format";
import { Kopf, Leer } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function KundenListe({ searchParams }: { searchParams: Promise<{ q?: string; typ?: string }> }) {
  const b = await requireBenutzer();
  const { q = "", typ } = await searchParams;
  const suche = q.trim();
  const where: Prisma.KundeWhereInput = {};
  if (suche) {
    const i = { contains: suche, mode: "insensitive" as const };
    where.OR = [{ firma: i }, { nachname: i }, { vorname: i }, { ort: i }, { plz: { startsWith: suche } }];
    if (/^\d+$/.test(suche)) where.OR.push({ kundennummer: Number(suche) });
  }
  if (typ === "PRIVAT" || typ === "GEWERBE") where.typ = typ;

  const kunden = await db.kunde.findMany({
    where,
    orderBy: { kundennummer: "desc" },
    take: 200,
    include: { _count: { select: { standorte: true } } },
  });

  return (
    <>
      <Kopf titel="Kunden" unter={`${kunden.length} ${kunden.length === 1 ? "Kunde" : "Kunden"}`}>
        {b.rolle !== "MONTEUR" && <Link href="/kunden/neu" className="btn-primaer">+ Neuer Kunde</Link>}
      </Kopf>
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={suche} placeholder="Name, Firma, Ort, PLZ oder Kundennummer" className="feld min-w-0 flex-1" />
        <select name="typ" defaultValue={typ ?? ""} className="feld w-auto">
          <option value="">Alle</option>
          <option value="GEWERBE">Gewerbe</option>
          <option value="PRIVAT">Privat</option>
        </select>
        <button className="btn-zweit">Suchen</button>
      </form>
      {kunden.length === 0 ? (
        <Leer>{suche ? "Keine Kunden gefunden." : "Noch keine Kunden angelegt."}</Leer>
      ) : (
        <div className="karte overflow-x-auto p-0">
          <table className="tabelle">
            <thead>
              <tr><th>Kd-Nr.</th><th>Name</th><th className="hidden sm:table-cell">Art</th><th>Ort</th><th className="hidden sm:table-cell">Standorte</th></tr>
            </thead>
            <tbody>
              {kunden.map((k) => (
                <tr key={k.id} className="hover:bg-slate-50">
                  <td className="text-slate-500">{k.kundennummer}</td>
                  <td><Link href={`/kunden/${k.id}`} className="font-medium text-oz-700 hover:underline">{kundenName(k)}</Link></td>
                  <td className="hidden sm:table-cell">{k.typ === "GEWERBE" ? "Gewerbe" : "Privat"}</td>
                  <td>{[k.plz, k.ort].filter(Boolean).join(" ") || "–"}</td>
                  <td className="hidden sm:table-cell">{k._count.standorte}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
