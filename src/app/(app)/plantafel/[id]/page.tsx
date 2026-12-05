import { PflichtListe } from "@/components/pflicht-liste";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { datum, kundenName } from "@/lib/format";
import { EINSATZ_TEXT, berlinTag, berlinZeit } from "@/lib/team";
import { einsatzErledigt, einsatzLoeschen } from "@/lib/aktionen/team";
import { LoeschenKnopf } from "@/components/formular";
import { Kopf, Zurueck, Info } from "@/components/ui";
import { mappenStand } from "@/lib/mappe";
import { DEFINITIONEN, nummerText } from "@/lib/protokolle";

export const dynamic = "force-dynamic";

export default async function EinsatzSeite({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ gespeichert?: string; abgeschlossen?: string }> }) {
  const b = await requireBenutzer();
  const { id } = await params;
  const sp = await searchParams;
  const e = await db.einsatz.findUnique({
    where: { id },
    include: { mitarbeiter: true, fahrzeug: true, anlage: true, standort: { include: { kunde: true } } },
  });
  if (!e) notFound();
  const darf = DARF_BEARBEITEN.includes(b.rolle);
  const s = e.standort;
  const adresse = s ? [s.strasse, [s.plz, s.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  const mehrtaegig = berlinTag(e.beginn) !== berlinTag(e.ende);
  const zugang = decrypt(s?.zugangsinfo);
  const mappe = await mappenStand(id, e.protokolle);
  const anlagen = e.anlage ? [e.anlage] : s ? await db.anlage.findMany({ where: { standortId: s.id }, orderBy: { bezeichnung: "asc" } }) : [];
  const zusatz = `&einsatz=${id}${e.projektId ? `&projekt=${e.projektId}` : ""}`;
  const link = (typ: keyof typeof DEFINITIONEN, anlageId?: string) => DEFINITIONEN[typ].braucheAnlage ? `/anlagen/${anlageId}/protokoll?typ=${typ}${zusatz}` : `/standorte/${s?.id}/arbeitsbericht?${zusatz.slice(1)}`;
  const weitere = (["ARBEITSBERICHT", "WARTUNG_KLIMA", "WARTUNG_KAELTE", "DICHTHEIT", "INBETRIEBNAHME"] as const).filter((t) => !mappe.punkte.some((p) => p.typ === t) && (!DEFINITIONEN[t].braucheAnlage || anlagen.length));
  return (
    <>
      <Zurueck href={`/plantafel?woche=${berlinTag(e.beginn)}`} text="Plantafel" />
      <Kopf titel={e.titel} unter={`${EINSATZ_TEXT[e.art]} · ${datum(e.beginn)} ${berlinZeit(e.beginn)}–${mehrtaegig ? `${datum(e.ende)} ` : ""}${berlinZeit(e.ende)} Uhr`}>
        {!e.abgeschlossenAm && (mappe.punkte.length === 0 || e.erledigt) && (
          <form action={einsatzErledigt.bind(null, id, !e.erledigt)}>
            <button className={e.erledigt ? "btn-zweit" : "btn-primaer"}>{e.erledigt ? "↺ Wieder offen" : "✓ Erledigt"}</button>
          </form>
        )}
        {darf && <Link href={`/plantafel/${id}/bearbeiten`} className="btn-zweit">Bearbeiten</Link>}
        {darf && <LoeschenKnopf action={einsatzLoeschen.bind(null, id)} frage="Einsatz löschen?">Löschen</LoeschenKnopf>}
      </Kopf>
      {sp.gespeichert && DEFINITIONEN[sp.gespeichert as keyof typeof DEFINITIONEN] && !e.abgeschlossenAm && <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-800">✓ {DEFINITIONEN[sp.gespeichert as keyof typeof DEFINITIONEN].kurz} gespeichert.{mappe.offen.length ? ` Noch ${mappe.offen.length} offen.` : " Alles ausgefüllt – jetzt den Kunden unterschreiben lassen."}</div>}
      {e.abgeschlossenAm ? (
        <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-800">✓ Abgeschlossen und vom Kunden unterschrieben: {e.unterzeichner}, {datum(e.abgeschlossenAm)} {berlinZeit(e.abgeschlossenAm)} Uhr{e.bewertung ? ` · Zufriedenheit ${"★".repeat(e.bewertung)}${"☆".repeat(5 - e.bewertung)}` : ""}</div>
      ) : e.erledigt && <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-800">✓ Dieser Einsatz ist erledigt.</div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="karte space-y-4 lg:col-span-2">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Info label="Team">{e.mitarbeiter.map((m) => `${m.vorname} ${m.nachname}`).join(", ")}</Info>
            <Info label="Fahrzeug">{e.fahrzeug ? `${e.fahrzeug.kennzeichen} ${e.fahrzeug.marke ?? ""}` : ""}</Info>
            <Info label="Kunde">{s ? <Link href={`/kunden/${s.kundeId}`} className="text-oz-700 hover:underline">{kundenName(s.kunde)}</Link> : ""}</Info>
            <Info label="Standort">{s ? <Link href={`/standorte/${s.id}`} className="text-oz-700 hover:underline">{s.bezeichnung}</Link> : ""}</Info>
            <Info label="Adresse">{adresse ? <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(adresse)}`} target="_blank" rel="noreferrer" className="text-oz-700 hover:underline">📍 {adresse}</a> : ""}</Info>
            <Info label="Kontakt vor Ort">{[s?.kontaktVorOrt, decrypt(s?.telefonVorOrt)].filter(Boolean).join(" · ")}</Info>
            {zugang && <div className="sm:col-span-2"><Info label="Zugang">{zugang}</Info></div>}
            <div className="sm:col-span-2"><Info label="Notiz">{decrypt(e.notiz)}</Info></div>
          </div>
        </section>
        <section className={`karte ${mappe.offen.length ? "border-amber-300" : mappe.punkte.length ? "border-emerald-300" : ""}`}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Auftragsmappe</h2>
            {mappe.punkte.length > 0 && <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${mappe.offen.length ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800"}`}>{mappe.offen.length ? `${mappe.offen.length} offen` : "✓ alles da"}</span>}
          </div>
          {mappe.punkte.length === 0 && <p className="mb-3 text-sm text-slate-500">Für diesen Einsatz wurden keine Protokolle vorgegeben.</p>}
          <ol className="space-y-3">
            {mappe.punkte.map((pkt, i) => (
              <li key={pkt.typ} className="flex gap-3">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${pkt.erledigt.length ? "bg-emerald-600 text-white" : "border-2 border-amber-400 text-amber-700"}`}>{pkt.erledigt.length ? "✓" : i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{DEFINITIONEN[pkt.typ].kurz}{!pkt.pflicht && <span className="ml-1 text-xs font-normal text-slate-500">(zusätzlich)</span>}</div>
                  {pkt.erledigt.map((p) => <Link key={p.id} href={`/protokolle/${p.id}`} className="block text-sm text-slate-500 hover:underline">{nummerText(p.nummer, p.datum)}{p.anlage ? ` · ${p.anlage}` : ""}{p.ergebnis ? ` · ${p.ergebnis}` : ""}</Link>)}
                  {!e.abgeschlossenAm && (pkt.erledigt.length === 0 || DEFINITIONEN[pkt.typ].braucheAnlage) && (
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {DEFINITIONEN[pkt.typ].braucheAnlage
                        ? anlagen.length ? anlagen.filter((a) => !pkt.erledigt.some((p) => p.anlage === a.bezeichnung)).map((a) => <Link key={a.id} href={link(pkt.typ, a.id)} className={pkt.erledigt.length ? "rounded-md border border-oz-600 px-2.5 py-1 text-sm text-oz-700" : "rounded-md bg-oz-600 px-2.5 py-1 text-sm font-medium text-white"}>ausfüllen{anlagen.length > 1 ? `: ${a.bezeichnung}` : ""}</Link>)
                          : <span className="text-sm text-slate-500">Am Standort ist keine Anlage angelegt.</span>
                        : s && <Link href={link(pkt.typ)} className="rounded-md bg-oz-600 px-2.5 py-1 text-sm font-medium text-white">ausfüllen</Link>}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {!e.abgeschlossenAm && mappe.punkte.length > 0 && (
            mappe.offen.length === 0
              ? <Link href={`/plantafel/${id}/abschluss`} className="btn-primaer mt-4 block py-3 text-center">✍ Abschließen & Kunde unterschreibt</Link>
              : <div className="mt-4 rounded-lg bg-slate-100 p-3 text-center text-sm text-slate-500">Unterschrift des Kunden erst, wenn alle Protokolle ausgefüllt sind.</div>
          )}
          {!e.abgeschlossenAm && s && weitere.length > 0 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-slate-500">+ weiteres Protokoll</summary>
              <div className="mt-2 flex flex-wrap gap-1.5">{weitere.map((t) => <Link key={t} href={link(t, anlagen[0]?.id)} className="rounded-md border border-slate-300 px-2.5 py-1 hover:bg-slate-50">{DEFINITIONEN[t].kurz}</Link>)}</div>
            </details>
          )}
          {e.anlage && <Link href={`/anlagen/${e.anlage.id}`} className="mt-4 block text-sm text-oz-700 hover:underline">❄ Anlage {e.anlage.bezeichnung} ansehen</Link>}
        </section>
        {e.projektId && <PflichtListe projektId={e.projektId} standortId={s?.id ?? null} kompakt />}
      </div>
    </>
  );
}
