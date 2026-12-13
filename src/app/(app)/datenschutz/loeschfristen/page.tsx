// Sicherheit › Datenschutz › Löschfristen: Fristenkatalog, Lösch-Automatik, Aufbewahrungs-Sperren, Prüflisten.
import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { Abschnitt, Chip, Kopf, Leer, type Parameter } from "@/components/ui";
import { Absenden, Formular, LoeschenKnopf } from "@/components/formular";
import { Feld } from "@/components/feld";
import { aufbewahrungEinstellen, aufbewahrungJetzt, kundeEndgueltigLoeschen, sperreAnlegen, sperreAufheben } from "@/lib/aktionen/datenschutz";
import { REGELN, stichtagJahresende } from "@/lib/datenschutz/fristen";
import { aufbewahrungLauf, aufbewahrungLesen, letzterLauf, regelAktiv } from "@/lib/datenschutz/aufbewahrung";
import { abgelaufeneSperren } from "@/lib/datenschutz/kunde-loeschen";
import { SPERR_OBJEKTE } from "@/lib/datenschutz/sperren";
import { tagText, zeitText } from "@/lib/datenschutz/texte";

export const dynamic = "force-dynamic";

export default async function Loeschfristen({ searchParams }: { searchParams: Promise<Parameter> }) {
  await requireBenutzer(NUR_ADMIN);
  const p = await searchParams;
  const jetzt = new Date();
  const [e, vorschau, lauf, sperren, abgelaufen, ausgeschieden] = await Promise.all([
    aufbewahrungLesen(),
    aufbewahrungLauf({ ausfuehren: false, jetzt }),
    letzterLauf(),
    db.sperre.findMany({ where: { aufgehobenAm: null }, orderBy: { erstelltAm: "desc" } }),
    abgelaufeneSperren(jetzt),
    db.mitarbeiter.findMany({ where: { aktiv: false, austritt: { lt: stichtagJahresende(jetzt, 3) } }, select: { id: true, vorname: true, nachname: true, austritt: true } }),
  ]);
  return (
    <>
      <Kopf titel="Löschfristen" unter="Welche Daten wie lange aufbewahrt werden und was danach passiert. Gesetzliche Aufbewahrungspflichten gehen vor; sie werden nie unterschritten." />
      {p.geloescht && <div role="status" className="hinweis-ok mb-4">Gelöscht.</div>}

      <Abschnitt titel="Lösch-Automatik">
        <Formular action={aufbewahrungEinstellen} className="space-y-4">
          <fieldset className="flex flex-wrap gap-4">
            <legend className="label">Modus</legend>
            <label className="flex items-center gap-2"><input type="radio" name="modus" value="vorschau" defaultChecked={e.modus === "vorschau"} className="h-5 w-5" /> Nur Vorschau (nichts löschen)</label>
            <label className="flex items-center gap-2"><input type="radio" name="modus" value="automatisch" defaultChecked={e.modus === "automatisch"} className="h-5 w-5" /> Automatisch: jede Nacht vor dem Backup löschen</label>
          </fieldset>
          <div className="flaeche-plan overflow-x-auto">
            <table className="tabelle">
              <thead><tr><th>An</th><th>Daten</th><th>Frist</th><th>Grundlage</th><th>Danach</th><th className="text-right">Jetzt fällig</th></tr></thead>
              <tbody>
                {REGELN.map((r) => {
                  const v = vorschau.regeln[r.id];
                  return (
                    <tr key={r.id}>
                      <td><input type="checkbox" name={`regel-${r.id}`} defaultChecked={regelAktiv(e, r)} aria-label={`${r.titel} automatisch löschen`} className="h-5 w-5" /></td>
                      <td className="min-w-[12rem]"><span className="font-semibold">{r.titel}</span>{r.hinweis && <span className="block text-xs text-slate-500">{r.hinweis}</span>}</td>
                      <td className="min-w-[8rem]">{r.frist}</td>
                      <td className="min-w-[12rem] text-sm text-slate-600">{r.grundlage}</td>
                      <td className="whitespace-nowrap">{r.danach}</td>
                      <td className="text-right tabular-nums">{v?.fehler ? <Chip ton="gefahr">Fehler</Chip> : v?.anzahl ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Absenden>Speichern</Absenden>
        </Formular>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <span className="text-sm text-slate-600">Letzter Lauf: {lauf ? `${zeitText(new Date(lauf.zeit))}, ${lauf.ausgefuehrt ? `${lauf.summe} gelöscht` : "nur gezählt"}` : "noch keiner"}</span>
          <Formular action={aufbewahrungJetzt} className="contents"><Absenden className="btn-zweit btn-klein">Jetzt ausführen</Absenden></Formular>
        </div>
        <p className="mt-3 text-sm text-slate-600">Nicht automatisch gelöscht werden Kunden, Personalakten, Aufträge und Rechnungen: Dafür gibt es unten Prüflisten, und Löschwünsche laufen über eine Anfrage. Sicherungen (Backups) enthalten gelöschte Daten noch bis zu 30 Tage; nach einer Wiederherstellung wird das Lösch-Journal erneut angewendet.</p>
      </Abschnitt>

      <Abschnitt titel="Aufbewahrungs-Sperren (Legal Hold)">
        <p className="mb-3 text-sm text-slate-600">Bei Rechtsstreit, Anfrage einer Behörde oder Datenpanne: betroffene Daten sperren, damit nichts gelöscht wird, auch nicht automatisch.</p>
        {sperren.length === 0 ? <Leer>Keine aktiven Sperren.</Leer> : (
          <ul className="mb-4 divide-y divide-slate-100">
            {sperren.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><strong>{s.objekt}</strong>{s.objektId ? " (ein Datensatz)" : " (alle)"} · {decrypt(s.grund)} <span className="text-sm text-slate-600">· seit {tagText(s.erstelltAm)}{s.bis ? `, bis ${tagText(s.bis)}` : ""}</span></span>
                <LoeschenKnopf action={sperreAufheben.bind(null, s.id)} frage="Sperre aufheben? Danach gelten wieder die normalen Löschfristen.">Aufheben</LoeschenKnopf>
              </li>
            ))}
          </ul>
        )}
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-oz-700">Sperre anlegen</summary>
          <Formular action={sperreAnlegen} className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="label">Was? <span className="text-red-600">*</span></span>
              <select name="objekt" required defaultValue="" className="feld"><option value="" disabled>Bitte wählen</option>{SPERR_OBJEKTE.map((o) => <option key={o}>{o}</option>)}</select>
            </label>
            <Feld name="objektId" label="Nur ein Datensatz (bei Kunden: Kundennummer)" hinweis="Leer lassen = alle Daten dieser Art." />
            <Feld name="grund" label="Grund" pflicht />
            <Feld name="bis" label="Bis (optional)" typ="date" />
            <div className="sm:col-span-2"><Absenden className="btn-zweit">Sperre anlegen</Absenden></div>
          </Formular>
        </details>
      </Abschnitt>

      <div className="grid gap-6 lg:grid-cols-2">
        <Abschnitt titel="Prüfliste: gesperrte Kunden ohne Pflicht mehr">
          {abgelaufen.length === 0 ? <Leer>Keine.</Leer> : (
            <ul className="space-y-2">{abgelaufen.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/datenschutz/person?kunde=${k.id}`} className="font-semibold text-oz-700 hover:underline">Kunde {k.kundennummer}</Link>
                <LoeschenKnopf action={kundeEndgueltigLoeschen.bind(null, k.id)} frage={`Kunde ${k.kundennummer} mit allen Daten endgültig löschen?`}>Endgültig löschen</LoeschenKnopf>
              </li>
            ))}</ul>
          )}
        </Abschnitt>
        <Abschnitt titel="Prüfliste: ausgeschiedene Mitarbeiter (über 3 Jahre)">
          {ausgeschieden.length === 0 ? <Leer>Keine.</Leer> : (
            <ul className="space-y-1">{ausgeschieden.map((m) => <li key={m.id}><Link href={`/datenschutz/person?mitarbeiter=${m.id}`} className="font-semibold text-oz-700 hover:underline">{m.vorname} {m.nachname}</Link> <span className="text-sm text-slate-600">· ausgeschieden {tagText(m.austritt)}</span></li>)}</ul>
          )}
          <p className="mt-3 text-sm text-slate-600">Vor dem Löschen mit dem Lohnbüro klären, ob noch Unterlagen gebraucht werden.</p>
        </Abschnitt>
      </div>
    </>
  );
}
