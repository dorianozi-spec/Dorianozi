// Sicherheit › Mein Zugang: Passwort, Zwei-Faktor-Schutz und angemeldete Geräte des eigenen Kontos.
import { db } from "@/lib/db";
import { requireBenutzer, getSitzung } from "@/lib/auth";
import { ROLLE_TEXT } from "@/lib/format";
import { passwortAendern, andereSitzungenBeenden } from "@/lib/aktionen/benutzer";
import { Formular, Absenden } from "@/components/formular";
import { Feld } from "@/components/feld";
import { Abschnitt, Chip, Info, Kopf } from "@/components/ui";

export const dynamic = "force-dynamic";

const zeit = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function MeinZugang() {
  const b = await requireBenutzer();
  const aktuell = await getSitzung();
  const sitzungen = await db.sitzung.findMany({ where: { benutzerId: b.id, laeuftAbAm: { gt: new Date() } }, orderBy: { erstelltAm: "desc" }, select: { id: true, erstelltAm: true, laeuftAbAm: true, zweiFaktorOk: true } });
  const letzte = await db.protokoll.findMany({ where: { benutzerId: b.id, objekt: "Benutzer", objektId: b.id }, orderBy: { zeitpunkt: "desc" }, take: 5 });

  return (
    <div className="max-w-3xl space-y-6">
      <Kopf titel="Mein Zugang" unter="Ihr Konto im CRM: Anmeldung, Zwei-Faktor-Schutz und angemeldete Geräte." />
      <Abschnitt>
        <div className="grid gap-4 sm:grid-cols-2">
          <Info label="Name">{b.name}</Info>
          <Info label="Rolle">{ROLLE_TEXT[b.rolle]}</Info>
          <Info label="Anmeldename (E-Mail)">{b.email}</Info>
          <Info label="Zwei-Faktor-Schutz">{b.totpAktiv ? <Chip ton="ok">Aktiv</Chip> : <Chip ton="warnung">Nicht aktiv</Chip>}</Info>
        </div>
        <p className="mt-4 text-sm text-slate-600">Neues Handy für die Authenticator-App? Der Chef setzt den Zwei-Faktor-Schutz unter Sicherheit › Benutzer zurück, danach richten Sie ihn bei der nächsten Anmeldung neu ein.</p>
      </Abschnitt>

      <Abschnitt titel="Angemeldete Geräte">
        <p className="mb-3 text-sm text-slate-600">Jede Anmeldung gilt höchstens 12 Stunden. Nach einer längeren Pause (Chef 30 Minuten, Büro 60, Monteure 120) melden Sie sich neu an. Haben Sie ein Gerät verloren oder sich an einem fremden Rechner angemeldet, beenden Sie hier alle anderen Sitzungen.</p>
        <div className="overflow-x-auto">
          <table className="tabelle">
            <thead><tr><th>Angemeldet seit</th><th>Gültig bis</th><th>Stand</th></tr></thead>
            <tbody>
              {sitzungen.map((s) => (
                <tr key={s.id}>
                  <td className="whitespace-nowrap">{zeit(s.erstelltAm)}</td>
                  <td className="whitespace-nowrap">{zeit(s.laeuftAbAm)}</td>
                  <td>{s.id === aktuell?.id ? <Chip ton="info">Dieses Gerät</Chip> : s.zweiFaktorOk ? <Chip>Angemeldet</Chip> : <Chip ton="warnung">Code nicht eingegeben</Chip>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {sitzungen.length > 1 && (
          <Formular action={andereSitzungenBeenden} className="mt-4">
            <Absenden className="btn-zweit">Alle anderen Geräte abmelden</Absenden>
          </Formular>
        )}
      </Abschnitt>

      <Abschnitt titel="Passwort ändern">
        <Formular action={passwortAendern}>
          <Feld name="alt" label="Bisheriges Passwort" typ="password" pflicht autoComplete="current-password" />
          <Feld name="neu" label="Neues Passwort" typ="password" pflicht hinweis="Mindestens 12 Zeichen. Danach werden alle anderen Geräte abgemeldet." autoComplete="new-password" />
          <Feld name="neu2" label="Neues Passwort wiederholen" typ="password" pflicht autoComplete="new-password" />
          <Absenden>Passwort ändern</Absenden>
        </Formular>
      </Abschnitt>

      {letzte.length > 0 && (
        <Abschnitt titel="Letzte Änderungen an Ihrem Zugang">
          <ul className="divide-y divide-slate-100 text-sm">
            {letzte.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{p.aktion}{p.details ? ` (${p.details})` : ""}</span><span className="text-slate-500">{zeit(p.zeitpunkt)}</span></li>)}
          </ul>
        </Abschnitt>
      )}
    </div>
  );
}
