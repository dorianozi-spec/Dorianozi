// Datenschutz-Seite einer Person: welche Daten gibt es, was muss aufbewahrt werden, Einwilligungen, Widerspruch, Anfragen.
// Aufruf: /datenschutz/person?kunde=<id> | ?mitarbeiter=<id> | ?bewerbung=<id>. Nur für den Chef.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { Abschnitt, Chip, Kopf, Leer, Zurueck, type Parameter } from "@/components/ui";
import { Absenden, Formular, LoeschenKnopf } from "@/components/formular";
import { Feld } from "@/components/feld";
import { einschraenkungAufheben, einwilligungAnlegen, einwilligungWiderrufen, kundeEndgueltigLoeschen, widerspruchSetzen } from "@/lib/aktionen/datenschutz";
import { kundeLoeschPruefung } from "@/lib/datenschutz/kunde-loeschen";
import { aktiveSperren, istGesperrt } from "@/lib/datenschutz/sperren";
import { ART_TEXT, KANAELE, STATUS_TEXT, ZWECK_TEXT, tagText } from "@/lib/datenschutz/texte";
import type { EinwilligungZweck } from "@prisma/client";

export const dynamic = "force-dynamic";

export default async function PersonDatenschutz({ searchParams }: { searchParams: Promise<Parameter> }) {
  await requireBenutzer(NUR_ADMIN);
  const p = await searchParams;
  const sperren = await aktiveSperren();
  if (p.kunde) return <KundeSeite id={p.kunde} hinweis={p.hinweis} gesperrt={istGesperrt(sperren, "Kunde", p.kunde)} />;
  if (p.mitarbeiter) return <MitarbeiterSeite id={p.mitarbeiter} gesperrt={istGesperrt(sperren, "Mitarbeiter", p.mitarbeiter)} />;
  if (p.bewerbung) return <BewerbungSeite id={p.bewerbung} />;
  if (p.kundennummer) {
    const nr = Number(p.kundennummer);
    const k = Number.isInteger(nr) ? await db.kunde.findUnique({ where: { kundennummer: nr }, select: { id: true } }) : null;
    if (k) redirect(`/datenschutz/person?kunde=${k.id}`);
  }
  return <PersonWaehlen nichtGefunden={!!p.kundennummer} />;
}

/** Ohne Angabe einer Person: Auswahl (Kundennummer, Mitarbeiter, Bewerbung). */
async function PersonWaehlen({ nichtGefunden }: { nichtGefunden: boolean }) {
  const [mitarbeiter, bewerbungen] = await Promise.all([
    db.mitarbeiter.findMany({ orderBy: [{ nachname: "asc" }, { vorname: "asc" }], select: { id: true, vorname: true, nachname: true } }),
    db.bewerbung.findMany({ orderBy: { eingangAm: "desc" }, take: 100, select: { id: true, name: true, stelle: true, eingangAm: true } }),
  ]);
  return (
    <>
      <Kopf titel="Person auswählen" unter="Alle Daten einer Person an einem Ort: was gespeichert ist, was gelöscht werden darf, Einwilligungen und Anfragen." />
      {nichtGefunden && <div role="alert" className="hinweis-warnung mb-4">Zu dieser Kundennummer gibt es keinen Kunden.</div>}
      <div className="grid gap-4 md:grid-cols-3">
        <Abschnitt titel="Kunde">
          <form method="get" className="space-y-3">
            <Feld name="kundennummer" label="Kundennummer" typ="number" pflicht />
            <button className="btn-zweit">Öffnen</button>
          </form>
        </Abschnitt>
        <Abschnitt titel="Mitarbeiter">
          <form method="get" className="space-y-3">
            <label className="block"><span className="label">Mitarbeiter</span>
              <select name="mitarbeiter" required defaultValue="" className="feld"><option value="" disabled>Bitte wählen</option>{mitarbeiter.map((m) => <option key={m.id} value={m.id}>{m.nachname}, {m.vorname}</option>)}</select>
            </label>
            <button className="btn-zweit">Öffnen</button>
          </form>
        </Abschnitt>
        <Abschnitt titel="Bewerbung">
          <form method="get" className="space-y-3">
            <label className="block"><span className="label">Bewerbung</span>
              <select name="bewerbung" required defaultValue="" className="feld"><option value="" disabled>Bitte wählen</option>{bewerbungen.map((b) => <option key={b.id} value={b.id}>{decrypt(b.name)} · {b.stelle} · {tagText(b.eingangAm)}</option>)}</select>
            </label>
            <button className="btn-zweit">Öffnen</button>
          </form>
        </Abschnitt>
      </div>
    </>
  );
}

