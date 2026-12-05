import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { datum } from "@/lib/format";
import { euro } from "@/lib/stamm";
import { jahresbeitrag, versicherungFrist } from "@/lib/team";
import { Kopf, Leer } from "@/components/ui";
import { FristChip } from "@/components/frist";

export const dynamic = "force-dynamic";

export default async function Versicherungen() {
  await requireBenutzer(NUR_ADMIN);
  const liste = await db.versicherung.findMany({ orderBy: [{ aktiv: "desc" }, { bezeichnung: "asc" }], include: { fahrzeug: true } });
  const aktive = liste.filter((v) => v.aktiv);
  const summe = aktive.reduce((s, v) => s + jahresbeitrag(v.beitrag, v.zahlweise), 0);
  return (
    <>
      <Kopf titel="Versicherungen" unter={liste.length > 0 ? `${aktive.length} laufende Verträge · ${euro(summe)} pro Jahr (${euro(summe / 12)} / Monat)` : "Alle Policen, Beiträge und Kündigungsfristen an einem Ort."}>
        <Link href="/versicherungen/neu" className="btn-primaer">+ Versicherung</Link>
      </Kopf>
      {liste.length === 0 ? <Leer>Noch keine Versicherungen. Tipp: Betriebshaftpflicht, KFZ und Werkzeug/Elektronik zuerst.</Leer> : (
        <div className="karte overflow-x-auto p-0">
          <table className="tabelle">
            <thead><tr><th>Vertrag</th><th>Versicherer</th><th className="text-right">Beitrag / Jahr</th><th>Nächste Fälligkeit</th><th>Kündigung</th></tr></thead>
            <tbody>
              {liste.map((v) => {
                const k = v.aktiv ? versicherungFrist(v) : null;
                return (
                  <tr key={v.id} className={v.aktiv ? "" : "opacity-50"}>
                    <td><Link href={`/versicherungen/${v.id}`} className="font-medium text-oz-700 hover:underline">{v.bezeichnung}</Link><div className="text-xs text-slate-500">{[v.art, v.fahrzeug?.kennzeichen].filter(Boolean).join(" · ")}</div></td>
                    <td>{v.gesellschaft ?? "–"}<div className="text-xs text-slate-500">{v.ansprechpartner}</div></td>
                    <td className="text-right tabular-nums">{euro(jahresbeitrag(v.beitrag, v.zahlweise))}<div className="text-xs text-slate-500">{v.beitrag ? `${euro(v.beitrag)} ${v.zahlweise}` : ""}</div></td>
                    <td>{k ? datum(k.faelligkeit) : "–"}</td>
                    <td>{k ? <FristChip f={k} /> : "–"}</td>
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
