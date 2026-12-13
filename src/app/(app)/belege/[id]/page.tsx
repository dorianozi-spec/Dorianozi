import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { datum, datumInput, kundenName } from "@/lib/format";
import { BELEG_TEXT, auswertung, type Position } from "@/lib/kalkulation";
import { kalkulationsBasis, firmendaten } from "@/lib/einstellungen";
import { abzugNetto } from "@/lib/belege";
import { euro } from "@/lib/stamm";
import { belegSpeichern, belegFestschreiben, belegStatus, belegBezahlt, belegMahnen, belegKopieren, belegLoeschen, belegNeu } from "@/lib/aktionen/belege";
import { BelegEditor } from "@/components/beleg-editor";
import { kiAktiv } from "@/lib/ki";
import { Formular, Absenden, LoeschenKnopf } from "@/components/formular";
import { Kopf, Zurueck } from "@/components/ui";
import { BelegStatus } from "@/components/beleg-status";
import { darfEinkauf } from "@/lib/rechte";
import { katalogVk } from "@/lib/kalkulation";

export const dynamic = "force-dynamic";

export default async function BelegSeite({ params }: { params: Promise<{ id: string }> }) {
  const ich = await requireBenutzer(DARF_BEARBEITEN);
  // Einkaufspreise, Margen und Lohn-Selbstkosten nur für Berechtigte (serverseitig, nicht nur ausgeblendet)
  const intern = darfEinkauf(ich);
  const { id } = await params;
  const b = await db.beleg.findUnique({
    where: { id },
    include: { kunde: true, projekt: true, vorlage: true, folgen: { orderBy: { erstelltAm: "asc" } }, positionen: { orderBy: { reihenfolge: "asc" } } },
  });
  if (!b) notFound();
  const [k, abzug, firma] = await Promise.all([kalkulationsBasis(), abzugNetto(b), firmendaten()]);
  const positionen: Position[] = b.positionen.map((p) => ({ art: p.art, bezeichnung: p.bezeichnung, beschreibung: p.beschreibung, menge: p.menge, einheit: p.einheit, ekPreis: intern ? p.ekPreis : null, einzelpreis: p.einzelpreis, alternativ: p.alternativ, materialId: p.materialId }));
  const pdf = `/api/belege/${id}/pdf`;
  const entwurf = b.status === "ENTWURF";
  const ueberfaellig = b.status === "OFFEN" && !!b.faelligAm && b.faelligAm < new Date();
  const kundenMail = decrypt(b.kunde.email);
  const mailBetreff = `${BELEG_TEXT[b.art]} ${b.nummer ?? ""} – ${b.betreff}`;
  const mailText = `${b.kunde.anrede && b.kunde.nachname ? `Guten Tag ${b.kunde.anrede} ${b.kunde.nachname}` : "Sehr geehrte Damen und Herren"},\n\nanbei erhalten Sie unser${b.art === "ANGEBOT" ? " Angebot" : "e Rechnung"} ${b.nummer ?? ""} über ${euro(b.brutto)}.\n\nMit freundlichen Grüßen\n${firma.geschaeftsfuehrer}\n${firma.name}`;
  const katalogRoh = entwurf ? await db.material.findMany({ where: { aktiv: true }, orderBy: [{ kategorie: "asc" }, { bezeichnung: "asc" }], select: { id: true, bezeichnung: true, einheit: true, kategorie: true, ekPreis: true, vkPreis: true } }) : [];
  const aufschlag = k.gespeichert.materialAufschlagProzent;
  // Ohne Recht: nur der fertige Verkaufspreis geht an den Browser, kein EK und kein Aufschlag
  const katalog = intern ? katalogRoh : katalogRoh.map((m) => ({ ...m, ekPreis: null, vkPreis: katalogVk(m, aufschlag) || null }));
  const a = auswertung(positionen, b.rabattProzent, k.ergebnis.selbstkosten);
  const abschlaege = b.folgen.filter((f) => f.art === "ABSCHLAG" && f.status !== "STORNIERT");

  return (
    <>
      <Zurueck href={`/belege?r=${entwurf ? "entwuerfe" : b.art === "ANGEBOT" ? "angebote" : "rechnungen"}`} text="Angebote & Rechnungen" />
      <Kopf
        titel={`${BELEG_TEXT[b.art]} ${b.nummer ?? "(Entwurf)"}`}
        unter={<span className="flex flex-wrap items-center gap-2"><Link href={`/kunden/${b.kundeId}`} className="text-oz-700 hover:underline">{kundenName(b.kunde)}</Link>{b.projekt && <> · <Link href={`/auftraege/${b.projekt.id}`} className="text-oz-700 hover:underline">Auftrag #{b.projekt.nummer}</Link></>}{b.vorlage && <> · aus <Link href={`/belege/${b.vorlage.id}`} className="text-oz-700 hover:underline">{b.vorlage.nummer}</Link></>} <BelegStatus status={b.status} ueberfaellig={ueberfaellig} /></span>}
      >
        <a href={pdf} target="_blank" className="btn-zweit">{entwurf ? "PDF-Vorschau" : "PDF"}</a>
        {entwurf && (
          <form action={belegFestschreiben.bind(null, id)}><button className="btn-primaer" title="Nummer vergeben – danach nicht mehr änderbar">✓ Fertigstellen & Nummer vergeben</button></form>
        )}
        {!entwurf && kundenMail && <a href={`mailto:${kundenMail}?subject=${encodeURIComponent(mailBetreff)}&body=${encodeURIComponent(mailText)}`} className="btn-zweit">Per E-Mail</a>}
        <form action={belegKopieren.bind(null, id)}><button className="btn-zweit">Kopieren</button></form>
        {entwurf && <LoeschenKnopf action={belegLoeschen.bind(null, id)} frage="Entwurf löschen?">Löschen</LoeschenKnopf>}
      </Kopf>

      {entwurf ? (
        <>
          <div className="mb-4 rounded-lg bg-oz-50 p-3 text-sm text-oz-900">Entwurf – Sie können alles ändern. Mit <b>„Fertigstellen“</b> wird die Nummer vergeben und der Beleg schreibgeschützt (GoBD).</div>
          <BelegEditor
            art={b.art}
            kopf={{ betreff: b.betreff, datum: datumInput(b.datum), leistungVon: datumInput(b.leistungVon), leistungBis: datumInput(b.leistungBis), gueltigBis: datumInput(b.gueltigBis), einleitung: b.einleitung ?? "", schluss: b.schluss ?? "", mwstSatz: b.mwstSatz, rabattProzent: b.rabattProzent }}
            positionen={positionen}
            katalog={katalog}
            satz={k.satz}
            selbstkosten={intern ? k.ergebnis.selbstkosten : 0}
            aufschlag={intern ? aufschlag : 0}
            intern={intern}
            abzugNetto={abzug}
            action={belegSpeichern.bind(null, id)}
            ki={kiAktiv()}
          />
        </>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="karte min-w-0 overflow-hidden p-0">
            <iframe src={`${pdf}#toolbar=0&view=FitH`} title="Vorschau" className="h-[80vh] w-full bg-slate-100" />
          </div>
          <aside className="space-y-4">
            <section className="karte">
              <div className="text-sm text-slate-500">{b.art === "ANGEBOT" ? "Angebotssumme" : "Rechnungsbetrag"}</div>
              <div className="text-3xl font-semibold">{euro(b.brutto)}</div>
              <div className="text-sm text-slate-500">netto {euro(b.netto)} · {datum(b.datum)}{b.faelligAm ? ` · fällig ${datum(b.faelligAm)}` : ""}</div>
              {b.status === "BEZAHLT" && <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">✓ Bezahlt am {datum(b.bezahltAm)} ({euro(b.bezahltBetrag)})</div>}
            </section>

            {b.art === "ANGEBOT" && b.status !== "STORNIERT" && (
              <section className="karte space-y-2">
                <h2 className="font-semibold">Wie geht es weiter?</h2>
                {b.status === "OFFEN" && (
                  <div className="grid grid-cols-2 gap-2">
                    <form action={belegStatus.bind(null, id, "ANGENOMMEN")}><button className="btn-zweit w-full">Angenommen</button></form>
                    <form action={belegStatus.bind(null, id, "ABGELEHNT")}><button className="btn-zweit w-full">Abgelehnt</button></form>
                  </div>
                )}
                {b.status !== "ABGELEHNT" && (
                  <>
                    <form action={belegNeu}><input type="hidden" name="art" value="RECHNUNG" /><input type="hidden" name="vorlageId" value={id} /><button className="btn-primaer w-full">→ Rechnung erstellen</button></form>
                    <form action={belegNeu} className="flex gap-2">
                      <input type="hidden" name="art" value="ABSCHLAG" /><input type="hidden" name="vorlageId" value={id} />
                      <input name="abschlagProzent" defaultValue="30" inputMode="decimal" className="feld w-20 text-right" aria-label="Prozent" />
                      <button className="btn-zweit flex-1">% Abschlagsrechnung</button>
                    </form>
                    {abschlaege.length > 0 && <form action={belegNeu}><input type="hidden" name="art" value="SCHLUSS" /><input type="hidden" name="vorlageId" value={id} /><button className="btn-zweit w-full">→ Schlussrechnung (abzgl. {abschlaege.length} Abschläge)</button></form>}
                  </>
                )}
              </section>
            )}

            {b.art !== "ANGEBOT" && b.status === "OFFEN" && (
              <section className="karte space-y-3">
                <h2 className="font-semibold">Zahlung</h2>
                <Formular action={belegBezahlt.bind(null, id)} className="grid grid-cols-2 gap-2">
                  <input type="date" name="am" defaultValue={datumInput(new Date())} className="feld" />
                  <input name="betrag" inputMode="decimal" defaultValue={String(b.brutto).replace(".", ",")} className="feld text-right" />
                  <div className="col-span-2"><Absenden className="btn-primaer w-full">✓ Als bezahlt markieren</Absenden></div>
                </Formular>
                {ueberfaellig && <form action={belegMahnen.bind(null, id)}><button className="btn-zweit w-full">{b.mahnstufe === 0 ? "Zahlungserinnerung (PDF)" : `${b.mahnstufe + 1}. Mahnung (PDF)`}</button></form>}
              </section>
            )}

            {b.folgen.length > 0 && (
              <section className="karte">
                <h2 className="mb-2 font-semibold">Folgebelege</h2>
                <ul className="space-y-1 text-sm">{b.folgen.map((f) => <li key={f.id} className="flex justify-between gap-2"><Link href={`/belege/${f.id}`} className="text-oz-700 hover:underline">{BELEG_TEXT[f.art]} {f.nummer ?? "(Entwurf)"}</Link><span>{euro(f.brutto)} <BelegStatus status={f.status} /></span></li>)}</ul>
              </section>
            )}

            {intern && <section className="karte bg-slate-50 text-sm">
              <h2 className="mb-2 font-semibold">Kalkulation <span className="text-xs font-normal text-slate-500">(intern)</span></h2>
              <div className="flex justify-between"><span>Material EK → VK</span><span>{euro(a.materialEk)} → {euro(a.materialVk)}</span></div>
              <div className="flex justify-between"><span>Arbeit {a.stunden} Std.</span><span>{euro(a.lohnVk)}</span></div>
              <div className={`mt-1 flex justify-between font-semibold ${a.deckungsbeitrag < 0 ? "text-red-700" : "text-emerald-700"}`}><span>Deckungsbeitrag</span><span>{euro(a.deckungsbeitrag)} ({a.marge} %)</span></div>
            </section>}

            {b.status !== "STORNIERT" && b.status !== "BEZAHLT" && (
              <LoeschenKnopf action={belegStatus.bind(null, id, "STORNIERT")} frage="Beleg stornieren? Er bleibt zur Nachvollziehbarkeit erhalten.">Stornieren</LoeschenKnopf>
            )}
            {b.status === "BEZAHLT" && <form action={belegStatus.bind(null, id, "OFFEN")}><button className="text-sm text-slate-500 hover:underline">Zahlung zurücknehmen</button></form>}
          </aside>
        </div>
      )}
    </>
  );
}
