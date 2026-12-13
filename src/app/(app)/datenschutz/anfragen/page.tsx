// Sicherheit › Datenschutz › Anfragen von Betroffenen (Art. 15–21 DSGVO). Nur für den Chef.
import Link from "next/link";
import type { DsStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { Chip, Filter, Kopf, Leer, type Parameter } from "@/components/ui";
import { restTage } from "@/lib/datenschutz/fristen";
import { ART_TEXT, IDENT_TEXT, STATUS_TEXT, tagText } from "@/lib/datenschutz/texte";

export const dynamic = "force-dynamic";

export default async function Anfragen({ searchParams }: { searchParams: Promise<Parameter> }) {
  await requireBenutzer(NUR_ADMIN);
  const roh = await searchParams;
  const status = roh.status && roh.status in STATUS_TEXT ? (roh.status as DsStatus) : undefined;
  const p: Parameter = { status };
  const jetzt = new Date();
  const liste = await db.datenschutzAnfrage.findMany({ where: status ? { status } : { status: { in: ["OFFEN", "IN_BEARBEITUNG"] } }, orderBy: [{ fristBis: "asc" }], take: 200 });
  const name = (s: string) => { try { return (JSON.parse(decrypt(s) ?? "{}") as { name?: string }).name ?? "–"; } catch { return "–"; } };
  return (
    <>
      <Kopf titel="Anfragen von Betroffenen" unter="Auskunft, Berichtigung, Löschung, Einschränkung, Übertragung, Widerspruch und Widerruf. Antwort spätestens 1 Monat nach Eingang (verlängerbar um 2 Monate mit Begründung).">
        <Link href="/datenschutz/anfragen/neu" className="btn-primaer">Neue Anfrage</Link>
      </Kopf>
      <div className="mb-4"><Filter basis="/datenschutz/anfragen" p={p} schluessel="status" label="Status" optionen={[{ text: "Offen und in Bearbeitung" }, ...(Object.keys(STATUS_TEXT) as DsStatus[]).map((s) => ({ wert: s, text: STATUS_TEXT[s] }))]} /></div>
      {liste.length === 0 ? <Leer>Keine Anfragen mit diesem Filter.</Leer> : (
        <div className="flaeche-plan overflow-x-auto">
          <table className="tabelle">
            <thead><tr><th>Nr.</th><th>Art</th><th>Person</th><th>Eingang</th><th>Frist</th><th>Identität</th><th>Status</th></tr></thead>
            <tbody>
              {liste.map((a) => {
                const ende = a.verlaengertBis ?? a.fristBis;
                const t = restTage(ende, jetzt);
                const offen = a.status === "OFFEN" || a.status === "IN_BEARBEITUNG";
                return (
                  <tr key={a.id}>
                    <td><Link href={`/datenschutz/anfragen/${a.id}`} className="font-semibold text-oz-700 hover:underline">{a.nummer}</Link></td>
                    <td className="whitespace-nowrap">{ART_TEXT[a.art].kurz} <span className="text-slate-500">({ART_TEXT[a.art].artikel})</span></td>
                    <td>{name(a.betroffener)}</td>
                    <td className="whitespace-nowrap tabular-nums">{tagText(a.eingangAm)}</td>
                    <td className="whitespace-nowrap">{offen ? <Chip ton={t < 0 ? "gefahr" : t <= 7 ? "warnung" : "neutral"}>{tagText(ende)}{a.verlaengertBis ? " (verlängert)" : ""}</Chip> : tagText(a.erledigtAm)}</td>
                    <td><Chip ton={a.identitaet === "BESTAETIGT" ? "ok" : a.identitaet === "ABGELEHNT" ? "gefahr" : "warnung"}>{IDENT_TEXT[a.identitaet]}</Chip></td>
                    <td>{STATUS_TEXT[a.status]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
