import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { fahrzeugFristen, BESITZ_TEXT } from "@/lib/team";
import { euro } from "@/lib/stamm";
import { Kopf, Leer } from "@/components/ui";
import { FristChip } from "@/components/frist";

export const dynamic = "force-dynamic";

export default async function Fahrzeuge() {
  const b = await requireBenutzer();
  const liste = await db.fahrzeug.findMany({ orderBy: [{ aktiv: "desc" }, { kennzeichen: "asc" }], include: { mitarbeiter: true } });
  const offen = b.rolle === "ADMIN" ? (await db.fahrt.count({ where: { pruefung: "OFFEN" } })) + (await db.tankvorgang.count({ where: { pruefung: "AUFFAELLIG" } })) : 0;
  const raten = liste.filter((f) => f.aktiv).reduce((s, f) => s + (f.rateMonat ?? 0), 0);
  return (
    <>
      <Kopf titel="Fahrzeuge" unter={liste.length > 0 ? `${liste.filter((f) => f.aktiv).length} im Einsatz · Raten gesamt ${euro(raten)} / Monat` : undefined}>
        {b.rolle === "ADMIN" && <Link href="/fahrzeuge/fahrten" className="btn-zweit">🛰 Fahrten & Tanken{offen ? ` (${offen})` : ""}</Link>}
        {DARF_BEARBEITEN.includes(b.rolle) && <Link href="/fahrzeuge/neu" className="btn-primaer">+ Fahrzeug</Link>}
      </Kopf>
      {liste.length === 0 ? <Leer>Noch keine Fahrzeuge angelegt.</Leer> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {liste.map((f) => {
            const fr = fahrzeugFristen(f);
            return (
              <Link key={f.id} href={`/fahrzeuge/${f.id}`} className={`karte block hover:border-oz-500 ${f.aktiv ? "" : "opacity-50"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="inline-block rounded border-2 border-slate-800 px-2 font-mono text-lg font-semibold tracking-wider">{f.kennzeichen}</div>
                    <div className="mt-2 font-medium">{[f.marke, f.modell].filter(Boolean).join(" ") || "–"}</div>
                    <div className="text-sm text-slate-500">{[f.typ, BESITZ_TEXT[f.besitzart], f.mitarbeiter && `${f.mitarbeiter.vorname} ${f.mitarbeiter.nachname}`].filter(Boolean).join(" · ")}</div>
                  </div>
                  <span className="text-3xl">🚐</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {fr.length === 0 ? <span className="text-sm text-slate-400">Keine Termine hinterlegt</span> : fr.slice(0, 3).map((x) => <FristChip key={x.was} f={x} />)}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
