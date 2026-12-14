// Übersicht › Heute: nur, was jetzt Arbeit bedeutet. Jede Kennzahl führt zur passenden gefilterten Liste.
// Auswertungen liegen dort, wo sie gebraucht werden: Antwortzeit bei Anfragen, Zufriedenheit bei Aufträgen, Geld unter Dokumente › Finanzen.
import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { bewerbungenAufraeumen } from "@/lib/bewerbung";
import { aufgabenFuer } from "@/lib/aufgaben";
import { AufgabenListe } from "@/components/aufgaben-liste";
import { anlageTermine } from "@/lib/termine";
import { kundenName, schriftAuf } from "@/lib/format";
import { STATUS_TEXT } from "@/lib/anfragen";
import { berlinTag, berlinZeit, EINSATZ_TEXT } from "@/lib/team";
import { Abschnitt, Chip, Kennzahl, Kopf, Leer } from "@/components/ui";
import { Zeichen } from "@/components/symbole";
import { Stempeluhr } from "@/components/stempeluhr";
import { stempelStand } from "@/lib/stempel";

export const dynamic = "force-dynamic";

const KEINE_WERBUNG = { OR: [{ kategorie: null }, { kategorie: { notIn: ["WERBUNG", "RECHNUNG"] } }] };
const QUELLE_ZEICHEN = { WEBSEITE: "web", WHATSAPP: "chat", THREEMA: "chat", EMAIL: "mail" } as const;

