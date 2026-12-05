import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN, NUR_ADMIN } from "@/lib/auth";
import { datum } from "@/lib/format";
import { stammText, euro } from "@/lib/stamm";
import { FAHRZEUG_GRUPPEN, fahrzeugFristen, jahresbeitrag, EINSATZ_TEXT } from "@/lib/team";
import { fahrzeugLoeschen, kmStandEintragen } from "@/lib/aktionen/team";
import { Formular, Absenden, LoeschenKnopf } from "@/components/formular";
import { Kopf, Zurueck, Info } from "@/components/ui";
import { FristChip } from "@/components/frist";

export const dynamic = "force-dynamic";

export default async function FahrzeugSeite({ params }: { params: Promise<{ id: string }> }) {
  const b = await requireBenutzer();
  const { id } = await params;
  const f = await db.fahrzeug.findUnique({
    where: { id },
    include: { mitarbeiter: true, versicherungen: true, einsaetze: { orderBy: { beginn: "desc" }, take: 8 } },
  });
  if (!f) notFound();
  const obj = f as unknown as Record<string, unknown>;
  const darf = DARF_BEARBEITEN.includes(b.rolle);
  const fr = fahrzeugFristen(f);
  return (
    <>
      <Zurueck href="/fahrzeuge" text="Fahrzeuge" />
      <Kopf titel={f.kennzeichen} unter={[f.marke, f.modell, f.mitarbeiter && `Fahrer: ${f.mitarbeiter.vorname} ${f.mitarbeiter.nachname}`].filter(Boolean).join(" · ")}>
        {darf && <Link href={`/fahrzeuge/${id}/bearbeiten`} className="btn-zweit">Bearbeiten</Link>}
        {b.rolle === "ADMIN" && <LoeschenKnopf action={fahrzeugLoeschen.bind(null, id)} frage="Fahrzeug endgültig löschen?">Löschen</LoeschenKnopf>}
      </Kopf>
      {fr.length > 0 && <div className="mb-6 flex flex-wrap gap-2">{fr.map((x) => <FristChip key={x.was} f={x} />)}</div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {FAHRZEUG_GRUPPEN.map((g) => (
            <section key={g.titel} className="karte">
              <h2 className="mb-3 text-lg font-semibold">{g.titel}</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {g.felder.filter((x) => x.name !== "aktiv" && (darf || x.name !== "notizen")).map((x) => (
                  <div key={x.name} className={x.typ === "lang" ? "sm:col-span-2 lg:col-span-3" : ""}><Info label={x.label}>{stammText(x, obj)}</Info></div>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="space-y-6">
          <section className="karte">
            <h2 className="mb-1 text-lg font-semibold">km-Stand</h2>
            <p className="mb-3 text-sm text-slate-500">{f.kmStand ? `${f.kmStand.toLocaleString("de-DE")} km am ${datum(f.kmStandAm)}` : "Noch nicht erfasst"}{f.serviceKm && f.kmStand ? ` · Service in ${(f.serviceKm - f.kmStand).toLocaleString("de-DE")} km` : ""}</p>
            <Formular action={kmStandEintragen.bind(null, id)} className="flex flex-wrap gap-2">
              <input name="km" inputMode="numeric" placeholder="neuer km-Stand" className="feld min-w-0 flex-1" required />
              <Absenden className="btn-primaer">OK</Absenden>
            </Formular>
          </section>
          {NUR_ADMIN.includes(b.rolle) && (
            <section className="karte">
              <h2 className="mb-3 text-lg font-semibold">Versicherung</h2>
              {f.versicherungen.length === 0 ? <p className="text-sm text-slate-500">Keine KFZ-Versicherung zugeordnet. <Link href="/versicherungen/neu" className="text-oz-600 hover:underline">Anlegen</Link></p> :
                f.versicherungen.map((v) => <Link key={v.id} href={`/versicherungen/${v.id}`} className="block hover:underline">{v.bezeichnung} · {euro(jahresbeitrag(v.beitrag, v.zahlweise))} / Jahr</Link>)}
            </section>
          )}
          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Letzte Einsätze</h2>
            {f.einsaetze.length === 0 ? <p className="text-sm text-slate-500">–</p> : (
              <ul className="text-sm">{f.einsaetze.map((e) => <li key={e.id} className="py-1"><Link href={`/plantafel/${e.id}`} className="hover:underline">{datum(e.beginn)} · {EINSATZ_TEXT[e.art]}: {e.titel}</Link></li>)}</ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
