import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { anrufSpeichern, anrufErledigt, anrufInPosteingang } from "@/lib/aktionen/eingang";
import { Formular, Absenden } from "@/components/formular";
import { Kopf, Leer } from "@/components/ui";

export const dynamic = "force-dynamic";

const zeit = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dauer = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min` : "");

export default async function Anrufe() {
  const b = await requireBenutzer();
  const buero = b.rolle !== "MONTEUR";
  const [liste, kunden] = await Promise.all([
    db.anruf.findMany({ where: buero ? {} : { benutzerId: b.id }, orderBy: { zeit: "desc" }, take: 150 }),
    db.kunde.findMany({ orderBy: { kundennummer: "asc" }, select: { id: true, kundennummer: true, typ: true, firma: true, vorname: true, nachname: true } }),
  ]);
  const kName = new Map(kunden.map((k) => [k.id, kundenName(k)]));
  const offen = liste.filter((a) => a.rueckruf && !a.erledigt);
  const zeile = (a: (typeof liste)[number]) => {
    const text = decrypt(a.zusammenfassung) ?? decrypt(a.notiz);
    return (
      <li key={a.id} className="flex items-start gap-3 p-4">
        <span className="mt-0.5 text-lg" aria-hidden>{a.richtung === "EIN" ? "📲" : "📤"}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="font-medium">{a.kundeId ? <Link href={`/kunden/${a.kundeId}`} className="text-oz-700 hover:underline">{kName.get(a.kundeId)}</Link> : a.name ?? "Unbekannt"}</span>
            {a.nummer && <a href={`tel:${a.nummer}`} className="text-sm text-oz-600 hover:underline">{a.nummer}</a>}
            {a.quelle === "ki-agent" && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-800">✨ KI-Telefon</span>}
            <span className="ml-auto whitespace-nowrap text-xs text-slate-400">{zeit(a.zeit)} {dauer(a.dauerSek)}</span>
          </div>
          {text && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{text}</p>}
          {decrypt(a.transkript) && <details className="mt-1 text-sm"><summary className="cursor-pointer text-slate-400">Gesprächsprotokoll</summary><p className="mt-1 whitespace-pre-wrap text-slate-500">{decrypt(a.transkript)}</p></details>}
        </div>
        <div className="flex flex-col items-end gap-1">
          {a.rueckruf && !a.erledigt && <form action={anrufErledigt.bind(null, a.id)}><button className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100">✓ zurückgerufen</button></form>}
          {buero && <form action={anrufInPosteingang.bind(null, a.id)}><button className="text-xs text-slate-400 hover:text-oz-600">→ Posteingang</button></form>}
        </div>
      </li>
    );
  };
  return (
    <>
      <Kopf titel="Anrufe & Telefonnotizen" unter="Wer hat angerufen, wer muss zurückgerufen werden?" />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="karte lg:order-2">
          <h2 className="mb-3 font-semibold">Neue Telefonnotiz</h2>
          <Formular action={anrufSpeichern} className="space-y-3">
            <label className="block"><span className="label">Name</span><input name="name" className="feld" autoComplete="off" /></label>
            <label className="block"><span className="label">Telefonnummer</span><input name="nummer" type="tel" className="feld" /></label>
            <label className="block"><span className="label">Kunde (falls bekannt)</span>
              <select name="kundeId" className="feld"><option value="">– automatisch über Nummer –</option>{kunden.map((k) => <option key={k.id} value={k.id}>{k.kundennummer} {kundenName(k)}</option>)}</select>
            </label>
            <label className="block"><span className="label">Worum ging es?</span><textarea name="notiz" rows={4} className="feld" /></label>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="richtung" value="EIN" defaultChecked /> eingehend</label>
              <label className="flex items-center gap-2"><input type="radio" name="richtung" value="AUS" /> ausgehend</label>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" name="rueckruf" defaultChecked className="h-5 w-5" /> Rückruf nötig</label>
            <Absenden className="btn-primaer w-full">Speichern</Absenden>
          </Formular>
        </section>
        <div className="space-y-6 lg:order-1 lg:col-span-2">
          <section>
            <h2 className="mb-2 text-lg font-semibold">Rückrufe offen <span className="text-slate-400">({offen.length})</span></h2>
            {offen.length === 0 ? <Leer>Keine offenen Rückrufe.</Leer> : <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-amber-200 bg-white">{offen.map(zeile)}</ul>}
          </section>
          <section>
            <h2 className="mb-2 text-lg font-semibold">Alle Anrufe</h2>
            {liste.length === offen.length ? <Leer>Keine weiteren Anrufe.</Leer> : <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{liste.filter((a) => !(a.rueckruf && !a.erledigt)).map(zeile)}</ul>}
          </section>
        </div>
      </div>
    </>
  );
}
