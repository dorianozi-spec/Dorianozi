// Aufträge › Meine Aufträge: die eigenen Einsätze in der Reihenfolge, in der sie dran sind.
// Ein Fingertipp öffnet die Akte mit Adresse, Anlagen, internen Infos, Protokollen und Verlauf.
import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, DRAUSSEN } from "@/lib/auth";
import { kundenName, datum } from "@/lib/format";
import { berlinTag, berlinZeit, EINSATZ_TEXT } from "@/lib/team";
import { stempelStand } from "@/lib/stempel";
import { berlinTagesbeginn } from "@/lib/zeit";
import { Chip, Filter, Kopf, Leer } from "@/components/ui";
import { Zeichen } from "@/components/symbole";

export const dynamic = "force-dynamic";

const TAG = 86400_000;

export default async function MeineAuftraege({ searchParams }: { searchParams: Promise<{ ansicht?: string }> }) {
  const b = await requireBenutzer(DRAUSSEN);
  const p = await searchParams;
  const erledigtAnsicht = p.ansicht === "erledigt";
  const jetzt = new Date();
  const heuteKey = berlinTag(jetzt);
  const morgenKey = berlinTag(new Date(jetzt.getTime() + TAG));
  const ich = await db.mitarbeiter.findUnique({ where: { benutzerId: b.id }, select: { id: true } });

  const mein = { mitarbeiter: { some: { benutzerId: b.id } } };
  const fertig = { OR: [{ erledigt: true }, { abgeschlossenAm: { not: null } }] };
  const offen = { erledigt: false, abgeschlossenAm: null };
  const vor60 = new Date(jetzt.getTime() - 60 * TAG);
  const in28 = new Date(jetzt.getTime() + 28 * TAG);

  const auswahl = { id: true, titel: true, art: true, beginn: true, ende: true, erledigt: true, abgeschlossenAm: true, protokolle: true,
    standort: { select: { bezeichnung: true, strasse: true, plz: true, ort: true, kunde: { select: { typ: true, firma: true, vorname: true, nachname: true } } } },
    anlage: { select: { bezeichnung: true } }, projekt: { select: { nummer: true } } } as const;

  const [einsaetze, anzahlOffen, anzahlFertig, stand] = await Promise.all([
    erledigtAnsicht
      ? db.einsatz.findMany({ where: { ...mein, ...fertig, beginn: { gte: vor60 } }, orderBy: { beginn: "desc" }, take: 60, select: auswahl })
      : db.einsatz.findMany({ where: { ...mein, beginn: { lt: in28 }, OR: [{ ...offen, beginn: { gte: vor60 } }, { ende: { gte: berlinTagesbeginn(jetzt) } }] }, orderBy: { beginn: "asc" }, select: auswahl }),
    db.einsatz.count({ where: { ...mein, ...offen, beginn: { gte: vor60, lt: in28 } } }),
    db.einsatz.count({ where: { ...mein, ...fertig, beginn: { gte: vor60 } } }),
    stempelStand(b.id),
  ]);

  const eintraege = einsaetze.length ? await db.protokolleintrag.findMany({ where: { einsatzId: { in: einsaetze.map((e) => e.id) } }, select: { einsatzId: true, typ: true } }) : [];
  const mappe = (e: (typeof einsaetze)[number]) => {
    const da = new Set(eintraege.filter((x) => x.einsatzId === e.id).map((x) => x.typ));
    return { soll: e.protokolle.length, ist: e.protokolle.filter((t) => da.has(t)).length };
  };
  const laeuftId = stand?.laeuft?.einsatzId;

  // Gruppen: offen von früher · heute · morgen · weitere Tage
  const gruppen: { key: string; titel: string; ton?: "warnung"; liste: typeof einsaetze }[] = [];
  const dazu = (key: string, titel: string, e: (typeof einsaetze)[number], ton?: "warnung") => {
    let g = gruppen.find((x) => x.key === key);
    if (!g) { g = { key, titel, ton, liste: [] }; gruppen.push(g); }
    g.liste.push(e);
  };
  for (const e of einsaetze) {
    const tag = berlinTag(e.beginn);
    const endTag = berlinTag(e.ende);
    const erledigt = e.erledigt || !!e.abgeschlossenAm;
    if (erledigtAnsicht) { dazu(tag, wochentag(e.beginn), e); continue; }
    if (endTag < heuteKey) { if (!erledigt) dazu("frueher", "Noch offen von früher", e, "warnung"); continue; }
    const key = tag < heuteKey ? heuteKey : tag; // mehrtägig: läuft heute noch
    dazu(key, key === heuteKey ? `Heute, ${datum(jetzt)}` : key === morgenKey ? `Morgen, ${datum(new Date(jetzt.getTime() + TAG))}` : wochentag(e.beginn), e);
  }

  return (
    <>
      <Kopf titel="Meine Aufträge" unter={erledigtAnsicht ? "Erledigte Einsätze der letzten 60 Tage" : "In der Reihenfolge, in der sie dran sind. Antippen zum Öffnen."} />
      {!ich && <div className="hinweis-warnung mb-4">Ihr Login ist noch keinem Mitarbeiter zugeordnet. Dann erscheinen hier keine Einsätze. Der Chef verknüpft das unter Planung › Team.</div>}
      <div className="mb-5">
        <Filter basis="/auftraege/meine" p={p} schluessel="ansicht" label="Ansicht" optionen={[{ text: "Anstehend", anzahl: anzahlOffen }, { wert: "erledigt", text: "Erledigt", anzahl: anzahlFertig }]} />
      </div>

      {gruppen.length === 0 ? (
        <Leer>{erledigtAnsicht ? "Noch keine erledigten Einsätze." : "Keine Einsätze geplant. Neue Einsätze trägt das Büro in die Plantafel ein."}</Leer>
      ) : (
        <div className="space-y-6">
          {gruppen.map((g) => (
            <section key={g.key} aria-labelledby={`g-${g.key}`}>
              <h2 id={`g-${g.key}`} className={`mb-2 text-[15px] font-bold ${g.ton === "warnung" ? "text-amber-800" : g.key === heuteKey ? "text-oz-700" : "text-slate-700"}`}>{g.titel}</h2>
              <ol className="space-y-2">
                {g.liste.map((e, i) => {
                  const erledigt = e.erledigt || !!e.abgeschlossenAm;
                  const m = mappe(e);
                  const s = e.standort;
                  const adresse = s ? [s.strasse, [s.plz, s.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
                  const laeuft = laeuftId === e.id;
                  return (
                    <li key={e.id}>
                      <Link href={`/plantafel/${e.id}?von=meine`} className={`flex gap-3 rounded-[var(--radius-gross)] border bg-flaeche p-4 hover:border-oz-600 ${laeuft ? "border-gruen ring-2 ring-gruen/40" : "border-slate-200"} ${erledigt && !erledigtAnsicht ? "bg-slate-50" : ""}`}>
                        <span aria-hidden className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[15px] font-bold ${erledigt ? "bg-gruen text-white" : "border-2 border-oz-600 text-oz-700"}`}>
                          {erledigt ? <Zeichen name="haken" className="h-4 w-4" /> : g.key === "frueher" || erledigtAnsicht ? "!" : i + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] text-slate-600">
                            <span className="font-semibold tabular-nums text-slate-900">{g.key === "frueher" || erledigtAnsicht ? `${datum(e.beginn)} · ` : ""}{berlinZeit(e.beginn)}–{berlinZeit(e.ende)}</span>
                            <span>{EINSATZ_TEXT[e.art]}</span>
                            {laeuft && <Chip ton="ok">Zeit läuft</Chip>}
                            {e.art === "NOTDIENST" && !erledigt && <Chip ton="gefahr">Notdienst</Chip>}
                            {erledigt && <Chip ton="ok">{e.abgeschlossenAm ? "Abgeschlossen" : "Erledigt"}</Chip>}
                          </span>
                          <span className="mt-0.5 block break-words text-[17px] font-semibold text-slate-900">{e.titel}</span>
                          {s && <span className="block text-[15px] text-slate-700">{kundenName(s.kunde)}</span>}
                          {adresse && <span className="mt-0.5 flex items-start gap-1 text-[15px] text-slate-600"><Zeichen name="ort" className="mt-0.5 h-4 w-4 shrink-0" />{adresse}</span>}
                          <span className="mt-1 flex flex-wrap gap-x-3 text-sm text-slate-600">
                            {m.soll > 0 && <span className={m.ist < m.soll && !erledigt ? "font-semibold text-amber-800" : ""}>Protokolle {m.ist}/{m.soll}</span>}
                            {e.anlage && <span>Anlage: {e.anlage.bezeichnung}</span>}
                            {e.projekt && <span>Auftrag #{e.projekt.nummer}</span>}
                          </span>
                        </span>
                        <Zeichen name="weiter" className="mt-1 h-5 w-5 shrink-0 self-center text-slate-500" />
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function wochentag(d: Date) {
  return d.toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" });
}
