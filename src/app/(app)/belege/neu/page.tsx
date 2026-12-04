import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { kundenName } from "@/lib/format";
import { BELEG_TEXT } from "@/lib/kalkulation";
import { belegNeu } from "@/lib/aktionen/belege";
import { Kopf, Zurueck } from "@/components/ui";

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
      <Kopf titel={`Neue${art === "RECHNUNG" ? "" : "s"} ${BELEG_TEXT[art]}`} unter="Kunde wählen – Positionen fügen Sie im nächsten Schritt hinzu." />
      <form action={belegNeu} className="karte max-w-xl space-y-4">
        <input type="hidden" name="art" value={art} />
        <label className="block"><span className="label">Kunde *</span>
          <select name="kundeId" defaultValue={projekt?.kundeId ?? s.kunde ?? ""} required className="feld">
            <option value="" disabled>– bitte wählen –</option>
            {kunden.map((k) => <option key={k.id} value={k.id}>{kundenName(k)} ({k.kundennummer}{k.ort ? `, ${k.ort}` : ""})</option>)}
          </select>
        </label>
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
