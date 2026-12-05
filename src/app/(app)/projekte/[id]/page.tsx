import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { datum, kundenName } from "@/lib/format";
import { BELEG_TEXT, PROJEKT_STATUS_TEXT, rund } from "@/lib/kalkulation";
import { kalkulationsBasis } from "@/lib/einstellungen";
import { stundenVon, stundenText, EINSATZ_TEXT, berlinZeit } from "@/lib/team";
import { euro } from "@/lib/stamm";
import { projektStatus, projektNotiz, projektEintragLoeschen } from "@/lib/aktionen/projekte";
import { projektVerlauf } from "@/lib/verlauf";
import { AblageUpload } from "@/components/ablage-upload";
import { PflichtListe } from "@/components/pflicht-liste";
import { Formular, Absenden } from "@/components/formular";
import { Kopf, Zurueck, Leer } from "@/components/ui";
import { BelegStatus } from "@/components/beleg-status";
import type { ProjektStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

const WEITER: Partial<Record<ProjektStatus, [ProjektStatus, string]>> = {
  ANFRAGE: ["ANGEBOT", "Angebot raus"], ANGEBOT: ["AUFTRAG", "Auftrag erhalten"], AUFTRAG: ["IN_ARBEIT", "Arbeiten begonnen"], IN_ARBEIT: ["ERLEDIGT", "Fertig"], ERLEDIGT: ["ABGERECHNET", "Abgerechnet"],
};

export default async function ProjektSeite({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pflicht?: string }> }) {
  const { pflicht } = await searchParams;
  await requireBenutzer(DARF_BEARBEITEN);
  const { id } = await params;
  const p = await db.projekt.findUnique({
    where: { id },
    include: {
      kunde: true, standort: true,
      belege: { orderBy: { erstelltAm: "asc" } },
      einsaetze: { orderBy: { beginn: "asc" }, include: { mitarbeiter: { select: { vorname: true, farbe: true } } } },
      zeiten: { orderBy: { beginn: "desc" }, include: { mitarbeiter: { select: { vorname: true, nachname: true } } } },
      ausgaben: { orderBy: { datum: "desc" } },
    },
  });
  if (!p) notFound();
  const [k, verlauf, akte, benutzer] = await Promise.all([
    kalkulationsBasis(),
    projektVerlauf(id),
    db.projektEintrag.findMany({ where: { projektId: id }, orderBy: [{ erstelltAm: "desc" }] }),
    db.benutzer.findMany({ select: { id: true, name: true } }),
  ]);
  const bName = new Map(benutzer.map((x) => [x.id, x.name]));
  const wann = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
  const groesse = (n: number | null) => (n ? (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`) : "");
  const protokolle = p.standortId ? await db.protokolleintrag.findMany({ where: { standortId: p.standortId, datum: { gte: p.erstelltAm } }, orderBy: { datum: "desc" }, take: 10 }) : [];

  // Nachkalkulation: was haben wir abgerechnet, was hat es gekostet?
  const gueltig = p.belege.filter((b) => b.status !== "STORNIERT" && b.status !== "ENTWURF");
  const angebot = gueltig.filter((b) => b.art === "ANGEBOT").reduce((m, b) => Math.max(m, b.netto), 0);
  const rechnungen = gueltig.filter((b) => b.art !== "ANGEBOT");
  // Schlussrechnung zieht Abschläge schon ab → Summe aller Rechnungen netto = Gesamtumsatz
  const umsatz = rund(rechnungen.reduce((s, b) => s + b.netto, 0));
  const bezahlt = rund(rechnungen.filter((b) => b.status === "BEZAHLT").reduce((s, b) => s + (b.bezahltBetrag ?? b.brutto), 0));
  const stunden = rund(p.zeiten.reduce((s, z) => s + stundenVon(z), 0));
  const lohnkosten = rund(stunden * k.ergebnis.selbstkosten);
  const material = rund(p.ausgaben.reduce((s, a) => s + a.netto, 0));
  const ergebnis = rund(umsatz - lohnkosten - material);
  const weiter = WEITER[p.status];

  return (
    <>
      <Zurueck href="/projekte" text="Projekte" />
      <Kopf titel={p.titel} unter={<span>#{p.nummer} · <Link href={`/kunden/${p.kundeId}`} className="text-oz-700 hover:underline">{kundenName(p.kunde)}</Link>{p.standort && <> · <Link href={`/standorte/${p.standort.id}`} className="text-oz-700 hover:underline">{p.standort.bezeichnung}</Link></>} · <b>{PROJEKT_STATUS_TEXT[p.status]}</b></span>}>
        {weiter && <form action={projektStatus.bind(null, id, weiter[0])}><button className="btn-primaer">→ {weiter[1]}</button></form>}
        <Link href={`/projekte/${id}/bearbeiten`} className="btn-zweit">Bearbeiten</Link>
      </Kopf>
      {pflicht === "offen" && <div className="mb-6 rounded-lg bg-amber-50 p-3 text-amber-900">⚠ Der Auftrag kann noch nicht abgeschlossen werden: Es fehlen Pflichtprotokolle nach F-Gase-Verordnung (siehe rechts).</div>}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kz t="Angebot netto" w={angebot ? euro(angebot) : "–"} />
        <Kz t="Abgerechnet netto" w={euro(umsatz)} u={bezahlt ? `${euro(bezahlt)} bezahlt` : undefined} />
        <Kz t={`Arbeitszeit ${stundenText(stunden)}`} w={euro(lohnkosten)} u="zu Selbstkosten" />
        <Kz t="Material / Fremdkosten" w={euro(material)} />
        <Kz t="Ergebnis (Nachkalkulation)" w={euro(ergebnis)} farbe={umsatz === 0 ? "" : ergebnis >= 0 ? "text-emerald-700" : "text-red-700"} u={umsatz > 0 ? `${Math.round((ergebnis / umsatz) * 100)} % vom Umsatz` : "noch nichts abgerechnet"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="karte">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Angebote & Rechnungen</h2>
              <div className="flex gap-2">
                <Link href={`/belege/neu?art=ANGEBOT&projekt=${id}`} className="btn-zweit">+ Angebot</Link>
                <Link href={`/belege/neu?art=RECHNUNG&projekt=${id}`} className="btn-zweit">+ Rechnung</Link>
              </div>
            </div>
            {p.belege.length === 0 ? <Leer>Noch keine Belege.</Leer> : (
              <ul className="divide-y divide-slate-100">
                {p.belege.map((b) => (
                  <li key={b.id}><Link href={`/belege/${b.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                    <span><span className="font-medium">{BELEG_TEXT[b.art]} {b.nummer ?? "(Entwurf)"}</span><span className="block text-sm text-slate-500">{datum(b.datum)} · {b.betreff}</span></span>
                    <span className="text-right tabular-nums">{euro(b.brutto)}<span className="block"><BelegStatus status={b.status} /></span></span>
                  </Link></li>
                ))}
              </ul>
            )}
          </section>
          <section className="karte">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Einsätze</h2><Link href={`/plantafel/neu?standort=${p.standortId ?? ""}&projekt=${id}`} className="btn-zweit">+ Einplanen</Link></div>
            {p.einsaetze.length === 0 ? <p className="text-sm text-slate-500">Noch keine Einsätze diesem Projekt zugeordnet.</p> : (
              <ul className="space-y-1 text-sm">{p.einsaetze.map((e) => <li key={e.id}><Link href={`/plantafel/${e.id}`} className="hover:underline">{datum(e.beginn)} {berlinZeit(e.beginn)} · {EINSATZ_TEXT[e.art]}: {e.titel} {e.mitarbeiter.map((m) => m.vorname).join(", ")}{e.erledigt ? " ✓" : ""}</Link></li>)}</ul>
            )}
          </section>
          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Akte: E-Mails, Dateien & Notizen</h2>
            <AblageUpload projektId={id} />
            <Formular action={projektNotiz.bind(null, id)} className="mt-4 flex flex-wrap gap-2">
              <input name="notiz" placeholder="Notiz zum Auftrag, z. B. „Kunde wünscht Termin nach 14 Uhr“" className="feld min-w-0 flex-1" autoComplete="off" />
              <Absenden className="btn-zweit">Notiz speichern</Absenden>
            </Formular>
            {akte.length > 0 && (
              <ul className="mt-4 divide-y divide-slate-100">
                {akte.map((e) => (
                  <li key={e.id} className="flex items-start gap-3 py-3">
                    <span className="mt-0.5 text-lg" aria-hidden>{e.art === "EMAIL" ? "✉" : e.art === "NOTIZ" ? "✎" : "📎"}</span>
                    <div className="min-w-0 flex-1">
                      {e.art === "NOTIZ" ? <p className="whitespace-pre-wrap text-sm">{decrypt(e.text)}</p> : e.art === "EMAIL" ? (
                        <details>
                          <summary className="cursor-pointer"><span className="font-medium">{e.betreff || "(ohne Betreff)"}</span> <span className="text-sm text-slate-500">von {e.von ?? "?"}{e.mailDatum ? ` · ${wann(e.mailDatum)}` : ""}</span></summary>
                          <div className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{e.an && <div className="mb-2 text-xs text-slate-500">An: {e.an}</div>}{decrypt(e.text) || "(kein Text)"}</div>
                          <a href={`/api/dateien/projekt/${e.id}`} className="mt-1 inline-block text-xs text-oz-600 hover:underline">Original herunterladen ({e.name})</a>
                        </details>
                      ) : (
                        <a href={`/api/dateien/projekt/${e.id}`} target="_blank" className="font-medium text-oz-700 hover:underline">{e.name}</a>
                      )}
                      <div className="text-xs text-slate-400">{e.art !== "EMAIL" && e.betreff ? `${e.betreff} · ` : ""}{e.benutzerId ? bName.get(e.benutzerId) : "–"} · {wann(e.erstelltAm)}{e.groesse ? ` · ${groesse(e.groesse)}` : ""}</div>
                    </div>
                    <form action={projektEintragLoeschen.bind(null, e.id)}><button className="text-slate-300 hover:text-red-600" aria-label="löschen" title="löschen">✕</button></form>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Erfasste Zeiten</h2>
            {p.zeiten.length === 0 ? <p className="text-sm text-slate-500">Monteure wählen beim Stempeln unter „Zeiten“ dieses Projekt aus.</p> : (
              <table className="tabelle"><tbody>{p.zeiten.map((z) => <tr key={z.id}><td>{datum(z.beginn)}</td><td>{z.mitarbeiter.vorname} {z.mitarbeiter.nachname}</td><td>{z.notiz}</td><td className="text-right tabular-nums">{stundenText(stundenVon(z))}</td></tr>)}</tbody></table>
            )}
          </section>
        </div>
        <div className="space-y-6">
          <PflichtListe projektId={id} standortId={p.standortId} />
          {p.beschreibung && <section className="karte"><h2 className="mb-2 font-semibold">Beschreibung</h2><p className="whitespace-pre-line text-sm">{decrypt(p.beschreibung)}</p></section>}
          <section className="karte">
            <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Kosten / Eingangsrechnungen</h2><Link href={`/finanzen/ausgaben?projekt=${id}`} className="text-sm text-oz-600 hover:underline">+ erfassen</Link></div>
            {p.ausgaben.length === 0 ? <p className="text-sm text-slate-500">Keine.</p> : <ul className="space-y-1 text-sm">{p.ausgaben.map((a) => <li key={a.id} className="flex justify-between gap-2"><span>{datum(a.datum)} {a.lieferant}</span><span className="tabular-nums">{euro(a.netto)}</span></li>)}</ul>}
          </section>
          <section className="karte">
            <h2 className="mb-3 font-semibold">Verlauf – wer hat wann was gemacht</h2>
            {verlauf.length === 0 ? <p className="text-sm text-slate-500">Noch keine Einträge.</p> : (
              <ol className="relative space-y-3 border-l border-slate-200 pl-4">
                {verlauf.slice(0, 80).map((v, i) => (
                  <li key={i} className="text-sm">
                    <span className="absolute -left-[9px] flex h-[18px] w-[18px] items-center justify-center rounded-full bg-flaeche text-[11px] ring-1 ring-slate-200" aria-hidden>{v.icon}</span>
                    <div className="text-slate-800">{v.text}</div>
                    <div className="text-xs text-slate-400">{v.wer} · {wann(v.zeit)}</div>
                  </li>
                ))}
              </ol>
            )}
            {verlauf.length > 80 && <p className="mt-2 text-xs text-slate-400">… {verlauf.length - 80} ältere Einträge</p>}
          </section>
          {protokolle.length > 0 && (
            <section className="karte">
              <h2 className="mb-2 font-semibold">Protokolle am Standort</h2>
              <ul className="space-y-1 text-sm">{protokolle.map((x) => <li key={x.id}><Link href={`/protokolle/${x.id}`} className="hover:underline">{datum(x.datum)} · P-{x.datum.getFullYear()}-{x.nummer}</Link></li>)}</ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

function Kz({ t, w, u, farbe = "" }: { t: string; w: string; u?: string; farbe?: string }) {
  return <div className="karte"><div className="text-sm text-slate-500">{t}</div><div className={`mt-1 text-2xl font-semibold tabular-nums ${farbe}`}>{w}</div>{u && <div className="text-xs text-slate-500">{u}</div>}</div>;
}
