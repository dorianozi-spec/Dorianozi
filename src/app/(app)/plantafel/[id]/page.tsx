// Einsatz-Akte: alles, was Monteur und Büro zu einem Termin brauchen.
// Reiter: Auftrag (vor Ort, interne Infos, Rückmeldung) · Protokolle · Anlagen · Verlauf. Eine Adresse je Einsatz.
import { PflichtListe } from "@/components/pflicht-liste";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { darfEinsatz, sonst404 } from "@/lib/objektrechte";
import { decrypt } from "@/lib/crypto";
import { datum, kundenName, zahl, ART_TEXT } from "@/lib/format";
import { EINSATZ_TEXT, berlinTag, berlinZeit, stundenVon, stundenText } from "@/lib/team";
import { einsatzErledigt, einsatzLoeschen } from "@/lib/aktionen/team";
import { einsatzRueckmeldung } from "@/lib/aktionen/stempel";
import { Formular, Absenden, LoeschenKnopf } from "@/components/formular";
import { Abschnitt, Chip, Info, Kopf, Leer, SeitenReiter, StatusPunkt, Zurueck } from "@/components/ui";
import { Zeichen } from "@/components/symbole";
import { Stempeluhr } from "@/components/stempeluhr";
import { stempelStand } from "@/lib/stempel";
import { mappenStand } from "@/lib/mappe";
import { anlageTermine } from "@/lib/termine";
import { DEFINITIONEN, nummerText } from "@/lib/protokolle";

export const dynamic = "force-dynamic";

const REITER = ["auftrag", "protokolle", "anlagen", "verlauf"] as const;
type ReiterId = (typeof REITER)[number];

