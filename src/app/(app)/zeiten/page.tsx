import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { datum, datumInput } from "@/lib/format";
import { stundenVon, stundenText, wochenstart, berlinZeit, berlinTag, arbeitstage } from "@/lib/team";
import { zeitStarten, zeitStoppen, zeitNachtragen, zeitLoeschen } from "@/lib/aktionen/projekte";
import { Formular, Absenden } from "@/components/formular";
import { Kopf, Leer } from "@/components/ui";
import { Laufzeit } from "@/components/laufzeit";

export const dynamic = "force-dynamic";

const ART_TEXT: Record<string, string> = { ARBEIT: "Arbeit", FAHRT: "Fahrt", BUERO: "Büro/Lager" };

export default async function Zeiten({ searchParams }: { searchParams: Promise<{ monat?: string }> }) {
  const b = await requireBenutzer();
  const { monat } = await searchParams;
  const darf = DARF_BEARBEITEN.includes(b.rolle);
  const ich = await db.mitarbeiter.findUnique({ where: { benutzerId: b.id } });
  const mo = wochenstart(new Date());
  const projekte = await db.projekt.findMany({ where: { status: { in: ["AUFTRAG", "IN_ARBEIT", "ANGEBOT", "ANFRAGE"] } }, orderBy: { nummer: "desc" }, select: { id: true, nummer: true, titel: true } });
  const [laeuft, woche] = ich
    ? await Promise.all([
        db.zeiteintrag.findFirst({ where: { mitarbeiterId: ich.id, ende: null }, include: { projekt: true } }),
        db.zeiteintrag.findMany({ where: { mitarbeiterId: ich.id, beginn: { gte: mo } }, orderBy: { beginn: "desc" }, include: { projekt: true } }),
      ])
    : [null, []];
  const wocheSumme = woche.reduce((s, z) => s + stundenVon(z), 0);

  // Team-Monatsübersicht
  const m = monat && /^\d{4}-\d{2}$/.test(monat) ? monat : new Date().toISOString().slice(0, 7);
  const start = new Date(`${m}-01T00:00:00Z`);
  const ende = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const bisHeute = new Date(Math.min(Date.now(), ende.getTime() - 1));
  const team = darf
    ? await db.mitarbeiter.findMany({
        where: { aktiv: true },
        orderBy: { nachname: "asc" },
        include: { zeiten: { where: { beginn: { gte: start, lt: ende } } }, abwesenheiten: { where: { von: { lt: ende }, bis: { gte: start } } } },
      })
    : [];
  const vormonat = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  const folgemonat = ende.toISOString().slice(0, 7);
  const monatName = start.toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });

  const projektAuswahl = (
    <select name="projektId" aria-label="Auftrag" className="feld" defaultValue="">
      <option value="">– ohne Auftrag –</option>
      {projekte.map((p) => <option key={p.id} value={p.id}>#{p.nummer} {p.titel}</option>)}
    </select>
  );

  return (
    <>
      <Kopf titel="Zeiterfassung" unter={ich ? `Diese Woche: ${stundenText(wocheSumme)}${ich.wochenstunden ? ` von ${ich.wochenstunden} h` : ""}` : undefined} />
      {!ich && <div className="mb-6 rounded-lg bg-amber-50 p-4 text-amber-800">Ihr Login ist noch keinem Mitarbeiter zugeordnet. {b.rolle === "ADMIN" ? <>Unter <Link href="/personal" className="underline">Personal</Link> beim Mitarbeiter den Login auswählen.</> : "Bitte den Chef, das unter Personal zu verknüpfen."}</div>}

      {ich && (
        <div className="mb-8 grid gap-6 lg:grid-cols-2">
          <section className={`rounded-2xl p-6 shadow-sm ${laeuft ? "bg-gruen text-white" : "karte"}`}>
            {laeuft ? (
              <>
                <div className="text-sm opacity-90">Läuft seit {berlinZeit(laeuft.beginn)} Uhr · {ART_TEXT[laeuft.art]}{laeuft.projekt ? ` · #${laeuft.projekt.nummer} ${laeuft.projekt.titel}` : ""}</div>
                <div className="my-3 text-5xl font-semibold"><Laufzeit seit={laeuft.beginn.toISOString()} /></div>
                <Formular action={zeitStoppen.bind(null, laeuft.id)} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label><span className="text-sm opacity-90">Pause (Min.)</span><input name="pauseMin" inputMode="numeric" defaultValue={laeuft.pauseMin || ""} placeholder="0" className="feld text-slate-900" /></label>
                    <label><span className="text-sm opacity-90">Notiz</span><input name="notiz" defaultValue={laeuft.notiz ?? ""} className="feld text-slate-900" /></label>
                  </div>
                  <Absenden className="w-full rounded-xl bg-flaeche py-4 text-lg font-semibold text-emerald-700 shadow">■ Stopp</Absenden>
                </Formular>
              </>
            ) : (
              <Formular action={zeitStarten} className="space-y-3">
                <h2 className="text-lg font-semibold">Stempeluhr</h2>
                <div className="grid grid-cols-3 gap-2">
                  {Object.entries(ART_TEXT).map(([k, t], i) => (
                    <label key={k} className="cursor-pointer">
                      <input type="radio" name="art" value={k} defaultChecked={i === 0} className="peer sr-only" />
                      <span className="block rounded-lg border border-slate-300 py-2 text-center peer-checked:border-oz-600 peer-checked:bg-oz-50 peer-checked:font-medium peer-checked:text-oz-700">{t}</span>
                    </label>
                  ))}
                </div>
                {projektAuswahl}
                <Absenden className="w-full rounded-xl bg-gruen py-4 text-lg font-semibold text-white shadow hover:bg-gruen-tief">▶ Start</Absenden>
              </Formular>
            )}
          </section>

          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Meine Woche</h2>
            {woche.length === 0 ? <Leer>Diese Woche noch keine Zeiten.</Leer> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {woche.map((z) => (
                  <li key={z.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0"><b>{new Date(z.beginn).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" })}</b> {berlinZeit(z.beginn)}–{z.ende ? berlinZeit(z.ende) : "läuft"} · {ART_TEXT[z.art]}{z.projekt ? ` · #${z.projekt.nummer}` : ""}{z.pauseMin ? ` · ${z.pauseMin} Min. Pause` : ""}<span className="block truncate text-slate-500">{z.notiz}</span></span>
                    <span className="flex items-center gap-2 whitespace-nowrap tabular-nums">{stundenText(stundenVon(z))}<form action={zeitLoeschen.bind(null, z.id)}><button className="text-slate-300 hover:text-red-600" aria-label="löschen">✕</button></form></span>
                  </li>
                ))}
              </ul>
            )}
            <details className="mt-4">
              <summary className="cursor-pointer text-sm text-oz-600">+ Zeit nachtragen</summary>
              <NachtragFormular projektAuswahl={projektAuswahl} team={null} />
            </details>
          </section>
        </div>
      )}

      {darf && (
        <section className="karte">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Team · {monatName}</h2>
            <div className="flex gap-2">
              <Link href={`/zeiten?monat=${vormonat}`} className="btn-zweit">‹</Link>
              <Link href={`/zeiten?monat=${folgemonat}`} className="btn-zweit">›</Link>
              <a href={`/api/zeiten/export?monat=${m}`} className="btn-zweit">CSV für Lohnbüro</a>
            </div>
          </div>
          {team.length === 0 ? <Leer>Noch keine Mitarbeiter angelegt.</Leer> : (
            <div className="overflow-x-auto">
              <table className="tabelle">
                <thead><tr><th>Mitarbeiter</th><th className="text-right">Arbeit</th><th className="text-right">Fahrt</th><th className="text-right">Gesamt</th><th className="text-right">Soll bis heute</th><th className="text-right">Saldo</th><th className="text-right">Abwesend</th></tr></thead>
                <tbody>
                  {team.map((t) => {
                    const sum = (a?: string) => t.zeiten.filter((z) => !a || z.art === a).reduce((s, z) => s + stundenVon(z), 0);
                    const abwTage = t.abwesenheiten.reduce((s, a) => s + Math.min(a.tage, arbeitstage(a.von < start ? start : a.von, a.bis > bisHeute ? bisHeute : a.bis)), 0);
                    const soll = t.wochenstunden ? Math.max(0, arbeitstage(start, bisHeute) - abwTage) * (t.wochenstunden / 5) : null;
                    const ist = sum();
                    return (
                      <tr key={t.id}>
                        <td className="font-medium">{t.vorname} {t.nachname}</td>
                        <td className="text-right tabular-nums">{stundenText(sum("ARBEIT") + sum("BUERO"))}</td>
                        <td className="text-right tabular-nums">{stundenText(sum("FAHRT"))}</td>
                        <td className="text-right font-medium tabular-nums">{stundenText(ist)}</td>
                        <td className="text-right tabular-nums">{soll !== null ? stundenText(soll) : "–"}</td>
                        <td className={`text-right tabular-nums ${soll === null ? "" : ist - soll >= 0 ? "text-emerald-700" : "text-red-700"}`}>{soll !== null ? `${ist - soll >= 0 ? "+" : "−"}${stundenText(Math.abs(ist - soll))}` : "–"}</td>
                        <td className="text-right tabular-nums">{abwTage ? `${abwTage} T.` : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <details className="mt-4">
            <summary className="cursor-pointer text-sm text-oz-600">+ Zeit für einen Mitarbeiter nachtragen</summary>
            <NachtragFormular projektAuswahl={projektAuswahl} team={team.map((t) => ({ id: t.id, name: `${t.vorname} ${t.nachname}` }))} />
          </details>
        </section>
      )}
    </>
  );
}

function NachtragFormular({ projektAuswahl, team }: { projektAuswahl: React.ReactNode; team: { id: string; name: string }[] | null }) {
  return (
    <Formular action={zeitNachtragen} className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {team && <label className="col-span-2 sm:col-span-4"><span className="label">Mitarbeiter</span><select name="mitarbeiterId" className="feld">{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
      <label className="col-span-2 sm:col-span-1"><span className="label">Tag</span><input type="date" name="tag" defaultValue={datumInput(new Date())} className="feld" /></label>
      <label><span className="label">von</span><input type="time" name="von" defaultValue="07:30" className="feld" /></label>
      <label><span className="label">bis</span><input type="time" name="bis" defaultValue="16:00" className="feld" /></label>
      <label className="col-span-2 sm:col-span-1"><span className="label">Pause (Min.)</span><input name="pauseMin" inputMode="numeric" defaultValue="30" className="feld" /></label>
      <label className="col-span-2"><span className="label">Art</span><select name="art" className="feld">{Object.entries(ART_TEXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
      <label className="col-span-2"><span className="label">Auftrag</span>{projektAuswahl}</label>
      <label className="col-span-2 sm:col-span-4"><span className="label">Notiz</span><input name="notiz" className="feld" /></label>
      <div className="col-span-2 sm:col-span-4"><Absenden>Eintragen</Absenden></div>
    </Formular>
  );
}
void datum; void berlinTag;
