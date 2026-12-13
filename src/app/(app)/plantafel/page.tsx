import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { anlageTermine } from "@/lib/termine";
import { kundenName, datum, schriftAuf } from "@/lib/format";
import { wochenstart, kalenderwoche, berlinTag, berlinZeit, naechsterGeburtstag, ABWESENHEIT_TEXT, ABWESENHEIT_STIL, EINSATZ_TEXT } from "@/lib/team";
import { Kopf } from "@/components/ui";

export const dynamic = "force-dynamic";

const TAG = 86400_000;
const WOCHENTAG = ["Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const ART_FARBE: Record<string, string> = {
  WARTUNG: "#0077d6", DICHTHEIT: "#0891b2", REPARATUR: "#ea580c", MONTAGE: "#7c3aed", NOTDIENST: "#dc2626", BESICHTIGUNG: "#65a30d", SONSTIGES: "#64748b",
};

export default async function Plantafel({ searchParams }: { searchParams: Promise<{ woche?: string; alle?: string; neu?: string }> }) {
  const b = await requireBenutzer();
  const sp = await searchParams;
  const basis = sp.woche && /^\d{4}-\d{2}-\d{2}$/.test(sp.woche) ? new Date(`${sp.woche}T12:00:00Z`) : new Date();
  const mo = wochenstart(basis);
  const tage = WOCHENTAG.map((_, i) => new Date(mo.getTime() + i * TAG));
  const tagKeys = tage.map((t) => t.toISOString().slice(0, 10));
  const von = new Date(mo.getTime() - TAG); // Puffer für Zeitzone
  const bis = new Date(mo.getTime() + 7 * TAG);
  const darf = DARF_BEARBEITEN.includes(b.rolle);

  const [mitarbeiter, einsaetze, abwesenheiten, anlagen] = await Promise.all([
    db.mitarbeiter.findMany({ where: { aktiv: true }, orderBy: { nachname: "asc" }, select: { id: true, vorname: true, nachname: true, farbe: true, geburtstag: true, benutzerId: true } }),
    db.einsatz.findMany({ where: { beginn: { lt: bis }, ende: { gt: von } }, orderBy: { beginn: "asc" }, include: { mitarbeiter: { select: { id: true } }, standort: { select: { ort: true } } } }),
    db.abwesenheit.findMany({ where: { von: { lt: bis }, bis: { gte: von } } }),
    darf ? db.anlage.findMany({ include: { standort: { include: { kunde: true } }, einsaetze: { where: { beginn: { gte: new Date(Date.now() - 7 * TAG) } }, select: { id: true } } } }) : Promise.resolve([]),
  ]);

  const ich = mitarbeiter.find((m) => m.benutzerId === b.id);
  const nurIch = !darf && ich && !sp.alle;
  const zeilen = nurIch ? [ich] : mitarbeiter;

  const amTag = (key: string, t: { beginn: Date; ende: Date }) => berlinTag(t.beginn) <= key && berlinTag(t.ende) >= key;
  const abwAm = (mid: string, key: string) => abwesenheiten.find((a) => a.mitarbeiterId === mid && a.von.toISOString().slice(0, 10) <= key && a.bis.toISOString().slice(0, 10) >= key);
  const gebAm = (m: (typeof mitarbeiter)[number], key: string) => m.geburtstag && m.geburtstag.toISOString().slice(5, 10) === key.slice(5, 10);
  const heuteKey = berlinTag(new Date());

  // Fällige Anlagen (nächste 6 Wochen), für die noch kein Einsatz geplant ist
  const einplanen = anlagen
    .map((a) => {
      const t = anlageTermine(a);
      const kandidaten = [t.naechsteDichtheit && { was: "Dichtheit", am: t.naechsteDichtheit, art: "DICHTHEIT" }, t.naechsteWartung && { was: "Wartung", am: t.naechsteWartung, art: "WARTUNG" }].filter(Boolean) as { was: string; am: Date; art: string }[];
      const f = kandidaten.sort((x, y) => x.am.getTime() - y.am.getTime())[0];
      return f && a.einsaetze.length === 0 && f.am.getTime() < Date.now() + 42 * TAG ? { a, ...f } : null;
    })
    .filter(Boolean)
    .sort((x, y) => x!.am.getTime() - y!.am.getTime()) as { a: (typeof anlagen)[number]; was: string; am: Date; art: string }[];

  const wocheLink = (d: number) => `/plantafel?woche=${new Date(mo.getTime() + d * 7 * TAG).toISOString().slice(0, 10)}${sp.alle ? "&alle=1" : ""}`;
  const meineHeute = ich ? einsaetze.filter((e) => e.mitarbeiter.some((m) => m.id === ich.id) && berlinTag(e.ende) >= heuteKey) : [];

  return (
    <>
      <Kopf titel="Plantafel" unter={`KW ${kalenderwoche(mo)} · ${datum(tage[0])} – ${datum(tage[5])}`}>
        <Link href={wocheLink(-1)} className="btn-zweit" aria-label="Vorige Woche">‹</Link>
        <Link href="/plantafel" className="btn-zweit">Heute</Link>
        <Link href={wocheLink(1)} className="btn-zweit" aria-label="Nächste Woche">›</Link>
        {!darf && ich && <Link href={sp.alle ? "/plantafel" : "/plantafel?alle=1"} className="btn-zweit">{sp.alle ? "Nur ich" : "Ganzes Team"}</Link>}
        {darf && <Link href={`/plantafel/neu?tag=${tagKeys.includes(heuteKey) ? heuteKey : tagKeys[0]}`} className="btn-primaer">+ Einsatz</Link>}
      </Kopf>

      {sp.neu && <div className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-800">✓ Einsatz gespeichert.</div>}

      {mitarbeiter.length === 0 ? (
        <div className="rounded-lg bg-amber-50 p-4 text-amber-800">
          Noch keine Mitarbeiter angelegt. {b.rolle === "ADMIN" ? <Link href="/personal/neu" className="underline">Jetzt unter Personal anlegen</Link> : "Der Chef legt sie unter Personal an."} – auch sich selbst, dann erscheinen alle als Zeilen in der Plantafel.
        </div>
      ) : (
        <>
          {/* Desktop/Tablet: Wochenraster */}
          <div className="karte hidden overflow-x-auto p-0 md:block">
            <table className="w-full min-w-[900px] table-fixed border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="w-40 p-3 text-left font-medium text-slate-500">Team</th>
                  {tage.map((t, i) => (
                    <th key={i} className={`p-3 text-left font-medium ${tagKeys[i] === heuteKey ? "text-oz-700" : "text-slate-500"}`}>
                      {WOCHENTAG[i]} <span className={tagKeys[i] === heuteKey ? "rounded-full bg-oz-600 px-2 py-0.5 text-white" : ""}>{t.getUTCDate()}.{t.getUTCMonth() + 1}.</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {zeilen.map((m) => (
                  <tr key={m.id} className="border-b border-slate-100 align-top last:border-0">
                    <td className="p-3">
                      <div className="flex items-center gap-2 font-medium"><span className="h-3 w-3 shrink-0 rounded-full" style={{ background: m.farbe }} />{m.vorname} {m.nachname.slice(0, 1)}.</div>
                    </td>
                    {tagKeys.map((key, i) => {
                      const abw = abwAm(m.id, key);
                      const es = einsaetze.filter((e) => e.mitarbeiter.some((x) => x.id === m.id) && amTag(key, e));
                      return (
                        <td key={key} className={`group relative h-24 border-l border-slate-100 p-1.5 ${tagKeys[i] === heuteKey ? "bg-oz-50/40" : ""} ${i === 5 ? "bg-slate-50/60" : ""}`}>
                          {gebAm(m, key) && <div className="mb-1 text-xs text-amber-700">Geburtstag</div>}
                          {abw && <div className={`mb-1 rounded border px-2 py-1 text-xs font-medium ${darf ? ABWESENHEIT_STIL[abw.art] : ABWESENHEIT_STIL.SONSTIGES}`}>{darf ? ABWESENHEIT_TEXT[abw.art] : "Abwesend"}</div>}
                          {es.map((e) => (
                            <Link key={e.id} href={`/plantafel/${e.id}`} title={e.titel}
                              className={`mb-1 block rounded-md border-l-4 bg-flaeche px-2 py-1 text-xs shadow-sm ring-1 ring-slate-200 hover:ring-oz-500 ${e.erledigt ? "opacity-50" : ""} ${sp.neu === e.id ? "ring-2 ring-emerald-500" : ""}`}
                              style={{ borderLeftColor: ART_FARBE[e.art] }}>
                              <div className="font-medium text-slate-500">{berlinTag(e.beginn) === key ? berlinZeit(e.beginn) : "…"}–{berlinTag(e.ende) === key ? berlinZeit(e.ende) : "…"} {e.erledigt && "✓"}</div>
                              <div className="truncate font-medium">{e.titel}</div>
                              {e.standort?.ort && <div className="truncate text-slate-500">{e.standort.ort}</div>}
                            </Link>
                          ))}
                          {darf && (
                            <Link href={`/plantafel/neu?tag=${key}&ma=${m.id}`} className="absolute bottom-1 right-1 hidden h-6 w-6 items-center justify-center rounded-full bg-oz-600 text-white group-hover:flex" title="Einsatz hier einplanen">+</Link>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap gap-3 border-t border-slate-100 p-3 text-xs text-slate-500">
              {Object.entries(EINSATZ_TEXT).map(([k, t]) => <span key={k} className="flex items-center gap-1"><span className="h-3 w-1.5 rounded" style={{ background: ART_FARBE[k] }} />{t}</span>)}
            </div>
          </div>

          {/* Handy: Tagesliste */}
          <div className="space-y-4 md:hidden">
            {ich && meineHeute.length > 0 && !sp.woche && (
              <div className="rounded-xl bg-oz-600 p-4 text-white">
                <div className="text-sm opacity-80">Ihr nächster Einsatz</div>
                <Link href={`/plantafel/${meineHeute[0].id}`} className="mt-1 block text-lg font-semibold">{meineHeute[0].titel}</Link>
                <div className="text-sm opacity-90">{datum(meineHeute[0].beginn)} · {berlinZeit(meineHeute[0].beginn)} Uhr{meineHeute[0].standort?.ort ? ` · ${meineHeute[0].standort.ort}` : ""}</div>
              </div>
            )}
            {tagKeys.map((key, i) => {
              const es = einsaetze.filter((e) => amTag(key, e) && e.mitarbeiter.some((x) => zeilen.some((z) => z.id === x.id)));
              const abw = zeilen.map((m) => ({ m, a: abwAm(m.id, key) })).filter((x) => x.a);
              if (i === 5 && es.length === 0) return null;
              return (
                <section key={key}>
                  <h2 className={`mb-2 text-sm font-semibold ${key === heuteKey ? "text-oz-700" : "text-slate-500"}`}>{WOCHENTAG[i]}, {datum(tage[i])}{key === heuteKey && " · heute"}</h2>
                  {es.length === 0 && abw.length === 0 && <div className="rounded-lg border border-dashed border-slate-200 p-3 text-sm text-slate-500">Nichts geplant</div>}
                  {abw.map(({ m, a }) => <div key={m.id} className="mb-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">{m.vorname}: {darf ? ABWESENHEIT_TEXT[a!.art] : "abwesend"}</div>)}
                  {es.map((e) => (
                    <Link key={e.id} href={`/plantafel/${e.id}`} className={`mb-2 block rounded-xl border-l-4 bg-flaeche p-3 shadow-sm ring-1 ring-slate-200 ${e.erledigt ? "opacity-50" : ""}`} style={{ borderLeftColor: ART_FARBE[e.art] }}>
                      <div className="flex justify-between text-sm text-slate-500"><span>{berlinZeit(e.beginn)}–{berlinZeit(e.ende)} · {EINSATZ_TEXT[e.art]}</span>{e.erledigt && <span className="text-emerald-700">✓</span>}</div>
                      <div className="font-medium">{e.titel}</div>
                      <div className="mt-1 flex gap-1">{e.mitarbeiter.map((x) => { const mm = mitarbeiter.find((y) => y.id === x.id); return mm ? <span key={x.id} className="rounded-full px-2 text-xs" style={{ background: mm.farbe, color: schriftAuf(mm.farbe) }}>{mm.vorname}</span> : null; })}</div>
                    </Link>
                  ))}
                </section>
              );
            })}
          </div>
        </>
      )}

      {darf && einplanen.length > 0 && (
        <section className="karte mt-6">
          <h2 className="mb-1 text-lg font-semibold">Noch einzuplanen</h2>
          <p className="mb-3 text-sm text-slate-500">Prüfungen und Wartungen, die in den nächsten 6 Wochen fällig werden und noch keinen Termin haben.</p>
          <ul className="divide-y divide-slate-100">
            {einplanen.slice(0, 15).map(({ a, was, am, art }) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="truncate font-medium">{was}: {a.bezeichnung}</div>
                  <div className="truncate text-sm text-slate-500">{kundenName(a.standort.kunde)} · {a.standort.ort ?? a.standort.bezeichnung} · fällig {datum(am)}</div>
                </div>
                <Link href={`/plantafel/neu?anlage=${a.id}&art=${art}`} className="btn-zweit whitespace-nowrap">Einplanen</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
