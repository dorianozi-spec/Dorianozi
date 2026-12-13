import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { datum } from "@/lib/format";
import { naechsterGeburtstag } from "@/lib/team";
import { Kopf, Leer } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function PersonalListe({ searchParams }: { searchParams: Promise<{ alle?: string }> }) {
  await requireBenutzer(NUR_ADMIN);
  const { alle } = await searchParams;
  const jahr = new Date().getUTCFullYear();
  const start = new Date(Date.UTC(jahr, 0, 1));
  const liste = await db.mitarbeiter.findMany({
    where: alle ? {} : { aktiv: true },
    orderBy: [{ aktiv: "desc" }, { nachname: "asc" }],
    include: { abwesenheiten: { where: { von: { gte: start } } }, benutzer: { select: { email: true } } },
  });
  return (
    <>
      <Kopf titel="Team" unter="Personalakten, nur für Sie als Chef sichtbar. Persönliche Daten werden verschlüsselt gespeichert.">
        <Link href={alle ? "/personal" : "/personal?alle=1"} className="btn-zweit">{alle ? "Nur aktive" : "Auch Ehemalige"}</Link>
        <Link href="/personal/neu" className="btn-primaer">+ Mitarbeiter</Link>
      </Kopf>
      {liste.length === 0 ? (
        <Leer>Noch keine Mitarbeiter. <Link href="/personal/neu" className="text-oz-600 hover:underline">Ersten Mitarbeiter anlegen</Link> – auch sich selbst, damit Sie in der Plantafel erscheinen.</Leer>
      ) : (
        <div className="karte overflow-x-auto p-0">
          <table className="tabelle">
            <thead><tr><th>Name</th><th>Position</th><th>Seit</th><th>Urlaub {jahr}</th><th>Krank {jahr}</th><th>Geburtstag</th></tr></thead>
            <tbody>
              {liste.map((m) => {
                const urlaub = m.abwesenheiten.filter((a) => a.art === "URLAUB").reduce((s, a) => s + a.tage, 0);
                const krank = m.abwesenheiten.filter((a) => a.art === "KRANK").reduce((s, a) => s + a.tage, 0);
                const g = m.geburtstag ? naechsterGeburtstag(m.geburtstag) : null;
                return (
                  <tr key={m.id} className={m.aktiv ? "" : "opacity-50"}>
                    <td>
                      <Link href={`/personal/${m.id}`} className="flex items-center gap-2 font-medium text-oz-700 hover:underline">
                        <span className="inline-block h-3 w-3 rounded-full" style={{ background: m.farbe }} />{m.vorname} {m.nachname}
                      </Link>
                      {m.benutzer && <div className="text-xs text-slate-500">Login: {m.benutzer.email}</div>}
                    </td>
                    <td>{m.position ?? "–"}</td>
                    <td>{datum(m.eintritt)}</td>
                    <td><span className={urlaub > m.urlaubstage ? "text-red-700" : ""}>{urlaub} / {m.urlaubstage}</span> <span className="text-xs text-slate-500">Rest {m.urlaubstage - urlaub}</span></td>
                    <td>{krank} Tage</td>
                    <td>{g ? <>{datum(m.geburtstag)}{g.inTagen <= 14 && <span className="ml-2 rounded-full bg-amber-100 px-2 text-xs text-amber-800">in {g.inTagen} T.</span>}</> : "–"}</td>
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
