import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { imBereich, monteurBereich, sonst404 } from "@/lib/objektrechte";
import { decryptFields, VERSCHLUESSELT } from "@/lib/crypto";
import { datum, datumInput, kundenName, ART_TEXT } from "@/lib/format";
import { anlageTermine } from "@/lib/termine";
import { anlageLoeschen, pruefungErledigt } from "@/lib/aktionen/anlagen";
import { Formular, Absenden, LoeschenKnopf } from "@/components/formular";
import { Info, Kopf, StatusPunkt, Zurueck } from "@/components/ui";
import { DEFINITIONEN, nummerText, type ProtokollTyp } from "@/lib/protokolle";
import { addMonate } from "@/lib/fgas";
import { Zeichen } from "@/components/symbole";
import { LoeschSperreHinweis } from "@/components/loeschsperre-hinweis";

export const dynamic = "force-dynamic";

export default async function AnlageDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ loeschen?: string; bis?: string }> }) {
  const hinweis = await searchParams;
  const b = await requireBenutzer();
  const { id } = await params;
  const roh = await db.anlage.findUnique({
    where: { id },
    include: {
      standort: { include: { kunde: true } },
      protokolle: { orderBy: { datum: "desc" }, take: 6 },
      logbuch: { where: { art: "PRUEFUNG" }, orderBy: { datum: "desc" }, take: 1 },
    },
  });
  if (!roh) notFound();
  sonst404(imBereich(await monteurBereich(b), "standort", roh.standortId)); // Monteure: nur Anlagen an Standorten ihrer Einsätze
  const a = decryptFields(roh, VERSCHLUESSELT.anlage);
  const t = anlageTermine(a);
  const bearbeiten = b.rolle !== "MONTEUR";
  const heute = datumInput(new Date());
  const letztePruefung = roh.logbuch[0];
  const nachpruefung = letztePruefung && /undicht/.test(letztePruefung.text) ? addMonate(letztePruefung.datum, 1) : null;
  const typen: ProtokollTyp[] = [a.art === "KAELTE" ? "WARTUNG_KAELTE" : "WARTUNG_KLIMA", "DICHTHEIT", "ARBEITSBERICHT", "INBETRIEBNAHME"];

  return (
    <>
      <Zurueck href={`/standorte/${a.standortId}`} text={roh.standort.bezeichnung} kette={[{ href: "/kunden", text: "Kunden" }, { href: `/kunden/${roh.standort.kundeId}`, text: kundenName(roh.standort.kunde) }, { href: `/standorte/${a.standortId}`, text: roh.standort.bezeichnung }]} aktuell={a.bezeichnung} />
      <LoeschSperreHinweis p={hinweis} was="fgas" />
      <Kopf titel={a.bezeichnung} unter={`${ART_TEXT[a.art]}${a.hersteller ? ` · ${a.hersteller}` : ""}${a.modell ? ` ${a.modell}` : ""}`}>
        {bearbeiten && <Link href={`/anlagen/${id}/bearbeiten`} className="btn-zweit">Bearbeiten</Link>}
        {bearbeiten && <Link href={`/plantafel/neu?anlage=${id}`} className="btn-zweit">Einplanen</Link>}
      </Kopf>

      {nachpruefung && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
          <strong>Undichtigkeit festgestellt am {datum(letztePruefung.datum)}.</strong> Nach der Reparatur ist eine Nachprüfung bis spätestens {datum(nachpruefung)} nötig.
        </div>
      )}

      <section className="karte mb-6 flex flex-wrap items-center gap-2" aria-labelledby="neues-protokoll">
        <h2 id="neues-protokoll" className="mr-2 text-lg font-bold">Neues Protokoll</h2>
        {typen.map((t, i) => (
          <Link key={t} href={`/anlagen/${id}/protokoll?typ=${t}`} className={i === 0 ? "btn-primaer" : "btn-zweit"}><Zeichen name="plus" className="h-4 w-4" />{DEFINITIONEN[t].kurz}</Link>
        ))}
      </section>

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Termin titel="Nächste Dichtheitsprüfung" wann={t.naechsteDichtheit} status={t.statusDichtheit} letzte={a.letzteDichtheitspruefung}
          leer={t.pruef.hinweis} eintragbar={t.pruef.intervallMonate !== null} erinnern={bearbeiten ? `/anlagen/${id}/erinnerung?was=dichtheit` : undefined} action={pruefungErledigt.bind(null, id, "dichtheit")} heute={heute} />
        <Termin titel="Nächste Wartung" wann={t.naechsteWartung} status={t.statusWartung} letzte={a.letzteWartung}
          leer="Datum der Inbetriebnahme oder letzten Wartung eintragen" erinnern={bearbeiten ? `/anlagen/${id}/erinnerung?was=wartung` : undefined} action={pruefungErledigt.bind(null, id, "wartung")} heute={heute} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="karte grid grid-cols-2 gap-4">
          <h2 className="col-span-2 text-lg font-semibold">Stammdaten</h2>
          <Info label="Hersteller">{a.hersteller}</Info>
          <Info label="Modell">{a.modell}</Info>
          <Info label="Seriennummer">{a.seriennummer}</Info>
          <Info label="Baujahr">{a.baujahr}</Info>
          <Info label="Inbetriebnahme">{datum(a.inbetriebnahme)}</Info>
          <Info label="Wartungsintervall">{a.wartungsintervallMonate} Monate</Info>
          <Info label="Kunde zuletzt erinnert">{a.letzteErinnerung ? datum(a.letzteErinnerung) : null}</Info>
          <div className="col-span-2"><Info label="Notizen">{a.notizen}</Info></div>
        </section>
        <section className="karte grid grid-cols-2 gap-4">
          <h2 className="col-span-2 text-lg font-semibold">Kältemittel & F-Gas</h2>
          <Info label="Kältemittel">{a.kaeltemittel}</Info>
          <Info label="Füllmenge">{a.fuellmengeKg != null ? `${a.fuellmengeKg.toLocaleString("de-DE")} kg` : null}</Info>
          <Info label="GWP">{t.pruef.gwp?.toLocaleString("de-DE")}</Info>
          <Info label="CO₂-Äquivalent">{t.pruef.co2eTonnen != null ? `${t.pruef.co2eTonnen.toLocaleString("de-DE")} t` : null}</Info>
          <Info label="Hermetisch">{a.hermetisch ? "Ja" : "Nein"}</Info>
          <Info label="Leckage-Erkennung">{a.leckageerkennung ? "Ja" : "Nein"}</Info>
          <div className="col-span-2 rounded-lg bg-oz-50 p-3 text-sm text-oz-900">
            <strong>Prüfpflicht:</strong> {t.pruef.hinweis}
            <div className="mt-1 text-xs text-slate-500">Berechnet nach VO (EU) 2024/573 – bitte fachlich gegenprüfen.</div>
          </div>
        </section>
      </div>

      <section className="karte mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Protokolle</h2>
          <Link href={`/anlagen/${id}/logbuch`} className="btn-zweit">Logbuch</Link>
        </div>
        {roh.protokolle.length === 0 ? (
          <p className="text-slate-500">Noch keine Protokolle für diese Anlage.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {roh.protokolle.map((p) => (
              <li key={p.id}>
                <Link href={`/protokolle/${p.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                  <div>
                    <div className="font-medium">{DEFINITIONEN[p.typ as ProtokollTyp].kurz}</div>
                    <div className="text-sm text-slate-500">{datum(p.datum)} · {nummerText(p.nummer, p.datum)} · {p.monteurName}</div>
                  </div>
                  {p.ergebnis && <span className={`text-sm ${/undicht|Mängel|Folge/.test(p.ergebnis) ? "text-red-700" : "text-emerald-700"}`}>{p.ergebnis}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {bearbeiten && (
        <div className="mt-6">
          <LoeschenKnopf action={anlageLoeschen.bind(null, id)} frage={`Anlage „${a.bezeichnung}“ löschen?`}>Anlage löschen</LoeschenKnopf>
        </div>
      )}
    </>
  );
}

function Termin({ titel, wann, status, letzte, leer, action, heute, eintragbar = true, erinnern }: {
  titel: string; wann: Date | null; eintragbar?: boolean; erinnern?: string; status: Parameters<typeof StatusPunkt>[0]["status"]; letzte: Date | null; leer: string; heute: string;
  action: Parameters<typeof Formular>[0]["action"];
}) {
  return (
    <div className="karte">
      <div className="text-sm text-slate-500">{titel}</div>
      {wann ? (
        <div className="mt-1 flex items-center gap-3"><span className="text-2xl font-semibold">{datum(wann)}</span><StatusPunkt status={status} /></div>
      ) : (
        <div className="mt-1 text-slate-600">{leer}</div>
      )}
      <div className="mt-1 text-sm text-slate-500">Zuletzt: {datum(letzte)}</div>
      {erinnern && wann && <Link href={erinnern} className="btn-zweit mt-3 w-full sm:w-auto">Kunden per E-Mail erinnern</Link>}
      {eintragbar && <details className="mt-3">
        <summary className="cursor-pointer text-sm text-oz-600">✓ Als erledigt eintragen</summary>
        <Formular action={action} className="mt-2 flex flex-wrap items-end gap-2">
          <input type="date" name="am" defaultValue={heute} className="feld w-auto" />
          <Absenden>Speichern</Absenden>
        </Formular>
      </details>}
    </div>
  );
}
