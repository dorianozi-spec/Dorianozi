import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { datum } from "@/lib/format";
import { bewerbungenAufraeumen, bewerbungLesen, OHNE_DATEI, STATUS_STIL, STATUS_TEXT } from "@/lib/bewerbung";
import { Kopf, Leer } from "@/components/ui";

export const dynamic = "force-dynamic";

function alter(d: Date) {
  const h = (Date.now() - d.getTime()) / 3_600_000;
  if (h < 1) return `vor ${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `vor ${Math.round(h)} h`;
  return `vor ${Math.round(h / 24)} Tagen`;
}

export default async function Bewerbungen({ searchParams }: { searchParams: Promise<{ alle?: string }> }) {
  await requireBenutzer(NUR_ADMIN);
  await bewerbungenAufraeumen();
  const { alle } = await searchParams;
  const liste = (await db.bewerbung.findMany({
    where: alle ? {} : { status: { in: ["NEU", "KONTAKTIERT", "GESPRAECH"] } },
    orderBy: { eingangAm: "desc" },
    select: OHNE_DATEI,
  })).map((b) => bewerbungLesen(b, !!b.dateiName));
  const neu = liste.filter((b) => b.status === "NEU").length;
  return (
    <>
      <Kopf titel="Bewerbungen" unter={<>Von der Webseite (oz-kaelte.de/karriere) – nur für Sie sichtbar, verschlüsselt gespeichert. Nach einer Absage wird automatisch nach 6 Monaten gelöscht.</>}>
        <Link href={alle ? "/personal/bewerbungen" : "/personal/bewerbungen?alle=1"} className="btn-zweit">{alle ? "Nur offene" : "Alle anzeigen"}</Link>
        <Link href="/personal" className="btn-zweit">Personal</Link>
      </Kopf>
      {neu > 0 && <div className="mb-4 rounded-lg bg-oz-50 p-3 text-oz-700">📨 {neu} neue Bewerbung{neu > 1 ? "en" : ""} – bitte innerhalb von 24 Stunden melden, gute Leute sind schnell weg.</div>}
      {liste.length === 0 ? (
        <Leer>{alle ? "Noch keine Bewerbungen." : "Keine offenen Bewerbungen."} Bewerbungen kommen über das Formular auf der Webseite (Karriere-Seite) hier an.</Leer>
      ) : (
        <div className="karte overflow-x-auto p-0">
          <table className="tabelle">
            <thead><tr><th>Eingang</th><th>Name</th><th>Stelle</th><th>Erfahrung</th><th>Start</th><th>Status</th></tr></thead>
            <tbody>
              {liste.map((b) => {
                const spaet = b.status === "NEU" && Date.now() - b.eingangAm.getTime() > 24 * 3_600_000;
                return (
                  <tr key={b.id}>
                    <td className="whitespace-nowrap"><span className={spaet ? "font-semibold text-red-700" : ""}>{alter(b.eingangAm)}</span><div className="text-xs text-slate-500">{datum(b.eingangAm)}</div></td>
                    <td><Link href={`/personal/bewerbungen/${b.id}`} className="font-medium text-oz-700 hover:underline">{b.name}</Link>{b.hatDatei && <span className="ml-2 text-xs text-slate-500">📎 Lebenslauf</span>}</td>
                    <td className="max-w-xs">{b.stelle}</td>
                    <td>{b.angaben.erfahrung ?? "–"}</td>
                    <td>{b.angaben.start ?? "–"}</td>
                    <td><span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STIL[b.status]}`}>{STATUS_TEXT[b.status]}</span>{b.loeschenAm && <div className="text-xs text-slate-500">Löschung {datum(b.loeschenAm)}</div>}</td>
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
