// Eine Datenschutz-Anfrage: Person zuordnen → Identität prüfen → umsetzen → antworten und abschließen.
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { Abschnitt, Chip, Info, Kopf, Zurueck } from "@/components/ui";
import { Absenden, Formular } from "@/components/formular";
import { Feld, Textfeld } from "@/components/feld";
import { anfrageAbschliessen, anfrageNotiz, anfrageUmsetzen, anfrageZuordnen, fristVerlaengern, identitaetPruefen } from "@/lib/aktionen/datenschutz";
import { restTage } from "@/lib/datenschutz/fristen";
import { ART_TEXT, IDENT_METHODEN, IDENT_TEXT, STATUS_TEXT, tagText, zeitText } from "@/lib/datenschutz/texte";
import { kundeLoeschPruefung } from "@/lib/datenschutz/kunde-loeschen";

export const dynamic = "force-dynamic";

export default async function Anfrage({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(NUR_ADMIN);
  const { id } = await params;
  const a = await db.datenschutzAnfrage.findUnique({ where: { id } });
  if (!a) notFound();
  const jetzt = new Date();
  const person = (() => { try { return JSON.parse(decrypt(a.betroffener) ?? "{}") as { name?: string; kontakt?: string; angaben?: string }; } catch { return {}; } })();
  const [kunde, mitarbeiter, bewerbung, alleMitarbeiter, offeneBewerbungen, verlauf] = await Promise.all([
    a.kundeId ? db.kunde.findUnique({ where: { id: a.kundeId }, select: { id: true, typ: true, firma: true, vorname: true, nachname: true, kundennummer: true, einschraenkungAm: true, werbewiderspruchAm: true } }) : null,
    a.mitarbeiterId ? db.mitarbeiter.findUnique({ where: { id: a.mitarbeiterId }, select: { id: true, vorname: true, nachname: true } }) : null,
    a.bewerbungId ? db.bewerbung.findUnique({ where: { id: a.bewerbungId }, select: { id: true, stelle: true, eingangAm: true } }) : null,
    db.mitarbeiter.findMany({ orderBy: { nachname: "asc" }, select: { id: true, vorname: true, nachname: true } }),
    db.bewerbung.findMany({ orderBy: { eingangAm: "desc" }, take: 50, select: { id: true, stelle: true, eingangAm: true, name: true } }),
    db.protokoll.findMany({ where: { objekt: "DatenschutzAnfrage", objektId: id }, orderBy: { zeitpunkt: "asc" }, include: { benutzer: { select: { name: true } } } }),
  ]);
  const pruefung = a.art === "LOESCHUNG" && kunde ? await kundeLoeschPruefung(kunde.id, jetzt) : null;
  const ende = a.verlaengertBis ?? a.fristBis;
  const t = restTage(ende, jetzt);
  const offen = a.status === "OFFEN" || a.status === "IN_BEARBEITUNG";
  const identOk = a.identitaet === "BESTAETIGT";
  const zugeordnet = !!(kunde || mitarbeiter || bewerbung);
  const ergebnis = decrypt(a.ergebnis);

  return (
    <>
      <Zurueck href="/datenschutz/anfragen" text="Anfragen" />
      <Kopf titel={`Anfrage Nr. ${a.nummer}: ${ART_TEXT[a.art].kurz}`} unter={`${ART_TEXT[a.art].artikel} DSGVO · ${ART_TEXT[a.art].erklaerung}`}>
        <Chip ton={a.status === "ERLEDIGT" ? "ok" : a.status === "ABGELEHNT" ? "neutral" : "info"}>{STATUS_TEXT[a.status]}</Chip>
      </Kopf>

      <div className="grid gap-6 lg:grid-cols-2">
        <Abschnitt titel="Frist">
          <div className="grid gap-3 sm:grid-cols-2">
            <Info label="Eingang">{tagText(a.eingangAm)} ({a.kanal})</Info>
            <Info label="Antwort spätestens">{offen ? <Chip ton={t < 0 ? "gefahr" : t <= 7 ? "warnung" : "neutral"}>{tagText(ende)} · {t < 0 ? `${-t} Tage überschritten` : `noch ${t} Tage`}</Chip> : tagText(ende)}</Info>
          </div>
          {a.verlaengertBis && <p className="mt-3 text-sm text-slate-600">Verlängert: {decrypt(a.verlaengerungGrund)}</p>}
          {offen && !a.verlaengertBis && jetzt <= a.fristBis && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold text-oz-700">Frist um 2 Monate verlängern</summary>
              <Formular action={fristVerlaengern.bind(null, id)} className="mt-3 space-y-3">
                <Textfeld name="grund" label="Begründung (Komplexität oder Anzahl der Anfragen)" hinweis="Die Person muss innerhalb des ersten Monats über die Verlängerung und die Gründe informiert werden." />
                <Absenden className="btn-zweit">Verlängern</Absenden>
              </Formular>
            </details>
          )}
        </Abschnitt>

        <Abschnitt titel="Angaben der Person">
          <div className="grid gap-3">
            <Info label="Name">{person.name}</Info>
            <Info label="Kontakt laut Anfrage">{person.kontakt}</Info>
            <Info label="Verlangt">{person.angaben}</Info>
          </div>
        </Abschnitt>
      </div>

      <Abschnitt titel="1. Person im CRM zuordnen">
        {kunde && <p className="mb-3">Kunde: <Link href={`/datenschutz/person?kunde=${kunde.id}`} className="font-semibold text-oz-700 hover:underline">{kunde.kundennummer} · {kundenName(kunde)}</Link></p>}
        {mitarbeiter && <p className="mb-3">Mitarbeiter: <Link href={`/datenschutz/person?mitarbeiter=${mitarbeiter.id}`} className="font-semibold text-oz-700 hover:underline">{mitarbeiter.vorname} {mitarbeiter.nachname}</Link></p>}
        {bewerbung && <p className="mb-3">Bewerbung: {bewerbung.stelle}, eingegangen {tagText(bewerbung.eingangAm)}</p>}
        {!zugeordnet && <p className="mb-3 text-sm text-slate-600">Noch keine Person zugeordnet. Gibt es niemanden mit diesen Daten, bitte so antworten: „Wir haben keine Daten zu Ihnen gespeichert.“ und die Anfrage abschließen.</p>}
        {offen && (
          <Formular action={anfrageZuordnen.bind(null, id)} className="grid gap-3 sm:grid-cols-3">
            <Feld name="kundennummer" label="Kundennummer" typ="number" wert={kunde?.kundennummer ?? ""} />
            <label className="block"><span className="label">Mitarbeiter</span>
              <select name="mitarbeiterId" defaultValue={mitarbeiter?.id ?? ""} className="feld"><option value="">–</option>{alleMitarbeiter.map((m) => <option key={m.id} value={m.id}>{m.nachname}, {m.vorname}</option>)}</select>
            </label>
            <label className="block"><span className="label">Bewerbung</span>
              <select name="bewerbungId" defaultValue={bewerbung?.id ?? ""} className="feld"><option value="">–</option>{offeneBewerbungen.map((x) => <option key={x.id} value={x.id}>{decrypt(x.name)} · {x.stelle} · {tagText(x.eingangAm)}</option>)}</select>
            </label>
            <div className="sm:col-span-3"><Absenden className="btn-zweit">Zuordnung speichern</Absenden></div>
          </Formular>
        )}
      </Abschnitt>

      <Abschnitt titel="2. Identität prüfen">
        <p className="mb-3 flex flex-wrap items-center gap-2"><Chip ton={identOk ? "ok" : a.identitaet === "ABGELEHNT" ? "gefahr" : "warnung"}>{IDENT_TEXT[a.identitaet]}</Chip>{a.identMethode && <span className="text-sm text-slate-600">{a.identMethode}, {zeitText(a.identAm)}</span>}</p>
        <p className="mb-3 text-sm text-slate-600">Bevor Daten herausgegeben oder gelöscht werden, muss klar sein, dass die Anfrage wirklich von dieser Person kommt. Abgleichen mit dem, was im CRM steht. Keine Ausweiskopien anfordern oder speichern. Bei Zweifeln nachfragen; die Frist läuft dann erst ab der Antwort.</p>
        {offen && (() => { const form = (
          <Formular action={identitaetPruefen.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2"><span className="label">Wie geprüft? <span className="text-red-600">*</span></span>
              <select name="methode" required defaultValue="" className="feld"><option value="" disabled>Bitte wählen</option>{IDENT_METHODEN.map((m) => <option key={m}>{m}</option>)}</select>
            </label>
            <Feld name="zusatz" label="Zusatz (optional)" />
            <fieldset className="flex flex-wrap items-end gap-4">
              <legend className="label">Ergebnis</legend>
              <label className="flex items-center gap-2"><input type="radio" name="ergebnis" value="BESTAETIGT" className="h-5 w-5" /> Bestätigt</label>
              <label className="flex items-center gap-2"><input type="radio" name="ergebnis" value="ABGELEHNT" className="h-5 w-5" /> Nicht bestätigt</label>
            </fieldset>
            <div className="sm:col-span-2"><Absenden className="btn-zweit">Prüfung speichern</Absenden></div>
          </Formular>
          );
          // Schon entschieden: Formular nur noch aufklappbar, damit die Seite ruhig bleibt
          return a.identitaet === "OFFEN" ? form : <details><summary className="cursor-pointer text-sm font-semibold text-oz-700">Prüfung ändern</summary><div className="mt-3">{form}</div></details>;
        })()}
      </Abschnitt>

      <Abschnitt titel="3. Umsetzen">
        {!identOk ? <p className="text-sm text-slate-600">Erst nach bestätigter Identität möglich.</p> : (
          <div className="space-y-3">
            {(a.art === "AUSKUNFT" || a.art === "UEBERTRAGBARKEIT") && (zugeordnet ? (
              <>
                <p className="text-sm text-slate-600">{a.art === "AUSKUNFT" ? "Die Datei enthält alle gespeicherten Daten und die Pflichtangaben nach Art. 15 (Zwecke, Empfänger, Speicherdauer, Rechte, Beschwerderecht)." : "Die Datei enthält die Daten, die die Person selbst angegeben hat, maschinenlesbar (JSON)."} Nur an den geprüften Kontakt schicken, am besten als verschlüsseltes ZIP mit Passwort auf einem zweiten Weg.</p>
                <a href={`/api/datenschutz/anfragen/${id}/export`} className="btn-primaer">Datei erstellen und herunterladen</a>
                {a.exportAm && <p className="text-sm text-slate-500">Zuletzt erstellt: {zeitText(a.exportAm)}</p>}
              </>
            ) : <p className="text-sm text-slate-600">Bitte zuerst die Person zuordnen.</p>)}
            {a.art === "LOESCHUNG" && pruefung && (
              <>
                {pruefung.gesperrt && <p className="hinweis-gefahr">Für diesen Kunden besteht eine Aufbewahrungs-Sperre (z. B. Rechtsstreit). Löschen ist gesperrt.</p>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><h3 className="mb-1 font-semibold">Wird sofort gelöscht</h3><ul className="list-disc pl-5 text-sm">{pruefung.pflichten.length === 0 ? <li>alle Daten des Kunden (keine Aufbewahrungspflicht)</li> : pruefung.sofort.map((s) => <li key={s.was}>{s.was}</li>)}</ul></div>
                  <div><h3 className="mb-1 font-semibold">Muss aufbewahrt werden (wird gesperrt)</h3>{pruefung.pflichten.length === 0 ? <p className="text-sm">nichts</p> : <ul className="list-disc pl-5 text-sm">{pruefung.pflichten.map((p) => <li key={p.was}>{p.was} ({p.anzahl}) bis {tagText(p.bis)}, {p.grundlage}</li>)}</ul>}</div>
                </div>
                <UmsetzenFormular id={id} text={pruefung.pflichten.length ? "Löschen soweit erlaubt und Rest sperren" : "Kunden vollständig löschen"} />
              </>
            )}
            {a.art === "LOESCHUNG" && bewerbung && <UmsetzenFormular id={id} text="Bewerbung vollständig löschen" />}
            {a.art === "LOESCHUNG" && mitarbeiter && <p className="text-sm text-slate-600">Personalakten unterliegen gesetzlichen Aufbewahrungspflichten (z. B. Arbeitszeiten 2 Jahre, Lohnunterlagen 6 bzw. 8 Jahre beim Lohnbüro). Bitte mit dem Lohnbüro klären und nicht mehr benötigte Einträge in der <Link href={`/personal/${mitarbeiter.id}`} className="text-oz-700 hover:underline">Personalakte</Link> von Hand löschen.</p>}
            {a.art === "EINSCHRAENKUNG" && kunde && <UmsetzenFormular id={id} text="Daten des Kunden sperren" grund />}
            {a.art === "WIDERSPRUCH" && kunde && <UmsetzenFormular id={id} text="Widerspruch eintragen (keine Erinnerungen mehr)" />}
            {a.art === "BERICHTIGUNG" && kunde && <p className="text-sm">Daten in der <Link href={`/kunden/${kunde.id}/bearbeiten`} className="font-semibold text-oz-700 hover:underline">Kundenakte bearbeiten</Link>, danach hier abschließen. Empfänger, die die falschen Daten bekommen haben, informieren (Art. 19).</p>}
            {a.art === "WIDERRUF" && (kunde || mitarbeiter || bewerbung) && <p className="text-sm">Einwilligung auf der <Link href={kunde ? `/datenschutz/person?kunde=${kunde.id}` : mitarbeiter ? `/datenschutz/person?mitarbeiter=${mitarbeiter.id}` : `/datenschutz/person?bewerbung=${bewerbung!.id}`} className="font-semibold text-oz-700 hover:underline">Datenschutz-Seite der Person</Link> widerrufen.</p>}
          </div>
        )}
      </Abschnitt>

      <Abschnitt titel="4. Antworten und abschließen">
        {ergebnis && <p className="hinweis-info mb-3 whitespace-pre-line">{ergebnis}</p>}
        <Formular action={anfrageNotiz.bind(null, id)} className="mb-4 space-y-3">
          <Textfeld name="notiz" label="Interne Notiz" wert={decrypt(a.notiz)} />
          <Absenden className="btn-zweit">Notiz speichern</Absenden>
        </Formular>
        {offen && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Formular action={anfrageAbschliessen.bind(null, id, "ERLEDIGT")} className="space-y-3">
              <Textfeld name="ergebnis" label="Was wurde getan und geantwortet?" wert={ergebnis} />
              <Absenden>Als erledigt abschließen</Absenden>
            </Formular>
            <Formular action={anfrageAbschliessen.bind(null, id, "ABGELEHNT")} className="space-y-3">
              <Textfeld name="ergebnis" label="Begründung der Ablehnung" hinweis="Die Person muss die Gründe und ihr Beschwerderecht bei der LDI NRW erfahren (Art. 12 Abs. 4)." />
              <Absenden className="btn-zweit">Ablehnen</Absenden>
            </Formular>
          </div>
        )}
      </Abschnitt>

      <Abschnitt titel="Verlauf">
        <ul className="space-y-1 text-sm">
          {verlauf.map((v) => <li key={v.id}><span className="tabular-nums text-slate-500">{zeitText(v.zeitpunkt)}</span> · {v.benutzer?.name ?? "System"}: {v.aktion}</li>)}
        </ul>
      </Abschnitt>
    </>
  );
}

function UmsetzenFormular({ id, text, grund }: { id: string; text: string; grund?: boolean }) {
  return (
    <Formular action={anfrageUmsetzen.bind(null, id)} className="space-y-3">
      {grund && <Feld name="grund" label="Grund der Einschränkung" />}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="bestaetigt" className="mt-0.5 h-5 w-5" /> Ich habe die Angaben geprüft. Das lässt sich nicht rückgängig machen.</label>
      <Absenden className="btn-gefahr">{text}</Absenden>
    </Formular>
  );
}
