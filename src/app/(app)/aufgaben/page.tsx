// Übersicht › Aufgaben: automatisch aus Anrufen, Anfragen, Einsätzen, Anlagen, Rechnungen und Fristen erzeugt.
// Erledigt man die Sache an ihrer Stelle (z. B. Rückruf auf „Erledigt“), verschwindet die Aufgabe von selbst.
import Link from "next/link";
import { requireBenutzer } from "@/lib/auth";
import { aufgabenFuer, GRUPPEN, type Gruppe } from "@/lib/aufgaben";
import { AufgabenListe } from "@/components/aufgaben-liste";
import { Abschnitt, Filter, Kopf, Leer, type Parameter } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Aufgaben({ searchParams }: { searchParams: Promise<Parameter> }) {
  const b = await requireBenutzer();
  const roh = await searchParams;
  const alle = await aufgabenFuer(b);
  const vorhanden = GRUPPEN.filter((g) => alle.some((a) => a.gruppe === g.id));
  const gruppe = vorhanden.some((g) => g.id === roh.gruppe) ? (roh.gruppe as Gruppe) : roh.gruppe === "dringend" ? "dringend" : undefined;
  const p: Parameter = { gruppe };
  const liste = gruppe === "dringend" ? alle.filter((a) => a.ton === "gefahr") : gruppe ? alle.filter((a) => a.gruppe === gruppe) : alle;
  const dringend = alle.filter((a) => a.ton === "gefahr").length;

  return (
    <>
      <Kopf titel="Aufgaben" unter={alle.length ? `${alle.length} offen${dringend ? `, davon ${dringend} dringend` : ""}. Erledigen Sie die Sache an ihrer Stelle, dann verschwindet die Aufgabe von selbst.` : "Alles erledigt."} />
      {alle.length > 0 && (
        <div className="mb-5">
          <Filter basis="/aufgaben" p={p} schluessel="gruppe" label="Aufgaben filtern" optionen={[
            { text: "Alle", anzahl: alle.length },
            ...(dringend ? [{ wert: "dringend", text: "Dringend", anzahl: dringend }] : []),
            ...vorhanden.map((g) => ({ wert: g.id, text: g.text, anzahl: alle.filter((a) => a.gruppe === g.id).length })),
          ]} />
        </div>
      )}
      {liste.length === 0 ? <Leer>Keine offenen Aufgaben.</Leer> : gruppe ? (
        <Abschnitt><AufgabenListe liste={liste} /></Abschnitt>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          {vorhanden.map((g) => {
            const teil = liste.filter((a) => a.gruppe === g.id);
            return (
              <Abschnitt key={g.id} titel={<>{g.text} <span className="ml-1 text-base font-semibold text-slate-500">{teil.length}</span></>}>
                <AufgabenListe liste={teil.slice(0, 8)} />
                {teil.length > 8 && <Link href={`/aufgaben?gruppe=${g.id}`} className="mt-2 inline-block text-sm font-semibold text-oz-700 hover:underline">Alle {teil.length} anzeigen</Link>}
              </Abschnitt>
            );
          })}
        </div>
      )}
    </>
  );
}