export default async function EinsatzSeite({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ gespeichert?: string; abgeschlossen?: string; von?: string; tab?: string }> }) {
  const b = await requireBenutzer();
  const { id } = await params;
  const sp = await searchParams;
  const e = await db.einsatz.findUnique({
    where: { id },
    include: { mitarbeiter: true, fahrzeug: true, anlage: true, standort: { include: { kunde: true } }, projekt: { select: { id: true, nummer: true, titel: true, beschreibung: true } } },
  });
  if (!e) notFound();
  sonst404(await darfEinsatz(b, id)); // Monteure: nur Einsätze, für die sie eingeteilt sind
  const darf = DARF_BEARBEITEN.includes(b.rolle);
  const meins = e.mitarbeiter.some((m) => m.benutzerId === b.id);
  const tab: ReiterId = REITER.includes(sp.tab as ReiterId) ? (sp.tab as ReiterId) : "auftrag";
  const s = e.standort;
  const adresse = s ? [s.strasse, [s.plz, s.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  const telefon = decrypt(s?.telefonVorOrt);
  const mehrtaegig = berlinTag(e.beginn) !== berlinTag(e.ende);
  const zugang = decrypt(s?.zugangsinfo);

  // Rücksprung nur zu festen, internen Zielen (keine Adresse aus der URL übernehmen)
  const woche = { href: `/plantafel?woche=${berlinTag(e.beginn)}`, text: b.rolle === "MONTEUR" ? "Woche" : "Plantafel" };
  const ZIELE: Record<string, { href: string; text: string }> = { meine: { href: "/auftraege/meine", text: "Meine Aufträge" }, heute: { href: "/", text: "Übersicht" }, woche };
  const zurueck = ZIELE[sp.von ?? ""] ?? (b.rolle === "MONTEUR" ? ZIELE.meine : woche);
  const von = sp.von && ZIELE[sp.von] ? sp.von : undefined;

  const [mappe, anlagen, stand, frueher, verlauf, zeiten] = await Promise.all([
    mappenStand(id, e.protokolle),
    e.anlage ? Promise.resolve([e.anlage]) : s ? db.anlage.findMany({ where: { standortId: s.id }, orderBy: { bezeichnung: "asc" } }) : Promise.resolve([]),
    meins ? stempelStand(b.id) : Promise.resolve(null),
    s ? db.protokolleintrag.findMany({ where: { standortId: s.id, OR: [{ einsatzId: null }, { einsatzId: { not: id } }] }, orderBy: { datum: "desc" }, take: 15, select: { id: true, nummer: true, typ: true, datum: true, ergebnis: true, anlage: { select: { bezeichnung: true } } } }) : Promise.resolve([]),
    s ? db.einsatz.findMany({ where: { standortId: s.id, id: { not: id } }, orderBy: { beginn: "desc" }, take: 15, select: { id: true, titel: true, art: true, beginn: true, erledigt: true, abgeschlossenAm: true, rueckmeldung: true, notiz: true, mitarbeiter: { select: { vorname: true, nachname: true } } } }) : Promise.resolve([]),
    db.zeiteintrag.findMany({ where: { einsatzId: id, ...(darf ? {} : { mitarbeiter: { benutzerId: b.id } }) }, orderBy: { beginn: "asc" }, include: { mitarbeiter: { select: { vorname: true, nachname: true } } } }),
  ]);
  // Mit Anlage am Einsatz: auch die übrigen Anlagen am Standort zeigen (Monteur sieht, was dort noch steht)
  const alleAnlagen = e.anlage && s ? [e.anlage, ...(await db.anlage.findMany({ where: { standortId: s.id, id: { not: e.anlage.id } }, orderBy: { bezeichnung: "asc" } }))] : anlagen;

  const zusatz = `&einsatz=${id}${e.projektId ? `&projekt=${e.projektId}` : ""}`;
  const link = (typ: keyof typeof DEFINITIONEN, anlageId?: string) => DEFINITIONEN[typ].braucheAnlage ? `/anlagen/${anlageId}/protokoll?typ=${typ}${zusatz}` : `/standorte/${s?.id}/arbeitsbericht?${zusatz.slice(1)}`;
  const weitere = (["ARBEITSBERICHT", "WARTUNG_KLIMA", "WARTUNG_KAELTE", "DICHTHEIT", "INBETRIEBNAHME"] as const).filter((t) => !mappe.punkte.some((p) => p.typ === t) && (!DEFINITIONEN[t].braucheAnlage || anlagen.length));
  const mappeFertig = mappe.punkte.filter((p) => p.erledigt.length > 0).length;
  const intern = { buero: decrypt(e.notiz), auftrag: decrypt(e.projekt?.beschreibung), standort: decrypt(s?.notizen), anlage: e.anlage ? decrypt(e.anlage.notizen) : null };
  const rueckmeldung = decrypt(e.rueckmeldung);
  const darfRueckmelden = darf || meins;
  const p = { von, tab: sp.tab };

  return (
    <>
      <Zurueck href={zurueck.href} text={zurueck.text} />
      <Kopf titel={e.titel} unter={`${EINSATZ_TEXT[e.art]} · ${datum(e.beginn)} ${berlinZeit(e.beginn)}–${mehrtaegig ? `${datum(e.ende)} ` : ""}${berlinZeit(e.ende)} Uhr`}>
        {!e.abgeschlossenAm && (mappe.punkte.length === 0 || e.erledigt) && (darf || meins) && (
          <form action={einsatzErledigt.bind(null, id, !e.erledigt)}>
            <button className={e.erledigt ? "btn-zweit" : "btn-primaer"}><Zeichen name={e.erledigt ? "zurueck" : "haken"} className="h-4 w-4" />{e.erledigt ? "Wieder offen" : "Erledigt"}</button>
          </form>
        )}
        {darf && <Link href={`/plantafel/${id}/bearbeiten`} className="btn-zweit"><Zeichen name="stift" className="h-4 w-4" />Bearbeiten</Link>}
        {darf && <LoeschenKnopf action={einsatzLoeschen.bind(null, id)} frage="Einsatz löschen?">Löschen</LoeschenKnopf>}
      </Kopf>

      {sp.gespeichert && DEFINITIONEN[sp.gespeichert as keyof typeof DEFINITIONEN] && !e.abgeschlossenAm && <div role="status" className="hinweis-ok mb-4">{DEFINITIONEN[sp.gespeichert as keyof typeof DEFINITIONEN].kurz} gespeichert.{mappe.offen.length ? ` Noch ${mappe.offen.length} offen.` : " Alles ausgefüllt. Jetzt den Kunden unterschreiben lassen."}</div>}
      {e.abgeschlossenAm ? (
        <div className="hinweis-ok mb-4">Abgeschlossen und vom Kunden unterschrieben: {e.unterzeichner}, {datum(e.abgeschlossenAm)} {berlinZeit(e.abgeschlossenAm)} Uhr{e.bewertung ? ` · Zufriedenheit ${e.bewertung} von 5` : ""}</div>
      ) : e.erledigt && <div className="hinweis-ok mb-4">Dieser Einsatz ist erledigt.</div>}

      {/* Schnellzugriff fürs Handy: Navigation und Anruf */}
      {(adresse || telefon) && (
        <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {adresse && <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(adresse)}`} target="_blank" rel="noreferrer" className="btn-zweit min-h-12"><Zeichen name="navi" className="h-5 w-5" />Navigation</a>}
          {telefon && <a href={`tel:${telefon.replace(/[^\d+]/g, "")}`} className="btn-zweit min-h-12"><Zeichen name="telefon" className="h-5 w-5" />Anrufen</a>}
        </div>
      )}

      {meins && <div className="mb-6"><Stempeluhr stand={stand} einsatz={{ id, text: e.titel }} /></div>}

      <SeitenReiter basis={`/plantafel/${id}`} p={p} label="Bereiche des Einsatzes" aktiv={tab} standard="auftrag" reiter={[
        { id: "auftrag", text: "Auftrag" },
        { id: "protokolle", text: "Protokolle", anzahl: mappe.punkte.length || undefined },
        { id: "anlagen", text: "Anlagen", anzahl: alleAnlagen.length || undefined },
        { id: "verlauf", text: "Verlauf", anzahl: verlauf.length + frueher.length || undefined },
      ]} />

      {tab === "auftrag" && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Abschnitt titel="Vor Ort">
            <div className="grid gap-4 sm:grid-cols-2">
              <Info label="Kunde">{s ? <Link href={`/kunden/${s.kundeId}`} className="font-semibold text-oz-700 hover:underline">{kundenName(s.kunde)}</Link> : ""}</Info>
              <Info label="Einsatzadresse">{s ? <><Link href={`/standorte/${s.id}`} className="font-semibold text-oz-700 hover:underline">{s.bezeichnung}</Link>{adresse && <span className="block">{adresse}</span>}</> : ""}</Info>
              <Info label="Kontakt vor Ort">{[s?.kontaktVorOrt, telefon].filter(Boolean).join(" · ")}</Info>
              <Info label="Zugang">{zugang}</Info>
              <Info label="Team">{e.mitarbeiter.map((m) => `${m.vorname} ${m.nachname}`).join(", ")}</Info>
              <Info label="Fahrzeug">{e.fahrzeug ? `${e.fahrzeug.kennzeichen} ${e.fahrzeug.marke ?? ""}` : ""}</Info>
            </div>
          </Abschnitt>

          <Abschnitt titel="Interne Infos">
            {!intern.buero && !intern.auftrag && !intern.standort && !intern.anlage ? <p className="text-slate-600">Keine internen Hinweise.</p> : (
              <div className="space-y-4">
                {intern.buero && <Info label="Vom Büro zu diesem Einsatz">{intern.buero}</Info>}
                {e.projekt && <Info label={`Auftrag #${e.projekt.nummer}`}>{darf ? <Link href={`/auftraege/${e.projekt.id}`} className="font-semibold text-oz-700 hover:underline">{e.projekt.titel}</Link> : <b>{e.projekt.titel}</b>}{intern.auftrag && <span className="mt-1 block">{intern.auftrag}</span>}</Info>}
                {intern.standort && <Info label="Zur Einsatzadresse">{intern.standort}</Info>}
                {intern.anlage && <Info label={`Zur Anlage ${e.anlage?.bezeichnung}`}>{intern.anlage}</Info>}
              </div>
            )}
          </Abschnitt>

          <Abschnitt titel="Protokolle" aktion={<Link href={`/plantafel/${id}?${new URLSearchParams({ ...(von ? { von } : {}), tab: "protokolle" })}`} className="btn-leise btn-klein">Öffnen<Zeichen name="weiter" className="h-4 w-4" /></Link>}>
            {mappe.punkte.length === 0 ? <p className="text-slate-600">Keine Protokolle vorgegeben.</p> : (
              <p className={mappe.offen.length ? "font-semibold text-amber-800" : "text-emerald-800"}>{mappeFertig} von {mappe.punkte.length} ausgefüllt{mappe.offen.length ? `. Offen: ${mappe.offen.map((x) => DEFINITIONEN[x.typ].kurz).join(", ")}` : "."}</p>
            )}
          </Abschnitt>

          <Abschnitt titel="Rückmeldung ans Büro">
            {darfRueckmelden && !e.abgeschlossenAm ? (
              <Formular action={einsatzRueckmeldung.bind(null, id)} className="space-y-3">
                <label className="block">
                  <span className="label">Was soll das Büro wissen?</span>
                  <textarea name="rueckmeldung" rows={4} maxLength={4000} defaultValue={rueckmeldung ?? ""} className="feld" placeholder="z. B. Ersatzteil bestellen, Kunde wünscht Angebot, Schlüssel liegt beim Hausmeister" />
                </label>
                <Absenden className="btn-primaer">Speichern</Absenden>
              </Formular>
            ) : <p className="whitespace-pre-line text-slate-700">{rueckmeldung || "Keine Rückmeldung."}</p>}
          </Abschnitt>
        </div>
      )}

      {tab === "protokolle" && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section className={`karte ${mappe.offen.length ? "border-amber-300" : mappe.punkte.length ? "border-emerald-300" : ""}`}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Auftragsmappe</h2>
              {mappe.punkte.length > 0 && <Chip ton={mappe.offen.length ? "warnung" : "ok"}>{mappe.offen.length ? `${mappe.offen.length} offen` : "alles da"}</Chip>}
            </div>
            {mappe.punkte.length === 0 && <p className="mb-3 text-sm text-slate-600">Für diesen Einsatz wurden keine Protokolle vorgegeben.</p>}
            <ol className="space-y-3">
              {mappe.punkte.map((pkt, i) => (
                <li key={pkt.typ} className="flex gap-3">
                  <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${pkt.erledigt.length ? "bg-gruen text-white" : "border-2 border-amber-500 text-amber-800"}`}>{pkt.erledigt.length ? <Zeichen name="haken" className="h-4 w-4" /> : i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{DEFINITIONEN[pkt.typ].kurz}{!pkt.pflicht && <span className="ml-1 text-xs font-normal text-slate-600">(zusätzlich)</span>}<span className="sr-only">{pkt.erledigt.length ? ", ausgefüllt" : ", noch offen"}</span></div>
                    {pkt.erledigt.map((x) => <Link key={x.id} href={`/protokolle/${x.id}`} className="block text-sm text-slate-600 hover:underline">{nummerText(x.nummer, x.datum)}{x.anlage ? ` · ${x.anlage}` : ""}{x.ergebnis ? ` · ${x.ergebnis}` : ""}</Link>)}
                    {!e.abgeschlossenAm && (pkt.erledigt.length === 0 || DEFINITIONEN[pkt.typ].braucheAnlage) && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {DEFINITIONEN[pkt.typ].braucheAnlage
                          ? anlagen.length ? anlagen.filter((a) => !pkt.erledigt.some((x) => x.anlage === a.bezeichnung)).map((a) => <Link key={a.id} href={link(pkt.typ, a.id)} className={pkt.erledigt.length ? "btn-zweit btn-klein" : "btn-primaer btn-klein"}>Ausfüllen{anlagen.length > 1 ? `: ${a.bezeichnung}` : ""}</Link>)
                            : <span className="text-sm text-slate-600">An der Einsatzadresse ist keine Anlage angelegt.</span>
                          : s && <Link href={link(pkt.typ)} className="btn-primaer btn-klein">Ausfüllen</Link>}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            {!e.abgeschlossenAm && mappe.punkte.length > 0 && (
              mappe.offen.length === 0
                ? <Link href={`/plantafel/${id}/abschluss`} className="btn-primaer mt-4 flex min-h-12 w-full justify-center">Abschließen & Kunde unterschreibt</Link>
                : <p className="mt-4 rounded-lg bg-slate-100 p-3 text-center text-sm text-slate-600">Unterschrift des Kunden erst, wenn alle Protokolle ausgefüllt sind.</p>
            )}
            {!e.abgeschlossenAm && s && weitere.length > 0 && (
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer font-semibold text-oz-700">Weiteres Protokoll anlegen</summary>
                <div className="mt-2 flex flex-wrap gap-1.5">{weitere.map((t) => <Link key={t} href={link(t, anlagen[0]?.id)} className="btn-zweit btn-klein">{DEFINITIONEN[t].kurz}</Link>)}</div>
              </details>
            )}
          </section>
          <div className="space-y-6">
            {e.projektId && <PflichtListe projektId={e.projektId} standortId={s?.id ?? null} kompakt />}
            <Abschnitt titel="Frühere Protokolle an dieser Adresse">
              {frueher.length === 0 ? <Leer>Noch keine früheren Protokolle.</Leer> : (
                <ul className="-mx-2 divide-y divide-slate-100">
                  {frueher.map((x) => (
                    <li key={x.id}><Link href={`/protokolle/${x.id}`} className="block rounded-md px-2 py-2.5 hover:bg-slate-50">
                      <span className="block font-semibold">{DEFINITIONEN[x.typ].kurz} · {datum(x.datum)}</span>
                      <span className="block text-sm text-slate-600">{[nummerText(x.nummer, x.datum), x.anlage?.bezeichnung, x.ergebnis].filter(Boolean).join(" · ")}</span>
                    </Link></li>
                  ))}
                </ul>
              )}
            </Abschnitt>
          </div>
        </div>
      )}

      {tab === "anlagen" && (
        alleAnlagen.length === 0 ? <Leer>An dieser Einsatzadresse ist keine Anlage angelegt.</Leer> : (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {alleAnlagen.map((a) => {
              const t = anlageTermine(a);
              return (
                <section key={a.id} className={`karte ${a.id === e.anlageId ? "border-oz-600" : ""}`} aria-labelledby={`anlage-${a.id}`}>
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 id={`anlage-${a.id}`} className="text-lg font-bold"><Link href={`/anlagen/${a.id}`} className="text-oz-700 hover:underline">{a.bezeichnung}</Link></h2>
                      <div className="text-sm text-slate-600">{ART_TEXT[a.art]}{a.id === e.anlageId ? " · Anlage dieses Einsatzes" : ""}</div>
                    </div>
                    <StatusPunkt status={t.status} />
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[15px]">
                    <Feld name="Hersteller / Modell">{[a.hersteller, a.modell].filter(Boolean).join(" ")}</Feld>
                    <Feld name="Seriennummer">{a.seriennummer}</Feld>
                    <Feld name="Kältemittel">{a.kaeltemittel ? `${a.kaeltemittel}${a.fuellmengeKg != null ? ` · ${zahl(a.fuellmengeKg)} kg` : ""}` : null}</Feld>
                    <Feld name="CO₂-Äquivalent">{t.pruef.co2eTonnen != null ? `${zahl(t.pruef.co2eTonnen)} t` : null}</Feld>
                    <Feld name="Baujahr / Inbetriebnahme">{[a.baujahr, a.inbetriebnahme && datum(a.inbetriebnahme)].filter(Boolean).join(" / ")}</Feld>
                    <Feld name="Bauart">{[a.hermetisch && "hermetisch", a.leckageerkennung && "mit Leckage-Erkennung"].filter(Boolean).join(", ") || "Standard"}</Feld>
                    <Feld name="Dichtheitsprüfung">{a.letzteDichtheitspruefung ? `zuletzt ${datum(a.letzteDichtheitspruefung)}` : "noch keine"}{t.naechsteDichtheit && <span className="block text-slate-600">nächste {datum(t.naechsteDichtheit)}</span>}</Feld>
                    <Feld name="Wartung">{a.letzteWartung ? `zuletzt ${datum(a.letzteWartung)}` : "noch keine"}{t.naechsteWartung && <span className="block text-slate-600">nächste {datum(t.naechsteWartung)}</span>}</Feld>
                  </dl>
                  <p className="mt-3 text-sm text-slate-600">{t.pruef.hinweis}</p>
                  {decrypt(a.notizen) && <div className="mt-3"><Info label="Notizen zur Anlage">{decrypt(a.notizen)}</Info></div>}
                </section>
              );
            })}
          </div>
        )
      )}

      {tab === "verlauf" && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Abschnitt titel="Frühere Einsätze an dieser Adresse">
            {verlauf.length === 0 ? <Leer>Hier war noch niemand von uns.</Leer> : (
              <ol className="space-y-4">
                {verlauf.map((v) => {
                  const r = decrypt(v.rueckmeldung), n = decrypt(v.notiz);
                  return (
                    <li key={v.id} className="border-l-2 border-slate-200 pl-3">
                      <Link href={`/plantafel/${v.id}${von ? `?von=${von}` : ""}`} className="font-semibold text-oz-700 hover:underline">{datum(v.beginn)} · {v.titel}</Link>
                      <div className="text-sm text-slate-600">{[EINSATZ_TEXT[v.art], v.mitarbeiter.map((m) => m.vorname).join(", "), v.abgeschlossenAm ? "abgeschlossen" : v.erledigt ? "erledigt" : v.beginn > new Date() ? "geplant" : "offen"].filter(Boolean).join(" · ")}</div>
                      {n && <p className="mt-1 whitespace-pre-line text-[15px]"><span className="font-semibold">Büro:</span> {n}</p>}
                      {r && <p className="mt-1 whitespace-pre-line text-[15px]"><span className="font-semibold">Monteur:</span> {r}</p>}
                    </li>
                  );
                })}
              </ol>
            )}
          </Abschnitt>
          <Abschnitt titel={darf ? "Gebuchte Zeiten auf diesem Einsatz" : "Meine Zeiten auf diesem Einsatz"}>
            {zeiten.length === 0 ? <Leer>Noch keine Zeiten gebucht.</Leer> : (
              <ul className="-mx-2 divide-y divide-slate-100 text-[15px]">
                {zeiten.map((z) => (
                  <li key={z.id} className="flex items-center justify-between gap-3 px-2 py-2">
                    <span className="min-w-0">{darf && <b>{z.mitarbeiter.vorname} · </b>}{datum(z.beginn)} {berlinZeit(z.beginn)}–{z.ende ? berlinZeit(z.ende) : "läuft"} · {z.art === "FAHRT" ? "Fahrt" : z.art === "BUERO" ? "Büro/Lager" : "Arbeit"}{z.pauseMin ? ` · ${z.pauseMin} Min. Pause` : ""}</span>
                    <span className="shrink-0 tabular-nums">{stundenText(stundenVon(z))}</span>
                  </li>
                ))}
              </ul>
            )}
          </Abschnitt>
        </div>
      )}
    </>
  );
}

function Feld({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{name}</dt>
      <dd className="mt-0.5 break-words">{children || "–"}</dd>
    </div>
  );
}