export default async function Heute({ searchParams }: { searchParams: Promise<{ keinZugriff?: string }> }) {
  const b = await requireBenutzer();
  const { keinZugriff } = await searchParams;
  const buero = b.rolle !== "MONTEUR";
  const jetzt = new Date();
  const heuteKey = berlinTag(jetzt);
  if (b.rolle === "ADMIN") await bewerbungenAufraeumen(jetzt); // Löschfristen für Bewerbungen

  const [aufgaben, einsaetze, neueAnfragen, neueAnfragenAnzahl, ueber24, auftraege, inArbeit, dringendPost, dringendAnrufe, anlagen] = await Promise.all([
    aufgabenFuer(b, jetzt),
    db.einsatz.findMany({
      where: { beginn: { lt: new Date(jetzt.getTime() + 36 * 3600_000) }, ende: { gt: new Date(jetzt.getTime() - 36 * 3600_000) }, ...(buero ? {} : { mitarbeiter: { some: { benutzerId: b.id } } }) },
      orderBy: { beginn: "asc" },
      include: { mitarbeiter: { select: { vorname: true, farbe: true } }, standort: { select: { ort: true, kunde: { select: { typ: true, firma: true, vorname: true, nachname: true, kundennummer: true } } } } },
    }),
    buero ? db.posteingang.findMany({ where: { bearbeitung: "NEU", ...KEINE_WERBUNG }, orderBy: [{ dringend: "desc" }, { empfangenAm: "desc" }], take: 5, select: { id: true, von: true, betreff: true, zusammenfassung: true, quelle: true, dringend: true, empfangenAm: true, bearbeitung: true } }) : Promise.resolve([]),
    buero ? db.posteingang.count({ where: { bearbeitung: "NEU", ...KEINE_WERBUNG } }) : Promise.resolve(0),
    buero ? db.posteingang.count({ where: { bearbeitung: "NEU", beantwortetAm: null, empfangenAm: { lt: new Date(jetzt.getTime() - 24 * 3600_000) }, ...KEINE_WERBUNG } }) : Promise.resolve(0),
    buero ? db.projekt.count({ where: { status: { in: ["AUFTRAG", "IN_ARBEIT"] } } }) : Promise.resolve(0),
    buero ? db.projekt.count({ where: { status: "IN_ARBEIT" } }) : Promise.resolve(0),
    buero ? db.posteingang.count({ where: { dringend: true, bearbeitung: { in: ["NEU", "IN_BEARBEITUNG", "RUECKFRAGE"] } } }) : Promise.resolve(0),
    db.anruf.count({ where: { dringend: true, status: { not: "ERLEDIGT" }, ...(buero ? {} : { OR: [{ benutzerId: b.id }, { bearbeiterId: b.id }] }) } }),
    buero ? Promise.resolve([]) : db.anlage.findMany({ select: { kaeltemittel: true, fuellmengeKg: true, hermetisch: true, leckageerkennung: true, letzteDichtheitspruefung: true, letzteWartung: true, inbetriebnahme: true, wartungsintervallMonate: true } }),
  ]);

  const heute = einsaetze.filter((e) => berlinTag(e.beginn) <= heuteKey && berlinTag(e.ende) >= heuteKey);
  const stand = buero ? null : await stempelStand(b.id, jetzt);
  const offenHeute = heute.filter((e) => !e.erledigt && e.ende > jetzt);
  const dringendAufgaben = aufgaben.filter((a) => a.ton === "gefahr").length;
  const stoerungen = dringendPost + dringendAnrufe;
  const stoerungHref = dringendPost > 0 || buero ? "/anfragen?dringend=1" : "/anrufe";
  const faelligePruefungen = anlagen.filter((a) => { const t = anlageTermine(a, jetzt); return t.status === "ueberfaellig" || t.status === "bald"; }).length;

  const stunde = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" }).format(jetzt));
  const gruss = stunde < 11 ? "Guten Morgen" : stunde < 18 ? "Hallo" : "Guten Abend";

  return (
    <>
      {keinZugriff && <div role="alert" className="hinweis-warnung mb-4">Für diesen Bereich fehlt Ihnen die Berechtigung. Sie sind jetzt auf der Übersicht.</div>}
      <Kopf titel={`${gruss}, ${b.name.split(" ")[0]}`} unter={jetzt.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" })}>
        {buero ? (
          <>
            <Link href="/kunden/neu" className="btn-zweit"><Zeichen name="plus" className="h-4 w-4" />Neuer Kunde</Link>
            <Link href="/auftraege/neu" className="btn-primaer"><Zeichen name="plus" className="h-4 w-4" />Neuer Auftrag</Link>
          </>
        ) : (
          <Link href="/auftraege/meine" className="btn-primaer"><Zeichen name="auftraege" className="h-4 w-4" />Meine Aufträge</Link>
        )}
      </Kopf>

      {!buero && <div className="mb-6"><Stempeluhr stand={stand} auswahl={offenHeute.map((e) => ({ id: e.id, text: `${berlinZeit(e.beginn)} ${e.titel}` }))} vorschlag={offenHeute[0]?.id} /></div>}

      <form action="/kunden" role="search" className="relative mb-6">
        <label htmlFor="schnellsuche" className="sr-only">Kunde suchen</label>
        <Zeichen name="suche" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
        <input id="schnellsuche" name="q" type="search" placeholder="Kunde, Ort oder Kundennummer suchen" className="feld pl-10" autoComplete="off" />
      </form>

      <h2 className="sr-only">Kennzahlen</h2>
      {buero ? (
        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <Kennzahl zahl={neueAnfragenAnzahl} text="Neue Anfragen" zeichen="anfragen" href="/anfragen?status=NEU" ton={ueber24 ? "warnung" : "neutral"} unter={ueber24 ? `${ueber24} länger als 24 h` : neueAnfragenAnzahl ? "noch nicht bearbeitet" : "alles beantwortet"} />
          <Kennzahl zahl={auftraege} text="Offene Aufträge" zeichen="auftraege" href="/auftraege?status=beauftragt" unter={inArbeit ? `davon ${inArbeit} in Arbeit` : "beauftragt"} />
          <Kennzahl zahl={heute.length} text="Termine heute" zeichen="planung" href="/plantafel" unter={offenHeute[0] ? `nächster ${berlinZeit(offenHeute[0].beginn)} Uhr` : heute.length ? "alle erledigt" : "nichts geplant"} />
          <Kennzahl zahl={aufgaben.length} text="Offene Aufgaben" zeichen="aufgabe" href="/aufgaben" ton={dringendAufgaben ? "warnung" : "neutral"} unter={dringendAufgaben ? `${dringendAufgaben} dringend` : aufgaben.length ? "nichts Dringendes" : "alles erledigt"} />
          <Kennzahl zahl={stoerungen} text="Dringende Störungen" zeichen="warnung" href={stoerungHref} ton={stoerungen ? "gefahr" : "neutral"} unter={stoerungen ? [dringendPost && `${dringendPost} Anfrage${dringendPost === 1 ? "" : "n"}`, dringendAnrufe && `${dringendAnrufe} Anruf${dringendAnrufe === 1 ? "" : "e"}`].filter(Boolean).join(", ") : "keine"} />
        </div>
      ) : (
        <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kennzahl zahl={heute.length} text="Meine Aufträge heute" zeichen="auftraege" href="/auftraege/meine" unter={offenHeute[0] ? `nächster ${berlinZeit(offenHeute[0].beginn)} Uhr` : heute.length ? "alle erledigt" : "nichts geplant"} />
          <Kennzahl zahl={aufgaben.length} text="Meine Aufgaben" zeichen="aufgabe" href="/aufgaben" ton={dringendAufgaben ? "warnung" : "neutral"} unter={dringendAufgaben ? `${dringendAufgaben} dringend` : "nichts Dringendes"} />
          <Kennzahl zahl={stoerungen} text="Dringende Störungen" zeichen="warnung" href={stoerungHref} ton={stoerungen ? "gefahr" : "neutral"} unter={stoerungen ? "mir zugewiesen" : "keine"} />
          <Kennzahl zahl={faelligePruefungen} text="Fällige Prüfungen" zeichen="anlagen" href="/anlagen?filter=faellig" ton={faelligePruefungen ? "warnung" : "neutral"} unter="nächste 30 Tage" />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5 [&>*]:min-w-0">
        <div className="space-y-6 lg:col-span-3">
          <Abschnitt titel={buero ? "Heute im Einsatz" : "Meine Aufträge heute"} aktion={buero ? <Link href="/plantafel" className="btn-leise btn-klein">Plantafel<Zeichen name="weiter" className="h-4 w-4" /></Link> : <Link href="/auftraege/meine" className="btn-leise btn-klein">Alle<Zeichen name="weiter" className="h-4 w-4" /></Link>}>
            {heute.length === 0 ? <Leer>Heute ist nichts eingeplant.</Leer> : (
              <ul className="-mx-2 divide-y divide-slate-100">
                {heute.map((e, i) => (
                  <li key={e.id}>
                    <Link href={`/plantafel/${e.id}${buero ? "" : "?von=heute"}`} className={`flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-slate-50 ${e.erledigt ? "bg-slate-50" : ""}`}>
                      {!buero && <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${e.erledigt ? "bg-gruen text-white" : "border-2 border-oz-600 text-oz-700"}`}>{e.erledigt ? <Zeichen name="haken" className="h-4 w-4" /> : i + 1}</span>}
                      <span className="w-[4.5rem] shrink-0 text-sm font-semibold tabular-nums text-slate-700">{berlinZeit(e.beginn)}<span className="block font-normal text-slate-500">bis {berlinZeit(e.ende)}</span></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-slate-900">{e.erledigt && <Zeichen name="haken" className="mr-1 inline h-4 w-4 text-emerald-700" />}{e.titel}</span>
                        <span className="block truncate text-sm text-slate-600">{[EINSATZ_TEXT[e.art], e.standort?.kunde && kundenName(e.standort.kunde), e.standort?.ort].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="hidden shrink-0 gap-1 sm:flex">{e.mitarbeiter.map((m) => <span key={m.vorname} className="rounded px-1.5 py-0.5 text-xs font-semibold" style={{ background: m.farbe, color: schriftAuf(m.farbe) }}>{m.vorname}</span>)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Abschnitt>

          {buero && (
            <Abschnitt titel="Neue Anfragen" aktion={<Link href="/anfragen" className="btn-leise btn-klein">Alle Anfragen<Zeichen name="weiter" className="h-4 w-4" /></Link>}>
              {neueAnfragen.length === 0 ? <Leer>Keine neuen Anfragen. Alles ist in Bearbeitung.</Leer> : (
                <ul className="-mx-2 divide-y divide-slate-100">
                  {neueAnfragen.map((a) => (
                    <li key={a.id}>
                      <Link href={`/anfragen/${a.id}`} className="flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-slate-50">
                        <Zeichen name={QUELLE_ZEICHEN[a.quelle as keyof typeof QUELLE_ZEICHEN] ?? "mail"} className="h-5 w-5 shrink-0 text-slate-500" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-slate-900">{a.betreff ?? decrypt(a.zusammenfassung)?.slice(0, 80) ?? "Anfrage"}</span>
                          <span className="block truncate text-sm text-slate-600">{a.von} · {a.empfangenAm.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                        </span>
                        {a.dringend ? <Chip ton="gefahr">Dringend</Chip> : <Chip ton="info">{STATUS_TEXT[a.bearbeitung]}</Chip>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Abschnitt>
          )}
        </div>

        <Abschnitt className="lg:col-span-2" titel="Als Nächstes zu tun" aktion={<Link href="/aufgaben" className="btn-leise btn-klein">Alle Aufgaben<Zeichen name="weiter" className="h-4 w-4" /></Link>}>
          {aufgaben.length === 0 ? <Leer>Keine offenen Aufgaben.</Leer> : <AufgabenListe liste={aufgaben.slice(0, 7)} />}
          {aufgaben.length > 7 && <p className="mt-3 text-sm text-slate-600">… und {aufgaben.length - 7} weitere unter <Link href="/aufgaben" className="font-semibold text-oz-700 hover:underline">Aufgaben</Link>.</p>}
        </Abschnitt>
      </div>
    </>
  );
}
