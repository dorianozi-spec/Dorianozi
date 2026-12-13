import Link from "next/link";
// Nicht vorhanden oder kein Zugriff auf diesen Datensatz: bewusst dieselbe Seite (verrät nicht, ob es ihn gibt).
export default function NichtGefunden() {
  return (
    <div className="mx-auto max-w-lg space-y-4 py-10">
      <div className="hinweis-warnung">
        <div className="font-semibold">Nicht gefunden</div>
        <p className="mt-1 text-sm">Diesen Eintrag gibt es nicht, oder er gehört nicht zu Ihren Aufträgen.</p>
      </div>
      <Link href="/" className="btn-primaer">Zur Übersicht</Link>
    </div>
  );
}
