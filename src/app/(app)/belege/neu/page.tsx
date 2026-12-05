import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { kundenName } from "@/lib/format";
import { BELEG_TEXT } from "@/lib/kalkulation";
import { belegNeu } from "@/lib/aktionen/belege";
import { Kopf, Zurueck } from "@/components/ui";
import { KundeWaehlen } from "@/components/kunde-waehlen";

export default async function NeuerBeleg({ searchParams }: { searchParams: Promise<{ art?: string; kunde?: string; projekt?: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const s = await searchParams;
  const art = s.art === "RECHNUNG" ? "RECHNUNG" : "ANGEBOT";
  const [kunden, projekte] = await Promise.all([
    db.kunde.findMany({ orderBy: [{ firma: "asc" }, { nachname: "asc" }] }),
    db.projekt.findMany({ where: { status: { notIn: ["ABGERECHNET", "VERLOREN"] } }, include: { kunde: true }, orderBy: { nummer: "desc" } }),
  ]);
  const projekt = projekte.find((p) => p.id === s.projekt);
  return (
    <>
      <Zurueck href="/belege" text="Angebote & Rechnungen" />
      <Kopf titel={`Neue${art === "RECHNUNG" ? "" : "s"} ${BELEG_TEXT[art]}`} unter="Kunde suchen oder neue Kundendaten eintippen – Positionen kommen im nächsten Schritt." />
      <form action={belegNeu} className="karte max-w-xl space-y-4">
        <input type="hidden" name="art" value={art} />
        <div><span className="label">Kunde *</span>
          <KundeWaehlen start={projekt?.kundeId ?? s.kunde} kunden={kunden.map((k) => ({ id: k.id, nr: k.kundennummer, name: kundenName(k), ort: k.ort, plz: k.plz, strasse: k.strasse }))} />
        </div>
        {projekte.length > 0 && (
          <label className="block"><span className="label">Projekt (optional)</span>
            <select name="projektId" defaultValue={s.projekt ?? ""} className="feld">
              <option value="">–</option>
              {projekte.map((p) => <option key={p.id} value={p.id}>{p.nummer} · {p.titel} ({kundenName(p.kunde)})</option>)}
            </select>
          </label>
        )}
        <label className="block"><span className="label">Betreff</span><input name="betreff" defaultValue={projekt?.titel ?? ""} placeholder="z. B. Lieferung und Montage Split-Klimaanlage" className="feld" /></label>
        <button className="btn-primaer w-full">Weiter zu den Positionen</button>
      </form>
    </>
  );
}
