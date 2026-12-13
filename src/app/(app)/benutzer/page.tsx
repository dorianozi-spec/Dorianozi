// Sicherheit › Benutzer & Rollen: wer darf in das CRM und welche Bereiche sieht welche Rolle. Nur für den Chef.
import Link from "next/link";
import type { Rolle } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { ROLLE_TEXT } from "@/lib/format";
import { BEREICHE } from "@/lib/bereiche";
import { benutzerAktivUmschalten, benutzerAnlegen, zweiFaktorZuruecksetzen } from "@/lib/aktionen/benutzer";
import { Formular, Absenden } from "@/components/formular";
import { Auswahl, Feld } from "@/components/feld";
import { Abschnitt, Chip, Kopf } from "@/components/ui";
import { Zeichen } from "@/components/symbole";

export const dynamic = "force-dynamic";

const ROLLEN: Rolle[] = ["ADMIN", "BUERO", "MONTEUR"];

export default async function BenutzerSeite() {
  const ich = await requireBenutzer(NUR_ADMIN);
  const benutzer = await db.benutzer.findMany({ orderBy: { name: "asc" } });
  return (
    <>
      <Kopf titel="Benutzer & Rollen" unter="Wer darf in das CRM. Jede Änderung steht im Änderungsprotokoll.">
        <Link href="/sicherheit/protokoll" className="btn-zweit">Änderungsprotokoll</Link>
      </Kopf>
      <div className="grid items-start gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="flaeche-plan overflow-x-auto lg:col-span-2">
          <table className="tabelle">
            <thead><tr><th>Name</th><th>Rolle</th><th>Zwei-Faktor</th><th>Zugang</th><th><span className="sr-only">Aktionen</span></th></tr></thead>
            <tbody>
              {benutzer.map((b) => (
                <tr key={b.id}>
                  <td><div className="font-semibold">{b.name}</div><div className="text-sm text-slate-500">{b.email}</div></td>
                  <td className="whitespace-nowrap">{ROLLE_TEXT[b.rolle]}</td>
                  <td>{b.totpAktiv ? <Chip ton="ok">Aktiv</Chip> : <Chip ton="warnung">Noch nicht</Chip>}</td>
                  <td>{b.aktiv ? <Chip>Aktiv</Chip> : <Chip ton="gefahr">Gesperrt</Chip>}</td>
                  <td>
                    <div className="flex flex-wrap justify-end gap-2">
                      {b.id !== ich.id && (
                        <form action={benutzerAktivUmschalten.bind(null, b.id)}>
                          <button className="btn-leise btn-klein">{b.aktiv ? "Sperren" : "Entsperren"}</button>
                        </form>
                      )}
                      {b.totpAktiv && b.id !== ich.id && (
                        <Formular action={zweiFaktorZuruecksetzen.bind(null, b.id)} className="flex max-w-xs flex-col items-end gap-1 text-left">
                          <button className="btn-leise btn-klein" title="Z. B. bei neuem Handy. Vergibt auch ein neues Startpasswort.">Zwei-Faktor zurücksetzen</button>
                        </Formular>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Abschnitt titel="Neuen Benutzer anlegen">
          <Formular action={benutzerAnlegen}>
            <Feld name="name" label="Name" pflicht />
            <Feld name="email" label="E-Mail" typ="email" pflicht />
            <Auswahl name="rolle" label="Rolle" wert="MONTEUR" optionen={[["MONTEUR", "Monteur"], ["BUERO", "Büro"], ["ADMIN", "Chef / Admin"]]} />
            <Feld name="passwort" label="Startpasswort" typ="password" pflicht hinweis="Mind. 12 Zeichen. Bitte persönlich übergeben. Die Person ersetzt es beim ersten Login durch ein eigenes." autoComplete="new-password" />
            <Absenden>Anlegen</Absenden>
          </Formular>
        </Abschnitt>
      </div>

      <Abschnitt titel="Was sieht welche Rolle?" className="mt-6">
        <p className="mb-3 text-sm text-slate-600">Jede Rolle sieht nur die Bereiche und Seiten, die sie braucht. Alles andere ist ausgeblendet und gesperrt.</p>
        <div className="overflow-x-auto">
          <table className="tabelle">
            <thead><tr><th>Bereich</th>{ROLLEN.map((r) => <th key={r}>{ROLLE_TEXT[r]}</th>)}</tr></thead>
            <tbody>
              {BEREICHE.map((bereich) => (
                <tr key={bereich.id}>
                  <td className="font-semibold"><span className="inline-flex items-center gap-2"><Zeichen name={bereich.zeichen} className="h-4 w-4 text-slate-500" />{bereich.text}</span></td>
                  {ROLLEN.map((r) => {
                    const sicht = bereich.reiter.filter((x) => !x.rollen || x.rollen.includes(r));
                    return (
                      <td key={r} className="text-sm">
                        {sicht.length === 0 ? <span className="text-slate-500">nicht sichtbar</span> : sicht.length === bereich.reiter.length ? "alles" : sicht.map((x) => x.text).join(", ")}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Abschnitt>
    </>
  );
}
