import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { anlageTermine } from "@/lib/termine";
import { erinnerungFaellig } from "@/lib/erinnerung";
import { datum, kundenName, ART_TEXT } from "@/lib/format";
import { Kopf, Leer, StatusPunkt } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ keinZugriff?: string }> }) {
  const b = await requireBenutzer();
  const { keinZugriff } = await searchParams;
  const [kundenAnzahl, standortAnzahl, anlagen, neueKunden] = await Promise.all([
    db.kunde.count(),
    db.standort.count(),
    db.anlage.findMany({ include: { standort: { include: { kunde: true } } } }),
    db.kunde.findMany({ orderBy: { erstelltAm: "desc" }, take: 5 }),
  ]);

  type Erinnern = { id: string; anlage: string; kunde: string; was: "dichtheit" | "wartung"; wann: Date };
  const erinnern: Erinnern[] = [];
  type Faellig = { id: string; anlage: string; art: string; kunde: string; ort: string; was: string; wann: Date; status: "ueberfaellig" | "bald" };
  const faellig: Faellig[] = [];
  for (const a of anlagen) {
    const t = anlageTermine(a);
    if (erinnerungFaellig(t.naechsteDichtheit, a.letzteErinnerung))
      erinnern.push({ id: a.id, anlage: a.bezeichnung, kunde: kundenName(a.standort.kunde), was: "dichtheit", wann: t.naechsteDichtheit! });
    else if (erinnerungFaellig(t.naechsteWartung, a.letzteErinnerung))
      erinnern.push({ id: a.id, anlage: a.bezeichnung, kunde: kundenName(a.standort.kunde), was: "wartung", wann: t.naechsteWartung! });
    const basis = { id: a.id, anlage: a.bezeichnung, art: ART_TEXT[a.art], kunde: kundenName(a.standort.kunde), ort: a.standort.ort ?? a.standort.bezeichnung };
    if (t.naechsteDichtheit && (t.statusDichtheit === "ueberfaellig" || t.statusDichtheit === "bald"))
      faellig.push({ ...basis, was: "Dichtheitsprüfung", wann: t.naechsteDichtheit, status: t.statusDichtheit });
    if (t.naechsteWartung && (t.statusWartung === "ueberfaellig" || t.statusWartung === "bald"))
      faellig.push({ ...basis, was: "Wartung", wann: t.naechsteWartung, status: t.statusWartung });
  }
  faellig.sort((x, y) => x.wann.getTime() - y.wann.getTime());
  erinnern.sort((x, y) => x.wann.getTime() - y.wann.getTime());
  const ueberfaellig = faellig.filter((f) => f.status === "ueberfaellig").length;

  const stunde = new Date().toLocaleString("de-DE", { hour: "numeric", hour12: false, timeZone: "Europe/Berlin" });
  const gruss = Number(stunde) < 11 ? "Guten Morgen" : Number(stunde) < 18 ? "Hallo" : "Guten Abend";

  return (
    <>
      {keinZugriff && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-amber-800">Für diesen Bereich fehlt Ihnen die Berechtigung.</div>}
      <Kopf titel={`${gruss}, ${b.name.split(" ")[0]}`} unter={new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" })}>
        <Link href="/kunden/neu" className="btn-primaer">+ Neuer Kunde</Link>
      </Kopf>

      <form action="/kunden" className="mb-6">
        <input name="q" placeholder="Kunde, Ort oder Kundennummer suchen …" className="feld text-lg" />
      </form>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kachel zahl={kundenAnzahl} text="Kunden" href="/kunden" />
        <Kachel zahl={standortAnzahl} text="Standorte" href="/kunden" />
        <Kachel zahl={anlagen.length} text="Anlagen" href="/anlagen" />
        <Kachel zahl={ueberfaellig} text="Überfällige Termine" href="/anlagen?filter=faellig" warnung={ueberfaellig > 0} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="karte lg:col-span-2">
          <h2 className="mb-3 text-lg font-semibold">Fällige Prüfungen & Wartungen (nächste 30 Tage)</h2>
          {faellig.length === 0 ? (
            <Leer>Alles erledigt – keine fälligen Termine. 👍</Leer>
          ) : (
            <ul className="divide-y divide-slate-100">
              {faellig.slice(0, 12).map((f) => (
                <li key={f.id + f.was}>
                  <Link href={`/anlagen/${f.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50">
                    <div>
                      <div className="font-medium">{f.was}: {f.anlage}</div>
                      <div className="text-sm text-slate-500">{f.kunde} · {f.ort} · {f.art}</div>
                    </div>
                    <div className="text-right">
                      <StatusPunkt status={f.status} />
                      <div className="mt-1 text-sm text-slate-500">{datum(f.wann)}</div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {b.rolle !== "MONTEUR" && erinnern.length > 0 && (
          <section className="karte lg:col-span-2">
            <h2 className="mb-1 text-lg font-semibold">✉ Kunden erinnern</h2>
            <p className="mb-3 text-sm text-slate-500">Fällig in den nächsten 6 Wochen, noch keine Erinnerung verschickt.</p>
            <ul className="divide-y divide-slate-100">
              {erinnern.slice(0, 10).map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <div className="font-medium">{e.kunde}</div>
                    <div className="text-sm text-slate-500">{e.was === "dichtheit" ? "Dichtheitsprüfung" : "Wartung"} · {e.anlage} · fällig {datum(e.wann)}</div>
                  </div>
                  <Link href={`/anlagen/${e.id}/erinnerung?was=${e.was}`} className="btn-zweit whitespace-nowrap">E-Mail vorbereiten</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="karte">
          <h2 className="mb-3 text-lg font-semibold">Zuletzt angelegte Kunden</h2>
          {neueKunden.length === 0 ? (
            <Leer><Link href="/kunden/neu" className="text-oz-600 hover:underline">Ersten Kunden anlegen</Link></Leer>
          ) : (
            <ul className="divide-y divide-slate-100">
              {neueKunden.map((k) => (
                <li key={k.id}>
                  <Link href={`/kunden/${k.id}`} className="block py-2.5 hover:bg-slate-50">
                    <div className="font-medium">{kundenName(k)}</div>
                    <div className="text-sm text-slate-500">Kd-Nr. {k.kundennummer}{k.ort ? ` · ${k.ort}` : ""}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function Kachel({ zahl, text, href, warnung }: { zahl: number; text: string; href: string; warnung?: boolean }) {
  return (
    <Link href={href} className={`karte block hover:border-oz-500 ${warnung ? "border-red-200 bg-red-50" : ""}`}>
      <div className={`text-3xl font-semibold ${warnung ? "text-red-700" : ""}`}>{zahl}</div>
      <div className="text-sm text-slate-500">{text}</div>
    </Link>
  );
}
