import Link from "next/link";
import type { AnrufStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { kontaktLesen } from "@/lib/anrufe";
import { KATEGORIE_TEXT, KATEGORIE_STIL } from "@/lib/eingang";
import { anrufSpeichern, anrufStatus, anrufAlsKunde, anrufZuProjekt, anrufInPosteingang } from "@/lib/aktionen/eingang";
import { Formular, Absenden } from "@/components/formular";
import { Kopf } from "@/components/ui";

export const dynamic = "force-dynamic";

const uhr = (d: Date) => d.toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
const tag = (d: Date) => {
  const heute = new Date().toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
  const t = d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
  return t === heute ? "heute" : d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit" });
};
const dauer = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : null);

const SPALTEN: { status: AnrufStatus; titel: string; stil: string }[] = [
  { status: "NEU", titel: "Neu", stil: "bg-amber-100/70" },
  { status: "IN_ARBEIT", titel: "In Arbeit", stil: "bg-oz-50" },
  { status: "ERLEDIGT", titel: "Erledigt", stil: "bg-slate-100" },
];

export default async function Anrufe() {
  const b = await requireBenutzer();
  const buero = b.rolle !== "MONTEUR";
  const [liste, kunden, benutzer] = await Promise.all([
    db.anruf.findMany({
      // Zwei getrennte Bedingungen (AND): vorher überschrieb das zweite "OR" das erste, Monteure sahen alle Anrufe
      where: { AND: [buero ? {} : { OR: [{ benutzerId: b.id }, { bearbeiterId: b.id }] }, { OR: [{ status: { not: "ERLEDIGT" } }, { zeit: { gt: new Date(Date.now() - 7 * 86400_000) } }] }] },
      orderBy: [{ dringend: "desc" }, { zeit: "asc" }],
      take: 300,
    }),
    db.kunde.findMany({ orderBy: { kundennummer: "asc" }, select: { id: true, kundennummer: true, typ: true, firma: true, vorname: true, nachname: true, standorte: { select: { id: true }, take: 1 } } }),
    db.benutzer.findMany({ select: { id: true, name: true } }),
  ]);
  const kMap = new Map(kunden.map((k) => [k.id, k]));
  const bName = new Map(benutzer.map((x) => [x.id, x.name.split(" ")[0]]));

  const bon = (a: (typeof liste)[number]) => {
    const k = a.kundeId ? kMap.get(a.kundeId) : undefined;
    const kontakt = kontaktLesen(a.kontakt);
    const anliegen = decrypt(a.anliegen);
    const text = decrypt(a.zusammenfassung) ?? decrypt(a.notiz);
    return (
      <article key={a.id} className={`bon ${a.dringend && a.status !== "ERLEDIGT" ? "bon-dringend" : ""} ${a.status === "ERLEDIGT" ? "opacity-70" : ""}`}>
        <div className="flex items-center justify-between gap-2 border-b border-dashed border-slate-300 px-4 py-2 font-mono text-xs text-slate-500">
          <span className="truncate">{a.richtung === "EIN" ? "Eingang" : "Ausgang"} · {tag(a.zeit)} {uhr(a.zeit)}{dauer(a.dauerSek) ? ` · ${dauer(a.dauerSek)}` : ""}</span>
          <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
            {a.quelle === "ki-agent" && <span className="rounded bg-violet-100 px-1.5 text-violet-800">KI</span>}
            {a.dringend && <span className="rounded bg-red-600 px-1.5 font-semibold text-white">DRINGEND</span>}
          </span>
        </div>
        <div className="space-y-1.5 px-4 py-3">
          {anliegen && <h3 className="text-[15px] font-semibold leading-snug">{anliegen}</h3>}
          <div className="text-sm">
            {k ? <Link href={`/kunden/${k.id}`} className="font-medium text-oz-700 hover:underline">{k.kundennummer} {kundenName(k)}</Link> : <span className="font-medium">{a.name ?? "Unbekannter Anrufer"}</span>}
            {a.nummer && <> · <a href={`tel:${a.nummer}`} className="text-oz-600 hover:underline">{a.nummer}</a></>}
          </div>
          {kontakt && (kontakt.strasse || kontakt.ort || kontakt.email) && <div className="text-xs text-slate-500">{[kontakt.firma, kontakt.strasse, [kontakt.plz, kontakt.ort].filter(Boolean).join(" "), kontakt.email].filter(Boolean).join(" · ")}</div>}
          {text && text !== anliegen && <p className="whitespace-pre-wrap text-sm text-slate-600">{text}</p>}
          {decrypt(a.transkript) && <details className="text-sm"><summary className="cursor-pointer text-xs text-slate-500">Gespräch nachlesen</summary><p className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 font-mono text-xs text-slate-600">{decrypt(a.transkript)}</p></details>}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {a.kategorie && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${KATEGORIE_STIL[a.kategorie] ?? ""}`}>{KATEGORIE_TEXT[a.kategorie] ?? a.kategorie}</span>}
            {a.bearbeiterId && a.status !== "NEU" && <span className="text-xs text-slate-500">{bName.get(a.bearbeiterId)}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 border-t border-slate-100 px-4 py-2.5">
          {a.status === "NEU" && <form action={anrufStatus.bind(null, a.id, "IN_ARBEIT")}><button className="rounded-md bg-oz-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-oz-500">▶ Übernehmen</button></form>}
          {a.status !== "ERLEDIGT" && <form action={anrufStatus.bind(null, a.id, "ERLEDIGT")}><button className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100">✓ Erledigt</button></form>}
          {a.status === "ERLEDIGT" && <form action={anrufStatus.bind(null, a.id, "IN_ARBEIT")}><button className="rounded-md px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100">↺ Wieder öffnen</button></form>}
          {buero && a.status !== "ERLEDIGT" && (
            <>
              {!k && <form action={anrufAlsKunde.bind(null, a.id)}><button className="rounded-md bg-flaeche px-2.5 py-1 text-xs ring-1 ring-slate-200 hover:bg-slate-50">Kunde anlegen</button></form>}
              {k && <form action={anrufZuProjekt.bind(null, a.id)}><button className="rounded-md bg-flaeche px-2.5 py-1 text-xs ring-1 ring-slate-200 hover:bg-slate-50">{a.projektId ? "Auftrag" : "Auftrag anlegen"}</button></form>}
              {k && <Link href={`/belege/neu?art=ANGEBOT&kunde=${k.id}`} className="rounded-md bg-flaeche px-2.5 py-1 text-xs ring-1 ring-slate-200 hover:bg-slate-50">Angebot</Link>}
              <Link href={`/plantafel/neu?${new URLSearchParams({ ...(k?.standorte[0] ? { standort: k.standorte[0].id } : {}), ...(a.projektId ? { projekt: a.projektId } : {}), ...(a.kategorie === "STOERUNG" ? { art: "REPARATUR" } : {}) })}`} className="rounded-md bg-flaeche px-2.5 py-1 text-xs ring-1 ring-slate-200 hover:bg-slate-50">Einsatz</Link>
              <form action={anrufInPosteingang.bind(null, a.id)}><button className="rounded-md px-2 py-1 text-xs text-slate-500 hover:text-oz-600">→ Anfragen</button></form>
            </>
          )}
        </div>
      </article>
    );
  };

  return (
    <>
      <Kopf titel="Anrufe" unter="Jeder Anruf ist ein Bon: übernehmen, bearbeiten, erledigen." />
      <details className="karte mb-6">
        <summary className="cursor-pointer font-semibold text-oz-700">＋ Telefonnotiz von Hand erfassen</summary>
        <Formular action={anrufSpeichern} className="mt-4 grid gap-3 md:grid-cols-4">
          <label><span className="label">Name</span><input name="name" className="feld" autoComplete="off" /></label>
          <label><span className="label">Telefonnummer</span><input name="nummer" type="tel" className="feld" /></label>
          <label className="md:col-span-2"><span className="label">Kunde (falls bekannt)</span>
            <select name="kundeId" className="feld"><option value="">– automatisch über Nummer –</option>{kunden.map((k) => <option key={k.id} value={k.id}>{k.kundennummer} {kundenName(k)}</option>)}</select>
          </label>
          <label className="md:col-span-4"><span className="label">Anliegen (kurz)</span><input name="anliegen" className="feld" placeholder="z. B. Kühlzelle zu warm" /></label>
          <label className="md:col-span-4"><span className="label">Notiz</span><textarea name="notiz" rows={3} className="feld" /></label>
          <div className="flex flex-wrap items-center gap-4 text-sm md:col-span-3">
            <label className="flex items-center gap-2"><input type="radio" name="richtung" value="EIN" defaultChecked /> eingehend</label>
            <label className="flex items-center gap-2"><input type="radio" name="richtung" value="AUS" /> ausgehend</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="rueckruf" defaultChecked className="h-5 w-5" /> Rückruf nötig</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="dringend" className="h-5 w-5" /> dringend</label>
          </div>
          <Absenden className="btn-primaer">Bon anlegen</Absenden>
        </Formular>
      </details>
      <div className="grid gap-4 md:grid-cols-3">
        {SPALTEN.map((s) => {
          const bons = liste.filter((a) => a.status === s.status);
          if (s.status === "ERLEDIGT") bons.reverse();
          return (
            <section key={s.status} className={`rounded-xl p-3 ${s.stil}`}>
              <h2 className="mb-3 flex items-center justify-between px-1 font-semibold">
                <span>{s.titel}</span>
                <span className="rounded-full bg-flaeche px-2 text-sm text-slate-500">{bons.length}</span>
              </h2>
              <div className="space-y-3">
                {bons.length === 0 ? <p className="px-1 py-6 text-center text-sm text-slate-500">{s.status === "NEU" ? "Keine neuen Anrufe." : "–"}</p> : bons.map(bon)}
              </div>
              {s.status === "ERLEDIGT" && bons.length > 0 && <p className="mt-2 px-1 text-xs text-slate-500">die letzten 7 Tage</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
