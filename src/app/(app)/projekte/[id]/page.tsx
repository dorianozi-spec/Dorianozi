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
import { projektStatus } from "@/lib/aktionen/projekte";
import { Kopf, Zurueck, Leer } from "@/components/ui";
import { BelegStatus } from "@/components/beleg-status";
import type { ProjektStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

const WEITER: Partial<Record<ProjektStatus, [ProjektStatus, string]>> = {
  ANFRAGE: ["ANGEBOT", "Angebot raus"], ANGEBOT: ["AUFTRAG", "Auftrag erhalten"], AUFTRAG: ["IN_ARBEIT", "Arbeiten begonnen"], IN_ARBEIT: ["ERLEDIGT", "Fertig"], ERLEDIGT: ["ABGERECHNET", "Abgerechnet"],
};

export default async function ProjektSeite({ params }: { params: Promise<{ id: string }> }) {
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
  const k = await kalkulationsBasis();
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
            <h2 className="mb-3 text-lg font-semibold">Erfasste Zeiten</h2>
            {p.zeiten.length === 0 ? <p className="text-sm text-slate-500">Monteure wählen beim Stempeln unter „Zeiten“ dieses Projekt aus.</p> : (
              <table className="tabelle"><tbody>{p.zeiten.map((z) => <tr key={z.id}><td>{datum(z.beginn)}</td><td>{z.mitarbeiter.vorname} {z.mitarbeiter.nachname}</td><td>{z.notiz}</td><td className="text-right tabular-nums">{stundenText(stundenVon(z))}</td></tr>)}</tbody></table>
            )}
          </section>
        </div>
        <div className="space-y-6">
          {p.beschreibung && <section className="karte"><h2 className="mb-2 font-semibold">Beschreibung</h2><p className="whitespace-pre-line text-sm">{decrypt(p.beschreibung)}</p></section>}
          <section className="karte">
            <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Kosten / Eingangsrechnungen</h2><Link href={`/finanzen/ausgaben?projekt=${id}`} className="text-sm text-oz-600 hover:underline">+ erfassen</Link></div>
            {p.ausgaben.length === 0 ? <p className="text-sm text-slate-500">Keine.</p> : <ul className="space-y-1 text-sm">{p.ausgaben.map((a) => <li key={a.id} className="flex justify-between gap-2"><span>{datum(a.datum)} {a.lieferant}</span><span className="tabular-nums">{euro(a.netto)}</span></li>)}</ul>}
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
