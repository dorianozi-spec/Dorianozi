// Sicherheit › Datenschutz › Datenpannen (Art. 33/34 DSGVO): jede Panne dokumentieren, Meldung binnen 72 Stunden.
import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { Chip, Kopf, Leer } from "@/components/ui";
import { restStunden } from "@/lib/datenschutz/fristen";
import { MELDE_TEXT, RISIKO_TEXT, zeitText } from "@/lib/datenschutz/texte";

export const dynamic = "force-dynamic";

export default async function Vorfaelle() {
  await requireBenutzer(NUR_ADMIN);
  const jetzt = new Date();
  const liste = await db.vorfall.findMany({ orderBy: [{ status: "asc" }, { bekanntAm: "desc" }], take: 200 });
  return (
    <>
      <Kopf titel="Datenpannen" unter="Jede Panne mit personenbezogenen Daten wird hier dokumentiert, auch kleine (Art. 33 Abs. 5). Besteht ein Risiko, muss sie binnen 72 Stunden der LDI NRW gemeldet werden; bei hohem Risiko auch den Betroffenen.">
        <Link href="/datenschutz/vorfaelle/neu" className="btn-primaer">Panne erfassen</Link>
      </Kopf>
      <div className="hinweis-info mb-4 text-sm">Sofort-Hilfe: 1. Schaden begrenzen (Passwort ändern, Gerät sperren, Zugang abschalten). 2. Hier erfassen, Uhrzeit der Kenntnis eintragen. 3. Risiko einschätzen. 4. Bei Risiko melden: online bei der LDI NRW (ldi.nrw.de). Das CRM erstellt den Meldetext.</div>
      {liste.length === 0 ? <Leer>Bisher keine Datenpannen erfasst.</Leer> : (
        <div className="flaeche-plan overflow-x-auto">
          <table className="tabelle">
            <thead><tr><th>Nr.</th><th>Was</th><th>Bekannt seit</th><th>Risiko</th><th>Meldung</th><th>Status</th></tr></thead>
            <tbody>
              {liste.map((v) => {
                const h = restStunden(v.bekanntAm, jetzt);
                return (
                  <tr key={v.id}>
                    <td><Link href={`/datenschutz/vorfaelle/${v.id}`} className="font-semibold text-oz-700 hover:underline">{v.nummer}</Link></td>
                    <td className="min-w-[14rem]">{v.titel}</td>
                    <td className="whitespace-nowrap tabular-nums">{zeitText(v.bekanntAm)}</td>
                    <td>{RISIKO_TEXT[v.risiko]}</td>
                    <td className="whitespace-nowrap">{v.meldungBehoerde === "OFFEN" && v.status === "OFFEN" ? <Chip ton={h < 0 ? "gefahr" : h < 24 ? "gefahr" : "warnung"}>{h < 0 ? "72 Std. überschritten" : `noch ${h} Std.`}</Chip> : MELDE_TEXT[v.meldungBehoerde]}</td>
                    <td>{v.status === "OFFEN" ? <Chip ton="warnung">offen</Chip> : <Chip ton="ok">abgeschlossen</Chip>}</td>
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
