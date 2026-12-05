import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { datum, kundenName } from "@/lib/format";
import { BELEG_TEXT } from "@/lib/kalkulation";
import { euro } from "@/lib/stamm";
import { Kopf, Leer } from "@/components/ui";
import { BelegStatus } from "@/components/beleg-status";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const REITER = [
  ["angebote", "Angebote"],
  ["rechnungen", "Rechnungen"],
  ["offen", "Offene Posten"],
  ["entwuerfe", "Entwürfe"],
] as const;

export default async function Belege({ searchParams }: { searchParams: Promise<{ r?: string; q?: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { r = "angebote", q } = await searchParams;
  const where: Prisma.BelegWhereInput =
    r === "rechnungen" ? { art: { not: "ANGEBOT" }, status: { not: "ENTWURF" } }
    : r === "offen" ? { art: { not: "ANGEBOT" }, status: "OFFEN" }
    : r === "entwuerfe" ? { status: "ENTWURF" }
    : { art: "ANGEBOT", status: { not: "ENTWURF" } };
  if (q) where.OR = [{ betreff: { contains: q, mode: "insensitive" } }, { nummer: { contains: q, mode: "insensitive" } }, { kunde: { firma: { contains: q, mode: "insensitive" } } }, { kunde: { nachname: { contains: q, mode: "insensitive" } } }];
  const [liste, offen, angeboteOffen] = await Promise.all([
    db.beleg.findMany({ where, include: { kunde: true }, orderBy: [{ datum: "desc" }, { erstelltAm: "desc" }], take: 200 }),
    db.beleg.aggregate({ where: { art: { not: "ANGEBOT" }, status: "OFFEN" }, _sum: { brutto: true }, _count: true }),
    db.beleg.aggregate({ where: { art: "ANGEBOT", status: "OFFEN" }, _sum: { netto: true }, _count: true }),
  ]);
  const heute = new Date();
  return (
    <>
      <Kopf titel="Angebote & Rechnungen" unter={`${angeboteOffen._count} offene Angebote (${euro(angeboteOffen._sum.netto ?? 0)} netto) · ${offen._count} offene Rechnungen (${euro(offen._sum.brutto ?? 0)})`}>
        <Link href="/belege/neu?art=ANGEBOT" className="btn-primaer">+ Angebot</Link>
        <Link href="/belege/neu?art=RECHNUNG" className="btn-zweit">+ Rechnung</Link>
      </Kopf>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {REITER.map(([k, t]) => (
          <Link key={k} href={`/belege?r=${k}`} className={`rounded-full px-4 py-1.5 text-sm ${r === k ? "bg-oz-600 text-white" : "bg-flaeche text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{t}</Link>
        ))}
        <form className="ml-auto"><input type="hidden" name="r" value={r} /><input name="q" defaultValue={q} placeholder="Suchen …" className="feld w-56" /></form>
      </div>
      {liste.length === 0 ? <Leer>Hier ist noch nichts. {r === "angebote" && <Link href="/belege/neu?art=ANGEBOT" className="text-oz-600 hover:underline">Erstes Angebot schreiben</Link>}</Leer> : (
        <div className="karte overflow-x-auto p-0">
          <table className="tabelle">
            <thead><tr><th>Nummer</th><th>Kunde / Betreff</th><th>Datum</th><th className="text-right">Netto</th><th className="text-right">Brutto</th><th>Status</th></tr></thead>
            <tbody>
              {liste.map((b) => (
                <tr key={b.id}>
                  <td className="whitespace-nowrap"><Link href={`/belege/${b.id}`} className="font-medium text-oz-700 hover:underline">{b.nummer ?? "Entwurf"}</Link><div className="text-xs text-slate-500">{BELEG_TEXT[b.art]}</div></td>
                  <td><div className="font-medium">{kundenName(b.kunde)}</div><div className="max-w-md truncate text-sm text-slate-500">{b.betreff}</div></td>
                  <td className="whitespace-nowrap">{datum(b.datum)}{b.faelligAm && b.status === "OFFEN" && <div className="text-xs text-slate-500">fällig {datum(b.faelligAm)}</div>}</td>
                  <td className="text-right tabular-nums">{euro(b.netto)}</td>
                  <td className="text-right tabular-nums">{euro(b.brutto)}</td>
                  <td><BelegStatus status={b.status} ueberfaellig={b.status === "OFFEN" && !!b.faelligAm && b.faelligAm < heute} />{b.mahnstufe > 0 && <div className="text-xs text-red-700">{b.mahnstufe}. Mahnstufe</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
