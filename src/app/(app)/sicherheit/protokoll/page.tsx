// Sicherheit › Änderungsprotokoll: wer hat wann was geändert. Nur für den Chef. Nur lesen, nichts löschbar.
// Einträge sind per Hash-Kette verbunden und per Datenbank-Trigger gegen Ändern geschützt (src/lib/protokoll.ts).
import Link from "next/link";
import type { Prisma, ProtokollKategorie } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { Chip, Filter, Kopf, Leer, Seiten, seiteAus, Suche, type Parameter } from "@/components/ui";
import { KATEGORIE_TEXT, protokoll, protokollPruefenUndMerken } from "@/lib/protokoll";

export const dynamic = "force-dynamic";
const PRO_SEITE = 50;

export default async function Aenderungsprotokoll({ searchParams }: { searchParams: Promise<Parameter> }) {
  const ich = await requireBenutzer(NUR_ADMIN);
  const roh = await searchParams;
  const objekte = (await db.protokoll.groupBy({ by: ["objekt"], _count: true, orderBy: { _count: { objekt: "desc" } }, take: 12 })).map((o) => ({ objekt: o.objekt, anzahl: o._count }));
  const objekt = objekte.some((o) => o.objekt === roh.objekt) ? roh.objekt : undefined;
  const benutzer = await db.benutzer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const wer = benutzer.some((x) => x.id === roh.wer) || roh.wer === "system" ? roh.wer : undefined;
  const q = roh.q?.trim().slice(0, 100) || undefined;
  const kategorie = roh.kategorie && roh.kategorie in KATEGORIE_TEXT ? (roh.kategorie as ProtokollKategorie) : undefined;
  const p: Parameter = { objekt, wer, q, kategorie, seite: roh.seite };
  const pruefung = roh.pruefen === "1" ? await protokollPruefenUndMerken("chef") : null;
  if (pruefung) await protokoll(ich.id, pruefung.ok ? "Kette geprüft: in Ordnung" : "Kette geprüft: FEHLER", "Protokoll", undefined, `${pruefung.geprueft} Einträge`, { kategorie: "sicherheit" });

  const where: Prisma.ProtokollWhereInput = {
    ...(objekt ? { objekt } : {}),
    ...(kategorie ? { kategorie } : {}),
    ...(wer === "system" ? { benutzerId: null } : wer ? { benutzerId: wer } : {}),
    ...(q ? { OR: [{ aktion: { contains: q, mode: "insensitive" } }, { details: { contains: q, mode: "insensitive" } }, { objektId: q }] } : {}),
  };
  const gesamt = await db.protokoll.count({ where });
  const { seite, seiten, skip } = seiteAus(p, gesamt, PRO_SEITE);
  const liste = await db.protokoll.findMany({ where, orderBy: { zeitpunkt: "desc" }, skip, take: PRO_SEITE, include: { benutzer: { select: { name: true } } } });

  return (
    <>
      <Kopf titel="Änderungsprotokoll" unter="Jede Änderung im CRM wird mit Person und Uhrzeit festgehalten. Einträge können weder geändert noch gelöscht werden (automatisches Löschen erst nach 24 Monaten).">
        <Link href="/sicherheit/protokoll?pruefen=1" className="btn-zweit" prefetch={false}>Echtheit prüfen</Link>
      </Kopf>
      {pruefung && (pruefung.ok
        ? <div role="status" className="hinweis-ok mb-4">Kette in Ordnung: {pruefung.geprueft} Einträge geprüft{pruefung.letzteSeq ? ` (bis Nr. ${pruefung.letzteSeq})` : ""}. Kein Eintrag wurde nachträglich verändert, entfernt oder eingeschoben.{pruefung.unversiegelt ? ` ${pruefung.unversiegelt} ältere Einträge werden beim nächsten Eintrag versiegelt.` : ""}</div>
        : <div role="alert" className="hinweis-gefahr mb-4"><div className="font-semibold">Die Kette ist beschädigt. Bitte sofort unter Sicherheit › Datenschutz › Datenpannen prüfen.</div><ul className="mt-1 text-sm">{pruefung.fehler.map((f) => <li key={`${f.seq}-${f.grund}`}>Nr. {f.seq}: {f.grund}</li>)}</ul></div>)}
      <div className="mb-4 space-y-3">
        <Filter basis="/sicherheit/protokoll" p={p} schluessel="kategorie" label="Art" optionen={[{ text: "Alle Arten" }, ...(Object.keys(KATEGORIE_TEXT) as ProtokollKategorie[]).map((k) => ({ wert: k, text: KATEGORIE_TEXT[k] }))]} />
        <Filter basis="/sicherheit/protokoll" p={p} schluessel="objekt" label="Bereich" optionen={[{ text: "Alles" }, ...objekte.map((o) => ({ wert: o.objekt, text: o.objekt, anzahl: o.anzahl }))]} />
        <Filter basis="/sicherheit/protokoll" p={p} schluessel="wer" label="Person" optionen={[{ text: "Alle Personen" }, ...benutzer.map((x) => ({ wert: x.id, text: x.name })), { wert: "system", text: "System" }]} />
        <Suche basis="/sicherheit/protokoll" p={p} platzhalter="Aktion oder Detail suchen" behalten={["objekt", "wer", "kategorie"]} />
      </div>
      {liste.length === 0 ? <Leer>Keine Einträge mit diesen Filtern.</Leer> : (
        <div className="flaeche-plan overflow-x-auto">
          <table className="tabelle">
            <thead><tr><th>Nr.</th><th>Zeit</th><th>Wer</th><th>Art</th><th>Bereich</th><th>Was</th></tr></thead>
            <tbody>
              {liste.map((x) => (
                <tr key={x.id}>
                  <td className="tabular-nums text-slate-600">{x.seq ?? "–"}</td>
                  <td className="whitespace-nowrap tabular-nums text-slate-600">{x.zeitpunkt.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                  <td className="whitespace-nowrap">{x.benutzer?.name ?? "System"}</td>
                  <td className="whitespace-nowrap"><Chip ton={x.kategorie === "SICHERHEIT" ? "warnung" : x.kategorie === "DATENSCHUTZ" || x.kategorie === "EXPORT" ? "info" : "neutral"}>{KATEGORIE_TEXT[x.kategorie]}</Chip></td>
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
