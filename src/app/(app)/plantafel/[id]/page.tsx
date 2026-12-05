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

export const dynamic = "force-dynamic";

export default async function EinsatzSeite({ params }: { params: Promise<{ id: string }> }) {
  const b = await requireBenutzer();
  const { id } = await params;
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
  const wartungsTyp = e.anlage?.art === "KAELTE" ? "WARTUNG_KAELTE" : "WARTUNG_KLIMA";
  return (
    <>
      <Zurueck href={`/plantafel?woche=${berlinTag(e.beginn)}`} text="Plantafel" />
      <Kopf titel={e.titel} unter={`${EINSATZ_TEXT[e.art]} · ${datum(e.beginn)} ${berlinZeit(e.beginn)}–${mehrtaegig ? `${datum(e.ende)} ` : ""}${berlinZeit(e.ende)} Uhr`}>
        <form action={einsatzErledigt.bind(null, id, !e.erledigt)}>
          <button className={e.erledigt ? "btn-zweit" : "btn-primaer"}>{e.erledigt ? "↺ Wieder offen" : "✓ Erledigt"}</button>
        </form>
        {darf && <Link href={`/plantafel/${id}/bearbeiten`} className="btn-zweit">Bearbeiten</Link>}
        {darf && <LoeschenKnopf action={einsatzLoeschen.bind(null, id)} frage="Einsatz löschen?">Löschen</LoeschenKnopf>}
      </Kopf>
      {e.erledigt && <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-800">✓ Dieser Einsatz ist erledigt.</div>}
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
        <section className="karte">
          <h2 className="mb-3 text-lg font-semibold">Vor Ort</h2>
          {e.anlage ? (
            <div className="space-y-2">
              <Link href={`/anlagen/${e.anlage.id}`} className="block font-medium text-oz-700 hover:underline">❄ {e.anlage.bezeichnung}</Link>
              <Link href={`/anlagen/${e.anlage.id}/protokoll?typ=${wartungsTyp}${e.projektId ? `&projekt=${e.projektId}` : ""}`} className="btn-primaer block text-center">Wartungsprotokoll</Link>
              <Link href={`/anlagen/${e.anlage.id}/protokoll?typ=DICHTHEIT${e.projektId ? `&projekt=${e.projektId}` : ""}`} className="btn-zweit block text-center">Dichtheitsprüfung</Link>
              <Link href={`/anlagen/${e.anlage.id}/protokoll?typ=ARBEITSBERICHT${e.projektId ? `&projekt=${e.projektId}` : ""}`} className="btn-zweit block text-center">Arbeitsbericht</Link>
            </div>
          ) : s ? (
            <Link href={`/standorte/${s.id}/arbeitsbericht${e.projektId ? `?projekt=${e.projektId}` : ""}`} className="btn-primaer block text-center">Arbeitsbericht schreiben</Link>
          ) : <p className="text-sm text-slate-500">Kein Kunde zugeordnet.</p>}
        </section>
        {e.projektId && <PflichtListe projektId={e.projektId} standortId={s?.id ?? null} kompakt />}
      </div>
    </>
  );
}
