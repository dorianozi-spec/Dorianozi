import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { decryptFields, VERSCHLUESSELT } from "@/lib/crypto";
import { datum, kundenName } from "@/lib/format";
import { anlageTermine } from "@/lib/termine";
import { ansprechpartnerAnlegen, ansprechpartnerLoeschen, kundeLoeschen } from "@/lib/aktionen/kunden";
import { Formular, Absenden, LoeschenKnopf } from "@/components/formular";
import { Feld } from "@/components/feld";
import { Info, Kopf, Leer, StatusPunkt, Zurueck } from "@/components/ui";
import { BelegStatus } from "@/components/beleg-status";
import { BELEG_TEXT, PROJEKT_STATUS_TEXT } from "@/lib/kalkulation";
import { euro } from "@/lib/stamm";

export const dynamic = "force-dynamic";

export default async function KundeDetail({ params }: { params: Promise<{ id: string }> }) {
  const b = await requireBenutzer();
  const { id } = await params;
  const roh = await db.kunde.findUnique({
    where: { id },
    include: { ansprechpartner: true, standorte: { include: { anlagen: true }, orderBy: { bezeichnung: "asc" } } },
  });
  if (!roh) notFound();
  const k = decryptFields(roh, VERSCHLUESSELT.kunde);
  const ap = roh.ansprechpartner.map((a) => decryptFields(a, VERSCHLUESSELT.ansprechpartner));
  const bearbeiten = b.rolle !== "MONTEUR";
  const [projekte, belege] = bearbeiten
    ? await Promise.all([
        db.projekt.findMany({ where: { kundeId: id }, orderBy: { nummer: "desc" }, take: 10 }),
        db.beleg.findMany({ where: { kundeId: id }, orderBy: { erstelltAm: "desc" }, take: 15 }),
      ])
    : [[], []];

  return (
    <>
      <Zurueck href="/kunden" text="Kunden" />
      <Kopf titel={kundenName(k)} unter={`Kd-Nr. ${k.kundennummer} · ${k.typ === "GEWERBE" ? "Gewerbekunde" : "Privatkunde"} · seit ${datum(k.erstelltAm)}`}>
        {bearbeiten && <Link href={`/kunden/${id}/bearbeiten`} className="btn-zweit">Bearbeiten</Link>}
        {bearbeiten && <Link href={`/kunden/${id}/standorte/neu`} className="btn-primaer">+ Standort</Link>}
        {bearbeiten && <Link href={`/belege/neu?art=ANGEBOT&kunde=${id}`} className="btn-zweit">+ Angebot</Link>}
        {bearbeiten && <Link href={`/projekte/neu?kunde=${id}`} className="btn-zweit">+ Projekt</Link>}
      </Kopf>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Standorte & Anlagen</h2>
            {roh.standorte.length === 0 ? (
              <Leer>Noch kein Standort. {bearbeiten && <Link href={`/kunden/${id}/standorte/neu`} className="text-oz-600 hover:underline">Jetzt anlegen</Link>}</Leer>
            ) : (
              <ul className="space-y-3">
                {roh.standorte.map((s) => (
                  <li key={s.id} className="rounded-lg border border-slate-200 p-4">
                    <Link href={`/standorte/${s.id}`} className="font-medium text-oz-700 hover:underline">{s.bezeichnung}</Link>
                    <div className="text-sm text-slate-500">{[s.strasse, [s.plz, s.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "Keine Adresse"}</div>
                    {s.anlagen.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {s.anlagen.map((a) => (
                          <li key={a.id} className="flex items-center justify-between text-sm">
                            <Link href={`/anlagen/${a.id}`} className="hover:underline">❄ {a.bezeichnung}{a.kaeltemittel ? ` · ${a.kaeltemittel}` : ""}</Link>
                            <StatusPunkt status={anlageTermine(a).status} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Ansprechpartner</h2>
            {ap.length === 0 && <p className="mb-3 text-slate-500">Noch keine Ansprechpartner.</p>}
            <ul className="mb-4 divide-y divide-slate-100">
              {ap.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <div className="font-medium">{a.name}{a.funktion ? <span className="font-normal text-slate-500"> · {a.funktion}</span> : null}</div>
                    <div className="text-sm text-slate-600">
                      {a.telefon && <a href={`tel:${a.telefon}`} className="mr-3 hover:underline">{a.telefon}</a>}
                      {a.email && <a href={`mailto:${a.email}`} className="hover:underline">{a.email}</a>}
                    </div>
                  </div>
                  {bearbeiten && (
                    <LoeschenKnopf action={ansprechpartnerLoeschen.bind(null, a.id, id)} frage={`${a.name} wirklich entfernen?`}>Entfernen</LoeschenKnopf>
                  )}
                </li>
              ))}
            </ul>
            {bearbeiten && (
              <details>
                <summary className="cursor-pointer text-oz-600">+ Ansprechpartner hinzufügen</summary>
                <Formular action={ansprechpartnerAnlegen.bind(null, id)} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Feld name="name" label="Name" pflicht />
                  <Feld name="funktion" label="Funktion" hinweis="z. B. Haustechnik, Einkauf" />
                  <Feld name="telefon" label="Telefon" typ="tel" />
                  <Feld name="email" label="E-Mail" typ="email" />
                  <div><Absenden>Hinzufügen</Absenden></div>
                </Formular>
              </details>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="karte space-y-3">
            <h2 className="text-lg font-semibold">Kontakt</h2>
            <Info label="Adresse">{[k.strasse, [k.plz, k.ort].filter(Boolean).join(" ")].filter(Boolean).join("\n")}</Info>
            <Info label="Telefon">{k.telefon && <a href={`tel:${k.telefon}`} className="text-oz-700 hover:underline">{k.telefon}</a>}</Info>
            <Info label="Mobil">{k.mobil && <a href={`tel:${k.mobil}`} className="text-oz-700 hover:underline">{k.mobil}</a>}</Info>
            <Info label="E-Mail">{k.email && <a href={`mailto:${k.email}`} className="text-oz-700 hover:underline">{k.email}</a>}</Info>
            <Info label="Notizen">{k.notizen}</Info>
          </section>
          {b.rolle === "ADMIN" && (
            <section className="karte space-y-3">
              <h2 className="text-lg font-semibold">Datenschutz (DSGVO)</h2>
              <p className="text-sm text-slate-600">Auskunft: alle gespeicherten Daten dieses Kunden als Datei herunterladen.</p>
              <a href={`/api/kunden/${id}/auskunft`} className="btn-zweit w-full">Datenauskunft herunterladen</a>
              <p className="text-sm text-slate-600">Löschung: Kunde mit allen Standorten und Anlagen endgültig löschen.</p>
              <LoeschenKnopf action={kundeLoeschen.bind(null, id)} frage={`${kundenName(k)} mit allen Standorten und Anlagen endgültig löschen? Das kann nicht rückgängig gemacht werden.`}>
                Kunde endgültig löschen
              </LoeschenKnopf>
            </section>
          )}
        </aside>
      </div>
      {bearbeiten && (projekte.length > 0 || belege.length > 0) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Projekte</h2>
            {projekte.length === 0 ? <p className="text-sm text-slate-500">–</p> : <ul className="space-y-1">{projekte.map((p) => <li key={p.id}><Link href={`/projekte/${p.id}`} className="hover:underline">#{p.nummer} {p.titel} <span className="text-sm text-slate-500">· {PROJEKT_STATUS_TEXT[p.status]}</span></Link></li>)}</ul>}
          </section>
          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Angebote & Rechnungen</h2>
            {belege.length === 0 ? <p className="text-sm text-slate-500">–</p> : (
              <ul className="divide-y divide-slate-100">{belege.map((x) => (
                <li key={x.id}><Link href={`/belege/${x.id}`} className="flex justify-between gap-2 py-1.5 hover:bg-slate-50"><span>{BELEG_TEXT[x.art]} {x.nummer ?? "(Entwurf)"} <span className="text-sm text-slate-500">· {datum(x.datum)}</span></span><span className="tabular-nums">{euro(x.brutto)} <BelegStatus status={x.status} /></span></Link></li>
              ))}</ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
