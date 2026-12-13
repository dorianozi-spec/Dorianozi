import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { imBereich, monteurBereich, sonst404 } from "@/lib/objektrechte";
import { decrypt, decryptFields, VERSCHLUESSELT } from "@/lib/crypto";
import { datum, kundenName, ART_TEXT } from "@/lib/format";
import { anlageTermine } from "@/lib/termine";
import { ansprechpartnerAnlegen, ansprechpartnerLoeschen, kundeLoeschen } from "@/lib/aktionen/kunden";
import { Formular, Absenden, LoeschenKnopf } from "@/components/formular";
import { Feld } from "@/components/feld";
import { Abschnitt, Chip, Info, Kopf, Leer, SeitenReiter, StatusPunkt, Zurueck } from "@/components/ui";
import { Zeichen } from "@/components/symbole";
import { BelegStatus } from "@/components/beleg-status";
import { BELEG_TEXT, PROJEKT_STATUS_TEXT } from "@/lib/kalkulation";
import { STATUS_TEXT, STATUS_TON } from "@/lib/anfragen";
import { DEFINITIONEN, nummerText, type ProtokollTyp } from "@/lib/protokolle";
import { euro } from "@/lib/stamm";

export const dynamic = "force-dynamic";

const wann = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const adresseText = (x: { strasse?: string | null; plz?: string | null; ort?: string | null }) => [x.strasse, [x.plz, x.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");

type TabId = "stammdaten" | "ansprechpartner" | "einsatzadressen" | "anlagen" | "anfragen" | "auftraege" | "angebote" | "dokumente" | "kommunikation" | "historie";

/** Digitale Kundenakte: immer nur ein Bereich sichtbar, jeder Reiter mit eigener Adresse (?tab=…). */
export default async function Kundenakte({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const b = await requireBenutzer();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const roh = await db.kunde.findUnique({
    where: { id },
    include: { ansprechpartner: { orderBy: { name: "asc" } }, standorte: { include: { anlagen: { orderBy: { bezeichnung: "asc" } } }, orderBy: { bezeichnung: "asc" } } },
  });
  if (!roh) notFound();
  // Monteure: nur Kunden ihrer Einsätze, und davon nur die Standorte ihrer Einsätze
  const bereich = await monteurBereich(b);
  sonst404(imBereich(bereich, "kunde", id));
  if (bereich) roh.standorte = roh.standorte.filter((s) => bereich.standortIds.includes(s.id));
  const k = decryptFields(roh, VERSCHLUESSELT.kunde);
  const buero = b.rolle !== "MONTEUR";
  const standortIds = roh.standorte.map((s) => s.id);
  const anlagen = roh.standorte.flatMap((s) => s.anlagen.map((a) => ({ ...a, standort: s })));

  const [nAnfragen, nAuftraege, nBelege, nProtokolle] = await Promise.all([
    buero ? db.posteingang.count({ where: { kundeId: id } }) : 0,
    buero ? db.projekt.count({ where: { kundeId: id } }) : 0,
    buero ? db.beleg.count({ where: { kundeId: id } }) : 0,
    db.protokolleintrag.count({ where: { standortId: { in: standortIds } } }),
  ]);

  const reiter: { id: TabId; text: string; anzahl?: number }[] = [
    { id: "stammdaten", text: "Stammdaten" },
    { id: "ansprechpartner", text: "Ansprechpartner", anzahl: roh.ansprechpartner.length },
    { id: "einsatzadressen", text: "Einsatzadressen", anzahl: roh.standorte.length },
    { id: "anlagen", text: "Anlagen", anzahl: anlagen.length },
    ...(buero ? [
      { id: "anfragen" as const, text: "Anfragen", anzahl: nAnfragen },
      { id: "auftraege" as const, text: "Aufträge", anzahl: nAuftraege },
      { id: "angebote" as const, text: "Angebote", anzahl: nBelege },
    ] : []),
    { id: "dokumente", text: "Dokumente", anzahl: nProtokolle },
    ...(buero ? [{ id: "kommunikation" as const, text: "Kommunikation" }, { id: "historie" as const, text: "Historie" }] : []),
  ];
  const tab: TabId = reiter.some((r) => r.id === sp.tab) ? (sp.tab as TabId) : "stammdaten";
  const aktuellerReiter = reiter.find((r) => r.id === tab)!;

  return (
    <>
      <Zurueck href="/kunden" text="Kunden" aktuell={kundenName(k)} />
      <Kopf titel={kundenName(k)} unter={<>Kd-Nr. {k.kundennummer} · {k.typ === "GEWERBE" ? "Gewerbekunde" : "Privatkunde"}{k.ort ? ` · ${k.ort}` : ""} · seit {datum(k.erstelltAm)}</>}>
        {buero && <Link href={`/kunden/${id}/bearbeiten`} className="btn-zweit"><Zeichen name="stift" className="h-4 w-4" />Bearbeiten</Link>}
        {buero && <Link href={`/auftraege/neu?kunde=${id}`} className="btn-primaer"><Zeichen name="plus" className="h-4 w-4" />Neuer Auftrag</Link>}
      </Kopf>
      <div className="mb-6 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
        {(k.telefon || k.mobil) && <a href={`tel:${k.mobil ?? k.telefon}`} className="inline-flex min-h-8 items-center gap-1.5 font-semibold text-oz-700 hover:underline"><Zeichen name="telefon" className="h-4 w-4" />{k.mobil ?? k.telefon}</a>}
        {k.email && <a href={`mailto:${k.email}`} className="inline-flex min-h-8 items-center gap-1.5 break-all font-semibold text-oz-700 hover:underline"><Zeichen name="mail" className="h-4 w-4" />{k.email}</a>}
        {adresseText(k) && <span className="inline-flex min-h-8 items-center gap-1.5 text-slate-600"><Zeichen name="ort" className="h-4 w-4" />{adresseText(k)}</span>}
      </div>

      <SeitenReiter basis={`/kunden/${id}`} p={{}} reiter={reiter} aktiv={tab} label="Kundenakte" />
      <h2 className="sr-only">{aktuellerReiter.text}</h2>

      {tab === "stammdaten" && (
        <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
          <Abschnitt titel="Kunde" className="lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <Info label="Kundenart">{k.typ === "GEWERBE" ? "Gewerbekunde" : "Privatkunde"}</Info>
              <Info label="Kundennummer">{String(k.kundennummer)}</Info>
              {k.firma && <Info label="Firma">{k.firma}</Info>}
              {(k.vorname || k.nachname || k.typ === "PRIVAT") && <Info label={k.typ === "GEWERBE" ? "Inhaber / Kontakt" : "Name"}>{[k.anrede, k.vorname, k.nachname].filter(Boolean).join(" ")}</Info>}
              <Info label="Rechnungsadresse">{[k.strasse, [k.plz, k.ort].filter(Boolean).join(" ")].filter(Boolean).join("\n")}</Info>
              <div className="text-sm text-slate-500 sm:pt-5">Einsatzorte stehen getrennt unter <Link href={`/kunden/${id}?tab=einsatzadressen`} className="font-semibold text-oz-700 hover:underline">Einsatzadressen</Link>.</div>
              <Info label="Telefon">{k.telefon && <a href={`tel:${k.telefon}`} className="text-oz-700 hover:underline">{k.telefon}</a>}</Info>
              <Info label="Mobil">{k.mobil && <a href={`tel:${k.mobil}`} className="text-oz-700 hover:underline">{k.mobil}</a>}</Info>
              <Info label="E-Mail">{k.email && <a href={`mailto:${k.email}`} className="break-all text-oz-700 hover:underline">{k.email}</a>}</Info>
              {roh.lexwareId && <Info label="Lexware Office">verknüpft</Info>}
            </div>
            {k.notizen && <div className="mt-5 border-t border-slate-100 pt-4"><Info label="Notizen">{k.notizen}</Info></div>}
          </Abschnitt>
          {b.rolle === "ADMIN" && (
            <Abschnitt titel="Datenschutz (DSGVO)">
              <p className="mb-3 text-sm text-slate-600">Auskunft, Löschung, Einwilligungen und Widerspruch: alles auf der Datenschutz-Seite des Kunden. Die vollständige Auskunft gibt es dort nach Prüfung der Identität.</p>
              <Link href={`/datenschutz/person?kunde=${id}`} className="btn-zweit mb-5 w-full">Datenschutz-Seite öffnen</Link>
              <p className="mb-3 text-sm text-slate-600">Löschen geht nur, wenn keine Aufbewahrungspflicht besteht (z. B. Rechnungen 8 Jahre, F-Gas-Protokolle 5 Jahre). Sonst erklärt das CRM, was bleiben muss.</p>
              <LoeschenKnopf action={kundeLoeschen.bind(null, id)} frage={`${kundenName(k)} mit allen Einsatzadressen und Anlagen endgültig löschen? Das kann nicht rückgängig gemacht werden.`}>Kunde endgültig löschen</LoeschenKnopf>
            </Abschnitt>
          )}
        </div>
      )}

      {tab === "ansprechpartner" && <Ansprechpartner kundeId={id} liste={roh.ansprechpartner.map((a) => decryptFields(a, VERSCHLUESSELT.ansprechpartner))} bearbeiten={buero} />}

      {tab === "einsatzadressen" && (
        <Abschnitt titel="Einsatzadressen" aktion={buero && <Link href={`/kunden/${id}/standorte/neu`} className="btn-zweit btn-klein"><Zeichen name="plus" className="h-4 w-4" />Einsatzadresse</Link>} flach>
          {roh.standorte.length === 0 ? <Leer>Noch keine Einsatzadresse. Die Rechnungsadresse steht unter Stammdaten.</Leer> : (
            <div className="flaeche-plan overflow-x-auto">
              <table className="tabelle">
                <thead><tr><th>Bezeichnung</th><th>Adresse</th><th className="hidden md:table-cell">Kontakt vor Ort</th><th className="text-right">Anlagen</th></tr></thead>
                <tbody>
                  {roh.standorte.map((s) => (
                    <tr key={s.id}>
                      <td><Link href={`/standorte/${s.id}`} className="font-semibold text-oz-700 hover:underline">{s.bezeichnung}</Link></td>
                      <td>{adresseText(s) || "–"}</td>
                      <td className="hidden md:table-cell">{s.kontaktVorOrt ?? "–"}</td>
                      <td className="text-right tabular-nums">{s.anlagen.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Abschnitt>
      )}

      {tab === "anlagen" && (
        <Abschnitt titel="Anlagen" flach>
          {anlagen.length === 0 ? <Leer>Noch keine Anlage. Anlagen werden an einer Einsatzadresse angelegt.</Leer> : (
            <div className="flaeche-plan overflow-x-auto">
              <table className="tabelle">
                <thead><tr><th>Anlage</th><th className="hidden sm:table-cell">Einsatzadresse</th><th className="hidden md:table-cell">Kältemittel</th><th>Status</th></tr></thead>
                <tbody>
                  {anlagen.map((a) => {
                    const t = anlageTermine(a);
                    const naechste = [t.naechsteDichtheit, t.naechsteWartung].filter((d): d is Date => !!d).sort((x, y) => x.getTime() - y.getTime())[0];
                    return (
                      <tr key={a.id}>
                        <td><Link href={`/anlagen/${a.id}`} className="font-semibold text-oz-700 hover:underline">{a.bezeichnung}</Link><div className="text-sm text-slate-500">{ART_TEXT[a.art]}</div></td>
                        <td className="hidden sm:table-cell">{a.standort.bezeichnung}</td>
                        <td className="hidden md:table-cell">{a.kaeltemittel ?? "–"}{a.fuellmengeKg != null ? ` · ${a.fuellmengeKg.toLocaleString("de-DE")} kg` : ""}</td>
                        <td><StatusPunkt status={t.status} />{naechste && <div className="mt-0.5 text-sm text-slate-500">fällig {datum(naechste)}</div>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Abschnitt>
      )}

      {tab === "anfragen" && buero && <Anfragen kundeId={id} />}
      {tab === "auftraege" && buero && <Auftraege kundeId={id} />}
      {tab === "angebote" && buero && <Angebote kundeId={id} />}
      {tab === "dokumente" && <Dokumente kundeId={id} standortIds={standortIds} buero={buero} />}
      {tab === "kommunikation" && buero && <Kommunikation kundeId={id} />}
      {tab === "historie" && buero && <Historie kundeId={id} standortIds={standortIds} anlageIds={anlagen.map((a) => a.id)} />}
    </>
  );
}

function Ansprechpartner({ kundeId, liste, bearbeiten }: { kundeId: string; liste: { id: string; name: string; funktion: string | null; telefon: string | null; email: string | null }[]; bearbeiten: boolean }) {
  return (
    <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
      <Abschnitt titel="Ansprechpartner" className="lg:col-span-2">
        {liste.length === 0 ? <p className="text-slate-500">Noch keine Ansprechpartner.</p> : (
          <ul className="divide-y divide-slate-100">
            {liste.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="font-semibold">{a.name}{a.funktion ? <span className="font-normal text-slate-500"> · {a.funktion}</span> : null}</div>
                  <div className="flex flex-wrap gap-x-4 text-[15px]">
                    {a.telefon && <a href={`tel:${a.telefon}`} className="text-oz-700 hover:underline">{a.telefon}</a>}
                    {a.email && <a href={`mailto:${a.email}`} className="break-all text-oz-700 hover:underline">{a.email}</a>}
                  </div>
                </div>
                {bearbeiten && <LoeschenKnopf action={ansprechpartnerLoeschen.bind(null, a.id, kundeId)} frage={`${a.name} wirklich entfernen?`}>Entfernen</LoeschenKnopf>}
              </li>
            ))}
          </ul>
        )}
      </Abschnitt>
      {bearbeiten && (
        <Abschnitt titel="Hinzufügen">
          <Formular action={ansprechpartnerAnlegen.bind(null, kundeId)} className="space-y-3">
            <Feld name="name" label="Name" pflicht />
            <Feld name="funktion" label="Funktion" hinweis="z. B. Haustechnik, Einkauf" />
            <Feld name="telefon" label="Telefon" typ="tel" />
            <Feld name="email" label="E-Mail" typ="email" />
            <Absenden>Hinzufügen</Absenden>
          </Formular>
        </Abschnitt>
      )}
    </div>
  );
}

async function Anfragen({ kundeId }: { kundeId: string }) {
  const liste = await db.posteingang.findMany({ where: { kundeId }, orderBy: { empfangenAm: "desc" }, take: 100 });
  if (liste.length === 0) return <Leer>Keine Anfragen von diesem Kunden.</Leer>;
  return (
    <div className="flaeche-plan overflow-x-auto">
      <table className="tabelle">
        <thead><tr><th>Eingang</th><th>Betreff</th><th>Status</th></tr></thead>
        <tbody>{liste.map((p) => (
          <tr key={p.id}>
            <td className="whitespace-nowrap tabular-nums text-slate-600">{datum(p.empfangenAm)}</td>
            <td><Link href={`/anfragen/${p.id}`} className="font-semibold text-oz-700 hover:underline">{p.betreff || "Anfrage"}</Link></td>
            <td><Chip ton={STATUS_TON[p.bearbeitung]}>{STATUS_TEXT[p.bearbeitung]}</Chip></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

async function Auftraege({ kundeId }: { kundeId: string }) {
  const liste = await db.projekt.findMany({ where: { kundeId }, orderBy: { nummer: "desc" }, include: { standort: { select: { bezeichnung: true } } } });
  return (
    <Abschnitt titel="Aufträge" aktion={<Link href={`/auftraege/neu?kunde=${kundeId}`} className="btn-zweit btn-klein"><Zeichen name="plus" className="h-4 w-4" />Auftrag</Link>} flach>
      {liste.length === 0 ? <Leer>Noch keine Aufträge.</Leer> : (
        <div className="flaeche-plan overflow-x-auto">
          <table className="tabelle">
            <thead><tr><th>Nr.</th><th>Auftrag</th><th className="hidden sm:table-cell">Einsatzadresse</th><th>Status</th></tr></thead>
            <tbody>{liste.map((p) => (
              <tr key={p.id}>
                <td className="tabular-nums text-slate-600">#{p.nummer}</td>
                <td><Link href={`/auftraege/${p.id}`} className="font-semibold text-oz-700 hover:underline">{p.titel}</Link></td>
                <td className="hidden sm:table-cell">{p.standort?.bezeichnung ?? "–"}</td>
                <td><Chip ton={p.status === "VERLOREN" ? "neutral" : p.status === "ABGERECHNET" || p.status === "ERLEDIGT" ? "ok" : "info"}>{PROJEKT_STATUS_TEXT[p.status]}</Chip></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Abschnitt>
  );
}

async function Angebote({ kundeId }: { kundeId: string }) {
  const liste = await db.beleg.findMany({ where: { kundeId }, orderBy: { erstelltAm: "desc" } });
  return (
    <Abschnitt titel="Angebote & Rechnungen" aktion={<Link href={`/belege/neu?art=ANGEBOT&kunde=${kundeId}`} className="btn-zweit btn-klein"><Zeichen name="plus" className="h-4 w-4" />Angebot</Link>} flach>
      {liste.length === 0 ? <Leer>Noch keine Angebote oder Rechnungen.</Leer> : (
        <div className="flaeche-plan overflow-x-auto">
          <table className="tabelle">
            <thead><tr><th>Beleg</th><th className="hidden sm:table-cell">Datum</th><th className="text-right">Brutto</th><th>Status</th></tr></thead>
            <tbody>{liste.map((x) => (
              <tr key={x.id}>
                <td><Link href={`/belege/${x.id}`} className="font-semibold text-oz-700 hover:underline">{BELEG_TEXT[x.art]} {x.nummer ?? "(Entwurf)"}</Link><div className="truncate text-sm text-slate-500">{x.betreff}</div></td>
                <td className="hidden whitespace-nowrap tabular-nums sm:table-cell">{datum(x.datum)}</td>
                <td className="text-right tabular-nums">{euro(x.brutto)}</td>
                <td><BelegStatus status={x.status} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Abschnitt>
  );
}

async function Dokumente({ kundeId, standortIds, buero }: { kundeId: string; standortIds: string[]; buero: boolean }) {
  const [protokolle, dateien, belege] = await Promise.all([
    db.protokolleintrag.findMany({ where: { standortId: { in: standortIds } }, orderBy: { datum: "desc" }, take: 100, include: { anlage: { select: { bezeichnung: true } }, standort: { select: { bezeichnung: true } } } }),
    buero ? db.projektEintrag.findMany({ where: { projekt: { kundeId }, art: { in: ["DATEI", "EMAIL"] } }, orderBy: { erstelltAm: "desc" }, take: 100, include: { projekt: { select: { nummer: true, titel: true } } } }) : [],
    buero ? db.beleg.findMany({ where: { kundeId, nummer: { not: null } }, orderBy: { datum: "desc" }, take: 100 }) : [],
  ]);
  type Zeile = { key: string; datum: Date; art: string; titel: string; href: string; unter?: string };
  const zeilen: Zeile[] = [
    ...protokolle.map((p) => ({ key: p.id, datum: p.datum, art: "Protokoll", titel: `${DEFINITIONEN[p.typ as ProtokollTyp].kurz} ${nummerText(p.nummer, p.datum)}`, href: `/protokolle/${p.id}`, unter: [p.anlage?.bezeichnung, p.standort.bezeichnung].filter(Boolean).join(" · ") })),
    ...belege.map((x) => ({ key: x.id, datum: x.datum, art: BELEG_TEXT[x.art], titel: `${BELEG_TEXT[x.art]} ${x.nummer}`, href: `/api/belege/${x.id}/pdf`, unter: x.betreff })),
    ...dateien.map((d) => ({ key: d.id, datum: d.erstelltAm, art: d.art === "EMAIL" ? "E-Mail" : "Datei", titel: d.art === "EMAIL" ? d.betreff || "(ohne Betreff)" : d.name ?? "Datei", href: `/api/dateien/projekt/${d.id}`, unter: `Auftrag #${d.projekt.nummer} ${d.projekt.titel}` })),
  ].sort((a, b) => b.datum.getTime() - a.datum.getTime());
  if (zeilen.length === 0) return <Leer>Noch keine Dokumente. Protokolle, PDF-Belege und Dateien aus Aufträgen erscheinen hier.</Leer>;
  return (
    <div className="flaeche-plan overflow-x-auto">
      <table className="tabelle">
        <thead><tr><th>Datum</th><th>Dokument</th><th className="hidden sm:table-cell">Art</th></tr></thead>
        <tbody>{zeilen.map((z) => (
          <tr key={z.key}>
            <td className="whitespace-nowrap tabular-nums text-slate-600">{datum(z.datum)}</td>
            <td className="min-w-0"><a href={z.href} className="font-semibold text-oz-700 hover:underline" {...(z.href.startsWith("/api") ? { target: "_blank" } : {})}>{z.titel}</a>{z.unter && <div className="truncate text-sm text-slate-500">{z.unter}</div>}</td>
            <td className="hidden sm:table-cell"><Chip>{z.art}</Chip></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

async function Kommunikation({ kundeId }: { kundeId: string }) {
  const [post, anrufe, mails] = await Promise.all([
    db.posteingang.findMany({ where: { kundeId }, orderBy: { empfangenAm: "desc" }, take: 100 }),
    db.anruf.findMany({ where: { kundeId }, orderBy: { zeit: "desc" }, take: 100 }),
    db.projektEintrag.findMany({ where: { projekt: { kundeId }, art: "EMAIL" }, orderBy: { erstelltAm: "desc" }, take: 100 }),
  ]);
  type Z = { key: string; zeit: Date; zeichen: "web" | "mail" | "chat" | "telefon" | "stift"; titel: string; text?: string | null; href?: string };
  const z: Z[] = [
    ...post.map((p) => ({ key: p.id, zeit: p.empfangenAm, zeichen: (p.quelle === "WEBSEITE" ? "web" : p.quelle === "EMAIL" ? "mail" : p.quelle === "WHATSAPP" ? "chat" : p.quelle === "TELEFON" ? "telefon" : "stift") as Z["zeichen"], titel: p.betreff ?? "Nachricht", text: decrypt(p.zusammenfassung) ?? decrypt(p.text)?.slice(0, 200), href: `/anfragen/${p.id}` })),
    ...anrufe.map((a) => ({ key: a.id, zeit: a.zeit, zeichen: "telefon" as const, titel: `${a.richtung === "AUS" ? "Anruf an" : "Anruf von"} ${a.name ?? a.nummer ?? "unbekannt"}`, text: decrypt(a.anliegen) ?? decrypt(a.notiz), href: "/anrufe" })),
    ...mails.map((m) => ({ key: m.id, zeit: m.mailDatum ?? m.erstelltAm, zeichen: "mail" as const, titel: m.betreff || "E-Mail", text: m.von ? `von ${m.von}` : null, href: `/api/dateien/projekt/${m.id}` })),
  ].sort((a, b) => b.zeit.getTime() - a.zeit.getTime());
  if (z.length === 0) return <Leer>Noch keine Kommunikation mit diesem Kunden erfasst.</Leer>;
  return (
    <ol className="flaeche-plan divide-y divide-slate-100">
      {z.map((x) => (
        <li key={x.key} className="flex items-start gap-3 px-4 py-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600"><Zeichen name={x.zeichen} className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1">
            {x.href ? <a href={x.href} className="font-semibold text-oz-700 hover:underline">{x.titel}</a> : <span className="font-semibold">{x.titel}</span>}
            {x.text && <p className="line-clamp-2 text-sm text-slate-600">{x.text}</p>}
          </div>
          <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-slate-500">{wann(x.zeit)}</span>
        </li>
      ))}
    </ol>
  );
}

async function Historie({ kundeId, standortIds, anlageIds }: { kundeId: string; standortIds: string[]; anlageIds: string[] }) {
  const [projekte, belege, anfragen] = await Promise.all([
    db.projekt.findMany({ where: { kundeId }, select: { id: true } }),
    db.beleg.findMany({ where: { kundeId }, select: { id: true } }),
    db.posteingang.findMany({ where: { kundeId }, select: { id: true } }),
  ]);
  const objektIds = [kundeId, ...standortIds, ...anlageIds, ...projekte.map((p) => p.id), ...belege.map((x) => x.id), ...anfragen.map((x) => x.id)];
  const [log, einsaetze] = await Promise.all([
    db.protokoll.findMany({ where: { objektId: { in: objektIds } }, orderBy: { zeitpunkt: "desc" }, take: 150, include: { benutzer: { select: { name: true } } } }),
    db.einsatz.findMany({ where: { standortId: { in: standortIds } }, orderBy: { beginn: "desc" }, take: 50, select: { id: true, titel: true, beginn: true, erledigt: true } }),
  ]);
  const OBJEKT: Record<string, string> = { Kunde: "Kunde", Standort: "Einsatzadresse", Anlage: "Anlage", Projekt: "Auftrag", Beleg: "Beleg", Anfrage: "Anfrage", Einsatz: "Einsatz", Ansprechpartner: "Ansprechpartner" };
  const z = [
    ...log.map((l) => ({ key: l.id, zeit: l.zeitpunkt, wer: l.benutzer?.name ?? "System", text: `${OBJEKT[l.objekt] ?? l.objekt} ${l.aktion}${l.details ? ` (${l.details})` : ""}` })),
    ...einsaetze.map((e) => ({ key: e.id, zeit: e.beginn, wer: "Plantafel", text: `Einsatz „${e.titel}“${e.erledigt ? " erledigt" : " geplant"}` })),
  ].sort((a, b) => b.zeit.getTime() - a.zeit.getTime());
  if (z.length === 0) return <Leer>Noch keine Einträge.</Leer>;
  return (
    <ol className="flaeche-plan divide-y divide-slate-100">
      {z.map((x) => (
        <li key={x.key} className="flex flex-wrap gap-x-3 px-4 py-2.5 text-[15px]">
          <span className="w-36 shrink-0 tabular-nums text-slate-500">{wann(x.zeit)}</span>
          <span className="font-semibold">{x.wer}</span>
          <span className="min-w-0">{x.text}</span>
        </li>
      ))}
    </ol>
  );
}
