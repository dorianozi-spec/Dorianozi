import { db } from "@/lib/db";

export async function FahrzeugZuordnung({ wert }: { wert?: string | null }) {
  const fz = await db.fahrzeug.findMany({ orderBy: { kennzeichen: "asc" }, select: { id: true, kennzeichen: true, marke: true, modell: true } });
  if (fz.length === 0) return null;
  return (
    <section className="karte">
      <h2 className="text-lg font-semibold">Gehört zu Fahrzeug (bei KFZ-Versicherung)</h2>
      <select name="fahrzeugId" defaultValue={wert ?? ""} className="feld mt-3 max-w-md">
        <option value="">–</option>
        {fz.map((f) => <option key={f.id} value={f.id}>{f.kennzeichen} {f.marke} {f.modell}</option>)}
      </select>
    </section>
  );
}
