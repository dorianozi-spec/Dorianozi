import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { anlageTermine } from "@/lib/termine";
import { erinnerungFaellig } from "@/lib/erinnerung";
import { datum, kundenName, ART_TEXT } from "@/lib/format";
import { Kopf, Leer, StatusPunkt } from "@/components/ui";
import { FristChip } from "@/components/frist";
import { Saeulen, Balken, Ring } from "@/components/diagramme";
import { PROJEKT_STATUS_TEXT } from "@/lib/kalkulation";
import { fahrzeugFristen, versicherungFrist, naechsterGeburtstag, tageBis, berlinTag, berlinZeit, kalenderwoche, EINSATZ_TEXT, type Frist } from "@/lib/team";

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
  const heuteKey = berlinTag(new Date());
  const [heuteEinsaetze, fahrzeuge, versicherungen, mitarbeiter] = await Promise.all([
    db.einsatz.findMany({
      where: { beginn: { lt: new Date(Date.now() + 36 * 3600_000) }, ende: { gt: new Date(Date.now() - 12 * 3600_000) } },
      orderBy: { beginn: "asc" },
      include: { mitarbeiter: { select: { vorname: true, farbe: true, benutzerId: true } }, standort: { select: { ort: true } } },
    }),
    db.fahrzeug.findMany({ where: { aktiv: true } }),
    b.rolle === "ADMIN" ? db.versicherung.findMany({ where: { aktiv: true } }) : Promise.resolve([]),
    db.mitarbeiter.findMany({ where: { aktiv: true }, select: { id: true, vorname: true, nachname: true, geburtstag: true, probezeitBis: true } }),
  ]);
  const [rueckrufe, postNeu, postDringend] = await Promise.all([
    db.anruf.count({ where: { status: "NEU", ...(b.rolle === "MONTEUR" ? { benutzerId: b.id } : {}) } }),
    b.rolle === "MONTEUR" ? 0 : db.posteingang.count({ where: { status: "NEU", OR: [{ kategorie: null }, { kategorie: { not: "WERBUNG" } }] } }),
    b.rolle === "MONTEUR" ? 0 : db.posteingang.count({ where: { status: "NEU", dringend: true } }),
  ]);
  const heute = heuteEinsaetze
    .filter((e) => berlinTag(e.beginn) <= heuteKey && berlinTag(e.ende) >= heuteKey)
    .filter((e) => b.rolle !== "MONTEUR" || e.mitarbeiter.some((m) => m.benutzerId === b.id));
  type FristZeile = { key: string; titel: string; href: string; f: Frist };
  const fristen: FristZeile[] = [];
  for (const fz of fahrzeuge) for (const f of fahrzeugFristen(fz)) if (f.status !== "ok") fristen.push({ key: fz.id + f.was, titel: fz.kennzeichen, href: `/fahrzeuge/${fz.id}`, f });
  for (const v of versicherungen) { const f = versicherungFrist(v); if (f && f.status !== "ok") fristen.push({ key: v.id, titel: v.bezeichnung, href: `/versicherungen/${v.id}`, f }); }
  for (const m of mitarbeiter) {
    if (m.geburtstag) { const g = naechsterGeburtstag(m.geburtstag); if (g.inTagen <= 14) fristen.push({ key: m.id + "g", titel: `🎂 ${m.vorname} ${m.nachname} (${g.alter})`, href: b.rolle === "ADMIN" ? `/personal/${m.id}` : "/plantafel", f: { was: "Geburtstag", am: g.am, tage: g.inTagen, status: "bald" } }); }
    if (b.rolle === "ADMIN" && m.probezeitBis) { const t = tageBis(m.probezeitBis); if (t >= 0 && t <= 30) fristen.push({ key: m.id + "p", titel: `${m.vorname} ${m.nachname}`, href: `/personal/${m.id}`, f: { was: "Probezeit endet", am: m.probezeitBis, tage: t, status: "bald" } }); }
  }
  fristen.sort((x, y) => x.f.tage - y.f.tage);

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

  // Büro-Cockpit: Umsatz, offene Posten, Auftrags-Pipeline, Prüftermine
  const buero = b.rolle !== "MONTEUR";
  const jetzt = new Date();
  const monate = Array.from({ length: 6 }, (_, i) => { const d = new Date(Date.UTC(jetzt.getUTCFullYear(), jetzt.getUTCMonth() - 5 + i, 1)); return { key: d.toISOString().slice(0, 7), label: d.toLocaleDateString("de-DE", { month: "short", timeZone: "UTC" }) }; });
  const [rechnungen6, offenePosten, projekteStatus] = buero ? await Promise.all([
    db.beleg.findMany({ where: { art: { not: "ANGEBOT" }, status: { in: ["OFFEN", "BEZAHLT"] }, datum: { gte: new Date(`${monate[0].key}-01T00:00:00Z`) } }, select: { datum: true, netto: true } }),
    db.beleg.findMany({ where: { art: { not: "ANGEBOT" }, status: "OFFEN" }, select: { brutto: true, faelligAm: true } }),
    db.projekt.groupBy({ by: ["status"], _count: true }),
  ]) : [[], [], []];
  const umsatz = monate.map((m) => ({ label: m.label, wert: Math.round(rechnungen6.filter((r) => r.datum.toISOString().slice(0, 7) === m.key).reduce((x, r) => x + r.netto, 0)) }));
  const offenSumme = offenePosten.reduce((x, r) => x + r.brutto, 0);
  const ueberfaelligSumme = offenePosten.filter((r) => r.faelligAm && r.faelligAm < jetzt).reduce((x, r) => x + r.brutto, 0);
  const pipeline = (["ANFRAGE", "ANGEBOT", "AUFTRAG", "IN_ARBEIT", "ERLEDIGT"] as const).map((st, i) => ({ label: PROJEKT_STATUS_TEXT[st], wert: projekteStatus.find((x) => x.status === st)?._count ?? 0, href: "/projekte", farbe: ["#84b9f3", "#519ced", "#257de0", "#1b64be", "#0f4a96"][i] }));
  const wochen = Array.from({ length: 8 }, (_, i) => { const von = new Date(jetzt.getTime() + i * 7 * 86400_000); return { von, bis: new Date(von.getTime() + 7 * 86400_000), label: `KW${kalenderwoche(von)}` }; });
  const termine = wochen.map((w) => {
    let n = 0;
    for (const a of anlagen) { const t = anlageTermine(a); for (const d of [t.naechsteDichtheit, t.naechsteWartung]) if (d && d >= w.von && d < w.bis) n++; }
    return { label: w.label, wert: n, text: `${n} Termin${n === 1 ? "" : "e"}` };
  });
  const eur0 = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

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

      {(rueckrufe > 0 || postNeu > 0) && (
        <div className="mb-6 flex flex-wrap gap-2">
          {postDringend > 0 && <Link href="/posteingang" className="rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">⚠ {postDringend} dringende Nachricht{postDringend > 1 ? "en" : ""}</Link>}
          {postNeu > 0 && <Link href="/posteingang" className="rounded-full bg-oz-50 px-4 py-2 text-sm font-medium text-oz-700 ring-1 ring-oz-100 hover:bg-oz-100">📥 {postNeu} neu im Posteingang</Link>}
          {rueckrufe > 0 && <Link href="/anrufe" className="rounded-full bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">📞 {rueckrufe} neue{rueckrufe > 1 ? "" : "r"} Anruf{rueckrufe > 1 ? "e" : ""}</Link>}
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kachel zahl={kundenAnzahl} text="Kunden" href="/kunden" />
        <Kachel zahl={standortAnzahl} text="Standorte" href="/kunden" />
        <Kachel zahl={anlagen.length} text="Anlagen" href="/anlagen" />
        <Kachel zahl={ueberfaellig} text="Überfällige Termine" href="/anlagen?filter=faellig" warnung={ueberfaellig > 0} />
      </div>

      {buero && (
        <div className="mb-6 grid gap-6 [&>*]:min-w-0 md:grid-cols-2">
          <section className="karte">
            <div className="mb-3 flex items-baseline justify-between"><h2 className="font-semibold">Umsatz netto</h2><span className="text-xs text-slate-500">6 Monate</span></div>
            <Saeulen daten={umsatz} format={eur0} titel="Umsatz netto je Monat" />
          </section>
          <section className="karte">
            <div className="mb-3 flex items-baseline justify-between"><h2 className="font-semibold">Offene Rechnungen</h2><Link href="/belege?tab=offen" className="text-xs text-oz-600 hover:underline">ansehen →</Link></div>
            <Ring mitte={eur0(offenSumme)} unter={`${offenePosten.length} Rechnung${offenePosten.length === 1 ? "" : "en"} brutto`} teile={[{ label: `Überfällig ${eur0(ueberfaelligSumme)}`, wert: ueberfaelligSumme, farbe: "#ec4647" }, { label: `Noch nicht fällig ${eur0(offenSumme - ueberfaelligSumme)}`, wert: Math.max(0, offenSumme - ueberfaelligSumme), farbe: "#257de0" }]} />
          </section>
          <section className="karte">
            <div className="mb-3 flex items-baseline justify-between"><h2 className="font-semibold">Aufträge</h2><Link href="/projekte" className="text-xs text-oz-600 hover:underline">Projekte →</Link></div>
            <Balken daten={pipeline} titel="Aufträge je Status" />
          </section>
          <section className="karte">
            <div className="mb-3 flex items-baseline justify-between"><h2 className="font-semibold">Prüftermine</h2><span className="text-xs text-slate-500">nächste 8 Wochen</span></div>
            <Saeulen daten={termine} titel="Fällige Prüfungen und Wartungen je Woche" farbe="#00b894" hoehe={118} />
          </section>
        </div>
      )}

      {(heute.length > 0 || fristen.length > 0) && (
        <div className="mb-6 grid gap-6 lg:grid-cols-3">
          <section className="karte lg:col-span-2">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Heute im Einsatz</h2><Link href="/plantafel" className="text-sm text-oz-600 hover:underline">Plantafel →</Link></div>
            {heute.length === 0 ? <Leer>Heute ist nichts eingeplant.</Leer> : (
              <ul className="divide-y divide-slate-100">
                {heute.map((e) => (
                  <li key={e.id}>
                    <Link href={`/plantafel/${e.id}`} className={`flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50 ${e.erledigt ? "opacity-50" : ""}`}>
                      <div className="min-w-0">
                        <div className="truncate font-medium">{e.erledigt && "✓ "}{e.titel}</div>
                        <div className="text-sm text-slate-500">{berlinZeit(e.beginn)}–{berlinZeit(e.ende)} · {EINSATZ_TEXT[e.art]}{e.standort?.ort ? ` · ${e.standort.ort}` : ""}</div>
                      </div>
                      <div className="flex shrink-0 gap-1">{e.mitarbeiter.map((m) => <span key={m.vorname} className="rounded-full px-2 text-xs text-white" style={{ background: m.farbe }}>{m.vorname}</span>)}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Fristen & Termine</h2>
            {fristen.length === 0 ? <Leer>Keine Fristen in nächster Zeit.</Leer> : (
              <ul className="space-y-2">
                {fristen.slice(0, 10).map((x) => (
                  <li key={x.key}><Link href={x.href} className="flex flex-wrap items-center justify-between gap-2 hover:underline"><span className="font-medium">{x.titel}</span><FristChip f={x.f} kurz /></Link></li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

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
