import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { KATEGORIE_TEXT, KATEGORIE_STIL, QUELLE_ICON, leadLesen } from "@/lib/eingang";
import { outlookAktiv } from "@/lib/graph";
import { eingangStatus, eingangKunde, eingangZuProjekt, eingangAlsAusgabe, eingangAntworten, leadAlsKunde } from "@/lib/aktionen/eingang";
import { Formular, Absenden } from "@/components/formular";
import { Zurueck } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Nachricht({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ fehler?: string; kunde?: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const p = await db.posteingang.findUnique({ where: { id } });
  if (!p) notFound();
  const [kunde, kunden] = await Promise.all([
    p.kundeId ? db.kunde.findUnique({ where: { id: p.kundeId } }) : null,
    db.kunde.findMany({ orderBy: { kundennummer: "asc" }, select: { id: true, kundennummer: true, typ: true, firma: true, vorname: true, nachname: true } }),
  ]);
  const anhaenge = (p.anhaenge as { name: string; pfad: string; typ: string }[] | null) ?? [];
  const vorschlag = decrypt(p.vorschlag);
  const lead = leadLesen(p.lead);
  const mail = p.quelle === "EMAIL" && outlookAktiv();
  return (
    <>
      <Zurueck href="/posteingang" text="Posteingang" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-2xl">{QUELLE_ICON[p.quelle]}</span>
        <h1 className="text-2xl font-semibold tracking-tight">{p.betreff || "Nachricht"}</h1>
        {p.dringend && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">Dringend</span>}
        {p.kategorie && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${KATEGORIE_STIL[p.kategorie] ?? ""}`}>{KATEGORIE_TEXT[p.kategorie] ?? p.kategorie}</span>}
        {p.status === "ERLEDIGT" && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">erledigt</span>}
      </div>
      {sp.fehler === "kunde" && <div className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">Bitte zuerst einen Kunden zuordnen.</div>}
      {sp.kunde === "neu" && <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-800">Kunde angelegt. Als Nächstes: Projekt anlegen oder direkt ein Angebot schreiben.</div>}
      {sp.fehler === "anhang" && <div className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">Der Anhang konnte nicht gelesen werden.</div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {decrypt(p.zusammenfassung) && (
            <section className="rounded-xl border border-violet-200 bg-violet-50 p-4">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-violet-700">✨ Zusammenfassung</div>
              <p>{decrypt(p.zusammenfassung)}</p>
            </section>
          )}
          <section className="karte">
            <div className="mb-3 text-sm text-slate-500">Von <span className="font-medium text-slate-800">{p.von}</span> · {p.empfangenAm.toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}</div>
            <div className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words text-[15px] leading-relaxed">{decrypt(p.text)}</div>
            {anhaenge.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                {anhaenge.map((a, i) => (
                  <div key={a.pfad} className="flex flex-wrap items-center gap-2 text-sm">
                    <a href={`/api/dateien/eingang/${p.id}/${i}`} target="_blank" className="text-oz-700 hover:underline">📎 {a.name}</a>
                    <form action={eingangAlsAusgabe.bind(null, p.id, i)}><button className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800 hover:bg-amber-100">als Eingangsrechnung erfassen</button></form>
                  </div>
                ))}
              </div>
            )}
          </section>
          {mail && (
            <section className="karte">
              <h2 className="mb-3 font-semibold">Antworten</h2>
              <Formular action={eingangAntworten.bind(null, p.id)}>
                <textarea name="antwort" rows={8} defaultValue={vorschlag ?? ""} className="feld" />
                {vorschlag && <p className="text-xs text-slate-500">Entwurf von der KI – bitte prüfen und anpassen.</p>}
                <Absenden>Antwort senden</Absenden>
              </Formular>
            </section>
          )}
          {!mail && vorschlag && (
            <section className="karte"><h2 className="mb-2 font-semibold">Antwort-Vorschlag</h2><p className="whitespace-pre-wrap text-slate-700">{vorschlag}</p></section>
          )}
        </div>
        <aside className="space-y-4">
          {lead && (
            <section className="karte space-y-2 border-oz-100">
              <h2 className="font-semibold">🌐 Kontakt aus der Webseite</h2>
              <div className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${lead.art === "GEWERBE" ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}`}>{lead.art === "GEWERBE" ? "🏢 Gewerbekunde" : "🏠 Privatkunde"}</div>
              <div className="text-sm leading-relaxed">
                {lead.firma && <div className="font-medium">{lead.firma}</div>}
                <div>{[lead.vorname, lead.nachname].filter(Boolean).join(" ")}</div>
                {(lead.strasse || lead.ort) && <div className="text-slate-600">{lead.strasse}{lead.strasse && <br />}{[lead.plz, lead.ort].filter(Boolean).join(" ")}</div>}
                {lead.telefon && <div><a href={`tel:${lead.telefon}`} className="text-oz-700 hover:underline">📞 {lead.telefon}</a></div>}
                {lead.email && <div><a href={`mailto:${lead.email}`} className="text-oz-700 hover:underline">✉ {lead.email}</a></div>}
                {lead.rueckrufZeit && <div className="text-slate-500">Erreichbar: {lead.rueckrufZeit}</div>}
                {lead.anliegen && <div className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs">{lead.anliegen}</div>}
              </div>
              {!p.kundeId && <form action={leadAlsKunde.bind(null, p.id)}><button className="btn-primaer w-full">👤 Als neuen Kunden übernehmen</button></form>}
            </section>
          )}
          <section className="karte space-y-3">
            <h2 className="font-semibold">Kunde</h2>
            {kunde ? <Link href={`/kunden/${kunde.id}`} className="block font-medium text-oz-700 hover:underline">{kunde.kundennummer} {kundenName(kunde)}</Link> : <p className="text-sm text-slate-500">Noch nicht zugeordnet.</p>}
            <form action={eingangKunde.bind(null, p.id)} className="flex gap-2">
              <select key={p.kundeId ?? "leer"} name="kundeId" defaultValue={p.kundeId ?? ""} className="feld"><option value="">–</option>{kunden.map((k) => <option key={k.id} value={k.id}>{k.kundennummer} {kundenName(k)}</option>)}</select>
              <button className="btn-zweit">OK</button>
            </form>
            <Link href="/kunden/neu" className="text-sm text-oz-600 hover:underline">+ Neuen Kunden anlegen</Link>
          </section>
          <section className="karte space-y-2">
            <h2 className="font-semibold">Weiter damit</h2>
            <form action={eingangZuProjekt.bind(null, p.id)}><button className="btn-primaer w-full">🗂 Projekt / Anfrage anlegen</button></form>
            {p.kundeId && <Link href={`/belege/neu?art=ANGEBOT&kunde=${p.kundeId}`} className="btn-zweit w-full">🧾 Angebot schreiben</Link>}
            <Link href="/plantafel/neu" className="btn-zweit w-full">📅 Termin einplanen</Link>
            <form action={eingangStatus.bind(null, p.id, p.status !== "ERLEDIGT")}><button className="btn-zweit w-full">{p.status === "ERLEDIGT" ? "Wieder öffnen" : "✓ Erledigt"}</button></form>
          </section>
        </aside>
      </div>
    </>
  );
}
