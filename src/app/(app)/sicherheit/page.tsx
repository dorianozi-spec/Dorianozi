// Sicherheit › Mein Zugang: Passwort, Zwei-Faktor-Schutz und angemeldete Geräte des eigenen Kontos.
import { db } from "@/lib/db";
import { requireBenutzer, getSitzung } from "@/lib/auth";
import { ROLLE_TEXT } from "@/lib/format";
import { passwortAendern, andereSitzungenBeenden, passkeyEntfernen, notfallCodesNeu } from "@/lib/aktionen/benutzer";
import { notfallCodesOffen } from "@/lib/notfallcodes";
import { NotfallCodes } from "@/components/notfall-codes";
import { PasskeyHinzufuegen } from "@/components/passkey";
import { Formular, Absenden } from "@/components/formular";
import { Feld } from "@/components/feld";
import { Abschnitt, Chip, Info, Kopf } from "@/components/ui";

export const dynamic = "force-dynamic";

const zeit = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function MeinZugang({ searchParams }: { searchParams: Promise<{ notfall?: string }> }) {
  const b = await requireBenutzer();
  const nachNotfall = (await searchParams).notfall === "1";
  const offeneCodes = await notfallCodesOffen(b.id);
  const aktuell = await getSitzung();
  const sitzungen = await db.sitzung.findMany({ where: { benutzerId: b.id, laeuftAbAm: { gt: new Date() } }, orderBy: { erstelltAm: "desc" }, select: { id: true, erstelltAm: true, laeuftAbAm: true, zweiFaktorOk: true, verfahren: true } });
  const passkeys = await db.passkey.findMany({ where: { benutzerId: b.id }, orderBy: { erstelltAm: "asc" }, select: { id: true, name: true, erstelltAm: true, zuletztBenutztAm: true, gesichert: true } });
  const letzte = await db.protokoll.findMany({ where: { objekt: "Benutzer", objektId: b.id }, orderBy: { zeitpunkt: "desc" }, take: 8 });

  return (
    <div className="max-w-3xl space-y-6">
      <Kopf titel="Mein Zugang" unter="Ihr Konto im CRM: Anmeldung, Zwei-Faktor-Schutz und angemeldete Geräte." />
      {nachNotfall && (
        <div role="alert" className="hinweis-warnung">
          Sie haben sich mit einem Notfall-Code angemeldet (noch {offeneCodes} übrig). Wenn Ihr Handy verloren ist: hier alle anderen Geräte abmelden,
          und den Chef bitten, den Zwei-Faktor-Schutz zurückzusetzen, damit Sie die Authenticator-App auf dem neuen Handy einrichten.
        </div>
      )}
      <Abschnitt>
        <div className="grid gap-4 sm:grid-cols-2">
          <Info label="Name">{b.name}</Info>
          <Info label="Rolle">{ROLLE_TEXT[b.rolle]}</Info>
          <Info label="Anmeldename (E-Mail)">{b.email}</Info>
          <Info label="Zwei-Faktor-Schutz">{b.totpAktiv ? <Chip ton="ok">Aktiv</Chip> : <Chip ton="warnung">Nicht aktiv</Chip>}</Info>
        </div>
        <p className="mt-4 text-sm text-slate-600">Neues Handy für die Authenticator-App? Der Chef setzt den Zwei-Faktor-Schutz unter Sicherheit › Benutzer zurück, danach richten Sie ihn bei der nächsten Anmeldung neu ein. Dabei werden auch Ihre Passkeys entfernt.</p>
      </Abschnitt>

      <Abschnitt titel="Passkeys (Anmeldung ohne Passwort)">
        <p className="mb-3 text-sm text-slate-600">Mit einem Passkey melden Sie sich per Fingerabdruck, Gesicht oder Geräte-PIN an, ohne Passwort und ohne Code. Ein Passkey funktioniert nur auf der echten CRM-Adresse, nicht auf nachgemachten Seiten. Passwort und Code bleiben als Ersatz bestehen.</p>
        {passkeys.length > 0 && (
          <div className="mb-4 overflow-x-auto">
            <table className="tabelle">
              <thead><tr><th>Gerät</th><th>Eingerichtet</th><th>Zuletzt benutzt</th><th></th></tr></thead>
              <tbody>
                {passkeys.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}{p.gesichert && <span className="ml-2"><Chip>synchronisiert</Chip></span>}</td>
                    <td className="whitespace-nowrap">{zeit(p.erstelltAm)}</td>
                    <td className="whitespace-nowrap">{p.zuletztBenutztAm ? zeit(p.zuletztBenutztAm) : "–"}</td>
                    <td>
                      <Formular action={passkeyEntfernen.bind(null, p.id)} className="flex justify-end">
                        <Absenden className="btn-zweit">Entfernen</Absenden>
                      </Formular>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PasskeyHinzufuegen />
      </Abschnitt>

      <Abschnitt titel="Notfall-Codes (falls das Handy weg ist)">
        <p className="mb-3 text-sm text-slate-600">Ein Notfall-Code ersetzt einmal den Code aus der Authenticator-App, z. B. wenn das Handy verloren oder kaputt ist. So sperren Sie sich nie selbst aus. Zum Erzeugen fragt das CRM einmal nach Ihrem aktuellen Code.</p>
        <NotfallCodes action={notfallCodesNeu} offen={offeneCodes} />
      </Abschnitt>

      <Abschnitt titel="Angemeldete Geräte">
        <p className="mb-3 text-sm text-slate-600">Jede Anmeldung gilt höchstens 12 Stunden, höchstens 10 Geräte gleichzeitig. Nach einer längeren Pause (Chef 30 Minuten, Büro 60, Monteure 120) melden Sie sich neu an. Haben Sie ein Gerät verloren oder sich an einem fremden Rechner angemeldet, beenden Sie hier alle anderen Sitzungen.</p>
        <div className="overflow-x-auto">
          <table className="tabelle">
            <thead><tr><th>Angemeldet seit</th><th>Gültig bis</th><th>Anmeldung</th><th>Stand</th></tr></thead>
            <tbody>
              {sitzungen.map((s) => (
                <tr key={s.id}>
                  <td className="whitespace-nowrap">{zeit(s.erstelltAm)}</td>
                  <td className="whitespace-nowrap">{zeit(s.laeuftAbAm)}</td>
                  <td>{s.verfahren === "passkey" ? "Passkey" : "Passwort + Code"}</td>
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
          <p className="mb-3 text-sm text-slate-600">Anmeldungen von neuen Geräten und Änderungen an Passwort, Zwei-Faktor-Schutz oder Passkeys stehen hier. Ist das Firmenpostfach angebunden, kommt zusätzlich eine E-Mail. Kommt Ihnen etwas fremd vor: Passwort ändern, andere Geräte abmelden, den Chef informieren.</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {letzte.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{p.aktion}{p.details ? ` (${p.details})` : ""}</span><span className="text-slate-500">{zeit(p.zeitpunkt)}</span></li>)}
          </ul>
        </Abschnitt>
      )}
    </div>
  );
}
