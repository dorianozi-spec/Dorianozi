import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { protokoll } from "@/lib/protokoll";
import { datum, datumInput } from "@/lib/format";
import { stammText } from "@/lib/stamm";
import { MITARBEITER_GRUPPEN, ABWESENHEIT_TEXT, ABWESENHEIT_STIL, EREIGNIS_TEXT, EINSATZ_TEXT, naechsterGeburtstag } from "@/lib/team";
import { mitarbeiterLoeschen, ereignisHinzufuegen, ereignisLoeschen, abwesenheitEintragen, abwesenheitLoeschen, ausruestungAusgeben, ausruestungZurueck } from "@/lib/aktionen/team";
import { Formular, Absenden, LoeschenKnopf } from "@/components/formular";
import { Kopf, Zurueck, Info, Leer } from "@/components/ui";
import { LoeschSperreHinweis } from "@/components/loeschsperre-hinweis";

export const dynamic = "force-dynamic";

export default async function Personalakte({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ loeschen?: string; bis?: string }> }) {
  const hinweis = await searchParams;
  const b = await requireBenutzer(NUR_ADMIN);
  const { id } = await params;
  const jahr = new Date().getUTCFullYear();
  const start = new Date(Date.UTC(jahr, 0, 1));
  const m = await db.mitarbeiter.findUnique({
    where: { id },
    include: {
      ereignisse: { orderBy: { datum: "desc" } },
      abwesenheiten: { orderBy: { von: "desc" }, take: 40 },
      ausruestung: { orderBy: [{ zurueckAm: "asc" }, { ausgegebenAm: "desc" }] },
      fahrzeuge: true,
      einsaetze: { where: { beginn: { gte: start } }, orderBy: { beginn: "desc" } },
      benutzer: { select: { email: true, _count: { select: { protokolle: { where: { datum: { gte: start } } } } } } },
    },
  });
  if (!m) notFound();
  // Nur der erste Aufruf (ohne Rückmeldung einer Aktion) wird als Zugriff protokolliert.
  if (!hinweis.loeschen) await protokoll(b.id, "Personalakte angesehen", "Mitarbeiter", id, undefined, { kategorie: "zugriff" });
  const imJahr = m.abwesenheiten.filter((a) => a.von >= start);
  const urlaub = imJahr.filter((a) => a.art === "URLAUB").reduce((s, a) => s + a.tage, 0);
  const krank = imJahr.filter((a) => a.art === "KRANK").reduce((s, a) => s + a.tage, 0);
  const g = m.geburtstag ? naechsterGeburtstag(m.geburtstag) : null;
  const obj = m as unknown as Record<string, unknown>;
  const heute = datumInput(new Date());

  return (
    <>
      <Zurueck href="/personal" text="Team" />
      <LoeschSperreHinweis p={hinweis} was="zeiten" />
      <Kopf
        titel={`${m.vorname} ${m.nachname}`}
        unter={<span className="flex items-center gap-2"><span className="inline-block h-3 w-3 rounded-full" style={{ background: m.farbe }} />{m.position ?? "Mitarbeiter"}{!m.aktiv && " · ausgeschieden"}{g && ` · wird am ${datum(g.am)} ${g.alter} Jahre alt`}</span>}
      >
        <Link href={`/personal/${id}/bearbeiten`} className="btn-zweit">Bearbeiten</Link>
        <LoeschenKnopf action={mitarbeiterLoeschen.bind(null, id)} frage="Personalakte mit allen Einträgen endgültig löschen? (Bei Ausscheiden besser nur „Aktiv“ abwählen.)">Löschen</LoeschenKnopf>
      </Kopf>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Zahl wert={`${m.urlaubstage - urlaub}`} text={`Resturlaub ${jahr} (von ${m.urlaubstage})`} warnung={m.urlaubstage - urlaub < 0} />
        <Zahl wert={`${krank}`} text={`Krankheitstage ${jahr}`} />
        <Zahl wert={`${m.einsaetze.length}`} text={`Einsätze ${jahr} (${m.einsaetze.filter((e) => e.erledigt).length} erledigt)`} />
        <Zahl wert={m.benutzer ? `${m.benutzer._count.protokolle}` : "–"} text={m.benutzer ? `Protokolle ${jahr}` : "Protokolle (kein Login verknüpft)"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {MITARBEITER_GRUPPEN.map((gr) => (
            <section key={gr.titel} className="karte">
              <h2 className="mb-3 text-lg font-semibold">{gr.titel}</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {gr.felder.filter((f) => !["vorname", "nachname", "farbe", "aktiv"].includes(f.name)).map((f) => (
                  <div key={f.name} className={f.typ === "lang" ? "sm:col-span-2 lg:col-span-3" : ""}><Info label={f.label}>{stammText(f, obj)}</Info></div>
                ))}
              </div>
            </section>
          ))}

          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Verlauf: Verträge, Lohn, Gespräche</h2>
            <Formular action={ereignisHinzufuegen.bind(null, id)} className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[150px_190px_1fr_auto] sm:items-end">
              <label><span className="label">Datum</span><input type="date" name="datum" defaultValue={heute} className="feld" /></label>
              <label><span className="label">Art</span>
                <select name="art" className="feld">{Object.entries(EREIGNIS_TEXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              </label>
              <label><span className="label">Was? 🔒</span><input name="text" placeholder="z. B. Lohnerhöhung auf 22,00 €/Std." className="feld" required /></label>
              <Absenden className="btn-primaer">Eintragen</Absenden>
            </Formular>
            {m.ereignisse.length === 0 ? <Leer>Noch keine Einträge.</Leer> : (
              <ul className="divide-y divide-slate-100">
                {m.ereignisse.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div><div className="text-sm text-slate-500">{datum(e.datum)} · {EREIGNIS_TEXT[e.art]}</div><div>{decrypt(e.text)}</div></div>
                    <form action={ereignisLoeschen.bind(null, e.id, id)}><button className="text-sm text-slate-500 hover:text-red-600" title="Eintrag löschen">✕</button></form>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Urlaub & Abwesenheit</h2>
            <Formular action={abwesenheitEintragen.bind(null, id)} className="mb-4 grid grid-cols-2 gap-3">
              <label className="col-span-2"><span className="label">Art</span>
                <select name="art" className="feld">{Object.entries(ABWESENHEIT_TEXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              </label>
              <label><span className="label">Von</span><input type="date" name="von" required className="feld" /></label>
              <label><span className="label">Bis</span><input type="date" name="bis" className="feld" /></label>
              <label className="col-span-2"><span className="label">Arbeitstage (leer = automatisch Mo–Fr)</span><input name="tage" inputMode="decimal" className="feld" placeholder="z. B. 4,5 bei Feiertag/halbem Tag" /></label>
              <div className="col-span-2"><Absenden className="btn-primaer w-full">Eintragen</Absenden></div>
            </Formular>
            <ul className="space-y-2">
              {m.abwesenheiten.map((a) => (
                <li key={a.id} className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${ABWESENHEIT_STIL[a.art]}`}>
                  <span><b>{ABWESENHEIT_TEXT[a.art]}</b> {datum(a.von)}{a.bis.getTime() !== a.von.getTime() && ` – ${datum(a.bis)}`} · {a.tage} T.</span>
                  <form action={abwesenheitLoeschen.bind(null, a.id)}><button className="opacity-50 hover:opacity-100" title="löschen">✕</button></form>
                </li>
              ))}
            </ul>
          </section>

          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Werkzeug & Ausrüstung</h2>
            <Formular action={ausruestungAusgeben.bind(null, id)} className="mb-4 space-y-3">
              <input name="gegenstand" aria-label="Gegenstand" placeholder="z. B. Vakuumpumpe, Lecksuchgerät, iPad" className="feld" required />
              <div className="grid grid-cols-2 gap-3">
                <input name="seriennummer" aria-label="Seriennummer" placeholder="Serien-Nr." className="feld" />
                <input type="date" name="ausgegebenAm" aria-label="Ausgegeben am" defaultValue={heute} className="feld" />
              </div>
              <Absenden className="btn-zweit w-full">Ausgabe eintragen</Absenden>
            </Formular>
            <ul className="divide-y divide-slate-100 text-sm">
              {m.ausruestung.map((a) => (
                <li key={a.id} className={`flex items-center justify-between gap-2 py-2 ${a.zurueckAm ? "text-slate-500 line-through" : ""}`}>
                  <span>{a.gegenstand}{a.seriennummer && ` (${a.seriennummer})`}<span className="block text-xs no-underline">seit {datum(a.ausgegebenAm)}{a.zurueckAm && ` · zurück ${datum(a.zurueckAm)}`}</span></span>
                  {!a.zurueckAm && <form action={ausruestungZurueck.bind(null, a.id)}><button className="text-oz-600 hover:underline">zurück</button></form>}
                </li>
              ))}
            </ul>
          </section>

          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Fahrzeug & letzte Einsätze</h2>
            {m.fahrzeuge.map((f) => <Link key={f.id} href={`/fahrzeuge/${f.id}`} className="mb-2 block font-medium text-oz-700 hover:underline">{f.kennzeichen} {f.marke} {f.modell}</Link>)}
            <ul className="text-sm">
              {m.einsaetze.slice(0, 8).map((e) => (
                <li key={e.id} className="py-1"><Link href={`/plantafel/${e.id}`} className="hover:underline">{datum(e.beginn)} · {EINSATZ_TEXT[e.art]}: {e.titel}</Link></li>
              ))}
            </ul>
            {m.fahrzeuge.length === 0 && m.einsaetze.length === 0 && <p className="text-sm text-slate-500">Noch nichts zugeordnet.</p>}
          </section>
        </div>
      </div>
    </>
  );
}

function Zahl({ wert, text, warnung }: { wert: string; text: string; warnung?: boolean }) {
  return (
    <div className={`karte ${warnung ? "border-red-200 bg-red-50" : ""}`}>
      <div className={`text-3xl font-semibold ${warnung ? "text-red-700" : ""}`}>{wert}</div>
      <div className="text-sm text-slate-500">{text}</div>
    </div>
  );
}
