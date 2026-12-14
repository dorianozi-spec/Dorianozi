import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { KATEGORIE_TEXT, leadLesen } from "@/lib/eingang";
import { outlookAktiv } from "@/lib/graph";
import { threemaAktiv, idAusAbsender } from "@/lib/threema";
import { dublettenSuchen } from "@/lib/dubletten";
import { ANFRAGE_STATUS, STATUS_TEXT, STATUS_TON, UEBERGAENGE, istOffen, naechsterSchritt } from "@/lib/anfragen";
import { PROJEKT_STATUS_TEXT } from "@/lib/kalkulation";
import {
  eingangKunde, eingangAlsAusgabe, eingangAntworten, threemaAntworten, leadAlsKunde, anfrageStatusSetzen, anfrageUebernehmen,
  anfrageKundeZuordnen, anfrageZuAngebot, anfrageZuAuftrag,
} from "@/lib/aktionen/eingang";
import { Formular, Absenden } from "@/components/formular";
import { Abschnitt, Chip, Kopf, Zurueck } from "@/components/ui";
import { Zeichen } from "@/components/symbole";

export const dynamic = "force-dynamic";

const wann = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const SCHRITTE = ["NEU", "IN_BEARBEITUNG", "ANGEBOT", "AUFTRAG", "ABGESCHLOSSEN"] as const;

