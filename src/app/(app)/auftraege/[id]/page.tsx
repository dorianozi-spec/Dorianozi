import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { datum, kundenName, schriftAuf } from "@/lib/format";
import { BELEG_TEXT, PROJEKT_STATUS_TEXT, rund } from "@/lib/kalkulation";
import { kalkulationsBasis } from "@/lib/einstellungen";
import { stundenVon, stundenText, EINSATZ_TEXT, berlinZeit } from "@/lib/team";
import { euro } from "@/lib/stamm";
import { projektStatus, projektNotiz, projektEintragLoeschen } from "@/lib/aktionen/projekte";
import { projektVerlauf } from "@/lib/verlauf";
import { AUFTRAG_SCHRITTE, AUFTRAG_TON, JETZT_DRAN, START_REITER, WEITER } from "@/lib/auftraege";
import { DEFINITIONEN, nummerText, type ProtokollTyp } from "@/lib/protokolle";
import { AblageUpload } from "@/components/ablage-upload";
import { PflichtListe } from "@/components/pflicht-liste";
import { Formular, Absenden } from "@/components/formular";
import { Abschnitt, Chip, Info, Kopf, Leer, SeitenReiter, Zurueck } from "@/components/ui";
import { Zeichen } from "@/components/symbole";
import { BelegStatus } from "@/components/beleg-status";

export const dynamic = "force-dynamic";

const REITER = [
  { id: "ueberblick", text: "Überblick" },
  { id: "angebote", text: "Angebote & Rechnungen" },
  { id: "termine", text: "Termine & Techniker" },
  { id: "zeiten", text: "Zeiten & Material" },
  { id: "dokumente", text: "Berichte & Dokumente" },
  { id: "verlauf", text: "Verlauf" },
] as const;
type ReiterId = (typeof REITER)[number]["id"];

