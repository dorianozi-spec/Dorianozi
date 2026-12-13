// Sicherheit › Änderungsprotokoll: wer hat wann was geändert. Nur für den Chef. Nur lesen, nichts löschbar.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { Filter, Kopf, Leer, Seiten, seiteAus, Suche, type Parameter } from "@/components/ui";

export const dynamic = "force-dynamic";
const PRO_SEITE = 50;

export default async function Aenderungsprotokoll({ searchParams }: { searchParams: Promise<Parameter> }) {
  await requireBenutzer(NUR_ADMIN);
  const roh = await searchParams;
  const objekte = (await db.protokoll.groupBy({ by: ["objekt"], _count: true, orderBy: { _count: { objekt: "desc" } }, take: 12 })).map((o) => ({ objekt: o.objekt, anzahl: o._count }));
  const objekt = objekte.some((o) => o.objekt === roh.objekt) ? roh.objekt : undefined;
  const benutzer = await db.benutzer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const wer = benutzer.some((x) => x.id === roh.wer) || roh.wer === "system" ? roh.wer : undefined;
  const q = roh.q?.trim().slice(0, 100) || undefined;
  const p: Parameter = { objekt, wer, q, seite: roh.seite };

  const where: Prisma.ProtokollWhereInput = {
    ...(objekt ? { objekt } : {}),
    ...(wer === "system" ? { benutzerId: null } : wer ? { benutzerId: wer } : {}),
    ...(q ? { OR: [{ aktion: { contains: q, mode: "insensitive" } }, { details: { contains: q, mode: "insensitive" } }, { objektId: q }] } : {}),
  };
  const gesamt = await db.protokoll.count({ where });
  const { seite, seiten, skip } = seiteAus(p, gesamt, PRO_SEITE);
  const liste = await db.protokoll.findMany({ where, orderBy: { zeitpunkt: "desc" }, skip, take: PRO_SEITE, include: { benutzer: { select: { name: true } } } });

  return (
    <>
      <Kopf titel="Änderungsprotokoll" unter="Jede Änderung im CRM wird mit Person und Uhrzeit festgehalten. Einträge können nicht gelöscht werden." />
      <div className="mb-4 space-y-3">
        <Filter basis="/sicherheit/protokoll" p={p} schluessel="objekt" label="Bereich" optionen={[{ text: "Alles" }, ...objekte.map((o) => ({ wert: o.objekt, text: o.objekt, anzahl: o.anzahl }))]} />
        <Filter basis="/sicherheit/protokoll" p={p} schluessel="wer" label="Person" optionen={[{ text: "Alle Personen" }, ...benutzer.map((x) => ({ wert: x.id, text: x.name })), { wert: "system", text: "System" }]} />
        <Suche basis="/sicherheit/protokoll" p={p} platzhalter="Aktion oder Detail suchen" behalten={["objekt", "wer"]} />
      </div>
      {liste.length === 0 ? <Leer>Keine Einträge mit diesen Filtern.</Leer> : (
        <div className="flaeche-plan overflow-x-auto">
          <table className="tabelle">
            <thead><tr><th>Zeit</th><th>Wer</th><th>Bereich</th><th>Was</th></tr></thead>
            <tbody>
              {liste.map((x) => (
                <tr key={x.id}>
                  <td className="whitespace-nowrap tabular-nums text-slate-600">{x.zeitpunkt.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                  <td className="whitespace-nowrap">{x.benutzer?.name ?? "System"}</td>
                  <td className="whitespace-nowrap">{x.objekt}</td>
                  <td className="min-w-[16rem]">{x.aktion}{x.details ? <span className="text-slate-600"> ({x.details})</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Seiten basis="/sicherheit/protokoll" p={p} seite={seite} seiten={seiten} gesamt={gesamt} />
    </>
  );
}
