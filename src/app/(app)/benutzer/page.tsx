import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { datum, ROLLE_TEXT } from "@/lib/format";
import { benutzerAktivUmschalten, benutzerAnlegen, zweiFaktorZuruecksetzen } from "@/lib/aktionen/benutzer";
import { Formular, Absenden } from "@/components/formular";
import { Auswahl, Feld } from "@/components/feld";
import { Kopf } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function BenutzerSeite() {
  const ich = await requireBenutzer(NUR_ADMIN);
  const [benutzer, protokoll] = await Promise.all([
    db.benutzer.findMany({ orderBy: { name: "asc" } }),
    db.protokoll.findMany({ orderBy: { zeitpunkt: "desc" }, take: 30, include: { benutzer: { select: { name: true } } } }),
  ]);
  return (
    <>
      <Kopf titel="Benutzer & Sicherheit" unter="Wer darf in das System – und was wurde zuletzt gemacht" />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="karte overflow-x-auto lg:col-span-2">
          <table className="tabelle">
            <thead><tr><th>Name</th><th>Rolle</th><th>2FA</th><th>Status</th><th /></tr></thead>
            <tbody>
              {benutzer.map((b) => (
                <tr key={b.id}>
                  <td><div className="font-medium">{b.name}</div><div className="text-xs text-slate-500">{b.email}</div></td>
                  <td>{ROLLE_TEXT[b.rolle]}</td>
                  <td>{b.totpAktiv ? "✓ aktiv" : <span className="text-amber-700">noch nicht</span>}</td>
                  <td>{b.aktiv ? "aktiv" : <span className="text-red-700">gesperrt</span>}</td>
                  <td className="space-x-3 whitespace-nowrap text-sm">
                    {b.id !== ich.id && (
                      <form action={benutzerAktivUmschalten.bind(null, b.id)} className="inline">
                        <button className="text-oz-600 hover:underline">{b.aktiv ? "Sperren" : "Entsperren"}</button>
                      </form>
                    )}
                    {b.totpAktiv && b.id !== ich.id && (
                      <form action={zweiFaktorZuruecksetzen.bind(null, b.id)} className="inline">
                        <button className="text-oz-600 hover:underline" title="Z. B. bei neuem Handy">2FA zurücksetzen</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="karte">
          <h2 className="mb-3 text-lg font-semibold">Neuen Benutzer anlegen</h2>
          <Formular action={benutzerAnlegen}>
            <Feld name="name" label="Name" pflicht />
            <Feld name="email" label="E-Mail" typ="email" pflicht />
            <Auswahl name="rolle" label="Rolle" wert="MONTEUR" optionen={[["MONTEUR", "Monteur"], ["BUERO", "Büro"], ["ADMIN", "Chef / Admin"]]} />
            <Feld name="passwort" label="Startpasswort" typ="password" pflicht hinweis="Mind. 12 Zeichen. Bitte persönlich übergeben." autoComplete="new-password" />
            <Absenden>Anlegen</Absenden>
          </Formular>
        </section>
      </div>
      <section className="karte mt-6 overflow-x-auto">
        <h2 className="mb-3 text-lg font-semibold">Änderungsprotokoll (letzte 30)</h2>
        <table className="tabelle">
          <thead><tr><th>Zeit</th><th>Wer</th><th>Was</th></tr></thead>
          <tbody>
            {protokoll.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap text-slate-500">{datum(p.zeitpunkt)} {p.zeitpunkt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })}</td>
                <td>{p.benutzer?.name ?? "System"}</td>
                <td>{p.objekt} {p.aktion}{p.details ? ` (${p.details})` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