export default async function Anfrage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ fehler?: string; kunde?: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const p = await db.posteingang.findUnique({ where: { id } });
  if (!p) notFound();
  const lead = leadLesen(p.lead);
  const [kunde, kunden, auftrag, verlauf, bearbeiter, dubletten] = await Promise.all([
    p.kundeId ? db.kunde.findUnique({ where: { id: p.kundeId } }) : null,
    db.kunde.findMany({ orderBy: { kundennummer: "asc" }, select: { id: true, kundennummer: true, typ: true, firma: true, vorname: true, nachname: true } }),
    p.projektId ? db.projekt.findUnique({ where: { id: p.projektId }, select: { id: true, nummer: true, titel: true, status: true } }) : null,
    db.protokoll.findMany({ where: { objekt: "Anfrage", objektId: id }, orderBy: { zeitpunkt: "desc" }, include: { benutzer: { select: { name: true } } }, take: 50 }),
    p.bearbeiterId ? db.benutzer.findUnique({ where: { id: p.bearbeiterId }, select: { name: true } }) : null,
    // Kontrollierte Dublettenprüfung: vorhandene Kunden vorschlagen, bevor ein neuer angelegt wird
    !p.kundeId && lead ? dublettenSuchen({ firma: lead.firma, vorname: lead.vorname, nachname: lead.nachname, plz: lead.plz, ort: lead.ort, emails: [lead.email], telefone: [lead.telefon] }) : Promise.resolve([]),
  ]);
  const anhaenge = (p.anhaenge as { name: string; pfad: string; typ: string }[] | null) ?? [];
  const vorschlag = decrypt(p.vorschlag);
  const zusammenfassung = decrypt(p.zusammenfassung);
  const mail = p.quelle === "EMAIL" && outlookAktiv();
  const threemaAn = p.quelle === "THREEMA" && threemaAktiv() ? idAusAbsender(p.von) : null;
  const schritt = naechsterSchritt(p.bearbeitung, !!p.kundeId);
  const nebenstatus = p.bearbeitung === "RUECKFRAGE" || p.bearbeitung === "ABGELEHNT";
  const aktSchritt = p.bearbeitung === "RUECKFRAGE" ? "IN_BEARBEITUNG" : p.bearbeitung;

  return (
    <>
      <Zurueck href="/anfragen" text="Anfragen" aktuell={p.betreff || "Anfrage"} />
      <Kopf titel={p.betreff || "Anfrage"} unter={<>Von <b className="font-semibold text-slate-800">{p.von}</b> · {wann(p.empfangenAm)}{bearbeiter && <> · bearbeitet von {bearbeiter.name}</>}</>}>
        <Chip ton={STATUS_TON[p.bearbeitung]}>{STATUS_TEXT[p.bearbeitung]}</Chip>
        {p.dringend && <Chip ton="gefahr"><Zeichen name="warnung" className="h-3.5 w-3.5" />Dringend</Chip>}
        {p.kategorie && <Chip>{KATEGORIE_TEXT[p.kategorie] ?? p.kategorie}</Chip>}
      </Kopf>

      {sp.fehler === "kunde" && <div role="alert" className="hinweis-gefahr mb-4">Bitte zuerst einen Kunden zuordnen oder anlegen.</div>}
      {sp.kunde === "neu" && <div role="status" className="hinweis-ok mb-4">Kunde angelegt. Nächster Schritt: Angebot schreiben oder Auftrag anlegen.</div>}
      {sp.fehler === "anhang" && <div role="alert" className="hinweis-gefahr mb-4">Der Anhang konnte nicht gelesen werden.</div>}

      {/* Bearbeitungsstand: wo steht die Anfrage, was ist der nächste Schritt */}
      <section aria-label="Bearbeitungsstand" className="karte mb-6">
        <ol className="mb-4 grid grid-cols-5 gap-1 text-center text-xs sm:text-sm">
          {SCHRITTE.map((s, i) => {
            const pos = SCHRITTE.indexOf(aktSchritt as (typeof SCHRITTE)[number]);
            const erledigt = pos >= 0 && i < pos;
            const jetzt = s === aktSchritt;
            return (
              <li key={s} aria-current={jetzt ? "step" : undefined} className="min-w-0">
                <div className={`mb-1.5 h-1.5 rounded-full ${jetzt ? "bg-oz-600" : erledigt ? "bg-oz-200" : "bg-slate-200"}`} />
                <span className={`block truncate ${jetzt ? "font-semibold text-slate-900" : "text-slate-500"}`}>{STATUS_TEXT[s]}</span>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[15px]">
            {nebenstatus && <span className="mr-2"><Chip ton={STATUS_TON[p.bearbeitung]}>{STATUS_TEXT[p.bearbeitung]}</Chip></span>}
            <span className="text-slate-600">{ANFRAGE_STATUS.find((s) => s.wert === p.bearbeitung)?.erklaerung}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {schritt?.nach === "IN_BEARBEITUNG" && <form action={anfrageUebernehmen.bind(null, id)}><button className="btn-primaer">{schritt.text}</button></form>}
            {schritt?.nach === "AUFTRAG" && p.kundeId && <form action={anfrageZuAuftrag.bind(null, id)}><button className="btn-primaer">{schritt.text}</button></form>}
            <form action={anfrageStatusSetzen.bind(null, id)} className="flex items-center gap-2" data-kein-warnen>
              <label htmlFor="nach" className="sr-only">Status ändern</label>
              <select id="nach" name="nach" defaultValue="" className="feld w-auto" required>
                <option value="" disabled>Status ändern …</option>
                {UEBERGAENGE[p.bearbeitung].map((s) => <option key={s} value={s}>{STATUS_TEXT[s]}</option>)}
              </select>
              <button className="btn-zweit">Ändern</button>
            </form>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="space-y-6 lg:col-span-2">
          {zusammenfassung && (
            <div className="hinweis-info"><div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-600">Zusammenfassung (KI)</div>{zusammenfassung}</div>
          )}
          <Abschnitt titel="Nachricht">
            <div className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words text-[15px] leading-relaxed">{decrypt(p.text)}</div>
            {anhaenge.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                {anhaenge.map((a, i) => (
                  <div key={a.pfad} className="flex flex-wrap items-center gap-2 text-sm">
                    <a href={`/api/dateien/eingang/${p.id}/${i}`} target="_blank" className="font-semibold text-oz-700 hover:underline">{a.name}</a>
                    <form action={eingangAlsAusgabe.bind(null, p.id, i)}><button className="btn-leise btn-klein">als Eingangsrechnung erfassen</button></form>
                  </div>
                ))}
              </div>
            )}
          </Abschnitt>
          {mail && (
            <Abschnitt titel="Antworten">
              <Formular action={eingangAntworten.bind(null, p.id)}>
                <label htmlFor="antwort" className="sr-only">Antwort</label>
                <textarea id="antwort" name="antwort" rows={8} defaultValue={vorschlag ?? ""} className="feld" />
                {vorschlag && <p className="text-sm text-slate-500">Entwurf von der KI. Bitte prüfen und anpassen.</p>}
                <Absenden>Antwort senden</Absenden>
              </Formular>
            </Abschnitt>
          )}
          {threemaAn && (
            <Abschnitt titel="Antworten per Threema">
              <Formular action={threemaAntworten.bind(null, p.id)}>
                <label htmlFor="antwort" className="sr-only">Antwort</label>
                <textarea id="antwort" name="antwort" rows={5} maxLength={3500} className="feld" />
                <p className="text-sm text-slate-500">Geht Ende-zu-Ende verschlüsselt an Threema-ID {threemaAn}.</p>
                <Absenden>Antwort senden</Absenden>
              </Formular>
            </Abschnitt>
          )}
          {!mail && vorschlag && <Abschnitt titel="Antwort-Vorschlag (KI)"><p className="whitespace-pre-wrap text-slate-700">{vorschlag}</p></Abschnitt>}
          <Abschnitt titel="Verlauf">
            {verlauf.length === 0 ? <p className="text-sm text-slate-500">Eingegangen am {wann(p.empfangenAm)}. Noch keine Bearbeitung.</p> : (
              <ol className="space-y-2 text-sm">
                {verlauf.map((v) => (
                  <li key={v.id} className="flex flex-wrap gap-x-2">
                    <span className="tabular-nums text-slate-500">{wann(v.zeitpunkt)}</span>
                    <span className="font-semibold">{v.benutzer?.name ?? "System"}</span>
                    <span>{v.aktion}{v.details ? `: ${v.details}` : ""}</span>
                  </li>
                ))}
                <li className="flex flex-wrap gap-x-2 text-slate-500"><span className="tabular-nums">{wann(p.empfangenAm)}</span><span>Eingegangen über {p.quelle === "WEBSEITE" ? "die Webseite" : p.quelle === "EMAIL" ? "E-Mail" : p.quelle === "THREEMA" ? "Threema" : p.quelle === "WHATSAPP" ? "WhatsApp" : p.quelle === "TELEFON" ? "Telefon" : "Notiz"}</span></li>
              </ol>
            )}
          </Abschnitt>
        </div>

        <aside className="space-y-6">
          {lead && (
            <Abschnitt titel="Kontakt aus der Webseite">
              <div className="mb-2"><Chip ton={lead.art === "GEWERBE" ? "warnung" : "info"}>{lead.art === "GEWERBE" ? "Gewerbekunde" : "Privatkunde"}</Chip>{lead.anliegen && <span className="ml-2"><Chip>{lead.anliegen}</Chip></span>}</div>
              <div className="space-y-0.5 text-[15px] leading-relaxed">
                {lead.firma && <div className="font-semibold">{lead.firma}</div>}
                <div>{[lead.vorname, lead.nachname].filter(Boolean).join(" ")}</div>
                {(lead.strasse || lead.ort) && <div className="text-slate-600">Einsatzort: {lead.strasse}{lead.strasse && ", "}{[lead.plz, lead.ort].filter(Boolean).join(" ")}</div>}
                {lead.telefon && <div><a href={`tel:${lead.telefon}`} className="inline-flex items-center gap-1.5 text-oz-700 hover:underline"><Zeichen name="telefon" className="h-4 w-4" />{lead.telefon}</a></div>}
                {lead.email && <div><a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1.5 break-all text-oz-700 hover:underline"><Zeichen name="mail" className="h-4 w-4" />{lead.email}</a></div>}
                {lead.rueckrufZeit && <div className="text-slate-500">Erreichbar: {lead.rueckrufZeit}</div>}
              </div>
            </Abschnitt>
          )}

          <Abschnitt titel="Kunde">
            {kunde ? (
              <Link href={`/kunden/${kunde.id}`} className="block font-semibold text-oz-700 hover:underline">{kundenName(kunde)} <span className="font-normal text-slate-500">Kd-Nr. {kunde.kundennummer}</span></Link>
            ) : (
              <>
                {dubletten.length > 0 && (
                  <div className="hinweis-warnung mb-3 space-y-2 text-sm">
                    <div className="font-semibold">Diesen Kunden gibt es vielleicht schon</div>
                    {dubletten.map((d) => (
                      <div key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span><Link href={`/kunden/${d.id}`} className="font-semibold underline">{d.text}</Link> <span className="block text-xs">{d.grund}</span></span>
                        <form action={anfrageKundeZuordnen.bind(null, id, d.id)}><button className="btn-zweit btn-klein">Zuordnen</button></form>
                      </div>
                    ))}
                  </div>
                )}
                {lead && <form action={leadAlsKunde.bind(null, p.id)} className="mb-3"><button className={dubletten.length ? "btn-zweit w-full" : "btn-primaer w-full"}>{dubletten.length ? "Trotzdem als neuen Kunden anlegen" : "Als neuen Kunden anlegen"}</button></form>}
                <p className="mb-2 text-sm text-slate-500">Oder vorhandenen Kunden wählen:</p>
              </>
            )}
            <form action={eingangKunde.bind(null, p.id)} className="mt-2 flex gap-2" data-kein-warnen>
              <label htmlFor="kundeId" className="sr-only">Kunde wählen</label>
              <select id="kundeId" key={p.kundeId ?? "leer"} name="kundeId" defaultValue={p.kundeId ?? ""} className="feld min-w-0"><option value="">–</option>{kunden.map((k) => <option key={k.id} value={k.id}>{k.kundennummer} {kundenName(k)}</option>)}</select>
              <button className="btn-zweit">OK</button>
            </form>
            {!lead && !kunde && <Link href="/kunden/neu" className="mt-2 inline-block text-sm font-semibold text-oz-700 hover:underline">Neuen Kunden anlegen</Link>}
          </Abschnitt>

          <Abschnitt titel="Weiter damit">
            {auftrag ? (
              <Link href={`/auftraege/${auftrag.id}`} className="mb-3 block rounded-md border border-slate-200 p-3 hover:border-oz-600">
                <span className="text-xs text-slate-500">Auftrag #{auftrag.nummer} · {PROJEKT_STATUS_TEXT[auftrag.status]}</span>
                <span className="block font-semibold">{auftrag.titel}</span>
              </Link>
            ) : null}
            <div className="grid gap-2">
              {istOffen(p.bearbeitung) || p.bearbeitung === "ANGEBOT" ? (
                <>
                  <form action={anfrageZuAngebot.bind(null, id)}><button className="btn-primaer w-full" disabled={!p.kundeId}>Angebot schreiben</button></form>
                  <form action={anfrageZuAuftrag.bind(null, id)}><button className="btn-zweit w-full" disabled={!p.kundeId}>Auftrag anlegen</button></form>
                  {!p.kundeId && <p className="text-sm text-slate-500">Dafür zuerst einen Kunden zuordnen.</p>}
                </>
              ) : null}
              <Link href={`/plantafel/neu${auftrag ? `?projekt=${auftrag.id}` : ""}`} className="btn-zweit w-full">Termin einplanen</Link>
            </div>
          </Abschnitt>
        </aside>
      </div>
    </>
  );
}
