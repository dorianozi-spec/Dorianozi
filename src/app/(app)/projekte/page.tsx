import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { kundenName } from "@/lib/format";
import { PROJEKT_STATUS_TEXT } from "@/lib/kalkulation";
import { euro } from "@/lib/stamm";
import { Kopf, Leer } from "@/components/ui";

export const dynamic = "force-dynamic";

const SPALTEN = ["ANFRAGE", "ANGEBOT", "AUFTRAG", "IN_ARBEIT", "ERLEDIGT"] as const;

export default async function Projekte({ searchParams }: { searchParams: Promise<{ archiv?: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { archiv } = await searchParams;
  const liste = await db.projekt.findMany({
    where: archiv ? { status: { in: ["ABGERECHNET", "VERLOREN"] } } : { status: { notIn: ["ABGERECHNET", "VERLOREN"] } },
    include: { kunde: true, standort: true, belege: { where: { status: { not: "STORNIERT" } }, select: { art: true, netto: true, status: true } } },
    orderBy: { geaendertAm: "desc" },
  });
  const wert = (p: (typeof liste)[number]) => {
    const r = p.belege.filter((b) => b.art !== "ANGEBOT" && b.art !== "ABSCHLAG" && b.status !== "ENTWURF");
    if (r.length) return { t: "abgerechnet", n: r.reduce((s, b) => s + b.netto, 0) };
    const a = p.belege.filter((b) => b.art === "ANGEBOT");
    return a.length ? { t: "Angebot", n: Math.max(...a.map((b) => b.netto)) } : null;
  };
  const Karte = ({ p }: { p: (typeof liste)[number] }) => {
    const w = wert(p);
    return (
      <Link href={`/projekte/${p.id}`} className="block rounded-lg bg-flaeche p-3 shadow-sm ring-1 ring-slate-200 hover:ring-oz-500">
        <div className="text-xs text-slate-400">#{p.nummer}</div>
        <div className="font-medium leading-snug">{p.titel}</div>
        <div className="mt-1 truncate text-sm text-slate-500">{kundenName(p.kunde)}{p.standort ? ` · ${p.standort.ort ?? p.standort.bezeichnung}` : ""}</div>
        {w && <div className="mt-2 text-sm font-medium tabular-nums">{euro(w.n)} <span className="text-xs font-normal text-slate-400">{w.t}</span></div>}
      </Link>
    );
  };
  return (
    <>
      <Kopf titel="Projekte" unter="Von der Anfrage bis zur Schlussrechnung – alles in einer Mappe.">
        <Link href={archiv ? "/projekte" : "/projekte?archiv=1"} className="btn-zweit">{archiv ? "Aktive" : "Archiv"}</Link>
        <Link href="/projekte/neu" className="btn-primaer">+ Projekt</Link>
      </Kopf>
      {liste.length === 0 ? <Leer>{archiv ? "Archiv ist leer." : <>Noch keine Projekte. <Link href="/projekte/neu" className="text-oz-600 hover:underline">Erstes Projekt anlegen</Link></>}</Leer> : archiv ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{liste.map((p) => <div key={p.id}><div className="mb-1 text-xs text-slate-500">{PROJEKT_STATUS_TEXT[p.status]}</div><Karte p={p} /></div>)}</div>
      ) : (
        <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-4 md:mx-0 md:px-0">
          {SPALTEN.map((s) => {
            const ps = liste.filter((p) => p.status === s);
            return (
              <div key={s} className="w-72 shrink-0 rounded-xl bg-slate-100/70 p-3 lg:w-auto lg:flex-1">
                <div className="mb-3 flex justify-between text-sm font-semibold text-slate-600"><span>{PROJEKT_STATUS_TEXT[s]}</span><span className="text-slate-400">{ps.length}</span></div>
                <div className="space-y-2">{ps.map((p) => <Karte key={p.id} p={p} />)}</div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
