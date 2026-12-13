// Sicherheit › Datenschutz: Übersicht über alles, was gerade zu tun ist. Nur für den Chef.
import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { Abschnitt, Chip, Kennzahl, Kopf, Leer } from "@/components/ui";
import { restStunden, restTage } from "@/lib/datenschutz/fristen";
import { ART_TEXT, tagText, zeitText } from "@/lib/datenschutz/texte";
import { aufbewahrungLauf, aufbewahrungLesen, letzterLauf } from "@/lib/datenschutz/aufbewahrung";
import { DIENSTE, diensteLesen } from "@/lib/datenschutz/dienste";
import { abgelaufeneSperren } from "@/lib/datenschutz/kunde-loeschen";

export const dynamic = "force-dynamic";

export default async function DatenschutzUebersicht() {
  await requireBenutzer(NUR_ADMIN);
  const jetzt = new Date();
  const [anfragen, vorfaelle, einstellung, lauf, vorschau, freigaben, sperren, abgelaufen] = await Promise.all([
    db.datenschutzAnfrage.findMany({ where: { status: { in: ["OFFEN", "IN_BEARBEITUNG"] } }, orderBy: { fristBis: "asc" } }),
    db.vorfall.findMany({ where: { status: "OFFEN" }, orderBy: { bekanntAm: "asc" } }),
    aufbewahrungLesen(),
    letzterLauf(),
    aufbewahrungLauf({ ausfuehren: false, jetzt }),
    diensteLesen(),
    db.sperre.count({ where: { aufgehobenAm: null, OR: [{ bis: null }, { bis: { gt: jetzt } }] } }),
    abgelaufeneSperren(jetzt),
  ]);
  const ungeprueft = DIENSTE.filter((d) => d.eingerichtet() && !freigaben[d.id].freigegeben);
  const faellig = Object.values(vorschau.regeln).reduce((s, r) => s + (r?.anzahl ?? 0), 0);
  const ende = (a: (typeof anfragen)[number]) => a.verlaengertBis ?? a.fristBis;
  const kritisch = anfragen.filter((a) => restTage(ende(a), jetzt) <= 7).length;

  return (
    <>
      <Kopf titel="Datenschutz" unter="Anfragen von Betroffenen, Löschfristen, Datenpannen und externe Dienste an einem Ort. Das CRM unterstützt die gesetzlichen Pflichten, ersetzt aber keine Prüfung durch Fachleute.">
        <Link href="/datenschutz/person" className="btn-zweit">Person suchen</Link>
      </Kopf>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kennzahl zahl={anfragen.length} text="Offene Anfragen" href="/datenschutz/anfragen" zeichen="anfragen" ton={kritisch ? "gefahr" : "neutral"} unter={kritisch ? `${kritisch} mit Frist in 7 Tagen` : "Antwort innerhalb 1 Monat"} />
        <Kennzahl zahl={vorfaelle.length} text="Offene Datenpannen" href="/datenschutz/vorfaelle" zeichen="warnung" ton={vorfaelle.length ? "gefahr" : "neutral"} unter="Meldung binnen 72 Stunden" />
        <Kennzahl zahl={faellig} text="Fällig zum Löschen" href="/datenschutz/loeschfristen" zeichen="uhr" ton={faellig && einstellung.modus === "vorschau" ? "warnung" : "neutral"} unter={einstellung.modus === "automatisch" ? "wird nachts gelöscht" : "nur Vorschau eingestellt"} />
        <Kennzahl zahl={ungeprueft.length} text="Dienste ohne Freigabe" href="/datenschutz/dienste" zeichen="web" ton={ungeprueft.length ? "warnung" : "neutral"} unter="eingerichtet, aber gesperrt" />
      </div>

      {vorfaelle.length > 0 && (
        <Abschnitt titel="Datenpannen: 72-Stunden-Frist">
          <ul className="space-y-2">
            {vorfaelle.map((v) => {
              const h = restStunden(v.bekanntAm, jetzt);
              return (
                <li key={v.id} className="flex flex-wrap items-center gap-2">
                  <Link href={`/datenschutz/vorfaelle/${v.id}`} className="font-semibold text-oz-700 hover:underline">Nr. {v.nummer}: {v.titel}</Link>
                  {v.meldungBehoerde !== "OFFEN" ? <Chip ton="ok">Meldung entschieden</Chip> : h >= 0 ? <Chip ton={h < 24 ? "gefahr" : "warnung"}>noch {h} Stunden</Chip> : <Chip ton="gefahr">Frist überschritten</Chip>}
                </li>
              );
            })}
          </ul>
        </Abschnitt>
      )}

      <Abschnitt titel="Anfragen nach Frist" aktion={<Link href="/datenschutz/anfragen/neu" className="btn-zweit btn-klein">Neue Anfrage</Link>}>
        {anfragen.length === 0 ? <Leer>Keine offenen Anfragen.</Leer> : (
          <ul className="divide-y divide-slate-100">
            {anfragen.slice(0, 8).map((a) => {
              const t = restTage(ende(a), jetzt);
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/datenschutz/anfragen/${a.id}`} className="font-semibold text-oz-700 hover:underline">Nr. {a.nummer} · {ART_TEXT[a.art].kurz} ({ART_TEXT[a.art].artikel})</Link>
                  <span className="flex items-center gap-2 text-sm">
                    {a.identitaet !== "BESTAETIGT" && <Chip ton="warnung">Identität offen</Chip>}
                    <Chip ton={t < 0 ? "gefahr" : t <= 7 ? "warnung" : "neutral"}>{t < 0 ? `Frist seit ${-t} Tagen überschritten` : `Frist ${tagText(ende(a))} (${t} Tage)`}</Chip>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Abschnitt>

      <div className="grid gap-6 lg:grid-cols-2">
        <Abschnitt titel="Lösch-Automatik">
          <p className="mb-2 text-sm text-slate-600">Modus: <strong>{einstellung.modus === "automatisch" ? "automatisch (jede Nacht vor dem Backup)" : "nur Vorschau (löscht nichts)"}</strong></p>
          <p className="mb-2 text-sm text-slate-600">Letzter Lauf: {lauf ? `${zeitText(new Date(lauf.zeit))}, ${lauf.ausgefuehrt ? `${lauf.summe} gelöscht` : "nur gezählt"}` : "noch keiner"}</p>
          <p className="mb-2 text-sm text-slate-600">Aktive Aufbewahrungs-Sperren: {sperren}</p>
          {abgelaufen.length > 0 && <p className="hinweis-warnung text-sm">{abgelaufen.length} gesperrte Kunden haben keine Aufbewahrungspflicht mehr und können endgültig gelöscht werden.</p>}
          <Link href="/datenschutz/loeschfristen" className="btn-zweit btn-klein mt-2">Löschfristen ansehen</Link>
        </Abschnitt>
        <Abschnitt titel="Was das CRM nicht für Sie erledigt">
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>Verträge zur Auftragsverarbeitung mit den Anbietern abschließen und ablegen.</li>
            <li>Datenschutzhinweise auf der Webseite und für Mitarbeiter aktuell halten.</li>
            <li>Prüfen, ob ein Datenschutzbeauftragter nötig ist (z. B. vor GPS-Ortung oder KI-Telefon).</li>
            <li>Mitarbeiter schulen und zur Vertraulichkeit verpflichten.</li>
            <li>Meldungen an die Aufsichtsbehörde selbst absenden (das CRM erstellt den Entwurf).</li>
          </ul>
        </Abschnitt>
      </div>
    </>
  );
}
