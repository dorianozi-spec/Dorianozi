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
import { FahrtenListe, TankListe } from "@/components/telematik";
import { aufraeumen } from "@/lib/telematik";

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
  const chef = b.rolle === "ADMIN";
  if (chef) await aufraeumen();
  const [fahrten, tanken, letzte] = chef ? await Promise.all([
    db.fahrt.findMany({ where: { fahrzeugId: id, ausserhalb: true }, orderBy: { beginn: "desc" }, take: 15 }),
    db.tankvorgang.findMany({ where: { fahrzeugId: id }, orderBy: { zeit: "desc" }, take: 10 }),
    db.fahrzeugPosition.findFirst({ where: { fahrzeugId: id }, orderBy: { zeit: "desc" } }),
  ]) : [[], [], null];
  const tankMonat = tanken.filter((t) => t.zeit > new Date(Date.now() - 30 * 86400_000)).reduce((s, t) => s + (t.betrag ?? 0), 0);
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
          {FAHRZEUG_GRUPPEN.filter((g) => chef || !g.titel.startsWith("GPS")).map((g) => (
            <section key={g.titel} className="karte">
              <h2 className="mb-3 text-lg font-semibold">{g.titel}</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {g.felder.filter((x) => x.name !== "aktiv" && (darf || x.name !== "notizen")).map((x) => (
                  <div key={x.name} className={x.typ === "lang" ? "sm:col-span-2 lg:col-span-3" : ""}><Info label={x.label}>{stammText(x, obj)}</Info></div>
                ))}
              </div>
            </section>
          ))}
          {chef && (f.gpsGeraet || f.tankkarte || fahrten.length > 0 || tanken.length > 0) && (
            <>
              <section className="karte">
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-semibold">Fahrten außerhalb der Arbeitszeit</h2>
                  {letzte && <a href={`https://www.openstreetmap.org/?mlat=${letzte.lat}&mlon=${letzte.lon}#map=15/${letzte.lat}/${letzte.lon}`} target="_blank" rel="noreferrer" className="text-sm text-oz-600 hover:underline">📍 letzte Position {letzte.zeit.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</a>}
                </div>
                <p className="mb-3 text-sm text-slate-500">{f.gpsGeraet ? "Fahrten mit passendem Einsatz in der Plantafel gelten automatisch als dienstlich." : "Kein GPS-Tracker eingetragen (Bearbeiten → GPS-Tracker & Tankkarte)."}</p>
                <FahrtenListe fahrten={fahrten} />
              </section>
              <section className="karte">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-semibold">Tankvorgänge</h2>
                  <span className="text-sm text-slate-500">30 Tage: {tankMonat.toLocaleString("de-DE", { style: "currency", currency: "EUR" })} · <Link href="/fahrzeuge/fahrten" className="text-oz-600 hover:underline">Import & Übersicht →</Link></span>
                </div>
                <TankListe liste={tanken} />
              </section>
            </>
          )}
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
