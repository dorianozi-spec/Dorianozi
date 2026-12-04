import { db } from "@/lib/db";

export async function FahrerAuswahl({ wert }: { wert?: string | null }) {
  const ma = await db.mitarbeiter.findMany({ where: { aktiv: true }, orderBy: { nachname: "asc" }, select: { id: true, vorname: true, nachname: true } });
  return (
    <section className="karte">
      <h2 className="text-lg font-semibold">Fester Fahrer</h2>
      <select name="mitarbeiterId" defaultValue={wert ?? ""} className="feld mt-3 max-w-md">
        <option value="">– Pool-Fahrzeug –</option>
        {ma.map((m) => <option key={m.id} value={m.id}>{m.vorname} {m.nachname}</option>)}
      </select>
    </section>
  );
}