async function KundeSeite({ id, hinweis, gesperrt }: { id: string; hinweis?: string; gesperrt: boolean }) {
  const k = await db.kunde.findUnique({ where: { id }, include: { _count: { select: { ansprechpartner: true, standorte: true, projekte: true, belege: true } } } });
  if (!k) notFound();
  const [pruefung, post, anrufe, protokolle, einwilligungen, anfragen] = await Promise.all([
    kundeLoeschPruefung(id),
    db.posteingang.count({ where: { kundeId: id } }),
    db.anruf.count({ where: { kundeId: id } }),
    db.protokolleintrag.count({ where: { standort: { kundeId: id } } }),
    db.einwilligung.findMany({ where: { kundeId: id }, orderBy: { erteiltAm: "desc" } }),
    db.datenschutzAnfrage.findMany({ where: { kundeId: id }, orderBy: { eingangAm: "desc" } }),
  ]);
  const name = kundenName(k);
  const daten = [
    ["Stammdaten", 1], ["Ansprechpartner", k._count.ansprechpartner], ["Einsatzadressen", k._count.standorte], ["Protokolle", protokolle],
    ["Aufträge", k._count.projekte], ["Angebote und Rechnungen", k._count.belege], ["Anfragen und E-Mails", post], ["Anrufe", anrufe],
  ] as const;
  return (
    <>
      <Zurueck href={`/kunden/${id}`} text="Kundenakte" />
      <Kopf titel={`Datenschutz: ${name}`} unter={`Kunde ${k.kundennummer}`}>
        <Link href={`/datenschutz/anfragen/neu?kunde=${id}`} className="btn-primaer">Neue Anfrage dieser Person</Link>
      </Kopf>
      {hinweis === "pflicht" && <div role="alert" className="hinweis-warnung mb-4">Dieser Kunde kann nicht einfach gelöscht werden: Es gibt Unterlagen mit gesetzlicher Aufbewahrungspflicht (siehe unten). Wünscht der Kunde die Löschung, bitte eine Anfrage „Löschung“ anlegen: Dann wird alles andere gelöscht und der Rest gesperrt.</div>}
      <div className="mb-4 flex flex-wrap gap-2">
        {gesperrt && <Chip ton="gefahr">Aufbewahrungs-Sperre aktiv (nichts löschen)</Chip>}
        {k.einschraenkungAm && <Chip ton="warnung">Eingeschränkt seit {tagText(k.einschraenkungAm)}</Chip>}
        {k.werbewiderspruchAm && <Chip ton="info">Widerspruch gegen Erinnerungen seit {tagText(k.werbewiderspruchAm)}</Chip>}
        {!gesperrt && !k.einschraenkungAm && !k.werbewiderspruchAm && <Chip>Keine Einschränkungen</Chip>}
      </div>
      {k.einschraenkungAm && <p className="hinweis-info mb-4">Grund der Einschränkung: {decrypt(k.einschraenkungGrund) ?? "–"}. Eingeschränkte Daten nur noch aufbewahren, nicht mehr für Werbung, Erinnerungen oder neue Aufträge nutzen.</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Abschnitt titel="Gespeicherte Daten">
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">{daten.map(([t, n]) => <li key={t} className="flex justify-between gap-2"><span>{t}</span><span className="tabular-nums text-slate-600">{n}</span></li>)}</ul>
          <p className="mt-3 text-sm text-slate-600">Die vollständige Auskunft als Datei gibt es über eine Anfrage „Auskunft“ mit geprüfter Identität.</p>
        </Abschnitt>
        <Abschnitt titel="Löschen: was geht, was muss bleiben">
          {pruefung.pflichten.length === 0 ? (
            <>
              <p className="mb-3 text-sm">Keine Aufbewahrungspflicht. Der Kunde kann vollständig gelöscht werden (mit Einsatzadressen, Anlagen, Protokollen, Aufträgen und Dateien).</p>
              {!gesperrt && <LoeschenKnopf action={kundeEndgueltigLoeschen.bind(null, id)} frage={`${name} mit allen Daten endgültig löschen? Das kann nicht rückgängig gemacht werden.`}>Kunde endgültig löschen</LoeschenKnopf>}
            </>
          ) : (
            <>
              <ul className="mb-3 list-disc space-y-1 pl-5 text-sm">{pruefung.pflichten.map((x) => <li key={x.was}>{x.was} ({x.anzahl}) aufbewahren bis {tagText(x.bis)} · {x.grundlage}</li>)}</ul>
              <p className="text-sm text-slate-600">Vollständig löschbar ab {tagText(pruefung.allesAb)}. Bis dahin bei einem Löschwunsch: alles andere löschen, den Rest sperren (Anfrage „Löschung“).</p>
            </>
          )}
        </Abschnitt>
      </div>

      <Abschnitt titel="Widerspruch und Einschränkung">
        <div className="flex flex-wrap gap-3">
          {k.werbewiderspruchAm
            ? <form action={widerspruchSetzen.bind(null, id, false)}><button className="btn-zweit">Widerspruch zurücknehmen</button></form>
            : <form action={widerspruchSetzen.bind(null, id, true)}><button className="btn-zweit">Widerspruch eintragen (keine Wartungserinnerungen mehr)</button></form>}
          {k.einschraenkungAm && <LoeschenKnopf action={einschraenkungAufheben.bind(null, id)} frage={pruefung.pflichten.length ? "Achtung: Es besteht noch eine Aufbewahrungspflicht und die Person hat ggf. die Löschung verlangt. Sperre trotzdem aufheben? Die Person muss vorher informiert werden (Art. 18 Abs. 3)." : "Sperre aufheben? Die Person muss vorher informiert werden (Art. 18 Abs. 3)."}>Einschränkung aufheben</LoeschenKnopf>}
        </div>
      </Abschnitt>

      <Einwilligungen liste={einwilligungen} ziel={{ kundeId: id }} />
      <Anfragen liste={anfragen} />
    </>
  );
}

async function MitarbeiterSeite({ id, gesperrt }: { id: string; gesperrt: boolean }) {
  const m = await db.mitarbeiter.findUnique({ where: { id }, include: { _count: { select: { ereignisse: true, abwesenheiten: true, zeiten: true, einsaetze: true, ausruestung: true } } } });
  if (!m) notFound();
  const [einwilligungen, anfragen] = await Promise.all([
    db.einwilligung.findMany({ where: { mitarbeiterId: id }, orderBy: { erteiltAm: "desc" } }),
    db.datenschutzAnfrage.findMany({ where: { mitarbeiterId: id }, orderBy: { eingangAm: "desc" } }),
  ]);
  return (
    <>
      <Zurueck href={`/personal/${id}`} text="Personalakte" />
      <Kopf titel={`Datenschutz: ${m.vorname} ${m.nachname}`} unter={m.aktiv ? "aktiv" : `ausgeschieden${m.austritt ? ` am ${tagText(m.austritt)}` : ""}`} />
      {gesperrt && <p className="hinweis-gefahr mb-4">Aufbewahrungs-Sperre aktiv: nichts löschen.</p>}
      <Abschnitt titel="Gespeicherte Daten">
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
          {([["Einträge Personalakte", m._count.ereignisse], ["Abwesenheiten", m._count.abwesenheiten], ["Arbeitszeiten", m._count.zeiten], ["Einsätze", m._count.einsaetze], ["Ausrüstung", m._count.ausruestung]] as const).map(([t, n]) => <li key={t} className="flex justify-between gap-2"><span>{t}</span><span className="tabular-nums text-slate-600">{n}</span></li>)}
        </ul>
        <p className="mt-3 text-sm text-slate-600">Aufbewahrung: Arbeitszeiten mindestens 2 Jahre (§ 16 Abs. 2 ArbZG), Lohnunterlagen 6 bzw. 8 Jahre (beim Lohnbüro). Allgemeine Personalakte nach Austritt: 3 Jahre ab Jahresende (Vorschlag).</p>
      </Abschnitt>
      <Einwilligungen liste={einwilligungen} ziel={{ mitarbeiterId: id }} />
      <Anfragen liste={anfragen} />
    </>
  );
}

async function BewerbungSeite({ id }: { id: string }) {
  const b = await db.bewerbung.findUnique({ where: { id }, select: { id: true, stelle: true, status: true, eingangAm: true, loeschenAm: true, name: true } });
  if (!b) notFound();
  const [einwilligungen, anfragen] = await Promise.all([
    db.einwilligung.findMany({ where: { bewerbungId: id }, orderBy: { erteiltAm: "desc" } }),
    db.datenschutzAnfrage.findMany({ where: { bewerbungId: id }, orderBy: { eingangAm: "desc" } }),
  ]);
  return (
    <>
      <Zurueck href={`/personal/bewerbungen/${id}`} text="Bewerbung" />
      <Kopf titel={`Datenschutz: Bewerbung ${decrypt(b.name) ?? ""}`} unter={`${b.stelle}, eingegangen ${tagText(b.eingangAm)}`} />
      <Abschnitt titel="Löschung">
        <p className="text-sm">{b.loeschenAm ? `Wird automatisch gelöscht am ${tagText(b.loeschenAm)} (6 Monate nach der Entscheidung).` : "Ohne Entscheidung wird die Bewerbung 12 Monate nach Eingang gelöscht."} Mit einer Einwilligung „Talentpool“ bleibt sie, bis die Einwilligung widerrufen wird.</p>
      </Abschnitt>
      <Einwilligungen liste={einwilligungen} ziel={{ bewerbungId: id }} />
      <Anfragen liste={anfragen} />
    </>
  );
}

type EinwilligungZeile = { id: string; zweck: EinwilligungZweck; zweckText: string | null; textVersion: string; kanal: string; erteiltAm: Date; widerrufenAm: Date | null };

function Einwilligungen({ liste, ziel }: { liste: EinwilligungZeile[]; ziel: { kundeId?: string; mitarbeiterId?: string; bewerbungId?: string } }) {
  return (
    <Abschnitt titel="Einwilligungen">
      <p className="mb-3 text-sm text-slate-600">Nur eintragen, wenn wirklich eine Einwilligung eingeholt wurde (für einen bestimmten Zweck, nachweisbar). Für Aufträge, Rechnungen und Pflichtprotokolle braucht es keine Einwilligung.</p>
      {liste.length === 0 ? <Leer>Keine Einwilligungen erfasst.</Leer> : (
        <ul className="mb-4 divide-y divide-slate-100">
          {liste.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><strong>{ZWECK_TEXT[e.zweck]}</strong>{e.zweckText ? `: ${e.zweckText}` : ""} <span className="text-sm text-slate-600">· erteilt {tagText(e.erteiltAm)} ({e.kanal}, Text {e.textVersion})</span></span>
              {e.widerrufenAm ? <Chip>widerrufen am {tagText(e.widerrufenAm)}</Chip> : <LoeschenKnopf action={einwilligungWiderrufen.bind(null, e.id)} frage="Einwilligung als widerrufen eintragen? Ab sofort darf für diesen Zweck nichts mehr verarbeitet werden.">Widerruf eintragen</LoeschenKnopf>}
            </li>
          ))}
        </ul>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-oz-700">Einwilligung erfassen</summary>
        <Formular action={einwilligungAnlegen} className="mt-3 grid gap-3 sm:grid-cols-2">
          {Object.entries(ziel).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label className="block"><span className="label">Zweck <span className="text-red-600">*</span></span>
            <select name="zweck" required defaultValue="" className="feld"><option value="" disabled>Bitte wählen</option>{(Object.keys(ZWECK_TEXT) as EinwilligungZweck[]).map((z) => <option key={z} value={z}>{ZWECK_TEXT[z]}</option>)}</select>
          </label>
          <Feld name="zweckText" label="Genauer Zweck (bei „Anderer Zweck“ Pflicht)" />
          <Feld name="erteiltAm" label="Erteilt am" typ="date" pflicht />
          <label className="block"><span className="label">Weg <span className="text-red-600">*</span></span>
            <select name="kanal" required defaultValue="" className="feld"><option value="" disabled>Bitte wählen</option>{[...KANAELE, "Schriftlich (Papier)"].map((k) => <option key={k}>{k}</option>)}</select>
          </label>
          <Feld name="textVersion" label="Version des Einwilligungstextes" pflicht hinweis="z. B. „Talentpool 2026-12“: Welcher Text wurde gezeigt?" />
          <Feld name="nachweis" label="Wo liegt der Nachweis?" hinweis="z. B. „E-Mail vom 13.12.2026 im Postfach“" />
          <div className="sm:col-span-2"><Absenden className="btn-zweit">Einwilligung speichern</Absenden></div>
        </Formular>
      </details>
    </Abschnitt>
  );
}

function Anfragen({ liste }: { liste: { id: string; nummer: number; art: keyof typeof ART_TEXT; status: keyof typeof STATUS_TEXT; eingangAm: Date }[] }) {
  return (
    <Abschnitt titel="Datenschutz-Anfragen dieser Person">
      {liste.length === 0 ? <Leer>Keine.</Leer> : (
        <ul className="space-y-1">{liste.map((a) => <li key={a.id}><Link href={`/datenschutz/anfragen/${a.id}`} className="font-semibold text-oz-700 hover:underline">Nr. {a.nummer}: {ART_TEXT[a.art].kurz}</Link> <span className="text-sm text-slate-600">· {tagText(a.eingangAm)} · {STATUS_TEXT[a.status]}</span></li>)}</ul>
      )}
    </Abschnitt>
  );
}
