// Sicherheit › Benutzer & Rollen: wer darf in das CRM und welche Bereiche sieht welche Rolle. Nur für den Chef.
import { Fragment } from "react";
import Link from "next/link";
import type { Rolle } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { ROLLE_TEXT } from "@/lib/format";
import { BEREICHE } from "@/lib/bereiche";
import { benutzerAktivUmschalten, benutzerAnlegen, einkaufsrechtUmschalten, sitzungenBeenden, zweiFaktorZuruecksetzen } from "@/lib/aktionen/benutzer";
import { Formular, Absenden } from "@/components/formular";
import { Auswahl, Feld } from "@/components/feld";
import { Abschnitt, Chip, Kopf } from "@/components/ui";
import { Zeichen } from "@/components/symbole";

export const dynamic = "force-dynamic";

const ROLLEN: Rolle[] = ["ADMIN", "BUERO", "MONTEUR"];

/** Eingabe für den eigenen Zwei-Faktor-Code als Bestätigung kritischer Aktionen. */
function Code() {
  return (
    <input name="bestaetigung" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required
      placeholder="Ihr 2FA-Code" aria-label="Ihr Zwei-Faktor-Code zur Bestätigung" className="feld min-h-8 w-32 py-1 text-sm" />
  );
}

export default async function BenutzerSeite() {
  const ich = await requireBenutzer(NUR_ADMIN);
  const benutzer = await db.benutzer.findMany({ orderBy: { name: "asc" } });
  const offen = await db.sitzung.groupBy({ by: ["benutzerId"], where: { laeuftAbAm: { gt: new Date() } }, _count: { _all: true } });
  const sitzungen = new Map(offen.map((x) => [x.benutzerId, x._count._all]));
  return (
    <>
      <Kopf titel="Benutzer & Rollen" unter="Wer darf in das CRM. Jede Änderung steht im Änderungsprotokoll. Anlegen, Freigeben und Zwei-Faktor-Zurücksetzen bestätigen Sie mit Ihrem Zwei-Faktor-Code.">
        <Link href="/sicherheit/protokoll" className="btn-zweit">Änderungsprotokoll</Link>
      </Kopf>
      <div className="grid items-start gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="flaeche-plan overflow-x-auto lg:col-span-2">
          <table className="tabelle">
            <thead><tr><th>Name</th><th>Rolle</th><th>Zwei-Faktor</th><th>Zugang</th><th>Angemeldet</th></tr></thead>
            <tbody>
              {benutzer.map((b) => {
                const offen = sitzungen.get(b.id) ?? 0;
                const andere = b.id !== ich.id;
                return (
                  <Fragment key={b.id}>
                    <tr>
                      <td className={andere ? "border-b-0" : undefined}><div className="font-semibold">{b.name}</div><div className="text-sm text-slate-500">{b.email}</div></td>
                      <td className={`whitespace-nowrap ${andere ? "border-b-0" : ""}`}>{ROLLE_TEXT[b.rolle]}{b.rolle === "BUERO" && b.darfEinkaufspreise && <div><Chip ton="info">sieht Einkaufspreise</Chip></div>}</td>
                      <td className={andere ? "border-b-0" : undefined}>{b.totpAktiv ? <Chip ton="ok">Aktiv</Chip> : <Chip ton="warnung">Noch nicht</Chip>}</td>
                      <td className={andere ? "border-b-0" : undefined}>{b.aktiv ? <Chip>Aktiv</Chip> : <Chip ton="gefahr">Gesperrt</Chip>}</td>
                      <td className={`whitespace-nowrap text-sm ${andere ? "border-b-0" : ""}`}>{offen ? `${offen} Gerät${offen === 1 ? "" : "e"}` : "–"}</td>
                    </tr>
                    {andere && (
                      <tr>
                        <td colSpan={5} className="pt-0">
                          {/* Aktionen in eigener Zeile, damit nichts abgeschnitten wird */}
                          <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                            {b.aktiv ? (
                              <Formular action={benutzerAktivUmschalten.bind(null, b.id)} className="flex flex-wrap items-center gap-1">
                                <button className="btn-leise btn-klein" title="Sofort sperren und überall abmelden.">Sperren</button>
                              </Formular>
                            ) : (
                              <Formular action={benutzerAktivUmschalten.bind(null, b.id)} className="flex flex-wrap items-center gap-1">
                                <Code />
                                <button className="btn-leise btn-klein">Freigeben</button>
                              </Formular>
                            )}
                            {offen > 0 && (
                              <Formular action={sitzungenBeenden.bind(null, b.id)} className="flex flex-wrap items-center gap-1">
                                <button className="btn-leise btn-klein" title="Z. B. Handy verloren: auf allen Geräten abmelden.">Überall abmelden</button>
                              </Formular>
                            )}
                            {b.rolle === "BUERO" && (
                              <Formular action={einkaufsrechtUmschalten.bind(null, b.id)} className="flex flex-wrap items-center gap-1">
                                {!b.darfEinkaufspreise && <Code />}
                                <button className="btn-leise btn-klein" title="Einkaufspreise, Margen und interne Kalkulation in Angeboten und Material & Preise.">
                                  {b.darfEinkaufspreise ? "Einkaufspreise entziehen" : "Einkaufspreise freischalten"}
                                </button>
                              </Formular>
                            )}
                            {b.totpAktiv && (
                              <Formular action={zweiFaktorZuruecksetzen.bind(null, b.id)} className="flex flex-wrap items-center gap-1">
                                <Code />
                                <button className="btn-leise btn-klein" title="Z. B. bei neuem Handy. Vergibt auch ein neues Startpasswort.">Zwei-Faktor zurücksetzen</button>
                              </Formular>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <Abschnitt titel="Neuen Benutzer anlegen">
          <Formular action={benutzerAnlegen}>
            <Feld name="name" label="Name" pflicht />
            <Feld name="email" label="E-Mail" typ="email" pflicht />
            <Auswahl name="rolle" label="Rolle" wert="MONTEUR" optionen={[["MONTEUR", "Monteur"], ["BUERO", "Büro"], ["ADMIN", "Chef / Admin"]]} />
            <Feld name="bestaetigung" label="Ihr Zwei-Faktor-Code" pflicht autoComplete="one-time-code" hinweis="Zur Bestätigung. Das Startpasswort erzeugt das CRM und zeigt es einmal an: bitte persönlich übergeben. Die Person ersetzt es beim ersten Login durch ein eigenes." />
            <Absenden>Anlegen</Absenden>
          </Formular>
        </Abschnitt>
      </div>

      <Abschnitt titel="Was sieht welche Rolle?" className="mt-6">
        <p className="mb-3 text-sm text-slate-600">Jede Rolle sieht nur die Bereiche und Seiten, die sie braucht. Alles andere ist ausgeblendet und gesperrt. Einkaufspreise, Margen und interne Kalkulation sieht der Chef immer, ein Büro-Konto nur nach Freischaltung oben, Monteure nie.</p>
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
