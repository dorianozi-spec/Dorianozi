import { db } from "@/lib/db";

/** Auswahl, welcher Login zu diesem Mitarbeiter gehört (für "Meine Einsätze" am Handy). */
export async function LoginAuswahl({ wert }: { wert?: string | null }) {
  const benutzer = await db.benutzer.findMany({ where: { aktiv: true }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } });
  return (
    <section className="karte">
      <h2 className="text-lg font-semibold">Login</h2>
      <p className="mt-1 text-sm text-slate-500">Verknüpfen Sie den Mitarbeiter mit seinem CRM-Login. Dann sieht er am Handy seine eigenen Einsätze.</p>
      <select name="benutzerId" defaultValue={wert ?? ""} className="feld mt-3 max-w-md">
        <option value="">– kein Login –</option>
        {benutzer.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.email})</option>)}
      </select>
    </section>
  );
}