const wann = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const groesse = (n: number | null) => (n ? (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`) : "");

export default async function Auftrag({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pflicht?: string; tab?: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const p = await db.projekt.findUnique({
    where: { id },
    include: {
      kunde: true, standort: { include: { anlagen: { select: { id: true, bezeichnung: true } } } },
      belege: { orderBy: { erstelltAm: "asc" } },
      einsaetze: { orderBy: { beginn: "asc" }, include: { mitarbeiter: { select: { vorname: true, nachname: true, farbe: true } }, anlage: { select: { bezeichnung: true } } } },
      zeiten: { orderBy: { beginn: "desc" }, include: { mitarbeiter: { select: { vorname: true, nachname: true } } } },
      ausgaben: { orderBy: { datum: "desc" } },
    },
  });
  if (!p) notFound();
  const tab: ReiterId = REITER.some((r) => r.id === sp.tab) ? (sp.tab as ReiterId) : (START_REITER[p.status] as ReiterId);
  const anfrage = await db.posteingang.findFirst({ where: { projektId: id }, select: { id: true, betreff: true } });

  // Nachkalkulation: was wurde abgerechnet, was hat es gekostet?
  const k = await kalkulationsBasis();
  const gueltig = p.belege.filter((b) => b.status !== "STORNIERT" && b.status !== "ENTWURF");
  const angebot = gueltig.filter((b) => b.art === "ANGEBOT").reduce((m, b) => Math.max(m, b.netto), 0);
  const rechnungen = gueltig.filter((b) => b.art !== "ANGEBOT");
  const umsatz = rund(rechnungen.reduce((s, b) => s + b.netto, 0));
  const bezahlt = rund(rechnungen.filter((b) => b.status === "BEZAHLT").reduce((s, b) => s + (b.bezahltBetrag ?? b.brutto), 0));
  const stunden = rund(p.zeiten.reduce((s, z) => s + stundenVon(z), 0));
  const lohnkosten = rund(stunden * k.ergebnis.selbstkosten);
  const material = rund(p.ausgaben.reduce((s, a) => s + a.netto, 0));
  const ergebnis = rund(umsatz - lohnkosten - material);
  const weiter = WEITER[p.status];
  const naechster = p.einsaetze.find((e) => e.ende >= new Date());
  const schrittPos = AUFTRAG_SCHRITTE.indexOf(p.status);

  return (
    <>
      <Zurueck href="/auftraege" text="Aufträgen" aktuell={`#${p.nummer} ${p.titel}`} />
      <Kopf titel={p.titel} unter={<>#{p.nummer} · <Link href={`/kunden/${p.kundeId}`} className="font-semibold text-oz-700 hover:underline">{kundenName(p.kunde)}</Link>{p.standort && <> · <Link href={`/standorte/${p.standort.id}`} className="text-oz-700 hover:underline">{p.standort.bezeichnung}{p.standort.ort ? `, ${p.standort.ort}` : ""}</Link></>}</>}>
        <Link href={`/auftraege/${id}/bearbeiten`} className="btn-zweit"><Zeichen name="stift" className="h-4 w-4" />Bearbeiten</Link>
      </Kopf>
      {sp.pflicht === "offen" && <div role="alert" className="hinweis-warnung mb-4">Der Auftrag kann noch nicht abgeschlossen werden: Es fehlen Pflichtprotokolle nach F-Gase-Verordnung (Reiter „Berichte & Dokumente“).</div>}

      {/* Aktueller Schritt mit genau einem nächsten Knopf */}
      <section aria-label="Auftragsstand" className="karte mb-6">
        <ol className="mb-4 grid grid-cols-6 gap-1 text-center text-xs sm:text-sm">
          {AUFTRAG_SCHRITTE.map((s, i) => (
            <li key={s} aria-current={s === p.status ? "step" : undefined} className="min-w-0">
              <div className={`mb-1.5 h-1.5 rounded-full ${s === p.status ? "bg-oz-600" : schrittPos >= 0 && i < schrittPos ? "bg-oz-200" : "bg-slate-200"}`} />
              <span className={`block truncate ${s === p.status ? "font-semibold text-slate-900" : "text-slate-500"}`}>{PROJEKT_STATUS_TEXT[s]}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[15px]"><Chip ton={AUFTRAG_TON[p.status]}>{PROJEKT_STATUS_TEXT[p.status]}</Chip> <span className="ml-1 text-slate-700">{JETZT_DRAN[p.status]}</span></p>
          <div className="flex flex-wrap gap-2">
            {p.status === "ANFRAGE" && <Link href={`/belege/neu?art=ANGEBOT&projekt=${id}`} className="btn-primaer">Angebot schreiben</Link>}
            {p.status === "AUFTRAG" && <Link href={`/plantafel/neu?standort=${p.standortId ?? ""}&projekt=${id}`} className="btn-primaer">Einsatz einplanen</Link>}
            {p.status === "ERLEDIGT" && <Link href={`/belege/neu?art=RECHNUNG&projekt=${id}`} className="btn-primaer">Rechnung schreiben</Link>}
            {weiter && <form action={projektStatus.bind(null, id, weiter[0])}><button className={p.status === "ANFRAGE" || p.status === "AUFTRAG" || p.status === "ERLEDIGT" ? "btn-zweit" : "btn-primaer"}>{weiter[1]}</button></form>}
            {(p.status === "ANFRAGE" || p.status === "ANGEBOT") && <form action={projektStatus.bind(null, id, "VERLOREN")}><button className="btn-leise">Abgesagt</button></form>}
          </div>
        </div>
      </section>

      <SeitenReiter basis={`/auftraege/${id}`} p={{}} reiter={[...REITER]} aktiv={tab} label="Auftragsmappe" standard={START_REITER[p.status]} />
      {/* Der erste Reiter in der Adresse ist "ueberblick" nur, wenn er nicht der Startreiter ist */}

      {tab === "ueberblick" && (
        <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
          <div className="space-y-6 lg:col-span-2">
            <Abschnitt titel="Auftrag">
              <div className="grid gap-4 sm:grid-cols-2">
                <Info label="Kunde"><Link href={`/kunden/${p.kundeId}`} className="text-oz-700 hover:underline">{kundenName(p.kunde)}</Link></Info>
                <Info label="Einsatzadresse">{p.standort ? <Link href={`/standorte/${p.standort.id}`} className="text-oz-700 hover:underline">{[p.standort.bezeichnung, p.standort.strasse, [p.standort.plz, p.standort.ort].filter(Boolean).join(" ")].filter(Boolean).join("\n")}</Link> : "Noch keine. Unter „Bearbeiten“ wählen."}</Info>
                <Info label="Anlagen am Einsatzort">{p.standort?.anlagen.map((a) => a.bezeichnung).join(", ")}</Info>
                <Info label="Nächster Termin">{naechster ? `${datum(naechster.beginn)} ${berlinZeit(naechster.beginn)} · ${naechster.mitarbeiter.map((m) => m.vorname).join(", ") || "ohne Techniker"}` : ""}</Info>
                {anfrage && <Info label="Entstanden aus"><Link href={`/anfragen/${anfrage.id}`} className="text-oz-700 hover:underline">{anfrage.betreff ?? "Anfrage"}</Link></Info>}
              </div>
              {p.beschreibung && <div className="mt-5 border-t border-slate-100 pt-4"><Info label="Beschreibung">{decrypt(p.beschreibung)}</Info></div>}
            </Abschnitt>
          </div>
          <div className="space-y-6">
            <PflichtListe projektId={id} standortId={p.standortId} />
            <Abschnitt titel="Zahlen">
              <dl className="space-y-2 text-[15px]">
                <Zeile t="Angebot netto" w={angebot ? euro(angebot) : "–"} />
                <Zeile t="Abgerechnet netto" w={euro(umsatz)} u={bezahlt ? `${euro(bezahlt)} bezahlt` : undefined} />
                <Zeile t={`Arbeitszeit ${stundenText(stunden)}`} w={euro(lohnkosten)} />
                <Zeile t="Material / Fremdkosten" w={euro(material)} />
                <Zeile t="Ergebnis" w={euro(ergebnis)} farbe={umsatz === 0 ? "" : ergebnis >= 0 ? "text-emerald-700" : "text-red-700"} u={umsatz > 0 ? `${Math.round((ergebnis / umsatz) * 100)} % vom Umsatz` : "noch nichts abgerechnet"} />
              </dl>
            </Abschnitt>
          </div>
        </div>
      )}

      {tab === "angebote" && (
        <Abschnitt titel="Angebote & Rechnungen" flach aktion={
          <div className="flex flex-wrap gap-2">
            <Link href={`/belege/neu?art=ANGEBOT&projekt=${id}`} className="btn-zweit btn-klein"><Zeichen name="plus" className="h-4 w-4" />Angebot</Link>
            <Link href={`/belege/neu?art=RECHNUNG&projekt=${id}`} className="btn-zweit btn-klein"><Zeichen name="plus" className="h-4 w-4" />Rechnung</Link>
          </div>}>
          {p.belege.length === 0 ? <Leer>Noch keine Angebote oder Rechnungen.</Leer> : (
            <div className="flaeche-plan overflow-x-auto">
              <table className="tabelle">
                <thead><tr><th>Beleg</th><th className="hidden sm:table-cell">Datum</th><th className="text-right">Brutto</th><th>Status</th></tr></thead>
                <tbody>{p.belege.map((b) => (
                  <tr key={b.id}>
                    <td><Link href={`/belege/${b.id}`} className="font-semibold text-oz-700 hover:underline">{BELEG_TEXT[b.art]} {b.nummer ?? "(Entwurf)"}</Link><div className="truncate text-sm text-slate-500">{b.betreff}</div></td>
                    <td className="hidden tabular-nums sm:table-cell">{datum(b.datum)}</td>
                    <td className="text-right tabular-nums">{euro(b.brutto)}</td>
                    <td><BelegStatus status={b.status} /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Abschnitt>
      )}

      {tab === "termine" && (
        <Abschnitt titel="Termine & Techniker" flach aktion={<Link href={`/plantafel/neu?standort=${p.standortId ?? ""}&projekt=${id}`} className="btn-zweit btn-klein"><Zeichen name="plus" className="h-4 w-4" />Einsatz einplanen</Link>}>
          {p.einsaetze.length === 0 ? <Leer>Noch kein Einsatz eingeplant.</Leer> : (
            <div className="flaeche-plan overflow-x-auto">
              <table className="tabelle">
                <thead><tr><th>Wann</th><th>Einsatz</th><th className="hidden sm:table-cell">Techniker</th><th>Stand</th></tr></thead>
                <tbody>{p.einsaetze.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap tabular-nums">{datum(e.beginn)}<div className="text-sm text-slate-500">{berlinZeit(e.beginn)}–{berlinZeit(e.ende)}</div></td>
                    <td><Link href={`/plantafel/${e.id}`} className="font-semibold text-oz-700 hover:underline">{e.titel}</Link><div className="text-sm text-slate-500">{EINSATZ_TEXT[e.art]}{e.anlage ? ` · ${e.anlage.bezeichnung}` : ""}</div></td>
                    <td className="hidden sm:table-cell"><div className="flex flex-wrap gap-1">{e.mitarbeiter.map((m) => <span key={m.vorname + m.nachname} className="chip" style={{ background: m.farbe, color: schriftAuf(m.farbe) }}>{m.vorname}</span>)}</div></td>
                    <td>{e.abgeschlossenAm ? <Chip ton="ok">unterschrieben</Chip> : e.erledigt ? <Chip ton="ok">erledigt</Chip> : <Chip ton="info">geplant</Chip>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Abschnitt>
      )}

      {tab === "zeiten" && (
        <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <Abschnitt titel={`Arbeitszeiten (${stundenText(stunden)})`}>
            {p.zeiten.length === 0 ? <p className="text-sm text-slate-500">Monteure wählen beim Stempeln unter „Zeiten“ diesen Auftrag aus.</p> : (
              <div className="overflow-x-auto"><table className="tabelle"><tbody>{p.zeiten.map((z) => <tr key={z.id}><td className="tabular-nums">{datum(z.beginn)}</td><td>{z.mitarbeiter.vorname} {z.mitarbeiter.nachname}{z.notiz && <div className="text-sm text-slate-500">{z.notiz}</div>}</td><td className="text-right tabular-nums">{stundenText(stundenVon(z))}</td></tr>)}</tbody></table></div>
            )}
          </Abschnitt>
          <Abschnitt titel="Material & Eingangsrechnungen" aktion={<Link href={`/finanzen/ausgaben?projekt=${id}`} className="btn-leise btn-klein"><Zeichen name="plus" className="h-4 w-4" />erfassen</Link>}>
            {p.ausgaben.length === 0 ? <p className="text-sm text-slate-500">Noch keine Kosten erfasst. Material aus Arbeitsberichten steht in den Berichten.</p> : (
              <ul className="divide-y divide-slate-100 text-[15px]">{p.ausgaben.map((a) => <li key={a.id} className="flex justify-between gap-2 py-2"><span>{datum(a.datum)} {a.lieferant}</span><span className="tabular-nums">{euro(a.netto)}</span></li>)}</ul>
            )}
          </Abschnitt>
        </div>
      )}

      {tab === "dokumente" && <Dokumente id={id} standortId={p.standortId} seit={p.erstelltAm} />}
      {tab === "verlauf" && <Verlauf id={id} />}
    </>
  );
}

function Zeile({ t, w, u, farbe = "" }: { t: string; w: string; u?: string; farbe?: string }) {
  return <div className="flex items-baseline justify-between gap-3"><dt className="text-slate-600">{t}{u && <span className="block text-xs text-slate-500">{u}</span>}</dt><dd className={`font-semibold tabular-nums ${farbe}`}>{w}</dd></div>;
}

async function Dokumente({ id, standortId, seit }: { id: string; standortId: string | null; seit: Date }) {
  const [akte, protokolle, benutzer] = await Promise.all([
    db.projektEintrag.findMany({ where: { projektId: id }, orderBy: [{ erstelltAm: "desc" }] }),
    db.protokolleintrag.findMany({ where: { OR: [{ projektId: id }, ...(standortId ? [{ standortId, datum: { gte: seit } }] : [])] }, orderBy: { datum: "desc" }, take: 30, include: { anlage: { select: { bezeichnung: true } } } }),
    db.benutzer.findMany({ select: { id: true, name: true } }),
  ]);
  const bName = new Map(benutzer.map((x) => [x.id, x.name]));
  return (
    <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
      <div className="space-y-6 lg:col-span-2">
        <Abschnitt titel="Akte: E-Mails, Dateien und Notizen">
          <AblageUpload projektId={id} />
          <Formular action={projektNotiz.bind(null, id)} className="mt-4 flex flex-wrap gap-2">
            <label htmlFor="notiz" className="sr-only">Notiz</label>
            <input id="notiz" name="notiz" placeholder="Notiz zum Auftrag, z. B. „Kunde wünscht Termin nach 14 Uhr“" className="feld min-w-0 flex-1" autoComplete="off" />
            <Absenden className="btn-zweit">Notiz speichern</Absenden>
          </Formular>
          {akte.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-100">
              {akte.map((e) => (
                <li key={e.id} className="flex items-start gap-3 py-3">
                  <span className="mt-0.5 text-slate-500"><Zeichen name={e.art === "EMAIL" ? "mail" : e.art === "NOTIZ" ? "stift" : "dokumente"} className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    {e.art === "NOTIZ" ? <p className="whitespace-pre-wrap text-[15px]">{decrypt(e.text)}</p> : e.art === "EMAIL" ? (
                      <details>
                        <summary className="cursor-pointer"><span className="font-semibold">{e.betreff || "(ohne Betreff)"}</span> <span className="text-sm text-slate-500">von {e.von ?? "?"}{e.mailDatum ? ` · ${wann(e.mailDatum)}` : ""}</span></summary>
                        <div className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm text-slate-700">{e.an && <div className="mb-2 text-xs text-slate-500">An: {e.an}</div>}{decrypt(e.text) || "(kein Text)"}</div>
                        <a href={`/api/dateien/projekt/${e.id}`} className="mt-1 inline-block text-sm text-oz-700 hover:underline">Original herunterladen ({e.name})</a>
                      </details>
                    ) : (
                      <a href={`/api/dateien/projekt/${e.id}`} target="_blank" className="font-semibold text-oz-700 hover:underline">{e.name}</a>
                    )}
                    <div className="text-xs text-slate-500">{e.art !== "EMAIL" && e.betreff ? `${e.betreff} · ` : ""}{e.benutzerId ? bName.get(e.benutzerId) : "–"} · {wann(e.erstelltAm)}{e.groesse ? ` · ${groesse(e.groesse)}` : ""}</div>
                  </div>
                  <form action={projektEintragLoeschen.bind(null, e.id)} data-kein-warnen><button className="rounded p-1 text-slate-500 hover:text-red-700" aria-label="Eintrag löschen" title="löschen"><Zeichen name="kreuz" className="h-4 w-4" /></button></form>
                </li>
              ))}
            </ul>
          )}
        </Abschnitt>
      </div>
      <div className="space-y-6">
        <PflichtListe projektId={id} standortId={standortId} />
        <Abschnitt titel="Serviceberichte & Protokolle">
          {protokolle.length === 0 ? <p className="text-sm text-slate-500">Noch keine Protokolle zu diesem Auftrag.</p> : (
            <ul className="space-y-1.5 text-[15px]">{protokolle.map((x) => <li key={x.id}><Link href={`/protokolle/${x.id}`} className="text-oz-700 hover:underline">{DEFINITIONEN[x.typ as ProtokollTyp].kurz} {nummerText(x.nummer, x.datum)}</Link><span className="block text-sm text-slate-500">{datum(x.datum)} · {x.monteurName}{x.anlage ? ` · ${x.anlage.bezeichnung}` : ""}</span></li>)}</ul>
          )}
        </Abschnitt>
      </div>
    </div>
  );
}

async function Verlauf({ id }: { id: string }) {
  const verlauf = await projektVerlauf(id);
  if (verlauf.length === 0) return <Leer>Noch keine Einträge.</Leer>;
  return (
    <ol className="flaeche-plan divide-y divide-slate-100">
      {verlauf.slice(0, 200).map((v, i) => (
        <li key={i} className="flex flex-wrap gap-x-3 px-4 py-2.5 text-[15px]">
          <span className="w-32 shrink-0 tabular-nums text-slate-500">{wann(v.zeit)}</span>
          <span className="font-semibold">{v.wer}</span>
          <span className="min-w-0">{v.text}</span>
        </li>
      ))}
    </ol>
  );
}
